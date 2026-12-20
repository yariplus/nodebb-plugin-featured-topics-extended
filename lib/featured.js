// featured.js

const winston = require.main.require('winston')
const validator = require.main.require('validator')
const Slugify = require.main.require('./src/slugify')

const Topics = require.main.require('./src/topics')
const privileges = require.main.require('./src/privileges')
const User = require.main.require('./src/user')
const db = require.main.require('./src/database')

const helpers = require('./helpers')
const settings = require('./settings')
const styles = require('./styles')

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

  if (!parseInt(theirid, 10)) {
    lists.forEach(list => { list.access = getAccess(list) })
    const allowed = await Promise.all(lists.map(list => canAccess(uid, list.access)))
    lists = lists.filter((list, i) => allowed[i])
  }

  for (let i in lists) {
    lists[i].autoFeature = await db.getSortedSetRange(`fte:${theirid}:list:${lists[i].name}:autofeature`, 0, -1)
    lists[i].autoFeatureTags = await db.getSortedSetRange(`fte:${theirid}:list:${lists[i].name}:autofeaturetags`, 0, -1)
    lists[i].expireDays = getExpireDays(lists[i])
    lists[i].sort = getSort(lists[i])
    lists[i].display = styles.getDisplay(lists[i])
  }

  return lists
}

const getFeaturedTopicsList = async (uid, theirid, name) => {
  await createDefaultFeaturedList(theirid)

  let list = await db.getObject(`fte:${theirid}:list:${name}`)

  list.userTitle = validator.escape(list.name)
  list.isPrivate = isListPrivate(theirid, list)
  if (!parseInt(theirid, 10)) list.access = getAccess(list)
  list.autoFeature = await db.getSortedSetRange(`fte:${theirid}:list:${name}:autofeature`, 0, -1)
  list.autoFeatureTags = await db.getSortedSetRange(`fte:${theirid}:list:${name}:autofeaturetags`, 0, -1)
  list.expireDays = getExpireDays(list)
  list.sort = getSort(list)
  list.display = styles.getDisplay(list)

  return list
}
exports.getFeaturedTopicsList = getFeaturedTopicsList

// The lists made for every forum and user: the global News list and each
// user's Blog. Only these are protected, so a user's own list named News or
// a global list named Blog is like any other list.
const isDefaultList = (theirid, slug) => (parseInt(theirid, 10) || 0) ? slug === 'blog' : slug === 'news'
exports.isDefaultList = isDefaultList

// Privacy (#83). A user can make any of their lists but Blog private, so only
// they and admins can see it. Global lists aren't private: each has who can
// see it instead, below.
const isListPrivate = (theirid, list) => !!(parseInt(theirid, 10) && list && parseInt(list.private, 10) === 1 && !isDefaultList(theirid, list.slug))

const canSeePrivateLists = async (uid, theirid) => {
  uid = parseInt(uid, 10) || 0
  if (!uid) return false
  if (uid === parseInt(theirid, 10)) return true

  return await User.isAdministrator(uid)
}

// Who can see a global list: everyone, signed in users, or only admins and
// global moderators, who manage the global lists.
const ACCESS = ['all', 'registered', 'staff']
exports.ACCESS = ACCESS

const getAccess = (list) => ACCESS.includes(list && list.access) ? list.access : 'all'

const canAccess = async (uid, access) => {
  uid = parseInt(uid, 10) || 0
  if (access === 'registered') return uid > 0
  if (access === 'staff') return uid > 0 && await User.isAdminOrGlobalMod(uid)
  return true
}

// Whether uid can see theirid's lists at all, like core's canViewUsers
// middleware on profile pages: their own, or with the view:users privilege.
exports.canViewUser = async (uid, theirid) => {
  uid = parseInt(uid, 10) || 0
  if (uid && uid === parseInt(theirid, 10)) return true

  return await privileges.global.can('view:users', uid)
}

// Whether uid can see the list with this slug. False if there's no such list.
exports.canViewList = async (uid, theirid, slug) => {
  const list = await getListNameBySlug(theirid, slug)
  if (!list) return false

  const data = await db.getObject(`fte:${theirid}:list:${list}`)

  if (!parseInt(theirid, 10)) return await canAccess(uid, getAccess(data))

  return !isListPrivate(theirid, data) || await canSeePrivateLists(uid, theirid)
}

// Whether the ACP setting hides the News list from uid: guests, and spiders,
// when "Hide news from guests" is on. Widgets still show it.
exports.isNewsHiddenFrom = (uid, theirid, slug) => !(parseInt(uid, 10) > 0) && !(parseInt(theirid, 10) || 0) && slug === 'news' && !!settings.get('newsHideAnon')

// Whether uid can open the /featured pages of global lists: everyone, unless
// the ACP setting keeps them to admins and global moderators.
exports.canOpenGlobalPages = async (uid) => !settings.get('featuredStaffOnly') || await canAccess(uid, 'staff')

exports.setListAccess = async (slug, access) => {
  if (!ACCESS.includes(access)) throw new Error('[[error:invalid-data]]')

  const list = await getListNameBySlug(0, slug)
  if (!list) throw new Error(`List ${slug} does not exist.`)

  await db.setObjectField(`fte:0:list:${list}`, 'access', access)

  return access
}

exports.setListPrivate = async (theirid, slug, isPrivate) => {
  theirid = parseInt(theirid, 10) || 0

  if (!theirid || isDefaultList(theirid, slug)) throw new Error('[[fte:error.list-always-public]]')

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

// How a list orders its topics: newest or oldest first by creation time,
// most voted first, or manual, the order the owner set with moveTopic.
const SORTS = ['newest', 'oldest', 'votes', 'manual']
const getSort = list => SORTS.includes(list && list.sort) ? list.sort : 'newest'

// A list's tids in its order, leaving out expired topics unless asked for
// them. The set's scores are the manual order, so Newest and Oldest read the
// topics' creation times, as expiry does. Switching away from Manual and back
// keeps the manual order.
// Soft deleted topics stay in the list, so a restored topic comes back in its
// place, but are left out here, so counts and pages match what is shown.
// So are topics that no longer exist: purged before purges took them off.
const getListTids = async (theirid, list, {expired = false} = {}) => {
  const [settings, tids] = await Promise.all([
    db.getObject(`fte:${theirid}:list:${list}`),
    db.getSortedSetRevRange(`fte:${theirid}:list:${list}:tids`, 0, -1),
  ])
  const sort = getSort(settings)
  const days = expired ? 0 : getExpireDays(settings)

  const topics = await Topics.getTopicsFields(tids, ['tid', 'timestamp', 'upvotes', 'downvotes', 'deleted'])
  let entries = tids.map((tid, i) => {
    const topic = topics[i] || {}
    return {
      tid,
      // NodeBB gives a topic that doesn't exist with its fields empty. An
      // ActivityPub topic's tid is a UUID, so it is not parsed as a number.
      hidden: !topic.tid || !!parseInt(topic.deleted, 10),
      timestamp: parseInt(topic.timestamp, 10) || 0,
      votes: (parseInt(topic.upvotes, 10) || 0) - (parseInt(topic.downvotes, 10) || 0),
    }
  }).filter(entry => !entry.hidden)

  if (days) {
    const cutoff = Date.now() - days * DAY
    entries = entries.filter(entry => entry.timestamp >= cutoff)
  }

  if (sort === 'newest') entries.sort((a, b) => b.timestamp - a.timestamp)
  if (sort === 'oldest') entries.sort((a, b) => a.timestamp - b.timestamp)
  if (sort === 'votes') entries.sort((a, b) => b.votes - a.votes || b.timestamp - a.timestamp)

  return entries.map(entry => entry.tid)
}

// The number of topics in a list: the topics not expired, or all of them.
// Not for a viewer: what a viewer sees is counted by getFeaturedPage.
const countFeaturedTopics = async (theirid, list, options) => (await getListTids(theirid, list, options)).length
exports.countFeaturedTopics = countFeaturedTopics

// A list's tids from index start to stop, in the list's order, leaving out
// expired topics unless asked for them. A stop of -1 means to the end.
const getFeaturedTids = async (theirid, list, start, stop, options) => {
  const tids = await getListTids(theirid, list, options)

  return stop < 0 ? tids.slice(start) : tids.slice(start, stop + 1)
}
exports.getFeaturedTids = getFeaturedTids

// The count topics of a list with the latest posts, for its unread page,
// kept in the list's order. NodeBB decides unread by a topic's last post
// time, so a list sorted oldest first, by votes or by hand must not just take
// its first count topics: new posts further down would never be checked.
exports.getRecentlyActiveTids = async (theirid, list, count) => {
  const tids = await getListTids(theirid, list)
  if (tids.length <= count) return tids

  const topics = await Topics.getTopicsFields(tids, ['lastposttime', 'timestamp'])
  const active = tids
    .map((tid, i) => {
      const topic = topics[i] || {}
      return {tid, time: parseInt(topic.lastposttime, 10) || parseInt(topic.timestamp, 10) || 0}
    })
    .sort((a, b) => b.time - a.time)
    .slice(0, count)
  const keep = new Set(active.map(entry => String(entry.tid)))

  return tids.filter(tid => keep.has(String(tid)))
}

// A list's tids that uid can read, in the list's order. Counts and pages are
// taken from these, so a list featuring topics from a category uid can't see
// doesn't give them short pages, or a page count that gives the topics away.
const getReadableTids = async (uid, theirid, list, options) =>
  await privileges.topics.filterTids('topics:read', await getListTids(theirid, list, options), uid)

// A page of a list's topics for uid, and how many topics uid can see in the
// whole list, for the paginator. Both come from one read of the list.
const getFeaturedPage = async (uid, theirid, list, page, size, options) => {
  page = parseInt(page)
  page = page > 0 ? page : 1
  size = parseInt(size)
  size = size > 0 ? size : 10
  page--

  const tids = await getReadableTids(uid, theirid, list, options)

  // The list editor asks for the whole list.
  const all = options && options.all
  const start = all ? 0 : page * size
  const topics = await getTopicsWithMainPost(uid, all ? tids : tids.slice(start, start + size))

  // Mark the expired topics, for the list editor.
  if (options && options.expired) {
    const cutoff = await getExpireCutoff(theirid, list)
    if (cutoff) topics.forEach(topic => { topic.expired = topic.timestamp < cutoff })
  }

  return {topics, count: tids.length}
}
exports.getFeaturedPage = getFeaturedPage

const getFeaturedTopics = async (uid, theirid, list, page, size, options) => (await getFeaturedPage(uid, theirid, list, page, size, options)).topics
exports.getFeaturedTopics = getFeaturedTopics

// A list's description, shown on the lists page.
const DESCRIPTION_MAX = 300
exports.DESCRIPTION_MAX = DESCRIPTION_MAX

exports.setListDescription = async (theirid, slug, description) => {
  const list = await getListNameBySlug(theirid, slug)
  if (!list) throw new Error(`List ${slug} does not exist.`)

  description = String(description || '').replace(/\s+/g, ' ').trim().slice(0, DESCRIPTION_MAX)
  await db.setObjectField(`fte:${theirid}:list:${list}`, 'description', description)

  return description
}

// What the lists page shows of a list, for uid: how many of its topics they
// can read, those topics' replies and views, and the newest few. Expired
// and deleted topics don't count.
exports.getListSummary = async (uid, theirid, list, recent = 3) => {
  const tids = await getReadableTids(uid, theirid, list)
  const topics = (await Topics.getTopicsFields(tids, ['tid', 'title', 'slug', 'timestamp', 'postcount', 'viewcount', 'deleted']))
    .filter(topic => topic && topic.tid && !parseInt(topic.deleted, 10))

  const sum = field => topics.reduce((total, topic) => total + (parseInt(topic[field], 10) || 0), 0)

  return {
    topicCount: topics.length,
    replyCount: Math.max(0, sum('postcount') - topics.length),
    viewCount: sum('viewcount'),
    recent: [...topics]
      .sort((a, b) => (parseInt(b.timestamp, 10) || 0) - (parseInt(a.timestamp, 10) || 0))
      .slice(0, recent)
      .map(topic => ({title: topic.title, slug: topic.slug, timestampISO: new Date(parseInt(topic.timestamp, 10) || 0).toISOString()})),
  }
}

exports.setListSort = async (theirid, slug, sort) => {
  const list = await getListNameBySlug(theirid, slug)
  if (!list) throw new Error(`List ${slug} does not exist.`)

  sort = getSort({sort})
  await db.setObjectField(`fte:${theirid}:list:${list}`, 'sort', sort)

  return sort
}

// A list's display settings: style, topics per page, paginator, excerpt
// length, voting buttons and carousel. Returns them all, as now saved.
exports.setListDisplay = async (theirid, slug, display) => {
  const list = await getListNameBySlug(theirid, slug)
  if (!list) throw new Error(`List ${slug} does not exist.`)

  const key = `fte:${theirid}:list:${list}`
  const fields = styles.toFields(display || {})
  if (Object.keys(fields).length) await db.setObject(key, fields)

  return styles.getDisplay(await db.getObject(key))
}

// A list's custom template. Check it with styles.checkUserTemplate first.
// Drops the customTrusted field older versions saved.
exports.setCustomTemplate = async (theirid, slug, template) => {
  const list = await getListNameBySlug(theirid, slug)
  if (!list) throw new Error(`List ${slug} does not exist.`)

  const key = `fte:${theirid}:list:${list}`
  await db.setObject(key, {customTemplate: String(template || '')})
  await db.deleteObjectField(key, 'customTrusted')
}

// A list's display settings, by its name.
exports.getListDisplay = async (theirid, list) => styles.getDisplay(await db.getObject(`fte:${theirid}:list:${list}`))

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

// Unless told not to, the list remembers the topic was taken off it, so
// auto-feature won't put it back when its tags are edited. The topic keeps
// the lists that remember it in tid:<tid>:unfeatured, so a purge can find
// them without reading every list.
exports.unfeatureTopic = async (theirid, tid, slug, {remember = true} = {}) => {
  slug = Slugify(slug)

  const list = await getListNameBySlug(theirid, slug)

  const topicskey = `fte:${theirid}:list:${list}:tids`

  winston.info(`Unfeaturing ${tid} on ${topicskey}`)

  await Promise.all([
    db.sortedSetRemove(`tid:${tid}:featured`, `${theirid}:${list}`),
    db.sortedSetRemove(topicskey, tid),
    remember && list ? db.sortedSetAdd(`fte:${theirid}:list:${list}:unfeatured`, Date.now(), tid) : null,
    remember && list ? db.sortedSetAdd(`tid:${tid}:unfeatured`, 0, `${theirid}:${list}`) : null,
  ])
}

// Takes a topic off every list it is featured on, and out of every list's
// record of topics taken off it, for a purged topic. Records made before
// tid:<tid>:unfeatured was kept aren't found, and stay.
exports.unfeatureTopicEverywhere = async (tid) => {
  // Members are `<theirid>:<list name>`, and a list name may contain colons.
  const removeFrom = async (key, suffix) => {
    const data = await db.getSortedSetRange(key, 0, -1)

    await Promise.all(data.map(async datum => {
      const split = datum.indexOf(':')
      if (split === -1) return

      await db.sortedSetRemove(`fte:${datum.slice(0, split)}:list:${datum.slice(split + 1)}:${suffix}`, tid)
    }))

    await db.delete(key)
  }

  await removeFrom(`tid:${tid}:featured`, 'tids')
  await removeFrom(`tid:${tid}:unfeatured`, 'unfeatured')
}

// Moves a topic within a Manual list and returns its new position, 0 being
// the top. Where to is one of: {offset} places down (negative is up), {after} or
// {before} another tid, or {index}. These are relative so a move made from a
// page that's out of date still does what the user saw. An offset counts
// every topic in the list, including ones the editor doesn't show, so the
// editor uses {after} and {before} its visible neighbours. The list's scores
// are handed out again in the new order, so only the topics from the old to
// the new position change, and a topic featured later still goes in by its
// creation time.
exports.moveTopic = async (theirid, slug, tid, where = {}) => {
  const list = await getListNameBySlug(theirid, Slugify(slug))
  if (!list) throw new Error(`List ${slug} does not exist.`)

  if (getSort(await db.getObject(`fte:${theirid}:list:${list}`)) !== 'manual') throw new Error('[[fte:error.list-not-manual]]')

  const key = `fte:${theirid}:list:${list}:tids`
  const entries = await db.getSortedSetRevRangeWithScores(key, 0, -1)
  const tids = entries.map(entry => String(entry.value))
  const scores = entries.map(entry => entry.score)

  const from = tids.indexOf(String(tid))
  if (from === -1) throw new Error('[[error:no-topic]]')

  tids.splice(from, 1)

  let to
  if (where.offset !== undefined) {
    to = from + (parseInt(where.offset, 10) || 0)
  } else if (where.after !== undefined || where.before !== undefined) {
    const other = tids.indexOf(String(where.after ?? where.before))
    if (other === -1) throw new Error('[[error:no-topic]]')
    to = where.after !== undefined ? other + 1 : other
  } else {
    to = parseInt(where.index, 10) || 0
  }
  to = Math.max(0, Math.min(tids.length, to))

  tids.splice(to, 0, String(tid))

  // The scores are handed out again in the new order. Topics featured at the
  // same moment can share a score, which would make a move between them do
  // nothing, so a score that isn't below the one above it is lowered.
  for (let i = 1; i < scores.length; i++) {
    if (scores[i] >= scores[i - 1]) scores[i] = scores[i - 1] - 1
  }

  // Only the topics whose place or score changed are written.
  const changed = [...tids.keys()].filter(i => tids[i] !== String(entries[i].value) || scores[i] !== entries[i].score)
  if (changed.length) await db.sortedSetAdd(key, changed.map(i => scores[i]), changed.map(i => tids[i]))

  return to
}

const getListNameBySlug = async (theirid, slug) => {
  const key = `fte:${theirid}:lists:slugs`

  return await db.getObjectField(key, slug)
}
exports.getListNameBySlug = getListNameBySlug

// With auto, as when a topic is auto-featured, a topic that is already on the
// list or was taken off it is left alone. Core doesn't say which tags a tag
// edit added, so this keeps an edit from moving the topic or bringing it back.
exports.featureTopic = async (theirid, tid, slug, {auto = false} = {}) => {
  slug = Slugify(slug)

  const list = await getListNameBySlug(theirid, slug)

  const listkey = `fte:${theirid}:lists`
  const topicskey = `fte:${theirid}:list:${list}:tids`
  const unfeaturedkey = `fte:${theirid}:list:${list}:unfeatured`

  if (auto && (await db.isSortedSetMember(topicskey, tid) || await db.isSortedSetMember(unfeaturedkey, tid))) return

  winston.info(`Featuring ${tid} on ${topicskey} in ${listkey}`)

  let exists = await db.isSortedSetMember(listkey, list)

  // Auto-featuring runs in topic hooks, where a stale list must not stop the
  // topic from posting, so it only logs. Anyone featuring by hand is told.
  if (!exists) {
    if (!auto) throw new Error(`List ${slug} does not exist.`)
    winston.error(`List ${list} does not exist.`)
    return
  }

  // The score is the manual order. A topic goes in by its creation time,
  // except in a Manual list, where it goes at the top. A topic without one
  // doesn't exist, so nothing is written for it.
  let score = parseInt(await Topics.getTopicField(tid, 'timestamp'), 10)
  if (!(score > 0)) {
    winston.warn(`Topic ${tid} does not exist, not featuring it.`)
    return
  }
  if (getSort(await db.getObject(`fte:${theirid}:list:${list}`)) === 'manual') {
    const [top] = await db.getSortedSetRevRangeWithScores(topicskey, 0, 0)
    if (top && top.score >= score) score = top.score + 1
  }

  await db.sortedSetAdd(`tid:${tid}:featured`, 0, `${theirid}:${list}`)
  await db.sortedSetAdd(topicskey, score, tid)
  await db.sortedSetRemove(unfeaturedkey, tid)
  await db.sortedSetRemove(`tid:${tid}:unfeatured`, `${theirid}:${list}`)

  return
}

exports.getFeaturedTopicsListBySlug = async (uid, theirid, slug) => {
  const list = await getListNameBySlug(theirid, slug)

  return await getFeaturedTopicsList(uid, theirid, list)
}

// The first count topics of a list for a widget's sort: reverse (Default,
// the list's own order), newest, chronological (oldest first) or votes (most
// voted first, newest first among equals). These read the topics' own
// creation times and votes, so they don't depend on the scores.
exports.getWidgetTopics = async (uid, theirid, slug, count, sort) => {
  const list = await getListNameBySlug(theirid, Slugify(slug))
  if (!list) return []

  count = parseInt(count, 10) > 0 ? parseInt(count, 10) : 10

  if (!['newest', 'chronological', 'votes'].includes(sort)) return await getFeaturedTopics(uid, theirid, list, 1, count)

  const tids = await getReadableTids(uid, theirid, list)
  const fields = await Topics.getTopicsFields(tids, ['timestamp', 'upvotes', 'downvotes'])

  const entries = tids.map((tid, i) => {
    const topic = fields[i] || {}
    const timestamp = parseInt(topic.timestamp, 10) || 0
    const votes = (parseInt(topic.upvotes, 10) || 0) - (parseInt(topic.downvotes, 10) || 0)
    return {tid, timestamp, votes}
  })

  if (sort === 'newest') entries.sort((a, b) => b.timestamp - a.timestamp)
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

  // Only the forum and real users get a default list, so a made up id can't
  // fill the database. Whether the user exists is only read when the list is
  // missing, so page views don't pay for it.
  if (theirid < 0) return

  const key = `fte:${theirid}:lists`
  const list = theirid ? 'Blog' : 'News'

  let score = await db.sortedSetScore(key, list)

  // Only for the forum or a user that exists. Older versions let another list
  // take the default's slug; leave that list alone rather than fail every page
  // that makes sure the default exists.
  if (!score && (!theirid || await User.exists(theirid)) && !await getListNameBySlug(theirid, Slugify(list))) await createList(theirid, list, {isDefault: true})

  return
}
exports.createDefaultFeaturedList = createDefaultFeaturedList

// The longest list name, and the most lists a user can have. Every list is
// read, with its settings and topics, each time the user's lists page or
// editor opens, and its name is part of several database keys, so neither can
// grow without end. The global lists are only made by admins and global
// moderators, so they have no limit on their number.
const LIST_NAME_MAX = 100
exports.LIST_NAME_MAX = LIST_NAME_MAX
const USER_LISTS_MAX = 50
exports.USER_LISTS_MAX = USER_LISTS_MAX

// Checks a new list's name and returns it trimmed, with its slug. Throws
// before anything is written.
const validateListName = async (theirid, list) => {
  if (typeof list !== 'string' || !list.trim()) throw new Error('[[fte:error.list-name-empty]]')

  list = list.trim()

  if (list.length > LIST_NAME_MAX) throw new Error(`[[fte:error.list-name-too-long, ${LIST_NAME_MAX}]]`)

  // The name is part of the list's keys, like fte:1:list:<name>:tids, and of
  // members like <theirid>:<name>. A colon could reach another list's keys.
  if (list.includes(':')) throw new Error('[[fte:error.list-name-colon]]')

  const slug = Slugify(list)

  // The slug is the list's address, so it can't be empty or another list's.
  if (!slug) throw new Error('[[fte:error.list-name-no-slug]]')
  if (await getListNameBySlug(theirid, slug)) throw new Error('[[fte:error.list-name-taken]]')
  if (await db.isSortedSetMember(`fte:${theirid}:lists`, list)) throw new Error('[[fte:error.list-name-taken]]')

  return {list, slug}
}

// The default list is made whatever the limit, so a user's pages always have
// their Blog.
const createList = async (theirid, name, {isDefault = false} = {}) => {
  theirid = parseInt(theirid, 10) || 0

  const {list, slug} = await validateListName(theirid, name)

  if (theirid && !isDefault && await db.sortedSetCard(`fte:${theirid}:lists`) >= USER_LISTS_MAX) throw new Error(`[[fte:error.too-many-lists, ${USER_LISTS_MAX}]]`)

  const created = Date.now()

  // Lists deleted before 0.13 left their topics and auto-features behind,
  // which a new list of the same name would pick up.
  if (!await db.isSortedSetMember(`fte:${theirid}:lists`, list)) await clearListKeys(theirid, list)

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

  // An error, not a silent return, so the editor doesn't report it deleted.
  if (isDefaultList(theirid, slug)) throw new Error('[[fte:error.list-cannot-delete]]')

  const list = await getListNameBySlug(theirid, slug)

  if (!list) return

  await removeList(theirid, list, slug)
}
exports.deleteList = deleteList

// Remove a list's topics, auto-feature settings and keys. deleteList keeps
// the default lists, deleteUserLists removes them too.
const removeList = async (theirid, list, slug) => {
  const topicskey = `fte:${theirid}:list:${list}:tids`
  const tids = await db.getSortedSetRange(topicskey, 0, -1)

  await Promise.all(tids.map(tid => db.sortedSetRemove(`tid:${tid}:featured`, `${theirid}:${list}`)))
  await removeAutoFeature(theirid, list)
  await removeAutoFeatureTags(theirid, list)
  await removeUnfeatured(theirid, list)

  await Promise.all([
    db.delete(topicskey),
    db.sortedSetRemove(`fte:${theirid}:lists`, list),
    db.sortedSetRemove(`fte:${theirid}:lists:bytopics`, list),
    db.sortedSetRemove(`fte:${theirid}:lists:byslug`, `${slug}:${list}`),
    db.deleteObjectField(`fte:${theirid}:lists:slugs`, slug),
    db.delete(`fte:${theirid}:list:${list}`)
  ])
}

// Remove all of a deleted user's lists, Blog included. Otherwise their
// auto-feature settings stay, and keep featuring new topics into lists
// nobody can see.
exports.deleteUserLists = async (uid) => {
  uid = parseInt(uid, 10) || 0

  // Never the global lists.
  if (!uid) return

  // Read the lists from both the slugs hash and the lists set, in case they
  // disagree.
  const slugs = await db.getObject(`fte:${uid}:lists:slugs`) || {}
  const lists = new Map(Object.entries(slugs).map(([slug, list]) => [list, slug]))
  for (const list of await db.getSortedSetRange(`fte:${uid}:lists`, 0, -1)) {
    if (!lists.has(list)) lists.set(list, Slugify(list))
  }

  for (const [list, slug] of lists) {
    await removeList(uid, list, slug)
  }

  await Promise.all([
    db.delete(`fte:${uid}:lists`),
    db.delete(`fte:${uid}:lists:bytopics`),
    db.delete(`fte:${uid}:lists:byslug`),
    db.delete(`fte:${uid}:lists:slugs`),
  ])
}

// Removes a list's topics, auto-features, auto-feature tags and record of
// topics taken off it, and the topics' marks for it. Leaves the list itself.
async function clearListKeys (theirid, list) {
  const tidsKey = `fte:${theirid}:list:${list}:tids`
  // List names can hold colons: a list named `<list>:tids` keeps its settings
  // in this key, so it is not this list's to remove.
  if (!await db.isSortedSetMember(`fte:${theirid}:lists`, `${list}:tids`)) {
    const tids = await db.getSortedSetRange(tidsKey, 0, -1)
    await Promise.all(tids.map(tid => db.sortedSetRemove(`tid:${tid}:featured`, `${theirid}:${list}`)))
    await db.delete(tidsKey)
  }
  if (!await db.isSortedSetMember(`fte:${theirid}:lists`, `${list}:autofeature`)) await removeAutoFeature(theirid, list)
  if (!await db.isSortedSetMember(`fte:${theirid}:lists`, `${list}:autofeaturetags`)) await removeAutoFeatureTags(theirid, list)
  if (!await db.isSortedSetMember(`fte:${theirid}:lists`, `${list}:unfeatured`)) await removeUnfeatured(theirid, list)
}
exports.clearListKeys = clearListKeys

// Removes a list's record of topics taken off it, and the topics' marks for it.
async function removeUnfeatured (theirid, list) {
  const key = `fte:${theirid}:list:${list}:unfeatured`
  const tids = await db.getSortedSetRange(key, 0, -1)

  await Promise.all(tids.map(tid => db.sortedSetRemove(`tid:${tid}:unfeatured`, `${theirid}:${list}`)))
  await db.delete(key)
}

async function removeAutoFeature (theirid, list) {
  const cids = await db.getSortedSetRange(`fte:${theirid}:list:${list}:autofeature`, 0, -1)

  // Members are stored as `<theirid>:<list>`, as createAutoFeature adds them.
  await Promise.all(cids.map(cid => db.sortedSetRemove(`fte:autofeature:${cid}`, `${theirid}:${list}`)))
  await db.delete(`fte:${theirid}:list:${list}:autofeature`)
}

// Stops every list auto-featuring a purged category.
exports.removeCategoryAutoFeature = async (cid) => {
  const key = `fte:autofeature:${cid}`
  const lists = await db.getSortedSetRange(key, 0, -1)

  // Members are `<theirid>:<list name>`, and a list name may contain colons.
  await Promise.all(lists.map(async datum => {
    const split = datum.indexOf(':')
    if (split === -1) return

    await db.sortedSetRemove(`fte:${datum.slice(0, split)}:list:${datum.slice(split + 1)}:autofeature`, cid)
  }))

  await db.delete(key)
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

exports.getAutoFeature = async (theirid, slug) => {
  const list = await getListNameBySlug(theirid, slug)

  return await db.getSortedSetRange(`fte:${theirid}:list:${list}:autofeature`, 0, -1)
}

exports.setAutoFeature = async (theirid, slug, autoFeature) => {
  const list = await getListNameBySlug(theirid, slug)
  if (!list) throw new Error(`List ${slug} does not exist.`)

  await removeAutoFeature(theirid, list)
  await createAutoFeature(theirid, list, autoFeature)

  return
}

exports.setAutoFeatureTags = async (theirid, slug, tags) => {
  const list = await getListNameBySlug(theirid, slug)
  if (!list) throw new Error(`List ${slug} does not exist.`)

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
