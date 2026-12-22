const {test, beforeEach} = require('node:test')
const assert = require('node:assert/strict')

const {db, Topics, users, ignored, lib} = require('./mocks')
const featured = lib('featured')

// The NodeBB modules only the unread page uses, for its own tests.
const main = require.main
const mocked = main.require
const pageStubs = {
  './src/privileges': {topics: {filterTids: async (privilege, tids) => tids}},
  './src/pagination': {create: () => ({})},
  './src/controllers/helpers': {notAllowed: () => 'not allowed', buildBreadcrumbs: crumbs => crumbs},
  './src/controllers/404': {handle404: () => '404'},
}
main.require = id => Object.prototype.hasOwnProperty.call(pageStubs, id) ? pageStubs[id] : mocked(id)

const User = main.require('./src/user')
User.getSettings = async () => ({topicsPerPage: 20})

// Topics read by the reader. The rest are unread.
const read = new Set()
Topics.hasReadTopics = async tids => tids.map(tid => read.has(String(tid)))
Topics.getTopicsByTids = Topics.getTopics

const unread = lib('unread')

beforeEach(() => {
  db.reset()
  Topics.reset()
  read.clear()
  users.clear()
  for (const set of Object.values(ignored)) set.clear()
})

const featureAll = async (list, tids) => {
  for (const tid of tids) await featured.featureTopic(1, tid, list.toLowerCase())
}

test('the unread page checks the most recently active topics, in the list order', async () => {
  // Oldest topics first, but the oldest has the newest reply.
  Topics.add({tid: 1, timestamp: 1000, lastposttime: 9000})
  Topics.add({tid: 2, timestamp: 2000, lastposttime: 2000})
  Topics.add({tid: 3, timestamp: 3000, lastposttime: 3000})
  Topics.add({tid: 4, timestamp: 4000, lastposttime: 4000})
  await featured.createList(1, 'Picks')
  await featureAll('Picks', [1, 2, 3, 4])
  await featured.setListSort(1, 'picks', 'oldest')

  assert.deepEqual(await featured.getFeaturedTids(1, 'Picks', 0, 1), ['1', '2'])
  assert.deepEqual(await featured.getRecentlyActiveTids(1, 'Picks', 2), ['1', '4'])
})

test('a manual list checks its newest topics, not its first ones', async () => {
  Topics.add({tid: 1, timestamp: 1000})
  Topics.add({tid: 2, timestamp: 2000})
  Topics.add({tid: 3, timestamp: 3000})
  await featured.createList(1, 'Picks')
  await featured.setListSort(1, 'picks', 'manual')
  // In a Manual list each topic featured goes on top, so the oldest ends up first.
  await featureAll('Picks', [3, 2, 1])

  assert.deepEqual(await featured.getFeaturedTids(1, 'Picks', 0, -1), ['1', '2', '3'])
  assert.deepEqual(await featured.getRecentlyActiveTids(1, 'Picks', 2), ['2', '3'])
})

test('a short list is checked whole', async () => {
  Topics.add({tid: 1, timestamp: 1000})
  Topics.add({tid: 2, timestamp: 2000})
  await featured.createList(1, 'Picks')
  await featureAll('Picks', [1, 2])

  assert.deepEqual(await featured.getRecentlyActiveTids(1, 'Picks', 5), ['2', '1'])
})

test('the unread page of a long oldest first list shows a new topic at its end', async () => {
  // One more topic than the page checks, all read but the newest, which an
  // oldest first list puts last.
  const tids = Array.from({length: 1001}, (_, i) => i + 1)
  tids.forEach(tid => Topics.add({tid, timestamp: tid * 1000, lastposttime: tid * 1000}))
  tids.slice(0, -1).forEach(tid => read.add(String(tid)))
  await featured.createList(0, 'Picks')
  await db.sortedSetAdd('fte:0:list:Picks:tids', tids.map(tid => tid * 1000), tids)
  await featured.setListSort(0, 'picks', 'oldest')

  let rendered
  const res = {render: (template, data) => { rendered = data }}
  await unread.renderUnreadPage({uid: 1, params: {listslug: 'picks'}, query: {}}, res)

  assert.equal(rendered.topicCount, 1)
  assert.deepEqual(rendered.topics.map(topic => topic.tid), [1001])
})

test('guests and spiders get no unread page', async () => {
  Topics.add({tid: 1, timestamp: 1000})
  await featured.createList(0, 'Picks')
  await featured.featureTopic(0, 1, 'picks')

  const res = {render: () => assert.fail('rendered the page')}
  for (const uid of [0, -1]) {
    assert.equal(await unread.renderUnreadPage({uid, params: {listslug: 'picks'}, query: {}}, res), 'not allowed')
  }
})

test('ignored topics, topics in ignored categories and those of blocked users are not unread', async () => {
  Topics.add({tid: 1, timestamp: 1000, cid: 1, uid: 7})
  Topics.add({tid: 2, timestamp: 2000, cid: 1, uid: 7})
  Topics.add({tid: 3, timestamp: 3000, cid: 2, uid: 7})
  Topics.add({tid: 4, timestamp: 4000, cid: 1, uid: 8})
  await featured.createList(0, 'Picks')
  for (const tid of [1, 2, 3, 4]) await featured.featureTopic(0, tid, 'picks')
  ignored.tids.add('1:2')
  ignored.cids.add('1:2')
  ignored.uids.add('1:8')

  let rendered
  const res = {render: (template, data) => { rendered = data }}
  await unread.renderUnreadPage({uid: 1, params: {listslug: 'picks'}, query: {}}, res)
  assert.deepEqual(rendered.topics.map(topic => topic.tid), [1])

  await unread.renderUnreadPage({uid: 2, params: {listslug: 'picks'}, query: {}}, res)
  assert.equal(rendered.topicCount, 4)
})

test('a user\'s Blog has an unread page before anything else made the list', async () => {
  users.add(3)
  User.getUidByUserslug = async slug => slug === 'sam' ? 3 : null
  User.getUserField = async () => 'sam'

  let rendered
  const res = {render: (template, data) => { rendered = data }}
  await unread.renderUnreadPage({uid: 3, params: {userslug: 'sam', listslug: 'blog'}, query: {}}, res)

  assert.equal(rendered.topicCount, 0)
})

test('the text of a deleted post is not shown as a topic\'s teaser', async () => {
  const topics = [
    {tid: 1, teaser: {pid: 11, content: 'Secret'}, post: {pid: 11, deleted: 1}},
    {tid: 2, teaser: {pid: 12, content: 'Shown'}, post: {pid: 12}},
    {tid: 3, teaser: null},
  ]
  topics.slice(0, 2).forEach(topic => Topics.add({timestamp: 1000, ...topic}))

  await featured.hideDeletedTeasers(topics)
  assert.deepEqual(topics.map(topic => topic.teaser && topic.teaser.content), [null, 'Shown', null])
})
