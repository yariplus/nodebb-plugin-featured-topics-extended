// controllers.js

const featured = require('./featured')
const settings = require('./settings')
const styles = require('./styles')
const feeds = require('./feeds')
const i18n = require('./i18n')

const winston = require.main.require('winston')
const nconf = require.main.require('nconf')

const User = require.main.require('./src/user')
const Widgets = require.main.require('./src/widgets')
const accountHelpers = require.main.require('./src/controllers/accounts/helpers')
const controllerHelpers = require.main.require('./src/controllers/helpers')

const validator = require.main.require('validator')
const db = require.main.require('./src/database')
const pagination = require.main.require('./src/pagination')
const Topics = require.main.require('./src/topics')
const meta = require.main.require('./src/meta')

const GLOBALUID = 0

// Whether uid is allowed to give lists a custom template, plus the values a
// non-admin's template is allowed to use.
const getCustomTemplateData = async (uid) => {
  const isAdmin = await User.isAdministrator(uid)
  return {
    isAdmin,
    canUseCustom: isAdmin || settings.get('userCustomTemplates'),
    customFields: styles.USER_FIELDS.concat('config.relative_path'),
    templateMax: styles.TEMPLATE_MAX,
  }
}

// Builds the rows for a lists page: every list uid can see, with its
// description, stats, newest topics and a link to its page.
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

// Lists pages just show the lists. Adding ?edit opens the list editor for
// anyone allowed to change them.
const wantsEditor = req => req.query.edit !== undefined

exports.renderAdminLists = async (req, res) => {
  const {uid} = req

  if (!await featured.canOpenGlobalPages(uid)) return controllerHelpers.notAllowed(req, res)

  const lists = await featured.getFeaturedTopicsLists(uid, GLOBALUID)
  const canEdit = await User.isAdminOrGlobalMod(uid)

  // There can be no lists uid may see. This page can be the forum's homepage,
  // so it shows that rather than sending them there.
  if (!canEdit || !wantsEditor(req) || !lists.length) {
    const title = await i18n.translateFor(uid, req, '[[fte:featuredtopics]]')
    // Leave News out for guests if it's hidden from them, same as in the nav.
    const shown = lists.filter(list => !featured.isNewsHiddenFrom(uid, GLOBALUID, list.slug))
    return res.render('fte-lists', {
      title,
      lists: await getListRows(uid, GLOBALUID, shown, slug => slug === 'news' ? '/news' : `/featured/${slug}`),
      canEdit,
      editUrl: '/featured?edit',
      breadcrumbs: controllerHelpers.buildBreadcrumbs([{text: '[[fte:featuredtopics]]'}]),
    })
  }

  const topics = await featured.getFeaturedTopics(uid, GLOBALUID, lists[0].name, 0, 0, {expired: true, deleted: true, all: true})
  await i18n.translateNames(topics, await i18n.getLanguage(uid, req))

  res.render('fte-featured', {
    title: await i18n.translateFor(uid, req, '[[fte:featuredtopics]]'),
    lists,
    topics,
    isSelf: canEdit,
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

  // Translate this here, since NodeBB 4 doesn't translate keys inside a composed page title.
  const title = `${username} ${await i18n.translateFor(uid, req, '[[fte:featuredtopics]]')}`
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

  const topics = await featured.getFeaturedTopics(uid, theirid, lists[0].name, 0, 0, {expired: true, deleted: true, all: true})
  await i18n.translateNames(topics, await i18n.getLanguage(uid, req))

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

  // Send guests (and spiders, whose uid is -1) to the categories page if the
  // news page is hidden from them.
  const canView = await featured.canViewList(uid, GLOBALUID, 'news')
  if (!(uid > 0) && (settings.get('newsHideAnon') || !canView)) return controllerHelpers.redirect(res, '/categories')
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
  // Translate this here, since NodeBB 4 doesn't translate keys inside a composed page title.
  data.title = settings.get('newsPageTitle') || await i18n.translateFor(uid, req, '[[fte:news]]')

  addFeedLink(res, '/news')

  res.render('news', data)
}

// GET /featured/:listslug and /featured/:listslug/:page
// The page for a global list, in that list's style. Works like the news page
// does for the News list.
exports.renderGlobalListPage = async (req, res, next) => {
  const {uid} = req
  const slug = req.params.listslug
  const page = req.params.page || 1

  if (slug === 'news') return controllerHelpers.redirect(res, req.params.page ? `/news/${page}` : '/news')

  // Check this first, so the answer doesn't tell people who can't open these
  // pages which lists exist.
  if (!await featured.canOpenGlobalPages(uid)) return controllerHelpers.notAllowed(req, res)

  const listName = await featured.getListNameBySlug(GLOBALUID, slug)
  if (!listName) return next()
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

  // The Blog list is only created when it's first needed, so make sure it exists first.
  await featured.createDefaultFeaturedList(userData.uid)

  const listName = await featured.getListNameBySlug(userData.uid, slug)
  if (!listName || !await featured.canViewList(uid, userData.uid, slug)) return next()

  // Translate this here, since NodeBB 4 doesn't translate keys inside a composed page title.
  const listTitle = slug === 'blog' ? await i18n.translateFor(uid, req, '[[fte:blog]]') : validator.escape(String(listName))

  userData.title = `${userData.username} ${listTitle}`
  userData.breadcrumbs = controllerHelpers.buildBreadcrumbs([{text: userData.username, url: `/user/${userData.userslug}`}, {text: listTitle}])

  const data = await parseFeaturedPage({
    req,
    res,
    uid,
    theirid: userData.uid,
    slug,
    page,
    featuredRoute: `/user/${userData.userslug}/${req.params.listslug ? `featured/${slug}` : 'blog'}/`,
  })

  addFeedLink(res, req.params.listslug ? `/user/${userData.userslug}/featured/${slug}` : `/user/${userData.userslug}/blog`)

  res.render('account/fte-blog', {...data, ...userData})
}

// Advertise the page's RSS feed, unless feeds are turned off.
const addFeedLink = (res, route) => {
  if (meta.config['feeds:disableRSS']) return

  res.locals.linkTags = res.locals.linkTags || []
  res.locals.linkTags.push(feeds.feedLink(route))
}

// The display settings a list should actually use right now. A user's custom
// template is only used while the ACP setting allows it (global lists and
// admins' own lists can always use theirs), and a template that fails the
// template check is never used.
const getEffectiveDisplay = async (theirid, list) => {
  const display = await featured.getListDisplay(theirid, list)
  const isGlobal = (parseInt(theirid, 10) || 0) === GLOBALUID
  if (display.style === 'custom' && !isGlobal && !settings.get('userCustomTemplates') && !await User.isAdministrator(theirid)) display.style = styles.DEFAULTS.style
  return styles.withUsableTemplate(display)
}
exports.getEffectiveDisplay = getEffectiveDisplay

// Keeps `?lang=` on the links to a list's other pages, if this page's address
// has it. NodeBB also fills in req.query.lang itself for guests, from their
// browser's language, so that alone doesn't mean it's in the address.
const getPageQuery = (req) => {
  const {lang} = req.query || {}
  const address = String(req.originalUrl || '')
  const given = address.includes('?') && new URLSearchParams(address.slice(address.indexOf('?'))).has('lang')
  return given && typeof lang === 'string' ? `?lang=${encodeURIComponent(lang)}` : ''
}

// Infinite scroll can ask for a page without some of its topics, by tid. See
// loadNext in script.js.
const withoutSkipped = (topics, skip) => {
  if (typeof skip !== 'string') return topics
  const tids = new Set(skip.split(','))
  return topics.filter(topic => !tids.has(String(topic.tid)))
}

// Renders one page of a list's topics in the list's style, with a paginator.
// `template` is the page template, passed when the page has a Content
// Between widget area that needs to go inside the style.
const parseFeaturedPage = async ({req, res, uid, theirid, slug, page, featuredRoute, template}) => {
  const list = await featured.getListNameBySlug(theirid, slug)
  const display = await getEffectiveDisplay(theirid, list)

  // Render these while the topics load, but only if the style has somewhere
  // to put them. Like core, a broken widget is just skipped instead of
  // breaking the whole page.
  let contentbetween = []
  if (template && styles.hasBetweenArea(display)) {
    contentbetween = styles.getBetweenWidgets({req, res, uid, template}).catch((err) => {
      winston.error(err.stack)
      return []
    })
  }

  const size = display.perPage
  const loaded = await featured.getFeaturedPage(uid, theirid, list, page, size, {clamp: true})
  const {count} = loaded
  const topics = withoutSkipped(loaded.topics, req.query && req.query.skip)
  // A page number that doesn't exist shows the nearest page that does.
  page = loaded.page

  const pageCount = Math.max(1, Math.ceil(count / size))
  const nextpage = page < pageCount ? page + 1 : false
  const prevpage = page > 1 ? page - 1 : false

  // The first and last pages and the ones around this one, with a separator
  // wherever pages are skipped.
  const pages = display.paginator === 'simple' ? [] : pagination.create(page, pageCount).pages
    .map(item => item.separator ? {separator: true} : {number: item.page, currentPage: item.active})

  // Count the visit as a view of every topic shown. NodeBB decides whether it
  // actually counts (once per user per topic per interval, and guests only
  // if that's allowed).
  if (settings.get('newsCountViews')) {
    for (const topic of topics) await Topics.increaseViewCount(req, topic.tid)
  }

  const infiniteScroll = display.paginator === 'infinite'
  const paginator = pageCount > 1 && display.paginator !== 'none' && !infiniteScroll

  // Infinite scroll adds the next page straight after this one, so the last
  // topic here needs the widgets after it too.
  const moreTopics = infiniteScroll && !!nextpage

  const featuredTemplate = await styles.render({req, res, uid, topics, display, data: {isPage: true, moreTopics, widgets: {contentbetween: await contentbetween}}})

  return {
    featuredTemplate,
    featuredStyle: display.style,
    featuredRoute,
    topics,
    page,
    pages,
    nextpage,
    prevpage,
    pageQuery: getPageQuery(req),
    paginator,
    infiniteScroll,
    config: {relative_path: nconf.get('relative_path')},
  }
}
exports.parseFeaturedPage = parseFeaturedPage

exports.renderAdmin = async (req, res) => {
  res.render('admin/plugins/featured-topics-extended', {title: 'Featured Topics Extended'})
}
