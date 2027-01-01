// featured.js

const winston = require.main.require('winston')
const validator = require.main.require('validator')
const Slugify = require.main.require('./src/slugify')

const Topics = require.main.require('./src/topics')
const Posts = require.main.require('./src/posts')
const Categories = require.main.require('./src/categories')
const privileges = require.main.require('./src/privileges')
const User = require.main.require('./src/user')
const db = require.main.require('./src/database')
const meta = require.main.require('./src/meta')
const utils = require.main.require('./src/utils')

const helpers = require('./helpers')
const settings = require('./settings')
const styles = require('./styles')

// Gets a user's lists (or the global lists) that uid is allowed to see.
exports.getFeaturedTopicsLists = async (uid, theirid) => {
  await createDefaultFeaturedList(theirid)

  const names = await db.getSortedSetRangeByScore(`fte:${theirid}:lists`, 0, 10000, 0, '+inf')

  const listKeys = names.map(names => `fte:${theirid}:list:${names}`)

  // Skip a list that's being deleted right now.
  let lists = (await db.getObjects(listKeys)).filter(list => list && list.name)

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

// The lists every forum and user starts with: the global News list and each
// user's Blog. Only these two are protected. A user list called News, or a
// global list called Blog, is just a normal list.
const isDefaultList = (theirid, slug) => (parseInt(theirid, 10) || 0) ? slug === 'blog' : slug === 'news'
exports.isDefaultList = isDefaultList

// Privacy (#83). Users can make any of their lists private except Blog, so
// only they and the admins can see it. Global lists can't be private; they
// have their own access setting instead (see below).
const isListPrivate = (theirid, list) => !!(parseInt(theirid, 10) && list && parseInt(list.private, 10) === 1 && !isDefaultList(theirid, list.slug))

const canSeePrivateLists = async (uid, theirid) => {
  uid = parseInt(uid, 10) || 0
  if (!uid) return false
  if (uid === parseInt(theirid, 10)) return true

  return await User.isAdministrator(uid)
}

// Who can see a global list: everyone, signed in users, or just the admins
// and global moderators who manage the global lists.
const ACCESS = ['all', 'registered', 'staff']
exports.ACCESS = ACCESS

const getAccess = (list) => ACCESS.includes(list && list.access) ? list.access : 'all'

const canAccess = async (uid, access) => {
  uid = parseInt(uid, 10) || 0
  if (access === 'registered') return uid > 0
  if (access === 'staff') return uid > 0 && await User.isAdminOrGlobalMod(uid)
  return true
}

// Whether uid can see theirid's lists at all. Works like core's canViewUsers
// middleware on profile pages: you can always see your own, otherwise you
// need the view:users privilege.
exports.canViewUser = async (uid, theirid) => {
  uid = parseInt(uid, 10) || 0
  if (uid && uid === parseInt(theirid, 10)) return true

  return await privileges.global.can('view:users', uid)
}

// Whether uid can see the list with this slug. Returns false if it doesn't exist.
exports.canViewList = async (uid, theirid, slug) => {
  const list = await getListNameBySlug(theirid, slug)
  if (!list) return false

  const data = await db.getObject(`fte:${theirid}:list:${list}`)

  if (!parseInt(theirid, 10)) return await canAccess(uid, getAccess(data))

  return !isListPrivate(theirid, data) || await canSeePrivateLists(uid, theirid)
}

// Whether News is hidden from uid by the ACP setting. With "Hide news from
// guests" on, that means guests and spiders. Widgets still show it.
exports.isNewsHiddenFrom = (uid, theirid, slug) => !(parseInt(uid, 10) > 0) && !(parseInt(theirid, 10) || 0) && slug === 'news' && !!settings.get('newsHideAnon')

// Whether uid can open the /featured pages for global lists. Anyone can,
// unless the ACP setting limits them to admins and global moderators.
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

// A list can hide topics older than a set number of days. Expired topics
// aren't removed from the list, so they reappear if the limit is raised or
// cleared.
const getExpireCutoff = async (theirid, list) => {
  const days = getExpireDays({expireDays: await db.getObjectField(`fte:${theirid}:list:${list}`, 'expireDays')})

  return days ? Date.now() - days * DAY : 0
}

// How a list sorts its topics: newest or oldest first (by creation time),
// most votes first, or manual (whatever order the owner set with moveTopic).
const SORTS = ['newest', 'oldest', 'votes', 'manual']
const getSort = list => SORTS.includes(list && list.sort) ? list.sort : 'newest'

// A user list holds at most this many topics, set in the ACP (500 by
// default, and never more than USER_LIST_TOPICS_CEILING). Every page, feed
// and lists page view reads the whole list, so a list with no limit could
// make those views as slow as its owner liked. When auto-feature adds a topic
// to a full list, the oldest one drops off (see trimList). Global lists are
// only changed by admins and global moderators, so they have no limit.
const USER_LIST_TOPICS_MAX = settings.defaultSettings.userListTopicsMax
exports.USER_LIST_TOPICS_MAX = USER_LIST_TOPICS_MAX
const USER_LIST_TOPICS_CEILING = 10000
exports.USER_LIST_TOPICS_CEILING = USER_LIST_TOPICS_CEILING

const getUserListTopicsMax = () => {
  const max = parseInt(settings.get('userListTopicsMax'), 10)
  return max > 0 ? Math.min(max, USER_LIST_TOPICS_CEILING) : USER_LIST_TOPICS_MAX
}
exports.getUserListTopicsMax = getUserListTopicsMax

const isUserList = theirid => (parseInt(theirid, 10) || 0) > 0

// Gets a list's topics in order, skipping expired topics unless asked not to.
// Each entry has the tid and the topic's fields, including any extra `fields`
// asked for. The sorted set's scores hold the manual order, so Newest and
// Oldest look up each topic's creation time instead (expiry does the same).
// That also means switching away from Manual and back again doesn't lose the
// manual order. Soft deleted topics stay in the list so a restored topic goes
// back to the same spot, but they're skipped here so counts and pages match
// what people see. The list editor asks for them with `deleted`, so owners
// can see and remove them, since they still count toward the topic limit.
// Topics that no longer exist are always skipped (they were purged before
// purging removed topics from lists). For a user list only the highest scored
// getUserListTopicsMax() topics are read, in case it grew past the limit before
// there was one. Pass `sort` to use that order instead of the list's own.
const getListEntries = async (theirid, list, {expired = false, deleted = false, sort, fields = []} = {}) => {
  const [settings, tids] = await Promise.all([
    db.getObject(`fte:${theirid}:list:${list}`),
    db.getSortedSetRevRange(`fte:${theirid}:list:${list}:tids`, 0, isUserList(theirid) ? getUserListTopicsMax() - 1 : -1),
  ])
  sort = sort || getSort(settings)
  const days = expired ? 0 : getExpireDays(settings)

  const topics = await Topics.getTopicsFields(tids, [...new Set(['tid', 'timestamp', 'upvotes', 'downvotes', 'deleted', ...fields])])
  let entries = tids.map((tid, i) => {
    const topic = topics[i] || {}
    return {
      tid,
      topic,
      // NodeBB returns empty fields for a topic that doesn't exist. Don't
      // parse the tid as a number, since ActivityPub tids are UUIDs.
      missing: !topic.tid,
      deleted: !!parseInt(topic.deleted, 10),
      timestamp: parseInt(topic.timestamp, 10) || 0,
      votes: (parseInt(topic.upvotes, 10) || 0) - (parseInt(topic.downvotes, 10) || 0),
    }
  }).filter(entry => !entry.missing && (deleted || !entry.deleted))

  if (days) {
    const cutoff = Date.now() - days * DAY
    entries = entries.filter(entry => entry.timestamp >= cutoff)
  }

  if (sort === 'newest') entries.sort((a, b) => b.timestamp - a.timestamp)
  if (sort === 'oldest') entries.sort((a, b) => a.timestamp - b.timestamp)
  if (sort === 'votes') entries.sort((a, b) => b.votes - a.votes || b.timestamp - a.timestamp)

  return entries
}

// A list's tids in order. See getListEntries.
const getListTids = async (theirid, list, options) => (await getListEntries(theirid, list, options)).map(entry => entry.tid)

// How many topics are in a list, either just the unexpired ones or all of
// them. This ignores permissions; getFeaturedPage counts what a viewer sees.
const countFeaturedTopics = async (theirid, list, options) => (await getListTids(theirid, list, options)).length
exports.countFeaturedTopics = countFeaturedTopics

// A slice of a list's tids, from start to stop, in the list's order. Expired
// topics are skipped unless asked for. A stop of -1 goes to the end.
const getFeaturedTids = async (theirid, list, start, stop, options) => {
  const tids = await getListTids(theirid, list, options)

  return stop < 0 ? tids.slice(start) : tids.slice(start, stop + 1)
}
exports.getFeaturedTids = getFeaturedTids

// For the unread page: the `count` topics in a list with the most recent
// posts, kept in list order. NodeBB works out unread from a topic's last post
// time, so for lists sorted oldest first, by votes or by hand we can't just
// take the first `count` topics, or new posts further down would be missed.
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

// Which of these topics uid can read. NodeBB doesn't open an uncategorized
// topic from another server (cid -1) for guests until someone from this forum
// has posted in it, but its privileges don't say so.
const filterReadable = async (uid, tids) => {
  const readable = await privileges.topics.filterTids('topics:read', tids, uid)
  if (parseInt(uid, 10) > 0 || !readable.length) return readable

  const topics = await Topics.getTopicsFields(readable, ['cid'])
  const uncategorized = readable.filter((tid, i) => parseInt(topics[i].cid, 10) === -1)
  if (!uncategorized.length) return readable

  const posters = await db.getSortedSetsMembers(uncategorized.map(tid => `tid:${tid}:posters`))
  const hidden = new Set(uncategorized.filter((tid, i) => !posters[i].some(poster => utils.isNumber(poster))))
  return readable.filter(tid => !hidden.has(tid))
}

// The tids in a list that uid can read, in list order. Counts and pages are
// based on this, so topics from categories uid can't see don't leave short
// pages, and the page count doesn't hint that they exist.
const getReadableTids = async (uid, theirid, list, options) => {
  const tids = await filterReadable(uid, await getListTids(theirid, list, options))

  return await withoutBlocked(uid, tids)
}

// Leaves out topics by users that uid has blocked, like NodeBB's own topic lists do.
const withoutBlocked = async (uid, tids) => {
  const blocked = parseInt(uid, 10) > 0 && tids.length ? (await User.blocks.list(uid)).map(String) : []
  if (!blocked.length) return tids

  const topics = await Topics.getTopicsFields(tids, ['uid'])
  return tids.filter((tid, i) => !blocked.includes(String(topics[i].uid)))
}
exports.withoutBlocked = withoutBlocked

// Gets one page of a list's topics for uid, plus how many topics uid can see
// in the whole list (for the paginator). Both come from a single read. A page
// past the end is empty, or the last page if `clamp` is set. `page` in the
// result is the page that was loaded.
const getFeaturedPage = async (uid, theirid, list, page, size, options) => {
  page = parseInt(page)
  page = page > 0 ? page : 1
  size = parseInt(size)
  size = size > 0 ? size : 10
  page--

  // The list editor also shows deleted topics. See getEditorTopics.
  if (options && options.all && options.deleted) return await getEditorTopics(uid, theirid, list, options)

  const tids = await getReadableTids(uid, theirid, list, options)
  if (options && options.clamp) page = Math.max(0, Math.min(page, Math.ceil(tids.length / size) - 1))

  // The list editor wants the whole list. It only shows each topic's title,
  // category and date, so it doesn't load the posts, which would mean parsing
  // every post on the list each time the editor opens.
  const all = options && options.all
  const start = all ? 0 : page * size
  const topics = await getTopicsWithMainPost(uid, all ? tids : tids.slice(start, start + size), {withPost: !all})

  // Mark expired topics so the list editor can show them.
  if (options && options.expired) {
    const cutoff = await getExpireCutoff(theirid, list)
    if (cutoff) topics.forEach(topic => { topic.expired = topic.timestamp < cutoff })
  }

  return {topics, count: tids.length, page: page + 1}
}
exports.getFeaturedPage = getFeaturedPage

// The whole list for the list editor, deleted topics included, so the owner
// can see what fills the list and take topics off. Deleted topics are marked.
// Someone who can't view deleted topics (most users can't) gets a stand-in
// with no title or link, and only for topics in categories they can read, so
// nothing a moderator hid is shown to them. NodeBB stores a scheduled topic as
// deleted until its time comes. Those are marked as scheduled instead, and left
// out for someone who can't view them, like on NodeBB's own pages. Expired
// topics are marked when `expired` is set. Only the fields the editor shows are
// loaded.
const getEditorTopics = async (uid, theirid, list, {expired = false} = {}) => {
  const entries = await getListEntries(theirid, list, {expired, deleted: true, fields: ['cid', 'scheduled']})
  const tids = entries.map(entry => entry.tid)

  const readable = new Set((await privileges.topics.filterTids('topics:read', tids, uid)).map(String))
  const hiddenDeleted = entries.filter(entry => entry.deleted && !readable.has(String(entry.tid)))
  const cids = [...new Set(hiddenDeleted.map(entry => String(entry.topic.cid)))]
  const readableCids = new Set((await privileges.categories.filterCids('topics:read', cids, uid)).map(String))

  const loaded = await getTopicsWithMainPost(uid, tids.filter(tid => readable.has(String(tid))), {withPost: false, deleted: true})
  const byTid = new Map(loaded.map(topic => [String(topic.tid), topic]))
  const categories = await getCategoryNames([...readableCids])

  const topics = entries.map(entry => {
    const topic = byTid.get(String(entry.tid))
    if (topic) {
      topic.scheduled = !!entry.topic.scheduled
      topic.deleted = !topic.scheduled && !!parseInt(topic.deleted, 10)
      return topic
    }
    if (!entry.deleted || entry.topic.scheduled || !readableCids.has(String(entry.topic.cid))) return null

    return {
      tid: entry.tid,
      deleted: true,
      stub: true,
      timestamp: entry.timestamp,
      date: helpers.getDate(entry.timestamp),
      category: {name: categories.get(String(entry.topic.cid)) || ''},
    }
  }).filter(Boolean)

  if (expired) {
    const cutoff = await getExpireCutoff(theirid, list)
    if (cutoff) topics.forEach(topic => { topic.expired = topic.timestamp < cutoff })
  }

  return {topics, count: topics.length}
}

// Category names by cid, for topics that weren't loaded in full.
const getCategoryNames = async (cids) => {
  if (!cids.length) return new Map()
  const data = await Categories.getCategoriesFields(cids, ['name'])
  return new Map(cids.map((cid, i) => [cid, (data[i] && data[i].name) || '']))
}

const getFeaturedTopics = async (uid, theirid, list, page, size, options) => (await getFeaturedPage(uid, theirid, list, page, size, options)).topics
exports.getFeaturedTopics = getFeaturedTopics

// Puts text on one line, without control characters. PostgreSQL can't save a
// null character. The start of an HTML comment is split, so it stays text.
const cleanText = text => String(text || '').replace(/[\s\u0000-\u001f\u007f]+/g, ' ').replace(/<!--/g, '<! --').trim()

// Gets a list's description, shown on the lists page.
const DESCRIPTION_MAX = 300
exports.DESCRIPTION_MAX = DESCRIPTION_MAX

exports.setListDescription = async (theirid, slug, description) => {
  const list = await getListNameBySlug(theirid, slug)
  if (!list) throw new Error(`List ${slug} does not exist.`)

  description = cleanText(description).slice(0, DESCRIPTION_MAX)
  await db.setObjectField(`fte:${theirid}:list:${list}`, 'description', description)

  return description
}

// The summary shown for a list on the lists page: how many of its topics uid
// can read, their total replies and views, and the newest few. Expired and
// deleted topics aren't counted.
//
// A lists page reads every topic on each of the user's lists, far more work
// than most pages, and anyone can load it over and over. Guests (and spiders)
// all see the same thing, so their summaries are kept for a minute, and views
// that arrive together share one read.
const GUEST_SUMMARY_TTL = 60 * 1000
const GUEST_SUMMARY_MAX = 1000
const guestSummaries = new Map()

exports.getListSummary = async (uid, theirid, list, recent = 3) => {
  uid = parseInt(uid, 10) || 0
  if (uid > 0) return await summarize(uid, theirid, list, recent)

  const key = JSON.stringify([uid, theirid, list, recent])
  let cached = guestSummaries.get(key)
  if (!cached || cached.expires <= Date.now()) {
    guestSummaries.delete(key)
    if (guestSummaries.size >= GUEST_SUMMARY_MAX) guestSummaries.delete(guestSummaries.keys().next().value)
    cached = {expires: Date.now() + GUEST_SUMMARY_TTL, summary: summarize(uid, theirid, list, recent)}
    cached.summary.catch(() => guestSummaries.delete(key))
    guestSummaries.set(key, cached)
  }

  const summary = await cached.summary
  return {...summary, recent: summary.recent.map(topic => ({...topic}))}
}

const summarize = async (uid, theirid, list, recent) => {
  // Read the fields the summary needs along with the list, then keep the
  // topics uid can read, rather than reading every topic again afterwards.
  const entries = await getListEntries(theirid, list, {fields: ['title', 'slug', 'postcount', 'viewcount']})
  const tids = await filterReadable(uid, entries.map(entry => entry.tid))
  const readable = new Set((await withoutBlocked(uid, tids)).map(String))
  const topics = entries.filter(entry => readable.has(String(entry.tid))).map(entry => entry.topic)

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

// Gets a list's saved display settings: style, topics per page, paginator,
// excerpt length, voting buttons and carousel.
exports.setListDisplay = async (theirid, slug, display) => {
  const list = await getListNameBySlug(theirid, slug)
  if (!list) throw new Error(`List ${slug} does not exist.`)

  const key = `fte:${theirid}:list:${list}`
  const fields = styles.toFields(display || {})
  if (Object.keys(fields).length) await db.setObject(key, fields)

  return styles.getDisplay(await db.getObject(key))
}

// Saves a list's custom template. Run styles.checkUserTemplate on it first.
// Also removes the customTrusted field that older versions saved.
exports.setCustomTemplate = async (theirid, slug, template) => {
  const list = await getListNameBySlug(theirid, slug)
  if (!list) throw new Error(`List ${slug} does not exist.`)

  const key = `fte:${theirid}:list:${list}`
  await db.setObject(key, {customTemplate: String(template || '').replace(/\0/g, '')})
  await db.deleteObjectField(key, 'customTrusted')
}

// Gets a list's display settings by list name.
exports.getListDisplay = async (theirid, list) => styles.getDisplay(await db.getObject(`fte:${theirid}:list:${list}`))

exports.setExpireDays = async (theirid, slug, days) => {
  const list = await getListNameBySlug(theirid, slug)
  if (!list) throw new Error(`List ${slug} does not exist.`)

  days = getExpireDays({expireDays: days})
  await db.setObjectField(`fte:${theirid}:list:${list}`, 'expireDays', days)

  return days
}

// Filters an array of topics and adds the main post to each, unless
// `withPost` is false. Deleted topics are left out unless `deleted` is set.
// Names can still be translation keys, see i18n.translateNames.
const getTopicsWithMainPost = async (uid, tids, {withPost = true, deleted = false} = {}) => {
  let topics = await Topics.getTopics(tids, uid, tids)

  if (!deleted) topics = topics.filter(topic => !topic.deleted)

  for (let i in topics) {
    if (withPost) {
      topics[i].post = await getVisiblePost(topics[i].tid, uid)
      if (topics[i].post && parseInt(topics[i].post.deleted, 10)) await hideDeletedPost(topics[i])
    }
    topics[i].date = helpers.getDate(topics[i].timestamp)
    topics[i].replies = topics[i].postcount - 1
  }

  await hideDeletedTeasers(topics)
  return topics
}
exports.getTopicsWithMainPost = getTopicsWithMainPost

// A topic's first post, without the parts that aren't for everyone. NodeBB
// returns the whole post here, even its author's IP address (if the forum
// keeps those), and still has the text of a post that was deleted.
const getVisiblePost = async (tid, uid) => {
  const post = await Topics.getMainPost(tid, uid)
  if (!post) return post

  delete post.ip
  if (parseInt(post.deleted, 10)) {
    post.content = '[[topic:post-is-deleted]]'
    delete post.contentWarning
    delete post.sourceContent
    delete post.uploads
    delete post.attachments
  }

  return post
}

// NodeBB adds the pictures in a topic's first post to the topic's own
// thumbnails, also when that post was deleted.
const hideDeletedPost = async (topic) => {
  if (!Array.isArray(topic.thumbs) || !topic.thumbs.length) return

  const own = await Topics.getTopicField(topic.tid, 'thumbs')
  topic.thumbs = topic.thumbs.filter(thumb => thumb && Array.isArray(own) && own.includes(thumb.path))
}

// NodeBB 4.14 still has the text of a deleted post as a topic's teaser, if the
// forum shows first posts there or a topic has no other posts.
const hideDeletedTeasers = async (topics) => {
  const withTeaser = topics.filter(topic => topic && topic.teaser && topic.teaser.pid)
  const posts = await Posts.getPostsFields(withTeaser.map(topic => topic.teaser.pid), ['deleted'])
  withTeaser.forEach((topic, i) => {
    if (posts[i] && parseInt(posts[i].deleted, 10)) topic.teaser = null
  })
}
exports.hideDeletedTeasers = hideDeletedTeasers

// By default the list remembers that the topic was removed, so auto-feature
// won't add it back if its tags get edited. Those lists are also recorded in
// tid:<tid>:unfeatured, so purging the topic can find them without scanning
// every list.
exports.unfeatureTopic = async (theirid, tid, slug, {remember = true} = {}) => {
  const list = await getListNameBySlug(theirid, slug)

  const topicskey = `fte:${theirid}:list:${list}:tids`

  // Only a topic that's on the list can be removed or remembered. Otherwise
  // any tid sent in, made up or not, would be written to the database.
  if (!list || !await db.isSortedSetMember(topicskey, tid)) return

  winston.info(`Unfeaturing ${tid} on ${topicskey}`)

  await Promise.all([
    db.sortedSetRemove(`tid:${tid}:featured`, `${theirid}:${list}`),
    db.sortedSetRemove(topicskey, tid),
    remember ? db.sortedSetAdd(`fte:${theirid}:list:${list}:unfeatured`, Date.now(), tid) : null,
    remember ? db.sortedSetAdd(`tid:${tid}:unfeatured`, 0, `${theirid}:${list}`) : null,
  ])
}

// For a purged topic: removes it from every list it's featured on, and from
// every list's record of removed topics. Records from before
// tid:<tid>:unfeatured existed can't be found, so those are left alone.
exports.unfeatureTopicEverywhere = async (tid) => {
  // Members look like `<theirid>:<list name>`, and list names can contain colons.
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

// Moves a topic within a Manual list and returns its new position (0 is the
// top). `where` is one of: {offset} to move that many places down (negative
// moves up), {after} or {before} another tid, or {index}. Relative moves mean
// that a move made from a stale page still does what the user expected. An
// offset counts every topic in the list, even ones the editor hides, so the
// editor uses {after} and {before} with the neighbours it can see. Scores are
// reassigned in the new order, so only topics between the old and new
// positions change, and topics featured later still slot in by creation time.
exports.moveTopic = async (theirid, slug, tid, where = {}) => {
  const list = await getListNameBySlug(theirid, slug)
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

  // Reassign the scores in the new order. Topics featured at the same moment
  // can end up with the same score, which would make moving between them a
  // no-op, so any score that isn't lower than the one above it gets lowered.
  for (let i = 1; i < scores.length; i++) {
    if (scores[i] >= scores[i - 1]) scores[i] = scores[i - 1] - 1
  }

  // Only write the topics whose position or score actually changed.
  const changed = [...tids.keys()].filter(i => tids[i] !== String(entries[i].value) || scores[i] !== entries[i].score)
  if (changed.length) await db.sortedSetAdd(key, changed.map(i => scores[i]), changed.map(i => tids[i]))

  return to
}

// The name of the list with this slug, or null. Slugs come straight from
// sockets and addresses, and MongoDB takes an array with one slug in it for the
// slug itself, which would get past every check that compares it with 'news'
// or 'blog'. Don't slugify the slug again: for some letters, like the Turkish
// İ, that gives a different one. MongoDB and PostgreSQL also throw on a null
// character, which no slug has.
// The slugs are saved as the fields of one object. These names mean something
// else there: MongoDB keeps its own ids in the first two, and saving a list
// under _key would move the whole object to another key.
const RESERVED_SLUGS = ['_key', '_id', '__proto__']
exports.RESERVED_SLUGS = RESERVED_SLUGS

const getListNameBySlug = async (theirid, slug) => {
  if (typeof slug === 'number') slug = String(slug)
  if (typeof slug !== 'string' || !slug || RESERVED_SLUGS.includes(slug) || slug.includes('\0')) return null

  return await db.getObjectField(`fte:${theirid}:lists:slugs`, slug)
}
exports.getListNameBySlug = getListNameBySlug

// The slug of a list given by its slug or its name, for old widgets.
exports.toListSlug = async (theirid, value) => await getListNameBySlug(theirid, value) ? value : Slugify(value)

exports.featureTopic = async (theirid, tid, slug) => {
  const list = await getListNameBySlug(theirid, slug)
  if (!list) throw new Error(`List ${slug} does not exist.`)

  await addTopic(theirid, tid, list)
}

// Auto-featuring knows the list by its name. A topic that's already on the
// list, or was removed from it, is left alone. Core doesn't tell us which tags
// an edit added, so this stops a tag edit from moving the topic or bringing it
// back.
exports.autoFeatureTopic = async (theirid, tid, list) => await addTopic(theirid, tid, list, {auto: true})

const addTopic = async (theirid, tid, list, {auto = false} = {}) => {
  const listkey = `fte:${theirid}:lists`
  const topicskey = `fte:${theirid}:list:${list}:tids`
  const unfeaturedkey = `fte:${theirid}:list:${list}:unfeatured`

  if (auto && (await db.isSortedSetMember(topicskey, tid) || await db.isSortedSetMember(unfeaturedkey, tid))) return

  winston.info(`Featuring ${tid} on ${topicskey} in ${listkey}`)

  let exists = await db.isSortedSetMember(listkey, list)

  // Auto-featuring runs inside topic hooks, and a missing list shouldn't stop
  // someone from posting, so just log it there. Manual features get an error.
  if (!exists) {
    if (!auto) throw new Error(`List ${list} does not exist.`)
    winston.error(`List ${list} does not exist.`)
    return
  }

  // The score is the manual order. Normally a topic's score is its creation
  // time, but in a Manual list it goes to the top. If there's no creation
  // time the topic doesn't exist, so don't write anything.
  let score = parseInt(await Topics.getTopicField(tid, 'timestamp'), 10)
  if (!(score > 0)) {
    winston.warn(`Topic ${tid} does not exist, not featuring it.`)
    return
  }
  if (getSort(await db.getObject(`fte:${theirid}:list:${list}`)) === 'manual') {
    const [top] = await db.getSortedSetRevRangeWithScores(topicskey, 0, 0)
    if (top && top.score >= score) score = top.score + 1
  }

  // A full user list takes no more topics by hand. Auto-feature still adds
  // them, and the oldest drop off.
  if (!auto && isUserList(theirid) && !await db.isSortedSetMember(topicskey, tid) &&
    await db.sortedSetCard(topicskey) >= getUserListTopicsMax()) {
    throw new Error(`[[fte:error.list-full, ${getUserListTopicsMax()}]]`)
  }

  await db.sortedSetAdd(`tid:${tid}:featured`, 0, `${theirid}:${list}`)
  await db.sortedSetAdd(topicskey, score, tid)
  await db.sortedSetRemove(unfeaturedkey, tid)
  await db.sortedSetRemove(`tid:${tid}:unfeatured`, `${theirid}:${list}`)

  if (isUserList(theirid)) await trimList(theirid, list)

  return
}

// Drops the lowest scored topics from a user list that's over the limit,
// which are its oldest, or the bottom of a Manual list. Runs after every add,
// so features made at the same moment can't leave a list over the limit.
// Several can run at once, so this looks up what ranks below the limit in one
// go. Counting the extra topics first and then taking that many off the bottom
// would take too many if another trim did so in between. Dropped topics aren't
// remembered as removed, so a later tag edit can auto-feature one again.
const trimList = async (theirid, list) => {
  const topicskey = `fte:${theirid}:list:${list}:tids`
  const tids = await db.getSortedSetRevRange(topicskey, getUserListTopicsMax(), -1)
  await Promise.all(tids.map(tid => Promise.all([
    db.sortedSetRemove(topicskey, tid),
    db.sortedSetRemove(`tid:${tid}:featured`, `${theirid}:${list}`),
  ])))
}

exports.getFeaturedTopicsListBySlug = async (uid, theirid, slug) => {
  const list = await getListNameBySlug(theirid, slug)

  return await getFeaturedTopicsList(uid, theirid, list)
}

// The first `count` topics of a list, sorted for a widget: reverse (Default,
// the list's own order), newest, chronological (oldest first) or votes (most
// votes first, ties broken by newest). These use the topics' own creation
// times and votes, not the list's scores.
exports.getWidgetTopics = async (uid, theirid, slug, count, sort) => {
  const list = await getListNameBySlug(theirid, slug)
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

// The hand-picked topics of a widget, in the order they were picked. Topics
// that were taken off the list since, have expired, or can't be read by uid
// are left out.
exports.getPickedTopics = async (uid, theirid, slug, picked) => {
  const list = await getListNameBySlug(theirid, slug)
  if (!list) return []

  const available = new Set((await getReadableTids(uid, theirid, list)).map(String))

  return await getTopicsWithMainPost(uid, [...new Set(picked)].filter(tid => available.has(tid)))
}

exports.getFeaturedTopicsBySlug = async (uid, theirid, slug, page, size, options) => {
  const list = await getListNameBySlug(theirid, slug)

  return await getFeaturedTopics(uid, theirid, list, page, size, options)
}

// Create a blank default list.
async function createDefaultFeaturedList (theirid) {
  theirid = parseInt(theirid, 10) || 0

  // Only the forum and real users get a default list, so nobody can fill up
  // the database with fake ids. We only check that the user exists when the
  // list is missing, so normal page views don't pay for the lookup.
  if (theirid < 0) return

  const key = `fte:${theirid}:lists`
  const list = theirid ? 'Blog' : 'News'

  let score = await db.sortedSetScore(key, list)

  // Only for the forum or a real user. Older versions let another list take
  // the default list's slug. If that happened, leave it be instead of
  // breaking every page that checks for the default list.
  if (!score && (!theirid || await User.exists(theirid)) && !await isSlugTaken(theirid, Slugify(list))) {
    // This runs on page views, so it doesn't wait for the lock. The default
    // list doesn't count toward the limit, and if two views create it at
    // once, the second one finds it already there.
    await addList(theirid, list, true).catch((err) => {
      if (err.message !== '[[fte:error.list-name-taken]]') throw err
    })
  }

  return
}
exports.createDefaultFeaturedList = createDefaultFeaturedList

// Max list name length and max lists per user. Every list (settings, topics
// and all) is loaded whenever the user's lists page or editor opens, and list
// names are used in several database keys, so neither can be unlimited. Only
// admins and global moderators can create global lists, so there's no cap on
// how many of those there are.
const LIST_NAME_MAX = 100
exports.LIST_NAME_MAX = LIST_NAME_MAX
const USER_LISTS_MAX = 50
exports.USER_LISTS_MAX = USER_LISTS_MAX

// Whether a list has this slug. If NodeBB stopped while a list was being
// created, its slug can be saved without the list. That one doesn't count, so
// the list can be created again.
const isSlugTaken = async (theirid, slug) => {
  const list = await getListNameBySlug(theirid, slug)
  return !!list && await db.isSortedSetMember(`fte:${theirid}:lists`, list)
}

// Validates a new list name and returns it trimmed, along with its slug.
// Throws before anything gets written.
const validateListName = async (theirid, list) => {
  list = typeof list === 'string' ? cleanText(list) : ''
  if (!list) throw new Error('[[fte:error.list-name-empty]]')

  if (list.length > LIST_NAME_MAX) throw new Error(`[[fte:error.list-name-too-long, ${LIST_NAME_MAX}]]`)

  // The name ends up in keys like fte:1:list:<name>:tids and in set members
  // like <theirid>:<name>, so a colon could collide with another list's keys.
  if (list.includes(':')) throw new Error('[[fte:error.list-name-colon]]')

  const slug = Slugify(list)

  // The slug is the list's URL, so it can't be empty or already taken.
  if (!slug) throw new Error('[[fte:error.list-name-no-slug]]')
  if (RESERVED_SLUGS.includes(slug) || await isSlugTaken(theirid, slug)) throw new Error('[[fte:error.list-name-taken]]')
  if (await db.isSortedSetMember(`fte:${theirid}:lists`, list)) throw new Error('[[fte:error.list-name-taken]]')

  return {list, slug}
}

// Creates for the same owner run one at a time. Otherwise several sent at
// once could all pass the checks before any of them was saved, going past the
// list limit or giving two lists the same slug. The lock is a counter, so only
// the first create gets 1. If the database fails or NodeBB stops halfway, the
// lock stays behind, so the next create after LOCK_MAX takes it over. Startup
// clears them all (see compat.js).
const LOCKS = 'fte:locks'
exports.LOCKS = LOCKS
const LOCK_MAX = 30 * 1000

const takeLock = async (field) => {
  const sinceField = `${field}:since`

  if (await db.incrObjectField(LOCKS, field) > 1) {
    const since = parseInt(await db.getObjectField(LOCKS, sinceField), 10)
    // The database failed before the time was saved, so count from now.
    if (!since) await db.setObjectField(LOCKS, sinceField, Date.now())
    if (!since || Date.now() - since < LOCK_MAX) return false

    // Only one create can take over an old lock. This field stays until the
    // next startup, so one that's a little later can't take it over as well.
    if (await db.incrObjectField(LOCKS, `${field}:${Math.floor(Date.now() / LOCK_MAX)}`) > 1) return false
  }

  await db.setObjectField(LOCKS, sinceField, Date.now())
  return true
}

const withOwnerLock = async (theirid, fn) => {
  const field = `lists:${theirid}`
  if (!await takeLock(field)) throw new Error('[[fte:error.lists-busy]]')

  try {
    return await fn()
  } finally {
    // The list is already made (or not) by now, so a failure here doesn't
    // change the answer.
    await db.deleteObjectFields(LOCKS, [field, `${field}:since`]).catch(err => winston.error(err.stack))
  }
}

const createList = async (theirid, name) => {
  theirid = parseInt(theirid, 10) || 0

  return await withOwnerLock(theirid, () => addList(theirid, name))
}
exports.createList = createList

// The default list is always added, even past the limit, so every user has a
// Blog.
const addList = async (theirid, name, isDefault = false) => {
  const {list, slug} = await validateListName(theirid, name)

  if (theirid && !isDefault && await db.sortedSetCard(`fte:${theirid}:lists`) >= USER_LISTS_MAX) throw new Error(`[[fte:error.too-many-lists, ${USER_LISTS_MAX}]]`)

  const created = Date.now()

  // Lists deleted before 0.13 left their topics and auto-features behind,
  // and a new list with the same name would inherit them.
  if (!await db.isSortedSetMember(`fte:${theirid}:lists`, list)) await clearListKeys(theirid, list)

  // Save the list itself first, so a page loaded in the meantime never finds
  // a list that has nothing saved yet.
  await db.setObject(`fte:${theirid}:list:${list}`, {
    name: list,
    topics: 0,
    slug,
    created
  })
  await db.setObjectField(`fte:${theirid}:lists:slugs`, slug, list)
  await db.sortedSetAdd(`fte:${theirid}:lists:byslug`, 0, `${slug}:${list}`)
  await db.sortedSetAdd(`fte:${theirid}:lists:bytopics`, 0, list)
  await db.sortedSetAdd(`fte:${theirid}:lists`, created, list)

  return {name: list, slug}
}

const deleteList = async (theirid, slug) => {
  theirid = parseInt(theirid, 10) || 0

  // Throw instead of returning quietly, so the editor doesn't say it was deleted.
  if (isDefaultList(theirid, slug)) throw new Error('[[fte:error.list-cannot-delete]]')

  const list = await getListNameBySlug(theirid, slug)

  if (!list) return

  await removeList(theirid, list, slug)
}
exports.deleteList = deleteList

// Removes a list's topics, auto-feature settings and keys. deleteList won't
// touch the default lists, but deleteUserLists removes them as well.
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

// Removes all of a deleted user's lists, including Blog. Otherwise their
// auto-feature settings would stick around and keep featuring new topics
// into lists nobody can see.
exports.deleteUserLists = async (uid) => {
  uid = parseInt(uid, 10) || 0

  // Never touch the global lists.
  if (!uid) return

  // Read lists from both the slugs hash and the lists set, in case they're
  // out of sync.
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

// Clears out a list's topics, auto-features, auto-feature tags and its record
// of removed topics, and unmarks the topics. The list itself is kept.
async function clearListKeys (theirid, list) {
  const tidsKey = `fte:${theirid}:list:${list}:tids`
  // List names can contain colons. A list called `<list>:tids` stores its
  // settings under this key, so it belongs to that list, not this one.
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

// Clears a list's record of removed topics, and unmarks those topics.
async function removeUnfeatured (theirid, list) {
  const key = `fte:${theirid}:list:${list}:unfeatured`
  const tids = await db.getSortedSetRange(key, 0, -1)

  await Promise.all(tids.map(tid => db.sortedSetRemove(`tid:${tid}:unfeatured`, `${theirid}:${list}`)))
  await db.delete(key)
}

async function removeAutoFeature (theirid, list) {
  const cids = await db.getSortedSetRange(`fte:${theirid}:list:${list}:autofeature`, 0, -1)

  // Members are stored as `<theirid>:<list>`, the way changeAutoFeatured adds them.
  await Promise.all(cids.map(cid => db.sortedSetRemove(`fte:autofeature:${cid}`, `${theirid}:${list}`)))
  await db.delete(`fte:${theirid}:list:${list}:autofeature`)
}

// Stops all lists from auto-featuring a purged category.
exports.removeCategoryAutoFeature = async (cid) => {
  const key = `fte:autofeature:${cid}`
  const lists = await db.getSortedSetRange(key, 0, -1)

  // Members look like `<theirid>:<list name>`, and list names can contain colons.
  await Promise.all(lists.map(async datum => {
    const split = datum.indexOf(':')
    if (split === -1) return

    await db.sortedSetRemove(`fte:${datum.slice(0, split)}:list:${datum.slice(split + 1)}:autofeature`, cid)
  }))

  await db.delete(key)
}

async function removeAutoFeatureTags (theirid, list) {
  const tags = await db.getSortedSetRange(`fte:${theirid}:list:${list}:autofeaturetags`, 0, -1)

  await Promise.all(tags.map(tag => db.sortedSetRemove(`fte:autofeature:tag:${tag}`, `${theirid}:${list}`)))
  await db.delete(`fte:${theirid}:list:${list}:autofeaturetags`)
}

exports.getAutoFeature = async (theirid, slug) => {
  const list = await getListNameBySlug(theirid, slug)

  return await db.getSortedSetRange(`fte:${theirid}:list:${list}:autofeature`, 0, -1)
}

exports.getAutoFeatureTags = async (theirid, slug) => {
  const list = await getListNameBySlug(theirid, slug)

  return await db.getSortedSetRange(`fte:${theirid}:list:${list}:autofeaturetags`, 0, -1)
}

// Adds and removes some of the categories or tags a list auto-features, and
// leaves the rest alone, so two changes at the same moment can't undo each
// other. `ownKey` is the end of the list's own key, and `globalKey` the start
// of the keys that say which lists a category or tag goes to.
const changeAutoFeatured = async (theirid, slug, {add = [], remove = []}, ownKey, globalKey) => {
  const list = await getListNameBySlug(theirid, slug)
  if (!list) throw new Error(`List ${slug} does not exist.`)

  const key = `fte:${theirid}:list:${list}:${ownKey}`
  const member = `${theirid}:${list}`

  await Promise.all([
    ...remove.map(value => db.sortedSetRemove(`${globalKey}${value}`, member)),
    ...remove.map(value => db.sortedSetRemove(key, value)),
    ...add.map(value => db.sortedSetAdd(`${globalKey}${value}`, 0, member)),
    ...add.map(value => db.sortedSetAdd(key, 0, value)),
  ])
}

exports.changeAutoFeature = (theirid, slug, changes) => changeAutoFeatured(theirid, slug, changes, 'autofeature', 'fte:autofeature:')
exports.changeAutoFeatureTags = (theirid, slug, changes) => changeAutoFeatured(theirid, slug, changes, 'autofeaturetags', 'fte:autofeature:tag:')

// Moves the lists that auto-feature a tag to its new name.
exports.renameAutoFeatureTag = async (tag, newTag) => {
  const key = `fte:autofeature:tag:${tag}`
  const lists = await db.getSortedSetRange(key, 0, -1)

  // Members look like `<theirid>:<list name>`, and list names can contain colons.
  await Promise.all(lists.map(async member => {
    const split = member.indexOf(':')
    if (split === -1) return

    const ownKey = `fte:${member.slice(0, split)}:list:${member.slice(split + 1)}:autofeaturetags`
    await db.sortedSetAdd(ownKey, 0, newTag)
    await db.sortedSetAdd(`fte:autofeature:tag:${newTag}`, 0, member)
    await db.sortedSetRemove(ownKey, tag)
  }))

  await db.delete(key)
}

// NodeBB has no hook for when an admin renames tags, so its function for that is
// wrapped. It gets a list of {value, newName}, and renames them one after the
// other, so a tag can be renamed twice in it.
exports.followTagRenames = () => {
  const original = Topics.renameTags
  if (typeof original !== 'function' || original.fteFollowed) return

  const wrapped = async function (data) {
    if (!Array.isArray(data)) return await original.apply(this, arguments)

    for (const item of data) {
      await original.call(this, [item])

      // The name NodeBB gives it. Without one, or with the same, it does nothing.
      const newTag = utils.cleanUpTag(item.newName, meta.config.maximumTagLength)
      if (!newTag || newTag === item.value) continue

      // The tag itself has its new name by now, so this isn't the admin's error.
      try {
        await exports.renameAutoFeatureTag(item.value, newTag)
      } catch (err) {
        winston.error(`[featured-topics-extended] The lists that auto-feature the tag ${item.value} could not be changed to ${newTag}.\n${err.stack}`)
      }
    }
  }
  wrapped.fteFollowed = true
  Topics.renameTags = wrapped
}

// What to add and remove to get from the `saved` values to the `wanted` ones.
const difference = (saved, wanted) => {
  wanted = [...new Set(wanted.map(String))]
  return {add: wanted.filter(value => !saved.includes(value)), remove: saved.filter(value => !wanted.includes(value))}
}

exports.setAutoFeature = async (theirid, slug, cids) => {
  await exports.changeAutoFeature(theirid, slug, difference(await exports.getAutoFeature(theirid, slug), cids))
}

exports.setAutoFeatureTags = async (theirid, slug, tags) => {
  await exports.changeAutoFeatureTags(theirid, slug, difference(await exports.getAutoFeatureTags(theirid, slug), tags))
}

// Returns the lists (as `<theirid>:<list>`) that auto-feature topics from a
// category or with any of the given tags.
exports.getAutoFeatureLists = async (cid, tags) => {
  const keys = tags.map(tag => `fte:autofeature:tag:${tag}`)
  if (cid) keys.push(`fte:autofeature:${cid}`)
  const members = await Promise.all(keys.map(key => db.getSortedSetRange(key, 0, -1)))

  return [...new Set(members.flat())]
}
