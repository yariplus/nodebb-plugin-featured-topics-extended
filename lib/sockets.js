// sockets.js

const validator = require.main.require('validator')

const User = require.main.require('./src/user')
const Topics = require.main.require('./src/topics')
const Categories = require.main.require('./src/categories')
const privileges = require.main.require('./src/privileges')
const meta = require.main.require('./src/meta')
const utils = require.main.require('./src/utils')

const featured = require('./featured')
const settings = require('./settings')
const styles = require('./styles')

// Throws unless uid may change theirid's lists: their own, or the global
// lists for admins and global moderators.
const checkCanEdit = async (uid, theirid) => {
  if (theirid) {
    if (parseInt(uid, 10) !== parseInt(theirid, 10)) throw new Error(`Cannot change another user's featured topics.`)
  } else if (!await User.isAdminOrGlobalMod(uid)) {
    throw new Error('[[error:no-privileges]]')
  }
}

// Whether uid may change theirid's lists, without throwing.
const canEdit = (uid, theirid) => checkCanEdit(uid, theirid).then(() => true, () => false)

// What someone who can't change a list gets of it: no custom template,
// auto-feature categories and tags, expiry or other settings, which are only
// for its editor.
const VIEWER_FIELDS = ['name', 'slug', 'userTitle', 'description', 'isPrivate', 'access']
const forViewer = list => Object.fromEntries(VIEWER_FIELDS.filter(field => list[field] !== undefined).map(field => [field, list[field]]))

// Custom templates by anyone but admins need the setting that allows them.
const checkCanUseCustom = async (uid) => {
  const isAdmin = await User.isAdministrator(uid)
  if (!isAdmin && !settings.get('userCustomTemplates')) throw new Error('[[fte:error.custom-template-disabled]]')
  return isAdmin
}

exports.setListDisplay = async (socket, data) => {
  const {uid} = socket
  let {theirid, slug, display} = data || {}

  theirid = parseInt(theirid, 10) || 0
  await checkCanEdit(uid, theirid)
  if (display && styles.toStyle(display.style) === 'custom') await checkCanUseCustom(uid)

  return await featured.setListDisplay(theirid, slug, display)
}

exports.setCustomTemplate = async (socket, data) => {
  const {uid} = socket
  let {theirid, slug, template} = data || {}

  theirid = parseInt(theirid, 10) || 0
  await checkCanEdit(uid, theirid)
  await checkCanUseCustom(uid)
  // Admins' templates too: every one is rendered the same, sanitized way.
  styles.checkUserTemplate(template)

  await featured.setCustomTemplate(theirid, slug, template)
}

// Throws unless theirid is the forum (0) or a user that exists, so reads by
// anyone can't make lists for ids that aren't users.
const checkTheirid = async (theirid) => {
  if (theirid < 0 || (theirid && !await User.exists(theirid))) throw new Error('[[error:no-user]]')
}

// Throws unless uid may see theirid's lists, as on their profile pages.
const checkCanViewUser = async (uid, theirid) => {
  if (theirid && !await featured.canViewUser(uid, theirid)) throw new Error('[[error:no-privileges]]')
}

exports.getFeaturedTopics = async (socket, data) => {
  const {uid} = socket
  let {theirid, slug, page, size} = data || {}

  theirid = parseInt(theirid, 10) || 0
  await checkTheirid(theirid)
  await checkCanViewUser(uid, theirid)

  if (!await featured.canViewList(uid, theirid, slug)) throw new Error('[[error:no-privileges]]')
  if (!theirid && !await featured.canOpenGlobalPages(uid)) throw new Error('[[error:no-privileges]]')
  if (featured.isNewsHiddenFrom(uid, theirid, slug)) throw new Error('[[error:no-privileges]]')

  const list = await featured.getFeaturedTopicsListBySlug(uid, theirid, slug)

  // The list editor shows the whole list, expired topics too. Anyone else
  // gets a page of what the list's own page shows.
  if (await canEdit(uid, theirid)) {
    const topics = await featured.getFeaturedTopicsBySlug(uid, theirid, slug, page, size, {expired: true, all: true})
    return {list, topics}
  }

  const topics = await featured.getFeaturedTopicsBySlug(uid, theirid, slug, page, Math.min(parseInt(size, 10) || 0, 100))

  return {list: forViewer(list), topics}
}

exports.getFeaturedTopicsLists = async (socket, data) => {
  const {uid} = socket
  let {theirid} = data || {}

  theirid = parseInt(theirid, 10) || 0
  await checkTheirid(theirid)
  await checkCanViewUser(uid, theirid)

  if (!theirid && !await featured.canOpenGlobalPages(uid)) throw new Error('[[error:no-privileges]]')

  let lists = await featured.getFeaturedTopicsLists(uid, theirid)

  if (await canEdit(uid, theirid)) return lists

  return lists.filter(list => !featured.isNewsHiddenFrom(uid, theirid, list.slug)).map(forViewer)
}

exports.featureTopic = async (socket, data) => {
  const {uid} = socket
  let {theirid, slug, tid} = data

  theirid = parseInt(theirid, 10) || 0

  if (theirid) { // User Featured List
    const isSelf = parseInt(uid, 10) === parseInt(theirid, 10)

    if (!isSelf) throw new Error(`Cannot change another user's featured topics.`)
  } else { // Global List
    const isAdminOrGlobalMod = await User.isAdminOrGlobalMod(uid)

    if (!isAdminOrGlobalMod) throw new Error('[[error:no-privileges]]')
  }

  // Only a real topic the caller can read, so nobody can put made up or
  // hidden topics in a list. Local topics have whole number tids, and
  // ActivityPub topics have UUIDs.
  if (/^\d+$/.test(String(tid)) && parseInt(tid, 10) > 0) tid = parseInt(tid, 10)
  else if (!(typeof tid === 'string' && validator.isUUID(tid))) throw new Error('[[error:invalid-tid]]')
  if (!await Topics.exists(tid)) throw new Error('[[error:no-topic]]')
  const [readable] = await privileges.topics.filterTids('topics:read', [tid], uid)
  if (!readable) throw new Error('[[error:no-privileges]]')

  await featured.featureTopic(theirid, tid, slug)

  return
}

exports.setListSort = async (socket, data) => {
  const {uid} = socket
  let {theirid, slug, sort} = data

  theirid = parseInt(theirid, 10) || 0

  if (theirid) { // User Featured List
    const isSelf = parseInt(uid, 10) === parseInt(theirid, 10)

    if (!isSelf) throw new Error(`Cannot change another user's featured topics.`)
  } else { // Global List
    const isAdminOrGlobalMod = await User.isAdminOrGlobalMod(uid)

    if (!isAdminOrGlobalMod) throw new Error('[[error:no-privileges]]')
  }

  return await featured.setListSort(theirid, slug, sort)
}

exports.moveTopic = async (socket, data) => {
  const {uid} = socket
  let {theirid, slug, tid, offset, after, before} = data

  theirid = parseInt(theirid, 10) || 0

  if (theirid) { // User Featured List
    const isSelf = parseInt(uid, 10) === parseInt(theirid, 10)

    if (!isSelf) throw new Error(`Cannot change another user's featured topics.`)
  } else { // Global List
    const isAdminOrGlobalMod = await User.isAdminOrGlobalMod(uid)

    if (!isAdminOrGlobalMod) throw new Error('[[error:no-privileges]]')
  }

  // Only defined values, so moveTopic can tell which was given.
  const where = Object.fromEntries(Object.entries({offset, after, before}).filter(([, value]) => value !== undefined && value !== null))

  return await featured.moveTopic(theirid, slug, tid, where)
}

exports.unfeatureTopic = async (socket, data) => {
  const {tid, slug} = data
  const {uid} = socket
  let {theirid} = data

  theirid = parseInt(theirid, 10) || 0

  if (theirid) { // User Featured List
    const isSelf = parseInt(uid, 10) === parseInt(theirid, 10)

    if (!isSelf) throw new Error(`Cannot change another user's featured topics.`)
  } else { // Global List
    const isAdminOrGlobalMod = await User.isAdminOrGlobalMod(uid)

    if (!isAdminOrGlobalMod) throw new Error('[[error:no-privileges]]')
  }

  await featured.unfeatureTopic(theirid, tid, slug)

  return
}

exports.createList = async (socket, data) => {
  const {uid} = socket
  let {theirid, list} = data
  let isSelf = parseInt(uid, 10) === parseInt(theirid, 10)

  theirid = parseInt(theirid, 10) || 0

  if (theirid) { // User Featured List
    const isSelf = parseInt(uid, 10) === parseInt(theirid, 10)

    if (!isSelf) throw new Error(`Cannot change another user's featured topics.`)
  } else { // Global List
    const isAdminOrGlobalMod = await User.isAdminOrGlobalMod(uid)

    if (!isAdminOrGlobalMod) throw new Error('[[error:no-privileges]]')
  }

  return featured.createList(theirid, list)
}

exports.deleteList = async (socket, data) => {
  const {uid} = socket
  let {theirid, slug} = data
  let isSelf = parseInt(uid, 10) === parseInt(theirid, 10)

  theirid = parseInt(theirid, 10) || 0

  if (theirid) { // User Featured List
    const isSelf = parseInt(uid, 10) === parseInt(theirid, 10)

    if (!isSelf) throw new Error(`Cannot change another user's featured topics.`)
  } else { // Global List
    const isAdminOrGlobalMod = await User.isAdminOrGlobalMod(uid)

    if (!isAdminOrGlobalMod) throw new Error('[[error:no-privileges]]')
  }

  await featured.deleteList(theirid, slug)

  return
}

exports.setAutoFeature = async (socket, data) => {
  const {uid} = socket
  let {theirid, slug, autoFeature} = data
  let isSelf = parseInt(uid, 10) === parseInt(theirid, 10)

  theirid = parseInt(theirid, 10) || 0

  if (theirid) { // User Featured List
    const isSelf = parseInt(uid, 10) === parseInt(theirid, 10)

    if (!isSelf) throw new Error(`Cannot change another user's featured topics.`)
  } else { // Global List
    const isAdminOrGlobalMod = await User.isAdminOrGlobalMod(uid)

    if (!isAdminOrGlobalMod) throw new Error('[[error:no-privileges]]')
  }

  // Only local categories that exist and the caller can read, so nobody can
  // pull topics from hidden categories into their list, or make a global
  // set per made up cid. Remote (ActivityPub) cids aren't whole numbers.
  autoFeature = typeof autoFeature === 'string' ? autoFeature : ''
  let cids = [...new Set(autoFeature.replace(/ /g, '').split(',').filter(cid => /^\d+$/.test(cid)).map(cid => parseInt(cid, 10)).filter(cid => cid > 0))]
  const exists = await Categories.exists(cids)
  cids = cids.filter((cid, i) => exists[i])
  cids = await privileges.categories.filterCids('topics:read', cids, uid)

  await featured.setAutoFeature(theirid, slug, cids)

  return
}

// Each tag adds the list to a global set, read for every new or retagged
// topic. Far more than anyone follows, but it keeps a list from adding
// thousands.
const AUTOFEATURE_TAGS_MAX = 50

exports.setAutoFeatureTags = async (socket, data) => {
  const {uid} = socket
  let {theirid, slug, tags} = data

  theirid = parseInt(theirid, 10) || 0

  if (theirid) { // User Featured List
    const isSelf = parseInt(uid, 10) === parseInt(theirid, 10)

    if (!isSelf) throw new Error(`Cannot change another user's featured topics.`)
  } else { // Global List
    const isAdminOrGlobalMod = await User.isAdminOrGlobalMod(uid)

    if (!isAdminOrGlobalMod) throw new Error('[[error:no-privileges]]')
  }

  // Clean tags the way NodeBB does when they are saved on a topic.
  tags = typeof tags === 'string' ? tags : ''
  tags = tags.split(',').map(tag => utils.cleanUpTag(tag, meta.config.maximumTagLength)).filter(Boolean)
  tags = [...new Set(tags)]
  if (tags.length > AUTOFEATURE_TAGS_MAX) throw new Error(`[[fte:error.autofeature-too-many-tags, ${AUTOFEATURE_TAGS_MAX}]]`)

  await featured.setAutoFeatureTags(theirid, slug, tags)

  return tags
}

exports.setListPrivate = async (socket, data) => {
  const {uid} = socket
  let {theirid, slug} = data

  theirid = parseInt(theirid, 10) || 0

  // Only a user's own lists can be private.
  if (!theirid || parseInt(uid, 10) !== theirid) throw new Error('[[error:no-privileges]]')

  return await featured.setListPrivate(theirid, slug, !!data.isPrivate)
}

// Who can see a global list.
exports.setListAccess = async (socket, data) => {
  const {uid} = socket
  const {slug, access} = data || {}

  if (!await User.isAdminOrGlobalMod(uid)) throw new Error('[[error:no-privileges]]')

  return await featured.setListAccess(slug, access)
}

exports.setListDescription = async (socket, data) => {
  const {uid} = socket
  let {theirid, slug, description} = data || {}

  theirid = parseInt(theirid, 10) || 0
  await checkCanEdit(uid, theirid)

  return await featured.setListDescription(theirid, slug, description)
}

exports.setExpireDays = async (socket, data) => {
  const {uid} = socket
  let {theirid, slug, days} = data

  theirid = parseInt(theirid, 10) || 0

  if (theirid) { // User Featured List
    const isSelf = parseInt(uid, 10) === parseInt(theirid, 10)

    if (!isSelf) throw new Error(`Cannot change another user's featured topics.`)
  } else { // Global List
    const isAdminOrGlobalMod = await User.isAdminOrGlobalMod(uid)

    if (!isAdminOrGlobalMod) throw new Error('[[error:no-privileges]]')
  }

  return await featured.setExpireDays(theirid, slug, days)
}
