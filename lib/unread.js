// unread.js
// Unread pages for featured lists, showing the unread topics in one list.

const featured = require('./featured')
const i18n = require('./i18n')

const validator = require.main.require('validator')

const meta = require.main.require('./src/meta')
const User = require.main.require('./src/user')
const Topics = require.main.require('./src/topics')
const privileges = require.main.require('./src/privileges')
const pagination = require.main.require('./src/pagination')
const controllerHelpers = require.main.require('./src/controllers/helpers')
const controllers404 = require.main.require('./src/controllers/404')

const GLOBALUID = 0

// How many of a list's most recently active topics to check for unread ones.
const MAX_TOPICS = 1000

// Leaves out topics uid ignores, and topics in categories uid ignores, like
// NodeBB's own unread page.
const withoutIgnored = async (uid, tids) => {
  tids = await Topics.filterNotIgnoredTids(tids, uid)
  const ignoredCids = (await User.getIgnoredCategories(uid)).map(String)
  if (!ignoredCids.length || !tids.length) return tids

  const topics = await Topics.getTopicsFields(tids, ['cid'])
  return tids.filter((tid, i) => !ignoredCids.includes(String(topics[i].cid)))
}

// GET /featured/:listslug/unread and /user/:userslug/featured/:listslug/unread
// Sends its own 404, since falling through would hit the list page routes.
exports.renderUnreadPage = async (req, res) => {
  const {uid} = req
  const {userslug, listslug} = req.params

  // Only signed in users have anything unread. Spiders have a uid of -1, so
  // check for a positive uid. Otherwise crawlers would get every list's
  // unread page, News included when it's hidden from guests.
  if (!(uid > 0)) return controllerHelpers.notAllowed(req, res)

  let theirid = GLOBALUID
  let username

  if (userslug) {
    theirid = await User.getUidByUserslug(userslug)
    if (!theirid) return controllers404.handle404(req, res)

    username = await User.getUserField(theirid, 'username')
    // Blog is only created when it's first needed.
    await featured.createDefaultFeaturedList(theirid)
  }

  if (!userslug && !await featured.canOpenGlobalPages(uid)) return controllerHelpers.notAllowed(req, res)

  const listName = await featured.getListNameBySlug(theirid, listslug)
  if (!listName || !await featured.canViewList(uid, theirid, listslug)) return controllers404.handle404(req, res)

  const allTids = await featured.getRecentlyActiveTids(theirid, listName, MAX_TOPICS)
  const isRead = await Topics.hasReadTopics(allTids, uid)

  let tids = allTids.filter((tid, index) => !isRead[index])
  tids = await privileges.topics.filterTids('topics:read', tids, uid)
  tids = await withoutIgnored(uid, await featured.withoutBlocked(uid, tids))

  const {topicsPerPage} = await User.getSettings(uid)
  const pageCount = Math.max(1, Math.ceil(tids.length / topicsPerPage))
  const page = Math.min(Math.max(1, parseInt(req.query.page, 10) || 1), pageCount)
  const start = (page - 1) * topicsPerPage

  const topics = await Topics.getTopicsByTids(tids.slice(start, start + topicsPerPage), {uid})
  topics.forEach((topic, index) => {
    topic.index = start + index
  })
  await featured.hideDeletedTeasers(topics)
  await i18n.translateNames(topics, await i18n.getLanguage(uid, req))

  // The title is also passed to the tx helper, which would translate a name
  // that looks like a [[key, arguments]] translation (lists made before
  // names couldn't contain colons might), so escape that too. It's done with
  // numbers, since the browser tab's title would show translator.escape's.
  const listTitle = validator.escape(String(listName)).replace(/\[/g, '&#91;').replace(/\]/g, '&#93;')
  const unreadTitle = await i18n.translateFor(uid, req, '[[unread:title]]')

  const crumbs = userslug ? [
    {text: username, url: `/user/${userslug}`},
    {text: '[[fte:featuredtopics]]', url: `/user/${userslug}/featured`},
  ] : [
    {text: '[[fte:featuredtopics]]', url: '/featured'},
  ]
  crumbs.push({text: `${listTitle}: ${unreadTitle}`})

  res.render('fte-unread', {
    title: `${listTitle}: ${unreadTitle}`,
    listTitle,
    topics,
    topicCount: tids.length,
    'reputation:disabled': meta.config['reputation:disabled'],
    breadcrumbs: controllerHelpers.buildBreadcrumbs(crumbs),
    pagination: pagination.create(page, pageCount, req.query),
  })
}
