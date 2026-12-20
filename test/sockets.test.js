const {test, beforeEach} = require('node:test')
const assert = require('node:assert/strict')

const {db, Topics, admins, users, unreadable, deniedPrivileges, lib} = require('./mocks')
const featured = lib('featured')
const sockets = lib('sockets')

const keys = () => [...db.dump().keys()].sort()
const tids = () => db.getSortedSetRange('fte:1:list:Blog:tids', 0, -1)

// User 1 and their Blog list, for the featuring tests.
const withBlog = async () => {
  users.add(1)
  await featured.createDefaultFeaturedList(1)
}

beforeEach(() => {
  db.reset()
  Topics.reset()
  admins.clear()
  users.clear()
  unreadable.clear()
  deniedPrivileges.clear()
})

test('reading lists makes none for ids that are not users', async () => {
  const guest = {uid: 0}

  await assert.rejects(sockets.getFeaturedTopicsLists(guest, {theirid: 123456789}), /no-user/)
  await assert.rejects(sockets.getFeaturedTopicsLists(guest, {theirid: -3}), /no-user/)
  await assert.rejects(sockets.getFeaturedTopics(guest, {theirid: -3, slug: 'blog'}), /no-user/)
  await assert.rejects(sockets.getFeaturedTopics(guest, {theirid: 123456789, slug: 'blog'}), /no-user/)

  assert.deepEqual(keys(), [])
})

test('reading a real user\'s lists gives their Blog', async () => {
  users.add(2)

  const lists = await sockets.getFeaturedTopicsLists({uid: 0}, {theirid: 2})

  assert.deepEqual(lists.map(list => list.name), ['Blog'])
})

test('without view:users, only a user\'s own lists can be read', async () => {
  users.add(1)
  users.add(2)
  await featured.createDefaultFeaturedList(2)
  deniedPrivileges.add('view:users')

  for (const uid of [0, 1]) {
    await assert.rejects(sockets.getFeaturedTopicsLists({uid}, {theirid: 2}), /no-privileges/)
    await assert.rejects(sockets.getFeaturedTopics({uid}, {theirid: 2, slug: 'blog'}), /no-privileges/)
  }

  const lists = await sockets.getFeaturedTopicsLists({uid: 2}, {theirid: 2})
  assert.deepEqual(lists.map(list => list.name), ['Blog'])
  const {topics} = await sockets.getFeaturedTopics({uid: 2}, {theirid: 2, slug: 'blog'})
  assert.deepEqual(topics, [])
})

test('without view:users, the global lists can still be read', async () => {
  deniedPrivileges.add('view:users')

  const lists = await sockets.getFeaturedTopicsLists({uid: 0}, {theirid: 0})
  assert.ok(lists.some(list => list.slug === 'news'))
  await sockets.getFeaturedTopics({uid: 0}, {theirid: 0, slug: 'news'})
})

test('a user can feature a topic they can read on their own list', async () => {
  await withBlog()
  Topics.add({tid: 5, timestamp: 1000})

  await sockets.featureTopic({uid: 1}, {theirid: 1, slug: 'blog', tid: '5'})

  assert.deepEqual(await tids(), ['5'])
})

test('an ActivityPub topic, with a UUID tid, can be featured', async () => {
  await withBlog()
  const tid = '6f1d3c2a-8b4e-4f7a-9c1d-2e3f4a5b6c7d'
  Topics.add({tid, timestamp: 1000})

  await sockets.featureTopic({uid: 1}, {theirid: 1, slug: 'blog', tid})

  assert.deepEqual(await tids(), [tid])
})

test('featuring needs a positive whole tid or a UUID', async () => {
  await withBlog()
  Topics.add({tid: 5, timestamp: 1000})

  for (const tid of [undefined, null, '', 'junk', '5abc', '-5', '0', 0, 1.5, '5.0', {}]) {
    await assert.rejects(sockets.featureTopic({uid: 1}, {theirid: 1, slug: 'blog', tid}), /invalid-tid/)
  }

  assert.deepEqual(await tids(), [])
  assert.equal(await db.exists('tid:junk:featured'), false)
})

test('featuring a topic that does not exist is refused', async () => {
  await withBlog()
  await featured.setListSort(1, 'blog', 'manual')

  await assert.rejects(sockets.featureTopic({uid: 1}, {theirid: 1, slug: 'blog', tid: 99}), /no-topic/)

  assert.deepEqual(await tids(), [])
  assert.equal(await db.exists('tid:99:featured'), false)
})

test('featuring a topic the user cannot read is refused', async () => {
  await withBlog()
  Topics.add({tid: 5, timestamp: 1000})
  unreadable.add('5')

  await assert.rejects(sockets.featureTopic({uid: 1}, {theirid: 1, slug: 'blog', tid: 5}), /no-privileges/)

  assert.deepEqual(await tids(), [])
})
