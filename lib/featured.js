// featured.js

const winston = require.main.require('winston')
const validator = require.main.require('validator')
const Slugify = require.main.require('./src/slugify')

const Topics = require.main.require('./src/topics')
const User = require.main.require('./src/user')
const db = require.main.require('./src/database')

const helpers = require('./helpers')

// The lists of a user, or the global lists, that uid can see.
exports.getFeaturedTopicsLists = async (uid, theirid) => {
  await createDefaultFeaturedList(theirid)

  const names = await db.getSortedSetRangeByScore(`fte:${theirid}:lists`, 0, 10000, 0, '+inf')

  const listKeys = names.map(names => `fte:${theirid}:list:${names}`)

  let lists = await db.getObjects(listKeys)

  lists = lists.map(list => {
    list.userTitle = validator.escape(list.name)
    list.isPrivate = isListPrivate(theirid, list)
    return list
  })

  if (lists.some(list => list.isPrivate) && !await canSeePrivateLists(uid, theirid)) {
    lists = lists.filter(list => !list.isPrivate)
  }

  for (let i in lists) {
    lists[i].autoFeature = await db.getSortedSetRange(`fte:${theirid}:list:${lists[i].name}:autofeature`, 0, -1)
    lists[i].autoFeatureTags = await db.getSortedSetRange(`fte:${theirid}:list:${lists[i].name}:autofeaturetags`, 0, -1)
    lists[i].expireDays = getExpireDays(lists[i])
  }

  return lists
}

const getFeaturedTopicsList = async (uid, theirid, name) => {
  await createDefaultFeaturedList(theirid)

  let list = await db.getObject(`fte:${theirid}:list:${name}`)

  list.userTitle = validator.escape(list.name)
  list.isPrivate = isListPrivate(theirid, list)
  list.autoFeature = await db.getSortedSetRange(`fte:${theirid}:list:${name}:autofeature`, 0, -1)
  list.autoFeatureTags = await db.getSortedSetRange(`fte:${theirid}:list:${name}:autofeaturetags`, 0, -1)
  list.expireDays = getExpireDays(list)

  return list
}
exports.getFeaturedTopicsList = getFeaturedTopicsList

// Privacy (#83). A user can make any of their lists but Blog private, so only
// they and admins can see it. Global lists, like News, are always public:
// the news page and widgets show them.
const PUBLIC_SLUGS = ['blog', 'news']

const isListPrivate = (theirid, list) => !!(parseInt(theirid, 10) && list && parseInt(list.private, 10) === 1 && !PUBLIC_SLUGS.includes(list.slug))

const canSeePrivateLists = async (uid, theirid) => {
  uid = parseInt(uid, 10) || 0
  if (!uid) return false
  if (uid === parseInt(theirid, 10)) return true

  return await User.isAdministrator(uid)
}

// Whether uid can see the list with this slug. False if there's no such list.
exports.canViewList = async (uid, theirid, slug) => {
  const list = await getListNameBySlug(theirid, slug)
  if (!list) return false

  const data = await db.getObject(`fte:${theirid}:list:${list}`)

  return !isListPrivate(theirid, data) || await canSeePrivateLists(uid, theirid)
}

exports.setListPrivate = async (theirid, slug, isPrivate) => {
  theirid = parseInt(theirid, 10) || 0

  if (!theirid || PUBLIC_SLUGS.includes(slug)) throw new Error('[[fte:error.list-always-public]]')

  const list = await getListNameBySlug(theirid, slug)
  if (!list) throw new Error(`List ${slug} does not exist.`)

  await db.setObjectField(`fte:${theirid}:list:${list}`, 'private', isPrivate ? 1 : 0)

  return !!isPrivate
}

const DAY = 24 * 60 * 60 * 1000

const getExpireDays = list => Math.max(0, parseInt(list && list.expireDays, 10) || 0)

// A list can hide topics older than a number of days. Expired topics stay in
// the list, so they come back if the setting is raised or cleared.
const getExpireCutoff = async (theirid, list) => {
  const days = getExpireDays({expireDays: await db.getObjectField(`fte:${theirid}:list:${list}`, 'expireDays')})

  return days ? Date.now() - days * DAY : 0
}

// The number of topics a list shows: the topics not expired, or all of them.
const countFeaturedTopics = async (theirid, list, {expired = false} = {}) => {
  const cutoff = expired ? 0 : await getExpireCutoff(theirid, list)

  return await db.sortedSetCount(`fte:${theirid}:list:${list}:tids`, cutoff || '-inf', '+inf')
}
exports.countFeaturedTopics = countFeaturedTopics

// The newest tids of a list from index start to stop, leaving out expired
// topics unless asked for them. Topics are scored by their creation time, so
// the topics not expired are the first ones; an index range is used, not
// ByScore, because NodeBB's Redis adapter returns start + count items for a
// ByScore range with an offset, which overfilled later pages.
const getFeaturedTids = async (theirid, list, start, stop, {expired = false} = {}) => {
  const key = `fte:${theirid}:list:${list}:tids`

  if (!expired && await getExpireCutoff(theirid, list)) {
    const count = await countFeaturedTopics(theirid, list)
    stop = Math.min(stop, count - 1)
  }

  // A stop of -1 would mean the whole set.
  if (stop < start) return []

  return await db.getSortedSetRevRange(key, start, stop)
}
exports.getFeaturedTids = getFeaturedTids

const getFeaturedTopics = async (uid, theirid, list, page, size, options) => {
  page = parseInt(page)
  page = page > 0 ? page : 1
  size = parseInt(size)
  size = size > 0 ? size : 10
  page--

  const start = page * size
  const tids = await getFeaturedTids(theirid, list, start, start + size - 1, options)
  const topics = await getTopicsWithMainPost(uid, tids)

  // Mark the expired topics, for the list editor.
  if (options && options.expired) {
    const cutoff = await getExpireCutoff(theirid, list)
    if (cutoff) topics.forEach(topic => { topic.expired = topic.timestamp < cutoff })
  }

  return topics
}
exports.getFeaturedTopics = getFeaturedTopics

exports.setExpireDays = async (theirid, slug, days) => {
  const list = await getListNameBySlug(theirid, slug)
  if (!list) throw new Error(`List ${slug} does not exist.`)

  days = getExpireDays({expireDays: days})
  await db.setObjectField(`fte:${theirid}:list:${list}`, 'expireDays', days)

  return days
}

// Filter an array of topics and add the main post.
const getTopicsWithMainPost = async (uid, tids) => {
  let topics = await Topics.getTopics(tids, uid, tids)

  topics = topics.filter(topic => !topic.deleted)

  for (let i in topics) {
    let post = await Topics.getMainPost(topics[i].tid, uid)

    topics[i].post = post
    topics[i].date = helpers.getDate(topics[i].timestamp)
    topics[i].replies = topics[i].postcount - 1
  }

  return topics
}
exports.getTopicsWithMainPost = getTopicsWithMainPost

exports.unfeatureTopic = async (theirid, tid, slug) => {
  slug = Slugify(slug)

  const list = await getListNameBySlug(theirid, slug)

  const topicskey = `fte:${theirid}:list:${list}:tids`

  winston.info(`Unfeaturing ${tid} on ${topicskey}`)

  await Promise.all([
    db.sortedSetRemove(`tid:${tid}:featured`, `${theirid}:${list}`),
    db.sortedSetRemove(topicskey, tid)
  ])
}

const getListNameBySlug = async (theirid, slug) => {
  const key = `fte:${theirid}:lists:slugs`

  return await db.getObjectField(key, slug)
}
exports.getListNameBySlug = getListNameBySlug

exports.featureTopic = async (theirid, tid, slug) => {
  slug = Slugify(slug)

  const list = await getListNameBySlug(theirid, slug)

  const listkey = `fte:${theirid}:lists`
  const topicskey = `fte:${theirid}:list:${list}:tids`

  winston.info(`Featuring ${tid} on ${topicskey} in ${listkey}`)

  let exists = await db.isSortedSetMember(listkey, list)

  if (!exists) {
    winston.error(`List ${list} does not exist.`)
    return // throw new Error(`List ${list} does not exist.`)
  }

  let timestamp = await Topics.getTopicField(tid, 'timestamp')

  await db.sortedSetAdd(`tid:${tid}:featured`, 0, `${theirid}:${list}`)
  await db.sortedSetAdd(topicskey, timestamp, tid)

  return
}

exports.getFeaturedTopicsListBySlug = async (uid, theirid, slug) => {
  const list = await getListNameBySlug(theirid, slug)

  return await getFeaturedTopicsList(uid, theirid, list)
}

// The first count topics of a list for a widget's sort: reverse (the list's
// usual order, newest first), chronological (oldest first) or votes (most
// voted first, newest first among equals). Chronological and votes read the
// topics' own creation times and votes, so they don't depend on the scores.
exports.getWidgetTopics = async (uid, theirid, slug, count, sort) => {
  const list = await getListNameBySlug(theirid, Slugify(slug))
  if (!list) return []

  count = parseInt(count, 10) > 0 ? parseInt(count, 10) : 10

  if (sort !== 'chronological' && sort !== 'votes') return await getFeaturedTopics(uid, theirid, list, 1, count)

  const all = await countFeaturedTopics(theirid, list)
  const tids = await getFeaturedTids(theirid, list, 0, all - 1)
  const fields = await Topics.getTopicsFields(tids, ['timestamp', 'upvotes', 'downvotes'])

  const entries = tids.map((tid, i) => {
    const topic = fields[i] || {}
    const timestamp = parseInt(topic.timestamp, 10) || 0
    const votes = (parseInt(topic.upvotes, 10) || 0) - (parseInt(topic.downvotes, 10) || 0)
    return {tid, timestamp, votes}
  })

  if (sort === 'chronological') entries.sort((a, b) => a.timestamp - b.timestamp)
  if (sort === 'votes') entries.sort((a, b) => b.votes - a.votes || b.timestamp - a.timestamp)

  return await getTopicsWithMainPost(uid, entries.slice(0, count).map(entry => entry.tid))
}

exports.getFeaturedTopicsBySlug = async (uid, theirid, slug, page, size, options) => {
  const list = await getListNameBySlug(theirid, slug)

  return await getFeaturedTopics(uid, theirid, list, page, size, options)
}

// Create a blank default list.
async function createDefaultFeaturedList (theirid) {
  theirid = parseInt(theirid, 10) || 0

  const key = `fte:${theirid}:lists`
  const list = theirid ? 'Blog' : 'News'

  let score = await db.sortedSetScore(key, list)

  if (!score) await createList(theirid, list)

  return
}
exports.createDefaultFeaturedList = createDefaultFeaturedList

const createList = async (theirid, list) => {
  theirid = parseInt(theirid, 10) || 0

  const slug = Slugify(list)
  const created = Date.now()

  // TODO: Actually handle this.
  await isListValid(theirid, slug)

  await db.sortedSetAdd(`fte:${theirid}:lists`, created, list)
  await db.sortedSetAdd(`fte:${theirid}:lists:bytopics`, 0, list)
  await db.sortedSetAdd(`fte:${theirid}:lists:byslug`, 0, `${slug}:${list}`)
  await db.setObjectField(`fte:${theirid}:lists:slugs`, slug, list)
  await db.setObject(`fte:${theirid}:list:${list}`, {
    name: list,
    topics: 0,
    slug,
    created
  })

  return {name: list, slug}
}
exports.createList = createList

const deleteList = async (theirid, slug) => {
  theirid = parseInt(theirid, 10) || 0 // TODO: ?????

  if (slug === 'blog' || slug === 'news') return

  const list = await getListNameBySlug(theirid, slug)

  if (!list) return

  const topicskey = `fte:${theirid}:list:${list}:tids`
  const tids = await db.getSortedSetRange(topicskey, 0, -1)

  await Promise.all(tids.map(tid => db.sortedSetRemove(`tid:${tid}:featured`, `${theirid}:${list}`)))
  await removeAutoFeature(theirid, list)
  await removeAutoFeatureTags(theirid, list)

  await Promise.all([
    db.delete(topicskey),
    db.sortedSetRemove(`fte:${theirid}:lists`, list),
    db.sortedSetRemove(`fte:${theirid}:lists:bytopics`, list),
    db.sortedSetRemove(`fte:${theirid}:lists:byslug`, `${slug}:${list}`),
    db.deleteObjectField(`fte:${theirid}:lists:slugs`, slug),
    db.delete(`fte:${theirid}:list:${list}`)
  ])
}
exports.deleteList = deleteList

async function removeAutoFeature (theirid, list) {
  const cids = await db.getSortedSetRange(`fte:${theirid}:list:${list}:autofeature`, 0, -1)

  // Members are stored as `<theirid>:<list>`, as createAutoFeature adds them.
  await Promise.all(cids.map(cid => db.sortedSetRemove(`fte:autofeature:${cid}`, `${theirid}:${list}`)))
  await db.delete(`fte:${theirid}:list:${list}:autofeature`)
}

async function createAutoFeature (theirid, list, cids) {
  await Promise.all(cids.map(cid => db.sortedSetAdd(`fte:autofeature:${cid}`, 0, `${theirid}:${list}`)))
  await Promise.all(cids.map(cid => db.sortedSetAdd(`fte:${theirid}:list:${list}:autofeature`, 0, cid)))
}

async function removeAutoFeatureTags (theirid, list) {
  const tags = await db.getSortedSetRange(`fte:${theirid}:list:${list}:autofeaturetags`, 0, -1)

  await Promise.all(tags.map(tag => db.sortedSetRemove(`fte:autofeature:tag:${tag}`, `${theirid}:${list}`)))
  await db.delete(`fte:${theirid}:list:${list}:autofeaturetags`)
}

async function createAutoFeatureTags (theirid, list, tags) {
  await Promise.all(tags.map(tag => db.sortedSetAdd(`fte:autofeature:tag:${tag}`, 0, `${theirid}:${list}`)))
  await Promise.all(tags.map(tag => db.sortedSetAdd(`fte:${theirid}:list:${list}:autofeaturetags`, 0, tag)))
}

async function isListValid (theirid, slug) {
  return await getListNameBySlug(theirid, slug) ? false : true
}

exports.getAutoFeature = async (theirid, slug) => {
  const list = await getListNameBySlug(theirid, slug)

  return await db.getSortedSetRange(`fte:${theirid}:list:${list}:autofeature`, 0, -1)
}

exports.setAutoFeature = async (theirid, slug, autoFeature) => {
  const list = await getListNameBySlug(theirid, slug)

  await removeAutoFeature(theirid, list)
  await createAutoFeature(theirid, list, autoFeature)

  return
}

exports.setAutoFeatureTags = async (theirid, slug, tags) => {
  const list = await getListNameBySlug(theirid, slug)

  await removeAutoFeatureTags(theirid, list)
  await createAutoFeatureTags(theirid, list, tags)
}

// The lists, as `<theirid>:<list>`, that auto-feature topics in a category
// or with any of the given tags.
exports.getAutoFeatureLists = async (cid, tags) => {
  const keys = tags.map(tag => `fte:autofeature:tag:${tag}`)
  if (cid) keys.push(`fte:autofeature:${cid}`)
  const members = await Promise.all(keys.map(key => db.getSortedSetRange(key, 0, -1)))

  return [...new Set(members.flat())]
}
