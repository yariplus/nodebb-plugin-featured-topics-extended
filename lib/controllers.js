// controllers.js

const featured = require('./featured')
const settings = require('./settings')
const helpers = require('./helpers')
const feeds = require('./feeds')
const votes = require('./votes')

const winston = require.main.require('winston')
const benchpress = require.main.require('benchpressjs')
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

exports.renderAdminLists = async (req, res) => {
  const {uid} = req

  const lists = await featured.getFeaturedTopicsLists(uid, GLOBALUID)

  if (!lists || !lists.length) return controllerHelpers.redirect(res, `/`)

  const topics = await featured.getFeaturedTopics(uid, GLOBALUID, lists[0].name, 0, 0, {expired: true, all: true})
  const isSelf = await User.isAdminOrGlobalMod(uid)

  res.render('fte-featured', {
    lists,
    topics,
    isSelf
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

  const topics = await featured.getFeaturedTopics(uid, theirid, lists[0].name, 0, 0, {expired: true, all: true})
  // Translated here: NodeBB 4 does not translate keys inside a composed page title.
  const title = `${username} ${await translator.translate('[[fte:featuredtopics]]')}`
  const breadcrumbs = controllerHelpers.buildBreadcrumbs([{text: username, url: `/user/${userslug}`}, {text: `[[fte:featuredtopics]]`}])

  res.render('account/fte-featured', {
    ...userData,
    lists,
    topics,
    title,
    breadcrumbs
  })
}

exports.renderNewsPage = async (req, res) => {
  const {uid} = req
  const carousel = settings.get('carousel')
  const template = settings.get('newsTemplate')
  const page = req.params.page || 1
  const size = getPageSize()
  const slug = 'news'
  const options = {
    featuredRoute: `/news/`,
    req
  }

  // Guests go to the categories page when the news page is hidden from them.
  if (!uid && settings.get('newsHideAnon')) return controllerHelpers.redirect(res, '/categories')

  // We need to pull the widget data to render widgets on the news template.
  // TODO
  let widgets = {}

  let data = await parseFeaturedPage({
    uid,
    theirid: GLOBALUID,
    slug,
    page,
    size,
    template,
    data: {...options, widgets, carousel}
  })

  data.template = {name: 'news', news: true}
  // Translated here: NodeBB 4 does not translate keys inside a composed page title.
  data.title = settings.get('newsPageTitle') || await translator.translate('[[fte:news]]')

  addFeedLink(res, '/news')

  res.render('news', data)
}

exports.renderBlogPage = async (req, res, next) => {
  const {uid} = req
  const template = settings.get('newsTemplate') || settings.defaultSettings['newsTemplate']
  const page = req.params.page || 1
  const size = getPageSize()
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

  let data = await parseFeaturedPage({
    uid,
    theirid: userData.uid,
    slug,
    page,
    size,
    template,
    data: {
      featuredRoute: `/user/${userData.userslug}/${slug}/`,
      req,
    }
  })

  addFeedLink(res, req.params.listslug ? `/user/${userData.userslug}/featured/${slug}` : `/user/${userData.userslug}/blog`)

  res.render('account/fte-blog', {...data, ...userData})
}

// Topics per page on the news and blog pages.
const getPageSize = () => {
  const size = parseInt(settings.get('newsTopicsPerPage'), 10)

  return size > 0 ? Math.min(size, 100) : 5
}

// Advertise a featured page's RSS feed, unless feeds are disabled.
const addFeedLink = (res, route) => {
  if (meta.config['feeds:disableRSS']) return

  res.locals.linkTags = res.locals.linkTags || []
  res.locals.linkTags.push(feeds.feedLink(route))
}

// Parse featured topics page using a template.
const parseFeaturedPage = async ({
    uid,
    theirid,
    slug,
    page,
    size,
    template,
    data
  }) => {
  let list = await db.getObjectField(`fte:${theirid}:lists:slugs`, slug)
  let count = await featured.countFeaturedTopics(theirid, list)

  let pageCount = Math.max(1, Math.ceil(count/size))
  page = parseInt(page, 10)
  const nextpage = page < pageCount ? page + 1 : false
  const prevpage = page > 1 ? page - 1 : false

  let pages = []
  while (pageCount > 0) {
    pages.unshift({number: pageCount, currentPage: pageCount === page})
    pageCount--
  }

  let topics = await featured.getFeaturedTopicsBySlug(uid, theirid, slug, page, size)

  // Count the visit as a view of each topic shown. NodeBB decides whether it
  // counts: once per user per topic per interval, and guests only if allowed.
  if (settings.get('newsCountViews') && data.req) {
    for (const topic of topics) await Topics.increaseViewCount(data.req, topic.tid)
  }

  const paginatorStyle = settings.get('newsPaginator')
  data.infiniteScroll = paginatorStyle === 'infinite'
  data.paginator = pages.length > 1 && paginatorStyle !== 'none' && !data.infiniteScroll
  if (paginatorStyle === 'simple') pages = []

  let data2 = await parseFeaturedPageTopics(template, topics, page, pages, nextpage, prevpage, data)

  return data2
}
exports.parseFeaturedPage = parseFeaturedPage

const parseFeaturedPageTopics = async (template, topics, page, pages, nextpage, prevpage, data) => {
  // Blank or 0 means no limit.
  const charLimit = parseInt(settings.get('newsPostCharLimit'), 10)

  topics.forEach(topic => {
    let imgmatch = topic.post.content.match(/<img.*?src="(?<imageurl>[^"]*?)"/)

    // TODO: Remove back compatibility in 1.0
    if (topic.thumbs && topic.thumbs.length) {
      topic.imageurl = nconf.get('relative_path') + topic.thumbs[0].url
    } else if (topic.thumb) {
      topic.imageurl = topic.thumb
    } else if (imgmatch && imgmatch.length) {
      topic.imageurl = imgmatch[1]
    }

    if (charLimit > 0) {
      topic.post.content = helpers.clip(topic.post.content, charLimit, {
        breakWords: true,
        indicator: '...',
      })
    }
  })

  await votes.addVoteButtons(topics, data.req.uid, votes.newsPlace(template))

  // Add relative_path for sub-directory installs.
  data.config = {relative_path: nconf.get('relative_path')}

  let featuredTemplate
  if (template !== 'custom') {
    featuredTemplate = await data.req.app.renderAsync(`news-${template}`, {...data, topics, pages, nextpage, prevpage})
  } else {
    featuredTemplate = await benchpress.compileRender(settings.get('customTemplate'), {...data, topics, pages, nextpage, prevpage})
  }

  return {featuredTemplate, topics, page, pages, nextpage, prevpage}
}
exports.parseFeaturedPageTopics = parseFeaturedPageTopics

exports.renderAdmin = async (req, res) => {
  let lists = await featured.getFeaturedTopicsLists(req.uid, 0)

  res.render('admin/plugins/featured-topics-extended', {lists: lists.map(list => ({name: list}))})
}
