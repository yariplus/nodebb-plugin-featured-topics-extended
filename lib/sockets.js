// sockets.js

const User = require.main.require('./src/user')
const meta = require.main.require('./src/meta')
const utils = require.main.require('./src/utils')

const featured = require('./featured')

exports.getFeaturedTopics = async (socket, data) => {
  const {uid} = socket
  let {theirid, slug, page, size} = data

  theirid = parseInt(theirid, 10) || 0

  if (!await featured.canViewList(uid, theirid, slug)) throw new Error('[[error:no-privileges]]')

  // The list editor shows the whole list, expired topics too.
  const topics = await featured.getFeaturedTopicsBySlug(uid, theirid, slug, page, size, {expired: true, all: true})
  const list = await featured.getFeaturedTopicsListBySlug(uid, theirid, slug)

  return {list, topics}
}

exports.getFeaturedTopicsLists = async (socket, data) => {
  const {uid} = socket
  let {theirid} = data

  theirid = parseInt(theirid, 10) || 0

  let lists = await featured.getFeaturedTopicsLists(uid, theirid)

  return lists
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

  autoFeature = typeof autoFeature === 'string' ? autoFeature : ''
  autoFeature = autoFeature.replace(/ /g, '').split(',').map(cid => parseInt(cid, 10)).filter(cid => cid)

  await featured.setAutoFeature(theirid, slug, autoFeature)

  return
}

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
