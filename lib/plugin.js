// Featured Topics Extended

// NodeBB modules
const Posts = require.main.require('./src/posts')
const Topics = require.main.require('./src/topics')
const User = require.main.require('./src/user')
const translator = require.main.require('./src/translator')
const nconf = require.main.require('nconf')
const winston = require.main.require('winston')
const SocketPlugins = require.main.require('./src/socket.io/plugins')

// Includes
const compat = require('./compat')
const controllers = require('./controllers')
const featured = require('./featured')
const routes = require('./routes')
const settings = require('./settings')
const sockets = require('./sockets')
const styles = require('./styles')
const widgets = require('./widgets')

// Hook static:app.load
// Setup routes and settings.
exports.init = async ({router, middleware}) => {
  await settings.setup()
  routes.setup({router, middleware})
  styles.leaveBetweenToPlugin()
  featured.followTagRenames()

  SocketPlugins.FeaturedTopicsExtended = sockets

  await compat.migrate()
}

// Hook filter:homepage.get
// Add the news page as a selectable Homepage.
exports.homepageGet = async (data) => {
  data.routes.push({route: 'news', name: 'News'})

  return data
}

// Hook filter:widgets.getAreas
// Add widget areas for the news page.
exports.getAreas = async (areas) => {
  areas = areas.concat([
    {
      name     : 'News Header',
      template : 'news.tpl',
      location : 'header'
    },
    {
      name     : 'News Sidebar',
      template : 'news.tpl',
      location : 'sidebar'
    },
    {
      name     : 'News Left Sidebar',
      template : 'news.tpl',
      location : 'leftsidebar'
    },
    {
      name     : 'News Footer',
      template : 'news.tpl',
      location : 'footer'
    },
    {
      name     : 'News Content Top',
      template : 'news.tpl',
      location : 'contenttop'
    },
    {
      name     : 'News Content Bottom',
      template : 'news.tpl',
      location : 'contentbottom'
    },
    {
      name     : 'News Content Between',
      template : 'news.tpl',
      location : 'contentbetween'
    },
  ])

  // All the other Global List pages share one template.
  const listAreas = [
    ['Header', 'header'], ['Sidebar', 'sidebar'], ['Left Sidebar', 'leftsidebar'], ['Footer', 'footer'],
    ['Content Top', 'contenttop'], ['Content Bottom', 'contentbottom'], ['Content Between', 'contentbetween'],
  ]
  areas = areas.concat(listAreas.map(([name, location]) => ({name: `Featured List ${name}`, template: 'fte-list.tpl', location})))

  return areas
}

// The fields in the widget's form.
const WIDGET_FIELDS = [
  'slugs', 'multiple', 'columns', 'style', 'excerpt', 'votes', 'carousel', 'sort', 'sorted', 'sortedList', 'max',
  'backgroundOpacity', 'backgroundPosition', 'textShadow',
]

// Hook filter:widgets.getWidgets
exports.getWidgets = async (widgets) => {
  // The Express app comes from core's webserver module, so we don't need to
  // keep our own copy from static:app.load. It's required here rather than at
  // the top because core loads plugins while the webserver is still starting.
  const {app} = require.main.require('./src/webserver')

  const render = async (template) => {
    // NodeBB 4 requires the data argument.
    let html = await app.renderAsync(template, {config: {relative_path: nconf.get('relative_path')}})

    html = await translator.translate(html)

    return html
  }

  // If this throws, the ACP can't show the widgets of any plugin. The form isn't
  // there yet after an update until NodeBB is rebuilt. The ACP saves what's in a
  // widget's fields, so without them a saved widget would lose its settings.
  const content = await render('admin/partials/widgets/fte-widget.tpl').catch(err => {
    winston.warn(`[featured-topics-extended] Rebuild NodeBB to change the settings of Featured Topics widgets: ${err.message}`)
    return '<div class="alert alert-warning">Rebuild and restart NodeBB to change this widget. Its settings are kept.</div>' +
      WIDGET_FIELDS.map(name => `<input type="hidden" name="${name}">`).join('')
  })

  widgets = widgets.concat([
    {
      widget: 'featuredTopicsEx',
      name: 'Featured Topics',
      description: 'Featured topics from one or more Global Lists, in any style.',
      content
    },
  ])

  return widgets
}

// Hook action:homepage.get:news
// Pass hook data to the render function.
exports.newsRender = async ({req, res}) => {
  await controllers.renderNewsPage(req, res)
}

// Hook filter:navigation.available
// Adds the nav items to the ACP's navigation page.
exports.addNavs = (items, cb) => {
  items.push({
    route     : '/news',
    title     : '[[fte:news]]',
    iconClass : 'fa-newspaper',
    textClass : 'visible-xs-inline',
    text      : '[[fte:news]]'
  })
  items.push({
    route     : '/featured/news/unread',
    title     : '[[fte:unread-news]]',
    iconClass : 'fa-inbox',
    textClass : 'visible-xs-inline',
    text      : '[[fte:unread-news]]'
  })
  cb(null, items)
}

// Hooks filter:middleware.renderHeader and filter:middleware.renderFooter
// Hides the News nav item from guests when the news page is hidden from them,
// since it would just send them to the categories page. We need both hooks
// because themes put the nav in both places (Harmony's sidebar is in the
// header and its mobile bar is in the footer).
// News and Unread News are also hidden from anyone who can't see News. Unread
// News is hidden from guests, who don't have unread topics, and from everyone
// else who can't open it when the /featured pages are limited to admins and
// global moderators.
exports.hideNewsNav = async (data) => {
  const {req, templateData} = data

  if (!Array.isArray(templateData.navigation)) return data

  const newsRoute = `${nconf.get('relative_path')}/news`
  const unreadRoute = `${nconf.get('relative_path')}/featured/news/unread`
  if (!templateData.navigation.some(item => item.route === newsRoute || item.route === unreadRoute)) return data

  const canView = await featured.canViewList(req.uid, 0, 'news')
  // Spiders have a uid of -1, and count as guests here.
  const hideNews = !canView || (!(req.uid > 0) && settings.get('newsHideAnon'))
  const hideUnread = !canView || !(req.uid > 0) || !await featured.canOpenGlobalPages(req.uid)
  if (!hideNews && !hideUnread) return data

  templateData.navigation = templateData.navigation.filter(item => !(hideNews && item.route === newsRoute) && !(hideUnread && item.route === unreadRoute))

  return data
}

// Hook filter:admin.header.build
// Adds a link to the plugin settings page to the ACP Plugins menu.
exports.adminBuild = (header, cb) => {
  header.plugins.push({
    route : '/plugins/featured-topics-extended',
    icon  : 'fa-newspaper',
    name  : 'Featured Topics Extended'
  })
  cb(null, header)
}

// Hook filter:topic.thread_tools
// Adds the featuring entries to the Topic Tools menu. Every signed in user
// gets 'Feature on My Lists', which features the topic on their own lists.
// Admins and global mods also get 'Feature on a Global List'. NodeBB shows
// the Topic Tools menu to anyone who gets at least one entry here, so regular
// users see the menu on every topic they can read.
exports.addThreadTools = async (data) => {
  const uid = parseInt(data.uid, 10) || 0
  if (uid <= 0) return data

  if (await User.isAdminOrGlobalMod(uid)) {
    data.tools.push({
      title: '[[fte:feature-on-global-list]]',
      class: 'mark-featured',
      icon: 'fa-star'
    })
  }

  data.tools.push({
    title: '[[fte:feature-on-my-lists]]',
    class: 'mark-featured-mine',
    icon: 'fa-bookmark'
  })

  return data
}

// Hook filter:post.tools
// Adds 'Feature on My Lists' to the first post's tools too, the same as the
// Topic Tools entry. It features the topic on the user's own lists, so guests
// don't get it.
exports.addPostTools = async (post) => {
  if (!(parseInt(post.uid, 10) > 0)) return post

  const isMain = await Posts.isMain(post.pid)

  if (isMain) {
    post.tools.push({
      action: 'mark-featured',
      html: '[[fte:feature-on-my-lists]]',
      icon: 'fa-bookmark'
    })
  }

  return post
}

// Features a topic on every list that auto-features its category or tags.
const autoFeatureTopic = async (tid, cid, tags) => {
  // Depending on the hook, tags are either strings or tag objects.
  tags = (tags || []).map(tag => (tag && typeof tag === 'object') ? tag.value : tag).filter(Boolean)

  const lists = await featured.getAutoFeatureLists(cid, tags)

  for (const listData of lists) {
    // Members look like `<theirid>:<list name>`, and list names can contain colons.
    const split = listData.indexOf(':')

    if (split === -1) continue

    await featured.autoFeatureTopic(listData.slice(0, split), tid, listData.slice(split + 1))
  }
}

// Hook action:topic.post
// Auto-feature new topics in the selected categories or with the selected tags.
exports.topicPost = async (hookData) => {
  const {tid, cid, tags} = hookData.topic

  await autoFeatureTopic(tid, cid, tags)
}

// Hook action:topic.fork
// A topic made by forking posts out of another one is a new topic too.
exports.topicFork = async ({tid}) => {
  const [cid, tags] = await Promise.all([Topics.getTopicField(tid, 'cid'), Topics.getTopicTags(tid)])

  await autoFeatureTopic(tid, cid, tags)
}

// Hook action:topic.updateTags
// Auto-feature topics that get one of the selected tags added later.
exports.topicUpdateTags = async ({tid, tags}) => {
  if (!tags || !tags.length) return

  // Only check tags here. Categories are matched when the topic is posted.
  await autoFeatureTopic(tid, null, tags)
}

// Hook action:topics.purge
// Remove purged topics from every list they're on. Soft deleted topics stay
// on their lists (just hidden) so they keep their spot if restored.
exports.topicsPurge = async ({topics}) => {
  for (const topic of topics || []) {
    if (topic && topic.tid) await featured.unfeatureTopicEverywhere(topic.tid)
  }
}

// Hook action:category.delete
// Fires when a category is purged. Stop any lists from auto-featuring it.
exports.categoryDelete = async ({cid}) => {
  if (cid) await featured.removeCategoryAutoFeature(cid)
}

// Hook static:user.delete
// Remove a deleted user's lists so their auto-feature settings stop
// featuring new topics. Fires whenever an account is deleted, whether or not
// its content is deleted too.
exports.userDelete = async ({uid}) => {
  // Core waits on this hook, so if it threw the account wouldn't get deleted.
  // Just log the error instead.
  try {
    await featured.deleteUserLists(uid)
  } catch (err) {
    winston.error(`[featured-topics-extended] Could not remove the lists of deleted user ${uid}: ${err.stack || err.message}`)
  }
}

// Hook filter:user.profileMenu
// Add links to the user's lists and blog. Other people only see public lists.
// Remote (ActivityPub) users have no lists here, and their uids are URLs.
exports.userProfileMenu = async (data) => {
  if (!/^\d+$/.test(String(data.uid))) return data

  data.links = data.links.concat([
    {
      name: '[[fte:featuredtopics]]',
      id: 'fte-profilelink-featured',
      route: 'featured',
      icon: 'fa-newspaper'
    },
    {
      name: '[[fte:blog]]',
      id: 'fte-profilelink-blog',
      route: 'blog',
      icon: 'fa-newspaper'
    }
  ])

  return data
}

// filter:admin/extend/widgets.build
exports.buildWidgets = async (data) => {
  let lists = await featured.getFeaturedTopicsLists(data.req.uid, 0)

  data.templateData.lists = lists

  return data
}

exports.renderFeaturedTopics = widgets.render

// The pre-0.13.x widgets, one per style. compat.js migrates them to the
// Featured Topics widget, and these render any it missed.
exports.renderFeaturedTopicsSidebar = widgets.renderLegacy('featuredTopicsExSidebar')
exports.renderFeaturedTopicsBlocks = widgets.renderLegacy('featuredTopicsExBlocks')
exports.renderFeaturedTopicsCards = widgets.renderLegacy('featuredTopicsExCards')
exports.renderFeaturedTopicsList = widgets.renderLegacy('featuredTopicsExList')
exports.renderFeaturedTopicsNews = widgets.renderLegacy('featuredTopicsExNews')
exports.renderFeaturedTopicsColumns = widgets.renderLegacy('featuredTopicsExColumns')
