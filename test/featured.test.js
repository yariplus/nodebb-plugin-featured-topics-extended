const {test, beforeEach} = require('node:test')
const assert = require('node:assert/strict')

const {db, Topics, lib} = require('./mocks')
const featured = lib('featured')

const keys = () => [...db.dump().keys()].sort()

beforeEach(() => {
  db.reset()
  Topics.reset()
})

test('a user gets a Blog list, and the forum a News list', async () => {
  const userLists = await featured.getFeaturedTopicsLists(0, 2)
  const forumLists = await featured.getFeaturedTopicsLists(0, 0)

  assert.deepEqual(userLists.map(list => list.name), ['Blog'])
  assert.deepEqual(forumLists.map(list => list.name), ['News'])
  assert.equal(await featured.getListNameBySlug(2, 'blog'), 'Blog')
})

test('list names are escaped for display', async () => {
  await featured.createList(1, 'Tips & <b>Tricks</b>')

  const list = await featured.getFeaturedTopicsListBySlug(0, 1, 'tips-btricksb')

  assert.equal(list.name, 'Tips & <b>Tricks</b>')
  assert.equal(list.userTitle, 'Tips &amp; &lt;b&gt;Tricks&lt;/b&gt;')
})

test('featuring and unfeaturing a topic', async () => {
  Topics.add({tid: 5, timestamp: 1000})
  await featured.createList(1, 'Picks')

  await featured.featureTopic(1, 5, 'Picks')

  assert.deepEqual(await db.getSortedSetRange('fte:1:list:Picks:tids', 0, -1), ['5'])
  assert.deepEqual(await db.getSortedSetRange('tid:5:featured', 0, -1), ['1:Picks'])
  assert.equal(await featured.countFeaturedTopics(1, 'Picks'), 1)

  await featured.unfeatureTopic(1, 5, 'picks')

  assert.equal(await db.exists('fte:1:list:Picks:tids'), false)
  assert.equal(await db.exists('tid:5:featured'), false)
})

test('featuring into a list that does not exist does nothing', async () => {
  Topics.add({tid: 5})

  await featured.featureTopic(1, 5, 'nope')

  assert.equal(await db.exists('tid:5:featured'), false)
})

test('topics come newest first, a page at a time', async () => {
  await featured.createList(1, 'Picks')
  for (let tid = 1; tid <= 5; tid++) {
    Topics.add({tid, timestamp: tid * 1000})
    await featured.featureTopic(1, tid, 'picks')
  }

  const page1 = await featured.getFeaturedTopicsBySlug(0, 1, 'picks', 1, 2)
  const page3 = await featured.getFeaturedTopicsBySlug(0, 1, 'picks', 3, 2)

  assert.deepEqual(page1.map(topic => topic.tid), [5, 4])
  assert.deepEqual(page3.map(topic => topic.tid), [1])
  assert.equal(page1[0].post.pid, 5)
  assert.equal(page1[0].replies, 0)
})

test('deleted topics are left out', async () => {
  await featured.createList(1, 'Picks')
  Topics.add({tid: 1, timestamp: 1000})
  Topics.add({tid: 2, timestamp: 2000, deleted: 1})
  await featured.featureTopic(1, 1, 'picks')
  await featured.featureTopic(1, 2, 'picks')

  const topics = await featured.getFeaturedTopicsBySlug(0, 1, 'picks', 1, 10)

  assert.deepEqual(topics.map(topic => topic.tid), [1])
})

test('expired topics are hidden, but kept and marked for the editor', async () => {
  const DAY = 24 * 60 * 60 * 1000
  await featured.createList(1, 'Picks')
  Topics.add({tid: 1, timestamp: Date.now() - 10 * DAY})
  Topics.add({tid: 2, timestamp: Date.now() - DAY})
  await featured.featureTopic(1, 1, 'picks')
  await featured.featureTopic(1, 2, 'picks')

  assert.equal(await featured.setExpireDays(1, 'picks', '7'), 7)

  const shown = await featured.getFeaturedTopicsBySlug(0, 1, 'picks', 1, 10)
  const all = await featured.getFeaturedTopicsBySlug(0, 1, 'picks', 1, 10, {expired: true})

  assert.deepEqual(shown.map(topic => topic.tid), [2])
  assert.equal(await featured.countFeaturedTopics(1, 'Picks'), 1)
  assert.deepEqual(all.map(topic => [topic.tid, topic.expired]), [[2, false], [1, true]])

  await featured.setExpireDays(1, 'picks', '')
  assert.equal(await featured.countFeaturedTopics(1, 'Picks'), 2)
})

test('a negative or invalid expiry means no expiry', async () => {
  await featured.createList(1, 'Picks')

  assert.equal(await featured.setExpireDays(1, 'picks', -3), 0)
  assert.equal(await featured.setExpireDays(1, 'picks', 'soon'), 0)
  await assert.rejects(featured.setExpireDays(1, 'nope', 3))
})

test('changing auto-feature categories replaces the old ones (#74)', async () => {
  await featured.createList(1, 'Picks')

  await featured.setAutoFeature(1, 'picks', [3, 4])
  assert.deepEqual(await featured.getAutoFeature(1, 'picks'), ['3', '4'])
  assert.deepEqual(await featured.getAutoFeatureLists(3, []), ['1:Picks'])

  await featured.setAutoFeature(1, 'picks', [4])
  assert.deepEqual(await featured.getAutoFeature(1, 'picks'), ['4'])
  assert.deepEqual(await featured.getAutoFeatureLists(3, []), [])
  assert.deepEqual(await featured.getAutoFeatureLists(4, []), ['1:Picks'])
})

test('auto-feature lists are found by category or tag, once each', async () => {
  await featured.createList(1, 'Picks')
  await featured.createList(0, 'News')
  await featured.setAutoFeature(1, 'picks', [3])
  await featured.setAutoFeatureTags(1, 'picks', ['guide'])
  await featured.setAutoFeatureTags(0, 'news', ['guide', 'release'])

  assert.deepEqual((await featured.getAutoFeatureLists(3, ['guide'])).sort(), ['0:News', '1:Picks'])
  assert.deepEqual(await featured.getAutoFeatureLists(0, ['release']), ['0:News'])

  await featured.setAutoFeatureTags(0, 'news', [])
  assert.deepEqual(await featured.getAutoFeatureLists(0, ['guide', 'release']), ['1:Picks'])
})

test('deleting a list removes everything it stored (#75)', async () => {
  await featured.createDefaultFeaturedList(1)
  const before = keys()

  Topics.add({tid: 5})
  await featured.createList(1, 'Picks')
  await featured.featureTopic(1, 5, 'picks')
  await featured.featureTopic(1, 5, 'blog')
  await featured.setAutoFeature(1, 'picks', [3])
  await featured.setAutoFeatureTags(1, 'picks', ['guide'])
  await featured.setExpireDays(1, 'picks', 7)

  await featured.deleteList(1, 'picks')

  assert.deepEqual(keys(), [...before, 'fte:1:list:Blog:tids', 'tid:5:featured'].sort())
  assert.deepEqual(await db.getSortedSetRange('tid:5:featured', 0, -1), ['1:Blog'])
  assert.equal(await featured.getListNameBySlug(1, 'picks'), null)
  assert.deepEqual(await featured.getAutoFeatureLists(3, ['guide']), [])
})

test('the Blog and News lists cannot be deleted', async () => {
  await featured.createDefaultFeaturedList(1)
  await featured.createDefaultFeaturedList(0)

  await featured.deleteList(1, 'blog')
  await featured.deleteList(0, 'news')

  assert.equal(await featured.getListNameBySlug(1, 'blog'), 'Blog')
  assert.equal(await featured.getListNameBySlug(0, 'news'), 'News')
})

test('deleting a list that does not exist does nothing', async () => {
  await featured.createDefaultFeaturedList(1)
  const before = keys()

  await featured.deleteList(1, 'nope')

  assert.deepEqual(keys(), before)
})
