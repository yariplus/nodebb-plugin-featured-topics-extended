// sockets.js

const validator = require.main.require('validator')

const User = require.main.require('./src/user')
const Topics = require.main.require('./src/topics')
const Categories = require.main.require('./src/categories')
const privileges = require.main.require('./src/privileges')
const meta = require.main.require('./src/meta')
const utils = require.main.require('./src/utils')

const featured = require('./featured')
const i18n = require('./i18n')
const settings = require('./settings')
const styles = require('./styles')

// Throws unless uid is allowed to edit theirid's lists. Users can edit their
// own, and admins and global moderators can edit the global lists.
const checkCanEdit = async (uid, theirid) => {
  if (theirid) {
    if (parseInt(uid, 10) !== parseInt(theirid, 10)) throw new Error(`Cannot change another user's featured topics.`)
  } else if (!await User.isAdminOrGlobalMod(uid)) {
    throw new Error('[[error:no-privileges]]')
  }
}

// Same check as above, but returns a boolean instead of throwing.
const canEdit = (uid, theirid) => checkCanEdit(uid, theirid).then(() => true, () => false)

// What a list looks like to someone who can't edit it. The custom template,
// auto-feature categories and tags, expiry and other settings are left out,
// since only the editor needs them.
const VIEWER_FIELDS = ['name', 'slug', 'userTitle', 'description', 'isPrivate', 'access']
const forViewer = list => Object.fromEntries(VIEWER_FIELDS.filter(field => list[field] !== undefined).map(field => [field, list[field]]))

// Non-admins can only use custom templates if the ACP setting allows it.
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
  if (String(template || '').length > styles.TEMPLATE_MAX) throw new Error(`[[fte:error.custom-template-too-long, ${styles.TEMPLATE_MAX}]]`)
  // Check admins' templates too, since they're all rendered and sanitized the same way.
  styles.checkUserTemplate(template)
  await styles.tryTemplate(template)

  await featured.setCustomTemplate(theirid, slug, template)
}

// Throws unless theirid is the forum (0) or a real user, so nobody can create
// lists for made up ids just by reading them.
const checkTheirid = async (theirid) => {
  if (theirid < 0 || (theirid && !await User.exists(theirid))) throw new Error('[[error:no-user]]')
}

// Throws unless uid can see theirid's lists, same rules as profile pages.
const checkCanViewUser = async (uid, theirid) => {
  if (theirid && !await featured.canViewUser(uid, theirid)) throw new Error('[[error:no-privileges]]')
}

exports.getFeaturedTopics = async (socket, data) => {
  const {uid} = socket
  let {theirid, slug, page, size} = data || {}

  theirid = parseInt(theirid, 10) || 0
  await checkTheirid(theirid)
  await checkCanViewUser(uid, theirid)

  // The list can be gone, say deleted in another tab. Only its editors are told.
  const isEditor = await canEdit(uid, theirid)
  if (isEditor && !await featured.getListNameBySlug(theirid, slug)) throw new Error(`List ${slug} does not exist.`)
  if (!await featured.canViewList(uid, theirid, slug)) throw new Error('[[error:no-privileges]]')
  if (!theirid && !await featured.canOpenGlobalPages(uid)) throw new Error('[[error:no-privileges]]')
  if (featured.isNewsHiddenFrom(uid, theirid, slug)) throw new Error('[[error:no-privileges]]')

  const list = await featured.getFeaturedTopicsListBySlug(uid, theirid, slug)

  // The list editor gets the whole list, including expired and deleted
  // topics. Everyone else gets a page of what the list's own page would show.
  if (isEditor) {
    const topics = await featured.getFeaturedTopicsBySlug(uid, theirid, slug, page, size, {expired: true, deleted: true, all: true})
    await i18n.translateNames(topics, await i18n.getLanguage(uid))
    return {list, topics}
  }

  const topics = await featured.getFeaturedTopicsBySlug(uid, theirid, slug, page, Math.min(parseInt(size, 10) || 0, 100))
  await i18n.translateNames(topics, await i18n.getLanguage(uid))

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

// Returns tid as a local tid (a positive integer) or an ActivityPub tid (a
// UUID), or throws if it's neither.
const parseTid = (tid) => {
  if (/^\d+$/.test(String(tid)) && parseInt(tid, 10) > 0) return parseInt(tid, 10)
  if (typeof tid === 'string' && validator.isUUID(tid)) return tid
  throw new Error('[[error:invalid-tid]]')
}

exports.featureTopic = async (socket, data) => {
  const {uid} = socket
  let {theirid, slug, tid} = data || {}

  theirid = parseInt(theirid, 10) || 0
  await checkCanEdit(uid, theirid)

  // Only allow real topics the caller can read, so nobody can add fake or
  // hidden topics to a list.
  tid = parseTid(tid)
  if (!await Topics.exists(tid)) throw new Error('[[error:no-topic]]')
  const [readable] = await privileges.topics.filterTids('topics:read', [tid], uid)
  if (!readable) throw new Error('[[error:no-privileges]]')

  await featured.featureTopic(theirid, tid, slug)

  return
}

exports.setListSort = async (socket, data) => {
  const {uid} = socket
  let {theirid, slug, sort} = data || {}

  theirid = parseInt(theirid, 10) || 0
  await checkCanEdit(uid, theirid)

  return await featured.setListSort(theirid, slug, sort)
}

exports.moveTopic = async (socket, data) => {
  const {uid} = socket
  let {theirid, slug, tid, offset, after, before} = data || {}

  theirid = parseInt(theirid, 10) || 0
  await checkCanEdit(uid, theirid)
  tid = parseTid(tid)

  // Only pass along values that are set, so moveTopic can tell which one was given.
  const where = Object.fromEntries(Object.entries({offset, after, before}).filter(([, value]) => value !== undefined && value !== null))

  return await featured.moveTopic(theirid, slug, tid, where)
}

exports.unfeatureTopic = async (socket, data) => {
  const {uid} = socket
  let {theirid, slug, tid} = data || {}

  theirid = parseInt(theirid, 10) || 0
  await checkCanEdit(uid, theirid)
  tid = parseTid(tid)

  await featured.unfeatureTopic(theirid, tid, slug)

  return
}

exports.createList = async (socket, data) => {
  const {uid} = socket
  let {theirid, list} = data || {}

  theirid = parseInt(theirid, 10) || 0
  await checkCanEdit(uid, theirid)

  return featured.createList(theirid, list)
}

exports.deleteList = async (socket, data) => {
  const {uid} = socket
  let {theirid, slug} = data || {}

  theirid = parseInt(theirid, 10) || 0
  await checkCanEdit(uid, theirid)

  await featured.deleteList(theirid, slug)

  return
}

// Two people can have the same global list open in the editor. `was` is what
// the editor showed before `picked` was chosen, so only what this user ticked
// or unticked changes, and what someone else did to the list since then stays.
// Everything is a string here.
const getChanges = (picked, was, saved) => {
  was = typeof was === 'string' ? was.split(',') : saved
  return {
    add: picked.filter(value => !was.includes(value) && !saved.includes(value)),
    remove: saved.filter(value => !picked.includes(value) && was.includes(value)),
  }
}

// Runs the changes to one list in the order they came in. What a change does
// depends on what's saved, so it has to wait until the one before it is.
const changing = new Map()
const inTurn = async (theirid, slug, change) => {
  const key = `${theirid}:${slug}`
  const turn = (changing.get(key) || Promise.resolve()).catch(() => {}).then(change)
  changing.set(key, turn)
  try {
    return await turn
  } finally {
    if (changing.get(key) === turn) changing.delete(key)
  }
}

// Returns the categories the list has now, without any the user can't read.
exports.setAutoFeature = async (socket, data) => {
  const {uid} = socket
  let {theirid, slug, autoFeature, was} = data || {}

  theirid = parseInt(theirid, 10) || 0

  return await inTurn(theirid, slug, async () => {
    await checkCanEdit(uid, theirid)

    // Only allow local categories that exist and that the caller can read.
    // Otherwise someone could pull topics from hidden categories into their
    // list, or create a global set for any made up cid. Remote (ActivityPub)
    // cids aren't integers.
    autoFeature = typeof autoFeature === 'string' ? autoFeature : ''
    let cids = [...new Set(autoFeature.replace(/ /g, '').split(',').filter(cid => /^\d+$/.test(cid)).map(cid => parseInt(cid, 10)).filter(cid => cid > 0))]
    const exists = await Categories.exists(cids)
    cids = cids.filter((cid, i) => exists[i])
    const getReadable = async cids => (await privileges.categories.filterCids('topics:read', cids, uid)).map(String)
    const picked = await getReadable(cids)

    // An admin may have picked categories for a global list that a global
    // moderator can't read. The editor doesn't show those, so keep them instead
    // of treating them as unticked. On a user's own list they're dropped.
    const saved = (await featured.getAutoFeature(theirid, slug)).map(String)
    const readable = await getReadable(saved)
    const hidden = theirid ? saved.filter(cid => !readable.includes(cid)) : []
    const {add, remove} = getChanges(picked, was, readable)

    await featured.changeAutoFeature(theirid, slug, {add, remove: remove.concat(hidden)})

    return await getReadable(await featured.getAutoFeature(theirid, slug))
  })
}

// Each tag adds the list to a global set that gets read for every new or
// retagged topic. The limit is far more than anyone needs, but it stops a
// list from adding thousands.
const AUTOFEATURE_TAGS_MAX = 50

// Returns the tags the list has now.
exports.setAutoFeatureTags = async (socket, data) => {
  const {uid} = socket
  let {theirid, slug, tags, was} = data || {}

  theirid = parseInt(theirid, 10) || 0

  return await inTurn(theirid, slug, async () => {
    await checkCanEdit(uid, theirid)

    // Clean the tags the same way NodeBB does when saving them on a topic.
    tags = typeof tags === 'string' ? tags : ''
    tags = [...new Set(tags.split(',').map(tag => utils.cleanUpTag(tag, meta.config.maximumTagLength)).filter(Boolean))]

    const saved = await featured.getAutoFeatureTags(theirid, slug)
    const {add, remove} = getChanges(tags, was, saved)
    if (add.length && saved.length + add.length - remove.length > AUTOFEATURE_TAGS_MAX) throw new Error(`[[fte:error.autofeature-too-many-tags, ${AUTOFEATURE_TAGS_MAX}]]`)

    await featured.changeAutoFeatureTags(theirid, slug, {add, remove})

    return await featured.getAutoFeatureTags(theirid, slug)
  })
}

exports.setListPrivate = async (socket, data) => {
  const {uid} = socket
  let {theirid, slug, isPrivate} = data || {}

  theirid = parseInt(theirid, 10) || 0

  // Only user lists can be private.
  if (!theirid || parseInt(uid, 10) !== theirid) throw new Error('[[error:no-privileges]]')

  return await featured.setListPrivate(theirid, slug, !!isPrivate)
}

// Sets who can see a global list.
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
  let {theirid, slug, days} = data || {}

  theirid = parseInt(theirid, 10) || 0
  await checkCanEdit(uid, theirid)

  return await featured.setExpireDays(theirid, slug, days)
}
