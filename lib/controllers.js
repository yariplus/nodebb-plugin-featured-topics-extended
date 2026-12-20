// controllers.js

const featured = require('./featured')
const settings = require('./settings')
const styles = require('./styles')
const feeds = require('./feeds')
const votes = require('./votes')

const winston = require.main.require('winston')
const nconf = require.main.require('nconf')

const User = require.main.require('./src/user')
const Widgets = require.main.require('./src/widgets')
const accountHelpers = require.main.require('./src/controllers/accounts/helpers')
const controllerHelpers = require.main.require('./src/controllers/helpers')

const translator = require.main.require('./src/translator')
const validator = require.main.require('validator')
const db = require.main.require('./src/database')
const Topics = require.main.require('./src/topics')
const meta = require.main.require('./src/meta')

const GLOBALUID = 0

// Whether uid may give lists a custom template, and the values a template by
// someone who isn't an admin may show.
const getCustomTemplateData = async (uid) => {
  const isAdmin = await User.isAdministrator(uid)
  return {
    isAdmin,
    canUseCustom: isAdmin || settings.get('userCustomTemplates'),
    customFields: styles.USER_FIELDS.concat('config.relative_path'),
  }
}

// The rows of a lists page: each list uid can see, with its description,
// stats and newest topics, linking to its page.
const getListRows = async (uid, theirid, lists, listUrl) => Promise.all(lists.map(async list => ({
  slug: list.slug,
  title: list.userTitle,
  description: list.description || '',
  url: listUrl(list.slug),
  icon: list.slug === 'news' ? 'fa-newspaper' : list.slug === 'blog' ? 'fa-feather' : 'fa-list-ul',
  restricted: !!list.isPrivate || (!!list.access && list.access !== 'all'),
  restrictedLabel: list.isPrivate ? '[[fte:list-private]]' : list.access ? `[[fte:list-access-${list.access}]]` : '',
  ...await featured.getListSummary(uid, theirid, list.name),
})))

// Lists pages show the lists; ?edit opens the list editor for whoever can
// change them.
const wantsEditor = req => req.query.edit !== undefined

exports.renderAdminLists = async (req, res) => {
  const {uid} = req

  if (!await featured.canOpenGlobalPages(uid)) return controllerHelpers.notAllowed(req, res)

  const lists = await featured.getFeaturedTopicsLists(uid, GLOBALUID)

  if (!lists || !lists.length) return controllerHelpers.redirect(res, `/`)

  const canEdit = await User.isAdminOrGlobalMod(uid)

  if (!canEdit || !wantsEditor(req)) {
    const title = await translator.translate('[[fte:featuredtopics]]')
    // News is left out for guests when it's hidden from them, as in the nav.
    const shown = lists.filter(list => !featured.isNewsHiddenFrom(uid, GLOBALUID, list.slug))
    return res.render('fte-lists', {
      title,
      lists: await getListRows(uid, GLOBALUID, shown, slug => slug === 'news' ? '/news' : `/featured/${slug}`),
      canEdit,
      editUrl: '/featured?edit',
      breadcrumbs: controllerHelpers.buildBreadcrumbs([{text: '[[fte:featuredtopics]]'}]),
    })
  }

  const topics = await featured.getFeaturedTopics(uid, GLOBALUID, lists[0].name, 0, 0, {expired: true, all: true})
  const isSelf = await User.isAdminOrGlobalMod(uid)

  res.render('fte-featured', {
    lists,
    topics,
    isSelf,
    ...await getCustomTemplateData(uid),
  })
}

exports.renderUserLists = async (req, res, next) => {
  const {uid} = req

  const {userslug} = req.params
  const userData = await accountHelpers.getUserDataByUserSlug(userslug, uid)
  if (!userData) return next()

  const {theirid, username} = userData

  const lists = await featured.getFeaturedTopicsLists(uid, theirid)

  if (!lists || !lists.length) return controllerHelpers.redirect(res, `/user/${userslug}/`)

  // Translated here: NodeBB 4 does not translate keys inside a composed page title.
  const title = `${username} ${await translator.translate('[[fte:featuredtopics]]')}`
  const breadcrumbs = controllerHelpers.buildBreadcrumbs([{text: username, url: `/user/${userslug}`}, {text: `[[fte:featuredtopics]]`}])

  if (!userData.isSelf || !wantsEditor(req)) {
    return res.render('account/fte-lists', {
      ...userData,
      title,
      breadcrumbs,
      lists: await getListRows(uid, theirid, lists, slug => slug === 'blog' ? `/user/${userslug}/blog` : `/user/${userslug}/featured/${slug}`),
      canEdit: !!userData.isSelf,
      editUrl: `/user/${userslug}/featured?edit`,
    })
  }

  const topics = await featured.getFeaturedTopics(uid, theirid, lists[0].name, 0, 0, {expired: true, all: true})

  res.render('account/fte-featured', {
    ...userData,
    ...await getCustomTemplateData(uid),
    lists,
    topics,
    title,
    breadcrumbs
  })
}

exports.renderNewsPage = async (req, res) => {
  const {uid} = req
  const page = req.params.page || 1

  // Guests go to the categories page when the news page is hidden from them.
  const canView = await featured.canViewList(uid, GLOBALUID, 'news')
  if (!uid && (settings.get('newsHideAnon') || !canView)) return controllerHelpers.redirect(res, '/categories')
  if (!canView) return controllerHelpers.notAllowed(req, res)

  const data = await parseFeaturedPage({
    req,
    res,
    uid,
    theirid: GLOBALUID,
    slug: 'news',
    page,
    featuredRoute: '/news/',
    template: 'news',
  })

  data.template = {name: 'news', news: true}
  // Translated here: NodeBB 4 does not translate keys inside a composed page title.
  data.title = settings.get('newsPageTitle') || await translator.translate('[[fte:news]]')

  addFeedLink(res, '/news')

  res.render('news', data)
}

// GET /featured/:listslug and /featured/:listslug/:page
// A global list's own page, in its style, as the news page is News's.
exports.renderGlobalListPage = async (req, res, next) => {
  const {uid} = req
  const slug = req.params.listslug
  const page = req.params.page || 1

  if (slug === 'news') return controllerHelpers.redirect(res, req.params.page ? `/news/${page}` : '/news')

  const listName = await featured.getListNameBySlug(GLOBALUID, slug)
  if (!listName) return next()
  if (!await featured.canOpenGlobalPages(uid)) return controllerHelpers.notAllowed(req, res)
  if (!await featured.canViewList(uid, GLOBALUID, slug)) return next()

  const listTitle = validator.escape(String(listName))

  const data = await parseFeaturedPage({
    req,
    uid,
    theirid: GLOBALUID,
    slug,
    page,
    featuredRoute: `/featured/${slug}/`,
    res,
    template: 'fte-list',
  })

  data.title = listTitle
  data.breadcrumbs = controllerHelpers.buildBreadcrumbs([{text: '[[fte:featuredtopics]]', url: '/featured'}, {text: listTitle}])

  res.render('fte-list', data)
}

exports.renderBlogPage = async (req, res, next) => {
  const {uid} = req
  const page = req.params.page || 1
  const slug = req.params.listslug || 'blog'

  let userData = await accountHelpers.getUserDataByUserSlug(req.params.userslug, req.uid)
  if (!userData) return next()

  // The default blog list is created lazily, so make sure it exists before looking it up.
  await featured.createDefaultFeaturedList(userData.uid)

  const listName = await featured.getListNameBySlug(userData.uid, slug)
  if (!listName || !await featured.canViewList(uid, userData.uid, slug)) return next()

  // Translated here: NodeBB 4 does not translate keys inside a composed page title.
  const listTitle = slug === 'blog' ? await translator.translate('[[fte:blog]]') : validator.escape(String(listName))

  userData.title = `${userData.username} ${listTitle}`
  userData.breadcrumbs = controllerHelpers.buildBreadcrumbs([{text: userData.username, url: `/user/${userData.userslug}`}, {text: listTitle}])

  const data = await parseFeaturedPage({
    req,
    uid,
    theirid: userData.uid,
    slug,
    page,
    featuredRoute: `/user/${userData.userslug}/${req.params.listslug ? `featured/${slug}` : 'blog'}/`,
  })

  addFeedLink(res, req.params.listslug ? `/user/${userData.userslug}/featured/${slug}` : `/user/${userData.userslug}/blog`)

  res.render('account/fte-blog', {...data, ...userData})
}

// Advertise a featured page's RSS feed, unless feeds are disabled.
const addFeedLink = (res, route) => {
  if (meta.config['feeds:disableRSS']) return

  res.locals.linkTags = res.locals.linkTags || []
  res.locals.linkTags.push(feeds.feedLink(route))
}

// A list's display settings as they apply now: a user's custom template only
// shows while the setting that allows them is on (a global list's always
// does), and one that no longer passes the template check never does.
const getEffectiveDisplay = async (theirid, list) => {
  const display = await featured.getListDisplay(theirid, list)
  const isGlobal = (parseInt(theirid, 10) || 0) === GLOBALUID
  if (display.style === 'custom' && !isGlobal && !settings.get('userCustomTemplates')) display.style = styles.DEFAULTS.style
  return styles.withUsableTemplate(display)
}
exports.getEffectiveDisplay = getEffectiveDisplay

// A page of a list's topics, in the list's style, with its paginator.
// `template` is the page's, when it has a Content Between widget area that
// goes inside the style.
const parseFeaturedPage = async ({req, res, uid, theirid, slug, page, featuredRoute, template}) => {
  const list = await featured.getListNameBySlug(theirid, slug)
  const display = await getEffectiveDisplay(theirid, list)

  // Rendered while the topics load, and only for a style with a place for
  // them. A widget that fails is left out rather than failing the page, like
  // core does.
  let contentbetween = []
  if (template && styles.hasBetweenArea(display)) {
    contentbetween = styles.getBetweenWidgets({req, res, uid, template}).catch((err) => {
      winston.error(err.stack)
      return []
    })
  }

  const size = display.perPage
  page = parseInt(page, 10) || 1
  const {topics, count} = await featured.getFeaturedPage(uid, theirid, list, page, size)

  let pageCount = Math.max(1, Math.ceil(count / size))
  const nextpage = page < pageCount ? page + 1 : false
  const prevpage = page > 1 ? page - 1 : false

  let pages = []
  while (pageCount > 0) {
    pages.unshift({number: pageCount, currentPage: pageCount === page})
    pageCount--
  }

  // Count the visit as a view of each topic shown. NodeBB decides whether it
  // counts: once per user per topic per interval, and guests only if allowed.
  if (settings.get('newsCountViews')) {
    for (const topic of topics) await Topics.increaseViewCount(req, topic.tid)
  }

  const infiniteScroll = display.paginator === 'infinite'
  const paginator = pages.length > 1 && display.paginator !== 'none' && !infiniteScroll
  if (display.paginator === 'simple') pages = []

  const featuredTemplate = await styles.render({req, uid, topics, display, data: {widgets: {contentbetween: await contentbetween}}})

  return {
    featuredTemplate,
    featuredStyle: display.style,
    featuredRoute,
    topics,
    page,
    pages,
    nextpage,
    prevpage,
    paginator,
    infiniteScroll,
    config: {relative_path: nconf.get('relative_path')},
  }
}
exports.parseFeaturedPage = parseFeaturedPage

exports.renderAdmin = async (req, res) => {
  let lists = await featured.getFeaturedTopicsLists(req.uid, 0)

  res.render('admin/plugins/featured-topics-extended', {lists: lists.map(list => ({name: list}))})
}
