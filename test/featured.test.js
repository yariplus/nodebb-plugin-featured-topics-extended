const {test, beforeEach} = require('node:test')
const assert = require('node:assert/strict')

const {db, Topics, admins, users, unreadable, ignored, languages, stubs, lib} = require('./mocks')
const featured = lib('featured')
const i18n = lib('i18n')

const keys = () => [...db.dump().keys()].sort()

// Lists made before 0.13 could have colons in their names, which new lists
// can't. Write one the way createList used to.
const createOldList = async (theirid, list, slug) => {
  await db.sortedSetAdd(`fte:${theirid}:lists`, Date.now(), list)
  await db.sortedSetAdd(`fte:${theirid}:lists:bytopics`, 0, list)
  await db.sortedSetAdd(`fte:${theirid}:lists:byslug`, 0, `${slug}:${list}`)
  await db.setObjectField(`fte:${theirid}:lists:slugs`, slug, list)
  await db.setObject(`fte:${theirid}:list:${list}`, {name: list, topics: 0, slug, created: Date.now()})
}

beforeEach(() => {
  db.reset()
  Topics.reset()
  unreadable.clear()
  ignored.uids.clear()
  languages.clear()
  // The users the tests use.
  users.clear()
  users.add(1)
  users.add(2)
})

test('a user gets a Blog list, and the forum a News list', async () => {
  const userLists = await featured.getFeaturedTopicsLists(0, 2)
  const forumLists = await featured.getFeaturedTopicsLists(0, 0)

  assert.deepEqual(userLists.map(list => list.name), ['Blog'])
  assert.deepEqual(forumLists.map(list => list.name), ['News'])
  assert.equal(await featured.getListNameBySlug(2, 'blog'), 'Blog')
})

test('no default list is made for ids that are not users', async () => {
  for (const theirid of [123456789, -1, '-5']) {
    assert.deepEqual(await featured.getFeaturedTopicsLists(0, theirid), [])
  }

  assert.deepEqual(keys(), [])
})

test('list names are escaped for display', async () => {
  await featured.createList(1, 'Tips & <b>Tricks</b>')

  const list = await featured.getFeaturedTopicsListBySlug(0, 1, 'tips-btricksb')

  assert.equal(list.name, 'Tips & <b>Tricks</b>')
  assert.equal(list.userTitle, 'Tips &amp; &lt;b&gt;Tricks&lt;/b&gt;')
})

test('a list name is trimmed', async () => {
  assert.deepEqual(await featured.createList(1, '  Picks  '), {name: 'Picks', slug: 'picks'})
  assert.equal(await featured.getListNameBySlug(1, 'picks'), 'Picks')
})

test('a list name whose slug is taken is refused, and the old list kept', async () => {
  await featured.createDefaultFeaturedList(2)
  Topics.add({tid: 5})
  await featured.featureTopic(2, 5, 'blog')
  const before = keys()

  for (const name of ['Blog', 'Blog!', 'BLOG', ' blog ']) {
    await assert.rejects(featured.createList(2, name), {message: '[[fte:error.list-name-taken]]'})
  }

  assert.deepEqual(keys(), before)
  assert.equal(await featured.getListNameBySlug(2, 'blog'), 'Blog')
  assert.equal(await featured.countFeaturedTopics(2, 'Blog'), 1)

  // Another owner can still use the name.
  await featured.createList(3, 'Blog!')
})

test('a list name with a colon is refused before anything is written', async () => {
  await featured.createList(1, 'Games')
  Topics.add({tid: 5})
  await featured.featureTopic(1, 5, 'games')
  const before = keys()

  await assert.rejects(featured.createList(1, 'Games:tids'), {message: '[[fte:error.list-name-colon]]'})

  assert.deepEqual(keys(), before)
  assert.deepEqual(await db.getSortedSetRange('fte:1:list:Games:tids', 0, -1), ['5'])
})

test('an empty list name, or one without a slug, is refused', async () => {
  const before = keys()

  for (const name of [undefined, null, 5, {}, '', '   ']) {
    await assert.rejects(featured.createList(1, name), {message: '[[fte:error.list-name-empty]]'})
  }
  await assert.rejects(featured.createList(1, '!!!'), {message: '[[fte:error.list-name-no-slug]]'})

  assert.deepEqual(keys(), before)
})

test('the default list is not made over a list that took its slug', async () => {
  // Older versions let a list take the Blog list's slug.
  await db.sortedSetAdd('fte:2:lists', 1, 'BLOG')
  await db.setObjectField('fte:2:lists:slugs', 'blog', 'BLOG')
  await db.setObject('fte:2:list:BLOG', {name: 'BLOG', slug: 'blog', topics: 0, created: 1})

  const lists = await featured.getFeaturedTopicsLists(0, 2)

  assert.deepEqual(lists.map(list => list.name), ['BLOG'])
})

test('featuring and unfeaturing a topic', async () => {
  Topics.add({tid: 5, timestamp: 1000})
  await featured.createList(1, 'Picks')

  await featured.featureTopic(1, 5, 'picks')

  assert.deepEqual(await db.getSortedSetRange('fte:1:list:Picks:tids', 0, -1), ['5'])
  assert.deepEqual(await db.getSortedSetRange('tid:5:featured', 0, -1), ['1:Picks'])
  assert.equal(await featured.countFeaturedTopics(1, 'Picks'), 1)

  await featured.unfeatureTopic(1, 5, 'picks')

  assert.equal(await db.exists('fte:1:list:Picks:tids'), false)
  assert.equal(await db.exists('tid:5:featured'), false)
})

test('featuring into a list that does not exist throws, but auto-featuring only skips it', async () => {
  Topics.add({tid: 5, timestamp: 1000})

  await assert.rejects(featured.featureTopic(1, 5, 'nope'), /List nope does not exist/)
  await featured.autoFeatureTopic(1, 5, 'nope')

  assert.equal(await db.exists('tid:5:featured'), false)
})

test('featuring a topic that does not exist writes nothing', async () => {
  Topics.add({tid: 1, timestamp: 1000})
  await featured.createList(1, 'Picks')
  await featured.setListSort(1, 'picks', 'manual')
  await featured.featureTopic(1, 1, 'picks')
  const before = keys()

  await featured.featureTopic(1, 99, 'picks')
  await featured.featureTopic(1, 'junk', 'picks')

  assert.deepEqual(keys(), before)
  assert.deepEqual(await db.getSortedSetRange('fte:1:list:Picks:tids', 0, -1), ['1'])
  assert.equal(await featured.countFeaturedTopics(1, 'Picks'), 1)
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

test('lists keep auto-featuring a tag an admin renames (#189)', async () => {
  await featured.createList(1, 'Picks')
  await featured.createList(0, 'News')
  await featured.setAutoFeatureTags(1, 'picks', ['release'])
  await featured.setAutoFeatureTags(0, 'news', ['guide', 'release'])

  const renamed = []
  Topics.renameTags = async data => {
    if (data[0].value === 'broken') throw new Error('broken')
    renamed.push(...data)
  }

  try {
    featured.followTagRenames()
    const wrapped = Topics.renameTags
    featured.followTagRenames()
    assert.equal(Topics.renameTags, wrapped, 'wrapped once')

    // Nothing to rename to, as for NodeBB.
    await Topics.renameTags([{value: 'release', newName: ' '}, {value: 'release', newName: 'Release'}])
    assert.deepEqual((await featured.getAutoFeatureLists(0, ['release'])).sort(), ['0:News', '1:Picks'])

    // Cleaned up as NodeBB does, and renamed twice.
    await Topics.renameTags([{value: 'release', newName: 'draft'}, {value: 'draft', newName: ' Releases'}])
    assert.equal(renamed.length, 4)
    assert.deepEqual(await featured.getAutoFeatureLists(0, ['release', 'draft']), [])
    assert.deepEqual((await featured.getAutoFeatureLists(0, ['releases'])).sort(), ['0:News', '1:Picks'])
    assert.deepEqual((await featured.getAutoFeatureTags(0, 'news')).sort(), ['guide', 'releases'])

    // Into a tag the list has already.
    await Topics.renameTags([{value: 'guide', newName: 'releases'}])
    assert.deepEqual(await featured.getAutoFeatureTags(0, 'news'), ['releases'])
    assert.deepEqual((await featured.getAutoFeatureLists(0, ['releases'])).sort(), ['0:News', '1:Picks'])

    // What was renamed before an error stays renamed.
    await assert.rejects(Topics.renameTags([{value: 'releases', newName: 'news'}, {value: 'broken', newName: 'x'}]), /broken/)
    assert.deepEqual(await featured.getAutoFeatureTags(1, 'picks'), ['news'])
  } finally {
    delete Topics.renameTags
  }
})

test('deleting a list removes everything it stored (#75)', async () => {
  await featured.createDefaultFeaturedList(1)
  const before = keys()

  Topics.add({tid: 5})
  await featured.createList(1, 'Picks')
  await featured.featureTopic(1, 5, 'picks')
  await featured.featureTopic(1, 5, 'blog')
  Topics.add({tid: 6})
  await featured.featureTopic(1, 6, 'picks')
  await featured.unfeatureTopic(1, 6, 'picks')
  await featured.setAutoFeature(1, 'picks', [3])
  await featured.setAutoFeatureTags(1, 'picks', ['guide'])
  await featured.setExpireDays(1, 'picks', 7)

  await featured.deleteList(1, 'picks')

  assert.deepEqual(keys(), [...before, 'fte:1:list:Blog:tids', 'tid:5:featured'].sort())
  assert.deepEqual(await db.getSortedSetRange('tid:5:featured', 0, -1), ['1:Blog'])
  assert.equal(await featured.getListNameBySlug(1, 'picks'), null)
  assert.deepEqual(await featured.getAutoFeatureLists(3, ['guide']), [])
})

test('a new list does not get what an old deleted list of the same name left', async () => {
  Topics.add({tid: 5})
  await featured.createDefaultFeaturedList(1)

  // What deleting a list before 0.13 left behind.
  await db.sortedSetAdd('fte:1:list:Picks:tids', 1, 5)
  await db.sortedSetAdd('tid:5:featured', 0, '1:Picks')
  await db.sortedSetAdd('fte:1:list:Picks:autofeature', 0, 3)
  await db.sortedSetAdd('fte:autofeature:3', 0, '1:Picks')
  await db.sortedSetAdd('fte:1:list:Picks:autofeaturetags', 0, 'guide')
  await db.sortedSetAdd('fte:autofeature:tag:guide', 0, '1:Picks')
  await db.sortedSetAdd('fte:1:list:Picks:unfeatured', 0, 6)

  await featured.createList(1, 'Picks')

  assert.deepEqual(await featured.getFeaturedTopicsBySlug(0, 1, 'picks', 1, 10), [])
  assert.deepEqual(await featured.getAutoFeature(1, 'picks'), [])
  assert.deepEqual(await featured.getAutoFeatureLists(3, ['guide']), [])
  assert.equal(await db.exists('tid:5:featured'), false)
  assert.equal(await db.exists('fte:1:list:Picks:unfeatured'), false)
})

test('creating a list leaves another list whose name holds a colon alone', async () => {
  await createOldList(1, 'Picks:tids', 'pickstids')
  await featured.setExpireDays(1, 'pickstids', 7)

  await featured.createList(1, 'Picks')

  assert.equal((await db.getObject('fte:1:list:Picks:tids')).expireDays, 7)
})

test('the Blog and News lists cannot be deleted', async () => {
  await featured.createDefaultFeaturedList(1)
  await featured.createDefaultFeaturedList(0)

  // An error, so the editor doesn't say it was deleted.
  await assert.rejects(featured.deleteList(1, 'blog'), {message: '[[fte:error.list-cannot-delete]]'})
  await assert.rejects(featured.deleteList(0, 'news'), {message: '[[fte:error.list-cannot-delete]]'})

  assert.equal(await featured.getListNameBySlug(1, 'blog'), 'Blog')
  assert.equal(await featured.getListNameBySlug(0, 'news'), 'News')
})

test('a user\'s News list and a global Blog list can be deleted', async () => {
  await featured.createDefaultFeaturedList(1)
  await featured.createDefaultFeaturedList(0)
  await featured.createList(1, 'News')
  await featured.createList(0, 'Blog')

  await featured.deleteList(1, 'news')
  await featured.deleteList(0, 'blog')

  assert.equal(await featured.getListNameBySlug(1, 'news'), null)
  assert.equal(await featured.getListNameBySlug(0, 'blog'), null)
  assert.equal(await featured.getListNameBySlug(1, 'blog'), 'Blog')
  assert.equal(await featured.getListNameBySlug(0, 'news'), 'News')
})

test('deleting a list that does not exist does nothing', async () => {
  await featured.createDefaultFeaturedList(1)
  const before = keys()

  await featured.deleteList(1, 'nope')

  assert.deepEqual(keys(), before)
})

test('deleting a user removes all their lists, Blog too', async () => {
  // Another user's and the forum's lists, which must stay.
  Topics.add({tid: 5})
  await featured.createDefaultFeaturedList(0)
  await featured.createList(2, 'Mine')
  await featured.featureTopic(0, 5, 'news')
  await featured.featureTopic(2, 5, 'mine')
  await featured.setAutoFeature(2, 'mine', [3])
  await featured.setAutoFeatureTags(2, 'mine', ['guide'])
  const before = keys()

  await featured.createDefaultFeaturedList(1)
  await createOldList(1, 'Picks: Best', 'picks-best')
  await featured.featureTopic(1, 5, 'blog')
  await featured.featureTopic(1, 5, 'picks-best')
  await featured.setAutoFeature(1, 'blog', [3])
  await featured.setAutoFeature(1, 'picks-best', [3, 4])
  await featured.setAutoFeatureTags(1, 'picks-best', ['guide'])
  await featured.setExpireDays(1, 'picks-best', 7)

  await featured.deleteUserLists(1)

  assert.deepEqual(keys(), before)
  assert.deepEqual(await db.getSortedSetRange('tid:5:featured', 0, -1), ['0:News', '2:Mine'])
  assert.deepEqual(await featured.getAutoFeatureLists(3, ['guide']), ['2:Mine'])
  assert.deepEqual(await featured.getAutoFeatureLists(4, []), [])
})

test('deleting the forum as a user does nothing', async () => {
  await featured.createDefaultFeaturedList(0)
  const before = keys()

  await featured.deleteUserLists(0)

  assert.deepEqual(keys(), before)
})

test('lists start public, and can be made private (#83)', async () => {
  admins.clear()
  admins.add(9)

  // Lists are sorted by creation time, so create Blog first.
  await featured.createDefaultFeaturedList(1)
  await featured.createList(1, 'Picks')
  assert.equal(await featured.canViewList(0, 1, 'picks'), true)

  assert.equal(await featured.setListPrivate(1, 'picks', true), true)

  // The owner and admins can see it, nobody else can.
  assert.equal(await featured.canViewList(1, 1, 'picks'), true)
  assert.equal(await featured.canViewList(9, 1, 'picks'), true)
  assert.equal(await featured.canViewList(2, 1, 'picks'), false)
  assert.equal(await featured.canViewList(0, 1, 'picks'), false)

  const names = async uid => (await featured.getFeaturedTopicsLists(uid, 1)).map(list => [list.name, list.isPrivate])
  assert.deepEqual(await names(1), [['Blog', false], ['Picks', true]])
  assert.deepEqual(await names(9), [['Blog', false], ['Picks', true]])
  assert.deepEqual(await names(2), [['Blog', false]])
  assert.equal((await featured.getFeaturedTopicsListBySlug(1, 1, 'picks')).isPrivate, true)

  assert.equal(await featured.setListPrivate(1, 'picks', false), false)
  assert.deepEqual(await names(0), [['Blog', false], ['Picks', false]])
})

test('Blog and global lists are always public (#83)', async () => {
  await featured.createDefaultFeaturedList(1)
  await featured.createList(0, 'Announcements')

  await assert.rejects(featured.setListPrivate(1, 'blog', true))
  await assert.rejects(featured.setListPrivate(0, 'announcements', true))
  await assert.rejects(featured.setListPrivate(1, 'nope', true))

  // Even if the flag is set in the database.
  await db.setObjectField('fte:1:list:Blog', 'private', 1)
  await db.setObjectField('fte:0:list:Announcements', 'private', 1)
  assert.equal(await featured.canViewList(0, 1, 'blog'), true)
  assert.equal(await featured.canViewList(0, 0, 'announcements'), true)
  assert.equal(await featured.canViewList(0, 1, 'nope'), false)
})

test('a user\'s list named News can be made private', async () => {
  await featured.createDefaultFeaturedList(1)
  await featured.createList(1, 'News')

  assert.equal(await featured.setListPrivate(1, 'news', true), true)
  assert.equal(await featured.canViewList(1, 1, 'news'), true)
  assert.equal(await featured.canViewList(2, 1, 'news'), false)
  assert.equal((await featured.getFeaturedTopicsListBySlug(1, 1, 'news')).isPrivate, true)
})

test('widgets sort newest first, oldest first or by votes', async () => {
  await featured.createList(0, 'Picks')
  const votes = {1: [2, 0], 2: [0, 0], 3: [5, 1], 4: [0, 3]}
  for (const tid of [1, 2, 3, 4]) {
    Topics.add({tid, timestamp: tid * 1000, upvotes: votes[tid][0], downvotes: votes[tid][1]})
    await featured.featureTopic(0, tid, 'picks')
  }
  const tids = async (sort, count = 3) => (await featured.getWidgetTopics(0, 0, 'picks', count, sort)).map(topic => topic.tid)

  assert.deepEqual(await tids('reverse'), [4, 3, 2])
  assert.deepEqual(await tids(undefined), [4, 3, 2])
  assert.deepEqual(await tids('chronological'), [1, 2, 3])
  // Newest uses creation times, regardless of the list's own order.
  await featured.setListSort(0, 'picks', 'oldest')
  assert.deepEqual(await tids('newest'), [4, 3, 2])
  assert.deepEqual(await tids('reverse'), [1, 2, 3])
  await featured.setListSort(0, 'picks', 'newest')
  assert.deepEqual(await tids('votes'), [3, 1, 2])
  assert.deepEqual(await tids('votes', 10), [3, 1, 2, 4])

  // Expired topics are skipped, same as in the list.
  await featured.setExpireDays(0, 'picks', 1)
  assert.deepEqual(await tids('chronological'), [])

  assert.deepEqual(await featured.getWidgetTopics(0, 0, 'nope', 3, 'votes'), [])
})

test('lists can order their topics by votes', async () => {
  await featured.createList(0, 'Picks')
  const votes = {1: [2, 0], 2: [0, 0], 3: [5, 1], 4: [0, 3], 5: [2, 0]}
  for (const tid of [1, 2, 3, 4, 5]) {
    Topics.add({tid, timestamp: tid * 1000, upvotes: votes[tid][0], downvotes: votes[tid][1]})
    await featured.featureTopic(0, tid, 'picks')
  }

  assert.equal(await featured.setListSort(0, 'picks', 'votes'), 'votes')
  const tids = (await featured.getFeaturedTopics(0, 0, 'Picks', 1, 10)).map(topic => topic.tid)
  // Most votes first, with ties going to the newer topic.
  assert.deepEqual(tids, [3, 5, 1, 2, 4])
})

test('topics can be moved within a Manual list', async () => {
  await featured.createList(1, 'Picks')
  assert.equal(await featured.setListSort(1, 'picks', 'manual'), 'manual')
  for (const tid of [1, 2, 3, 4]) {
    Topics.add({tid, timestamp: tid * 1000})
    await featured.featureTopic(1, tid, 'picks')
  }
  const order = async () => (await featured.getFeaturedTopicsBySlug(0, 1, 'picks', 1, 10)).map(topic => topic.tid)

  assert.deepEqual(await order(), [4, 3, 2, 1])

  assert.equal(await featured.moveTopic(1, 'picks', 1, {index: 0}), 0)
  assert.deepEqual(await order(), [1, 4, 3, 2])

  assert.equal(await featured.moveTopic(1, 'picks', 4, {offset: 1}), 2)
  assert.deepEqual(await order(), [1, 3, 4, 2])

  assert.equal(await featured.moveTopic(1, 'picks', 2, {after: 1}), 1)
  assert.deepEqual(await order(), [1, 2, 3, 4])

  assert.equal(await featured.moveTopic(1, 'picks', 4, {before: 2}), 1)
  assert.deepEqual(await order(), [1, 4, 2, 3])

  // Moving past either end just puts the topic at that end.
  assert.equal(await featured.moveTopic(1, 'picks', 1, {offset: -1}), 0)
  assert.equal(await featured.moveTopic(1, 'picks', 3, {offset: 5}), 3)
  assert.equal(await featured.moveTopic(1, 'picks', 3, {index: -5}), 0)
  assert.deepEqual(await order(), [3, 1, 4, 2])

  // A topic featured on a Manual list goes at the top, even an old one.
  Topics.add({tid: 5, timestamp: 500})
  await featured.featureTopic(1, 5, 'picks')
  assert.deepEqual(await order(), [5, 3, 1, 4, 2])

  await assert.rejects(featured.moveTopic(1, 'picks', 99, {index: 0}))
  await assert.rejects(featured.moveTopic(1, 'picks', 1, {after: 99}))
})

test('a topic moves past one the editor does not show', async () => {
  await featured.createList(1, 'Picks')
  await featured.setListSort(1, 'picks', 'manual')
  for (const tid of [1, 2, 3]) {
    Topics.add({tid, timestamp: tid * 1000})
    await featured.featureTopic(1, tid, 'picks')
  }
  // A purged topic stays in the set, between 3 and 2.
  await db.sortedSetAdd('fte:1:list:Picks:tids', 2500, 9)
  const order = async () => (await featured.getFeaturedTopicsBySlug(0, 1, 'picks', 1, 10)).map(topic => topic.tid)
  assert.deepEqual(await order(), [3, 2, 1])

  // The editor's up and down buttons move before or after the visible neighbour.
  await featured.moveTopic(1, 'picks', 2, {before: 3})
  assert.deepEqual(await order(), [2, 3, 1])
  await featured.moveTopic(1, 'picks', 3, {after: 1})
  assert.deepEqual(await order(), [2, 1, 3])
})

test('topics with the same score can be moved past each other', async () => {
  await featured.createList(1, 'Picks')
  await featured.setListSort(1, 'picks', 'manual')
  for (const tid of [1, 2, 3]) Topics.add({tid, timestamp: tid * 1000})
  // Two topics featured at the same moment get the same score.
  await db.sortedSetAdd('fte:1:list:Picks:tids', [5, 5, 1], [1, 2, 3])
  const order = async () => (await featured.getFeaturedTopicsBySlug(0, 1, 'picks', 1, 10)).map(topic => topic.tid)
  assert.deepEqual(await order(), [2, 1, 3])

  assert.equal(await featured.moveTopic(1, 'picks', 1, {before: 2}), 0)
  assert.deepEqual(await order(), [1, 2, 3])
  assert.equal(await featured.moveTopic(1, 'picks', 1, {after: 2}), 1)
  assert.deepEqual(await order(), [2, 1, 3])

  // Only topics that moved, or had a tied score, get a new score.
  assert.equal(await db.sortedSetScore('fte:1:list:Picks:tids', 3), 1)
})

test('expiry goes by creation time after topics are moved', async () => {
  const DAY = 24 * 60 * 60 * 1000
  await featured.createList(1, 'Picks')
  Topics.add({tid: 1, timestamp: Date.now() - 10 * DAY})
  Topics.add({tid: 2, timestamp: Date.now() - DAY})
  Topics.add({tid: 3, timestamp: Date.now() - 2 * DAY})
  for (const tid of [1, 2, 3]) await featured.featureTopic(1, tid, 'picks')

  // The old topic moves to the top, taking the newest score.
  await featured.setListSort(1, 'picks', 'manual')
  await featured.moveTopic(1, 'picks', 1, {index: 0})
  await featured.setExpireDays(1, 'picks', 7)

  const shown = await featured.getFeaturedTopicsBySlug(0, 1, 'picks', 1, 10)
  assert.deepEqual(shown.map(topic => topic.tid), [2, 3])
  assert.equal(await featured.countFeaturedTopics(1, 'Picks'), 2)
  assert.equal(await featured.countFeaturedTopics(1, 'Picks', {expired: true}), 3)

  // Paging counts only the topics shown.
  const second = await featured.getFeaturedTopicsBySlug(0, 1, 'picks', 2, 1)
  assert.deepEqual(second.map(topic => topic.tid), [3])
})

test('a list can be newest first, oldest first or manual', async () => {
  await featured.createList(1, 'Picks')
  for (const tid of [1, 2, 3]) {
    Topics.add({tid, timestamp: tid * 1000})
    await featured.featureTopic(1, tid, 'picks')
  }
  const order = async () => (await featured.getFeaturedTopicsBySlug(0, 1, 'picks', 1, 10)).map(topic => topic.tid)

  // Newest first is the default, and a list says which it is.
  assert.equal((await featured.getFeaturedTopicsListBySlug(0, 1, 'picks')).sort, 'newest')
  assert.ok((await featured.getFeaturedTopicsLists(1, 1)).every(list => list.sort === 'newest'))
  assert.deepEqual(await order(), [3, 2, 1])

  assert.equal(await featured.setListSort(1, 'picks', 'oldest'), 'oldest')
  assert.deepEqual(await order(), [1, 2, 3])
  assert.deepEqual((await featured.getFeaturedTopicsBySlug(0, 1, 'picks', 2, 2)).map(topic => topic.tid), [3])

  // Topics can only be moved in a Manual list.
  await assert.rejects(featured.moveTopic(1, 'picks', 1, {index: 0}), /list-not-manual/)

  // Manual starts newest first, and keeps its order when switched away and back.
  await featured.setListSort(1, 'picks', 'manual')
  assert.deepEqual(await order(), [3, 2, 1])
  await featured.moveTopic(1, 'picks', 1, {index: 0})
  assert.deepEqual(await order(), [1, 3, 2])

  await featured.setListSort(1, 'picks', 'newest')
  assert.deepEqual(await order(), [3, 2, 1])
  await featured.setListSort(1, 'picks', 'manual')
  assert.deepEqual(await order(), [1, 3, 2])

  // Anything else means newest first.
  assert.equal(await featured.setListSort(1, 'picks', 'sideways'), 'newest')

  // The editor can ask for the whole list.
  const all = await featured.getFeaturedTopicsBySlug(0, 1, 'picks', 1, 2, {all: true})
  assert.equal(all.length, 3)
})

test('a purged topic is taken off every list it is on', async () => {
  await featured.createList(1, 'Picks')
  await createOldList(2, 'Odd: name', 'odd-name')
  await featured.createDefaultFeaturedList(0)
  for (const tid of [1, 2]) {
    Topics.add({tid, timestamp: tid * 1000})
    await featured.featureTopic(1, tid, 'picks')
    await featured.featureTopic(2, tid, 'odd-name')
    await featured.featureTopic(0, tid, 'news')
  }

  await featured.unfeatureTopicEverywhere(2)

  assert.deepEqual(await db.getSortedSetRange('fte:1:list:Picks:tids', 0, -1), ['1'])
  assert.deepEqual(await db.getSortedSetRange('fte:2:list:Odd: name:tids', 0, -1), ['1'])
  assert.deepEqual(await db.getSortedSetRange('fte:0:list:News:tids', 0, -1), ['1'])
  assert.equal(await db.exists('tid:2:featured'), false)
  assert.equal(await db.exists('tid:1:featured'), true)
})

test('a purged topic is dropped from every list\'s record of topics taken off it', async () => {
  await featured.createList(1, 'Picks')
  await createOldList(2, 'Odd: name', 'odd-name')
  await featured.createDefaultFeaturedList(0)
  for (const tid of [1, 2]) {
    Topics.add({tid, timestamp: tid * 1000})
    for (const [theirid, slug] of [[1, 'picks'], [2, 'odd-name'], [0, 'news']]) {
      await featured.featureTopic(theirid, tid, slug)
      await featured.unfeatureTopic(theirid, tid, slug)
    }
  }

  await featured.unfeatureTopicEverywhere(2)

  assert.deepEqual(await db.getSortedSetRange('fte:1:list:Picks:unfeatured', 0, -1), ['1'])
  assert.deepEqual(await db.getSortedSetRange('fte:2:list:Odd: name:unfeatured', 0, -1), ['1'])
  assert.deepEqual(await db.getSortedSetRange('fte:0:list:News:unfeatured', 0, -1), ['1'])
  assert.equal(await db.exists('tid:2:unfeatured'), false)
  assert.equal(await db.exists('tid:1:unfeatured'), true)
})

test('a topic featured again, or its list deleted, leaves no record that it was taken off', async () => {
  await featured.createList(1, 'Picks')
  await featured.createList(1, 'Other')
  Topics.add({tid: 5, timestamp: 1000})
  await featured.featureTopic(1, 5, 'picks')
  await featured.unfeatureTopic(1, 5, 'picks')
  await featured.featureTopic(1, 5, 'other')
  await featured.unfeatureTopic(1, 5, 'other')
  assert.deepEqual(await db.getSortedSetRange('tid:5:unfeatured', 0, -1), ['1:Other', '1:Picks'])

  await featured.featureTopic(1, 5, 'picks')
  assert.deepEqual(await db.getSortedSetRange('tid:5:unfeatured', 0, -1), ['1:Other'])

  await featured.deleteList(1, 'other')
  assert.equal(await db.exists('tid:5:unfeatured'), false)
})

test('a purged category is no longer auto-featured by any list', async () => {
  await featured.createList(1, 'Picks')
  await createOldList(2, 'Odd: name', 'odd-name')
  await featured.createDefaultFeaturedList(0)
  await featured.setAutoFeature(1, 'picks', [3, 4])
  await featured.setAutoFeature(2, 'odd-name', [3])
  await featured.setAutoFeature(0, 'news', [3, 4])

  await featured.removeCategoryAutoFeature(3)

  assert.equal(await db.exists('fte:autofeature:3'), false)
  assert.deepEqual(await featured.getAutoFeature(1, 'picks'), ['4'])
  assert.deepEqual(await featured.getAutoFeature(2, 'odd-name'), [])
  assert.deepEqual(await featured.getAutoFeature(0, 'news'), ['4'])
  assert.deepEqual((await featured.getAutoFeatureLists(4, [])).sort(), ['0:News', '1:Picks'])
})

test('topics purged before that are not counted or shown', async () => {
  await featured.createList(1, 'Picks')
  for (const tid of [1, 2, 3]) {
    Topics.add({tid, timestamp: tid * 1000})
    await featured.featureTopic(1, tid, 'picks')
  }
  // Left in the list by a purge that didn't take it off.
  await db.sortedSetAdd('fte:1:list:Picks:tids', 4000, 4)

  assert.equal(await featured.countFeaturedTopics(1, 'Picks'), 3)
  assert.deepEqual((await featured.getWidgetTopics(0, 1, 'picks', 2)).map(topic => topic.tid), [3, 2])
})

test('a soft deleted topic is hidden but keeps its place for a restore', async () => {
  await featured.createList(1, 'Picks')
  for (const tid of [1, 2, 3, 4]) {
    Topics.add({tid, timestamp: tid * 1000})
    await featured.featureTopic(1, tid, 'picks')
  }
  await featured.setListSort(1, 'picks', 'manual')
  await featured.moveTopic(1, 'picks', 1, {index: 0})
  const order = async () => (await featured.getFeaturedTopicsBySlug(0, 1, 'picks', 1, 10)).map(topic => topic.tid)
  assert.deepEqual(await order(), [1, 4, 3, 2])

  Topics.add({tid: 4, timestamp: 4000, deleted: 1})

  // Hidden from pages, counts, unread, widgets and the editor, and widgets still show a full set.
  assert.deepEqual(await order(), [1, 3, 2])
  assert.equal(await featured.countFeaturedTopics(1, 'Picks'), 3)
  assert.equal(await featured.countFeaturedTopics(1, 'Picks', {expired: true}), 3)
  assert.deepEqual(await featured.getFeaturedTids(1, 'Picks', 0, -1), ['1', '3', '2'])
  assert.deepEqual((await featured.getWidgetTopics(0, 1, 'picks', 2)).map(topic => topic.tid), [1, 3])
  assert.deepEqual((await featured.getFeaturedTopicsBySlug(0, 1, 'picks', 1, 10, {expired: true, all: true})).map(topic => topic.tid), [1, 3, 2])
  assert.deepEqual(await db.getSortedSetRange('tid:4:featured', 0, -1), ['1:Picks'])

  // Once restored, it's back in the same spot.
  Topics.add({tid: 4, timestamp: 4000, deleted: 0})
  assert.deepEqual(await order(), [1, 4, 3, 2])
})

test('the list editor shows deleted topics so the owner can take them off', async () => {
  const {hiddenCids} = require('./mocks')
  await featured.createList(1, 'Picks')
  Topics.add({tid: 1, cid: 1, title: 'Live', slug: '1/live', timestamp: 1000})
  Topics.add({tid: 2, cid: 1, title: 'Secret', slug: '2/secret', timestamp: 2000})
  Topics.add({tid: 3, cid: 5, title: 'Hidden cat', slug: '3/hidden-cat', timestamp: 3000})
  for (const tid of [1, 2, 3]) await featured.featureTopic(1, tid, 'picks')
  Topics.add({tid: 2, cid: 1, title: 'Secret', slug: '2/secret', timestamp: 2000, deleted: 1})
  Topics.add({tid: 3, cid: 5, title: 'Hidden cat', slug: '3/hidden-cat', timestamp: 3000, deleted: 1})
  hiddenCids.add(5)
  const editor = uid => featured.getFeaturedTopicsBySlug(uid, 1, 'picks', 0, 0, {expired: true, deleted: true, all: true})

  try {
    // The owner can't view deleted topics, so gets a stand-in with no title or
    // link, and nothing at all for one in a category they can't read.
    const own = await editor(1)
    assert.deepEqual(own.map(topic => [String(topic.tid), !!topic.deleted]), [['2', true], ['1', false]])
    assert.equal(own[0].title, undefined)
    assert.equal(own[0].slug, undefined)
    assert.equal(own[0].stub, true)
    assert.equal(own[0].category.name, 'Category 1')

    // Someone who can view deleted topics sees them in full.
    admins.add(9)
    const mod = await editor(9)
    assert.deepEqual(mod.map(topic => [String(topic.tid), !!topic.deleted]), [['3', true], ['2', true], ['1', false]])
    assert.equal(mod[1].title, 'Secret')
    assert.equal(mod[1].stub, undefined)

    // Pages still leave them out.
    assert.deepEqual((await featured.getFeaturedTopicsBySlug(9, 1, 'picks', 1, 10)).map(topic => topic.tid), [1])

    // And taking one off works like any other topic.
    await featured.unfeatureTopic(1, 2, 'picks')
    assert.deepEqual((await editor(1)).map(topic => String(topic.tid)), ['1'])
  } finally {
    hiddenCids.delete(5)
    admins.delete(9)
  }
})

test('the list editor shows a scheduled topic only to someone who can view it, and not as deleted', async () => {
  await featured.createList(1, 'Picks')
  Topics.add({tid: 1, cid: 1, title: 'Live', slug: '1/live', timestamp: 1000})
  Topics.add({tid: 2, cid: 1, title: 'Later', slug: '2/later', timestamp: 2000})
  for (const tid of [1, 2]) await featured.featureTopic(1, tid, 'picks')
  // NodeBB stores a scheduled topic as deleted, and works out `scheduled`.
  Topics.add({tid: 2, cid: 1, title: 'Later', slug: '2/later', timestamp: 2000, deleted: 1, scheduled: true})
  const editor = async uid => (await featured.getFeaturedTopicsBySlug(uid, 1, 'picks', 0, 0, {expired: true, deleted: true, all: true}))
    .map(topic => [topic.title, topic.scheduled, topic.deleted])

  try {
    assert.deepEqual(await editor(1), [['Live', false, false]])
    admins.add(9)
    assert.deepEqual(await editor(9), [['Later', true, false], ['Live', false, false]])
  } finally {
    admins.delete(9)
  }
})

test('auto-feature leaves alone topics already on the list or taken off it', async () => {
  Topics.add({tid: 5, timestamp: 1000})
  Topics.add({tid: 6, timestamp: 2000})
  await featured.createList(1, 'Picks')
  await featured.setListSort(1, 'picks', 'manual')
  const order = () => db.getSortedSetRevRange('fte:1:list:Picks:tids', 0, -1)

  await featured.autoFeatureTopic(1, 5, 'Picks')
  await featured.autoFeatureTopic(1, 6, 'Picks')
  assert.deepEqual(await order(), ['6', '5'])

  // A tag edit on a topic that is already there doesn't move it to the top.
  await featured.autoFeatureTopic(1, 5, 'Picks')
  assert.deepEqual(await order(), ['6', '5'])

  // It also doesn't bring back a topic the owner removed.
  await featured.unfeatureTopic(1, 6, 'picks')
  await featured.autoFeatureTopic(1, 6, 'Picks')
  assert.deepEqual(await order(), ['5'])
  assert.deepEqual(await db.getSortedSetRange('tid:6:featured', 0, -1), [])

  // The owner can still feature it again by hand, and it goes to the top.
  await featured.featureTopic(1, 6, 'picks')
  assert.deepEqual(await order(), ['6', '5'])
  assert.equal(await db.exists('fte:1:list:Picks:unfeatured'), false)
})

test('auto-feature keeps the saved score of a topic already on a list', async () => {
  Topics.add({tid: 5, timestamp: 1000})
  await featured.createList(1, 'Picks')
  await featured.featureTopic(1, 5, 'picks')
  await db.sortedSetAdd('fte:1:list:Picks:tids', 42, 5)

  await featured.autoFeatureTopic(1, 5, 'Picks')

  assert.equal(await db.sortedSetScore('fte:1:list:Picks:tids', 5), 42)
})

test('a global list can be hidden from guests, or from all but admins and global moderators', async () => {
  const settings = lib('settings')
  await featured.createList(0, 'Staff')
  await featured.createList(0, 'Members')
  admins.add(1)

  await featured.setListAccess('staff', 'staff')
  await featured.setListAccess('members', 'registered')
  await assert.rejects(featured.setListAccess('members', 'nobody'))

  const slugs = async uid => (await featured.getFeaturedTopicsLists(uid, 0)).map(list => list.slug).sort()
  assert.deepEqual(await slugs(0), ['news'])
  assert.deepEqual(await slugs(2), ['members', 'news'])
  assert.deepEqual(await slugs(1), ['members', 'news', 'staff'])

  assert.equal(await featured.canViewList(0, 0, 'members'), false)
  assert.equal(await featured.canViewList(2, 0, 'members'), true)
  assert.equal(await featured.canViewList(2, 0, 'staff'), false)
  assert.equal(await featured.canViewList(1, 0, 'staff'), true)

  // The ACP setting limits the /featured pages to admins and global moderators.
  assert.equal(await featured.canOpenGlobalPages(2), true)
  await db.setObject('settings:featured-topics-extended', {featuredStaffOnly: 'on'})
  await settings.sync()
  assert.equal(await featured.canOpenGlobalPages(2), false)
  assert.equal(await featured.canOpenGlobalPages(1), true)
  await db.setObject('settings:featured-topics-extended', {featuredStaffOnly: 'off'})
  await settings.sync()
  admins.delete(1)
})

test('a list has a description, and a summary of the topics a user can read', async () => {
  await featured.createList(0, 'Guides')
  assert.equal(await featured.setListDescription(0, 'guides', '  How   to\nplay  '), 'How to play')
  assert.equal((await featured.setListDescription(0, 'guides', 'x'.repeat(400))).length, featured.DESCRIPTION_MAX)

  Topics.add({tid: 1, title: 'Old', slug: '1/old', timestamp: 1000, postcount: 3, viewcount: 10})
  Topics.add({tid: 2, title: 'New', slug: '2/new', timestamp: 3000, postcount: 1, viewcount: 5})
  Topics.add({tid: 3, title: 'Gone', slug: '3/gone', timestamp: 4000, postcount: 9, viewcount: 9, deleted: 1})
  Topics.add({tid: 99, title: 'Secret', slug: '99/secret', timestamp: 5000, postcount: 9, viewcount: 9})
  for (const tid of [1, 2, 3, 99]) await featured.featureTopic(0, tid, 'guides')
  unreadable.add('99')

  const summary = await featured.getListSummary(1, 0, 'Guides', 1)
  unreadable.delete('99')

  assert.equal(summary.topicCount, 2)
  assert.equal(summary.replyCount, 2)
  assert.equal(summary.viewCount, 15)
  assert.deepEqual(summary.recent.map(topic => topic.title), ['New'])
})

test('auto-feature setters refuse a list that does not exist', async () => {
  await assert.rejects(featured.setAutoFeature(1, 'gone', [3]), /List gone does not exist/)
  await assert.rejects(featured.setAutoFeatureTags(1, 'gone', ['guide']), /List gone does not exist/)

  assert.equal(await db.exists('fte:autofeature:3'), false)
  assert.equal(await db.exists('fte:autofeature:tag:guide'), false)
  assert.equal(await db.exists('fte:1:list:null:autofeature'), false)
  assert.equal(await db.exists('fte:1:list:null:autofeaturetags'), false)
})

test('pages and counts only hold the topics the viewer can read', async () => {
  await featured.createList(0, 'Picks')
  for (let tid = 1; tid <= 6; tid++) {
    Topics.add({tid, timestamp: tid * 1000})
    await featured.featureTopic(0, tid, 'picks')
  }
  // The newest three are in a category guests can't read.
  for (const tid of ['4', '5', '6']) unreadable.add(tid)
  admins.add(1)

  try {
    const guest = await featured.getFeaturedPage(0, 0, 'Picks', 1, 2)
    assert.equal(guest.count, 3)
    assert.deepEqual(guest.topics.map(topic => topic.tid), [3, 2])
    assert.deepEqual((await featured.getFeaturedPage(0, 0, 'Picks', 2, 2)).topics.map(topic => topic.tid), [1])

    const admin = await featured.getFeaturedPage(1, 0, 'Picks', 1, 2)
    assert.equal(admin.count, 6)
    assert.deepEqual(admin.topics.map(topic => topic.tid), [6, 5])

    // The editor's whole list, too.
    const all = await featured.getFeaturedPage(0, 0, 'Picks', 1, 2, {all: true, expired: true})
    assert.deepEqual(all.topics.map(topic => topic.tid), [3, 2, 1])

    // Widgets still show their full count, whatever the sort.
    assert.deepEqual((await featured.getWidgetTopics(0, 0, 'picks', 2)).map(topic => topic.tid), [3, 2])
    assert.deepEqual((await featured.getWidgetTopics(0, 0, 'picks', 2, 'newest')).map(topic => topic.tid), [3, 2])
    assert.deepEqual((await featured.getWidgetTopics(1, 0, 'picks', 2, 'newest')).map(topic => topic.tid), [6, 5])
  } finally {
    unreadable.clear()
    admins.clear()
  }
})

test('a list name longer than the limit is refused', async () => {
  users.add(1)
  const before = keys()

  await assert.rejects(featured.createList(1, 'a'.repeat(featured.LIST_NAME_MAX + 1)), {message: `[[fte:error.list-name-too-long, ${featured.LIST_NAME_MAX}]]`})
  assert.deepEqual(keys(), before)

  assert.deepEqual(await featured.createList(1, 'a'.repeat(featured.LIST_NAME_MAX)), {name: 'a'.repeat(featured.LIST_NAME_MAX), slug: 'a'.repeat(featured.LIST_NAME_MAX)})
})

test('a user can have at most USER_LISTS_MAX lists, the global lists have no limit', async () => {
  users.add(1)
  await featured.createDefaultFeaturedList(1)
  for (let i = 1; i < featured.USER_LISTS_MAX; i++) await featured.createList(1, `List ${i}`)

  await assert.rejects(featured.createList(1, 'One more'), {message: `[[fte:error.too-many-lists, ${featured.USER_LISTS_MAX}]]`})
  assert.ok(!await featured.getListNameBySlug(1, 'one-more'))

  // Deleting one makes room again.
  await featured.deleteList(1, 'list-1')
  await featured.createList(1, 'One more')

  for (let i = 0; i <= featured.USER_LISTS_MAX; i++) await featured.createList(0, `Global ${i}`)
})

test('a user at the limit still gets their Blog', async () => {
  users.add(1)
  for (let i = 0; i < featured.USER_LISTS_MAX; i++) await featured.createList(1, `List ${i}`)

  const lists = await featured.getFeaturedTopicsLists(1, 1)
  assert.ok(lists.some(list => list.slug === 'blog'))
})

test('a full user list refuses topics added by hand, and auto-feature drops the oldest', async () => {
  const max = featured.USER_LIST_TOPICS_MAX
  await featured.createList(1, 'Picks')
  await featured.setAutoFeatureTags(1, 'picks', ['guide'])
  for (let tid = 1; tid <= max + 2; tid++) Topics.add({tid, timestamp: 1000 + tid})
  for (let tid = 1; tid <= max; tid++) await featured.featureTopic(1, tid, 'picks')

  await assert.rejects(featured.featureTopic(1, max + 1, 'picks'), {message: `[[fte:error.list-full, ${max}]]`})
  assert.equal(await db.exists(`tid:${max + 1}:featured`), false)

  // Featuring a topic that's already on the list again is fine.
  await featured.featureTopic(1, 5, 'picks')

  await featured.autoFeatureTopic(1, max + 2, 'Picks')

  assert.equal(await db.sortedSetCard('fte:1:list:Picks:tids'), max)
  assert.equal(await db.isSortedSetMember('fte:1:list:Picks:tids', max + 2), true)
  assert.equal(await db.isSortedSetMember('fte:1:list:Picks:tids', 1), false)
  assert.equal(await db.exists('tid:1:featured'), false)
  // The dropped topic isn't remembered as taken off, so it could come back.
  assert.equal(await db.exists('fte:1:list:Picks:unfeatured'), false)
})

test('topics auto-featured at the same time push only as many old ones off a full list', async () => {
  const max = featured.USER_LIST_TOPICS_MAX
  await featured.createList(1, 'Picks')
  for (let tid = 1; tid <= max + 10; tid++) Topics.add({tid, timestamp: 1000 + tid})
  for (let tid = 1; tid <= max; tid++) await featured.featureTopic(1, tid, 'picks')

  // Each read of a list's topics takes a bit longer than the one before it, so
  // some of them come after another feature already took topics off.
  const reads = ['getSortedSetRange', 'getSortedSetRevRange'].map(name => [name, db[name]])
  let count = 0
  reads.forEach(([name, read]) => {
    db[name] = async (...args) => {
      for (let i = count++; i > 0; i--) await new Promise(setImmediate)
      return await read(...args)
    }
  })
  try {
    await Promise.all(Array.from({length: 10}, (_, i) => featured.autoFeatureTopic(1, max + 1 + i, 'Picks')))
  } finally {
    reads.forEach(([name, read]) => { db[name] = read })
  }

  assert.equal(await db.sortedSetCard('fte:1:list:Picks:tids'), max)
  assert.equal(await db.isSortedSetMember('fte:1:list:Picks:tids', 10), false)
  assert.equal(await db.isSortedSetMember('fte:1:list:Picks:tids', 11), true)
})

test('the ACP sets the user list topic limit, within bounds', async () => {
  const settings = lib('settings')
  const set = async value => {
    await db.setObject('settings:featured-topics-extended', {userListTopicsMax: value})
    await settings.sync()
  }

  try {
    assert.equal(featured.getUserListTopicsMax(), 500)
    await set('3')
    assert.equal(featured.getUserListTopicsMax(), 3)

    await featured.createList(1, 'Picks')
    for (let tid = 1; tid <= 4; tid++) Topics.add({tid, timestamp: 1000 + tid})
    for (let tid = 1; tid <= 3; tid++) await featured.featureTopic(1, tid, 'picks')
    await assert.rejects(featured.featureTopic(1, 4, 'picks'), {message: '[[fte:error.list-full, 3]]'})
    await featured.autoFeatureTopic(1, 4, 'Picks')
    assert.deepEqual(await db.getSortedSetRevRange('fte:1:list:Picks:tids', 0, -1), ['4', '3', '2'])

    // Lowering it shows only the newest topics until the next add trims the list.
    await set('2')
    assert.deepEqual(await featured.getFeaturedTids(1, 'Picks', 0, -1), ['4', '3'])

    await set('999999')
    assert.equal(featured.getUserListTopicsMax(), featured.USER_LIST_TOPICS_CEILING)
    for (const bad of ['0', '-5', 'lots', '']) {
      await set(bad)
      assert.equal(featured.getUserListTopicsMax(), 500)
    }
  } finally {
    await set('')
  }
})

test('global lists have no topic limit', async () => {
  const max = featured.USER_LIST_TOPICS_MAX
  await featured.createList(0, 'Archive')
  for (let tid = 1; tid <= max + 1; tid++) {
    Topics.add({tid, timestamp: 1000 + tid})
    await featured.featureTopic(0, tid, 'archive')
  }

  assert.equal(await featured.countFeaturedTopics(0, 'Archive'), max + 1)
})

test('a user list that grew past the limit before it had one only reads its top topics', async () => {
  const max = featured.USER_LIST_TOPICS_MAX
  await featured.createList(1, 'Picks')
  for (let tid = 1; tid <= max + 10; tid++) {
    Topics.add({tid, timestamp: 1000 + tid})
    await db.sortedSetAdd('fte:1:list:Picks:tids', 1000 + tid, tid)
  }

  const tids = await featured.getFeaturedTids(1, 'Picks', 0, -1)
  assert.equal(tids.length, max)
  assert.equal(String(tids[0]), String(max + 10))
  assert.equal(String(tids.at(-1)), '11')
  assert.equal((await featured.getListSummary(1, 1, 'Picks')).topicCount, max)
})

test('unfeaturing a topic that is not on the list writes nothing', async () => {
  Topics.add({tid: 5, timestamp: 1000})
  await featured.createList(1, 'Picks')
  await featured.featureTopic(1, 5, 'picks')
  const before = keys()

  for (const tid of [6, 'junk', 'x'.repeat(1000)]) await featured.unfeatureTopic(1, tid, 'picks')
  await featured.unfeatureTopic(1, 5, 'nope')

  assert.deepEqual(keys(), before)
})

test('list creates sent at the same time run one at a time, and leave no lock', async () => {
  const results = await Promise.allSettled([featured.createList(1, 'One'), featured.createList(1, 'Two'), featured.createList(1, 'One')])

  assert.equal(results[0].status, 'fulfilled')
  assert.deepEqual(results.slice(1).map(result => result.reason && result.reason.message), ['[[fte:error.lists-busy]]', '[[fte:error.lists-busy]]'])
  assert.equal(await db.exists(featured.LOCKS), false)

  // Another user isn't held up, and a create after the first one finishes works.
  await Promise.all([featured.createList(1, 'Two'), featured.createList(2, 'Two')])
  // A create that fails clears its lock too.
  await assert.rejects(featured.createList(1, 'One'), {message: '[[fte:error.list-name-taken]]'})
  assert.equal(await db.exists(featured.LOCKS), false)
  await featured.createList(1, 'Three')
})

test('a lock left behind by a database failure is taken over after a while, by one create', async (t) => {
  const {deleteObjectFields, setObjectField} = db
  t.mock.timers.enable({apis: ['Date'], now: 1e12})

  // The list is made, but clearing the lock fails.
  db.deleteObjectFields = async (key, ...args) => {
    if (key === featured.LOCKS) throw new Error('down')
    return await deleteObjectFields(key, ...args)
  }
  try {
    assert.equal((await featured.createList(1, 'One')).slug, 'one')
  } finally {
    db.deleteObjectFields = deleteObjectFields
  }
  await assert.rejects(featured.createList(1, 'Two'), {message: '[[fte:error.lists-busy]]'})
  t.mock.timers.tick(31 * 1000)
  const results = await Promise.allSettled(['Two', 'Two!', 'Two?'].map(name => featured.createList(1, name)))
  assert.deepEqual(results.map(({value, reason}) => value ? value.slug : reason.message), ['two', '[[fte:error.lists-busy]]', '[[fte:error.lists-busy]]'])
  assert.equal(await db.getObjectField(featured.LOCKS, 'lists:1'), null)
  await featured.createList(1, 'Another')

  // The database fails before the lock's time is saved.
  db.setObjectField = async (key, field, value) => {
    if (key === featured.LOCKS && field.endsWith(':since')) throw new Error('down')
    return await setObjectField(key, field, value)
  }
  try {
    await assert.rejects(featured.createList(1, 'Three'), {message: 'down'})
  } finally {
    db.setObjectField = setObjectField
  }
  await assert.rejects(featured.createList(1, 'Three'), {message: '[[fte:error.lists-busy]]'})
  t.mock.timers.tick(31 * 1000)
  await featured.createList(1, 'Three')
  assert.equal(await db.getObjectField(featured.LOCKS, 'lists:1'), null)
})

test('the default list can be made by two page views at once', async () => {
  await Promise.all([featured.createDefaultFeaturedList(2), featured.createDefaultFeaturedList(2)])

  assert.deepEqual((await featured.getFeaturedTopicsLists(0, 2)).map(list => list.name), ['Blog'])
})

test('the list editor gets every topic without its post, and pages get posts', async () => {
  await featured.createList(1, 'Picks')
  for (let tid = 1; tid <= 3; tid++) {
    Topics.add({tid, timestamp: 1000 + tid})
    await featured.featureTopic(1, tid, 'picks')
  }

  const all = await featured.getFeaturedTopics(1, 1, 'Picks', 1, 1, {all: true})
  assert.equal(all.length, 3)
  assert.ok(all.every(topic => topic.post === undefined))

  const page = await featured.getFeaturedTopics(1, 1, 'Picks', 1, 1)
  assert.equal(page.length, 1)
  assert.equal(page[0].post.content, 'Post of topic 3')
})

test('guests get a list summary kept for a minute, signed in users a fresh one', async () => {
  const now = Date.now
  let time = now()
  Date.now = () => time
  try {
    await featured.createList(1, 'Cached')
    Topics.add({tid: 1, title: 'One', slug: '1/one', timestamp: 1000})
    await featured.featureTopic(1, 1, 'cached')
    assert.equal((await featured.getListSummary(0, 1, 'Cached')).topicCount, 1)

    Topics.add({tid: 2, title: 'Two', slug: '2/two', timestamp: 2000})
    await featured.featureTopic(1, 2, 'cached')
    const [guest, spider, user] = await Promise.all([
      featured.getListSummary(0, 1, 'Cached'),
      featured.getListSummary(-1, 1, 'Cached'),
      featured.getListSummary(2, 1, 'Cached'),
    ])
    assert.equal(guest.topicCount, 1)
    assert.equal(spider.topicCount, 2, 'spiders have their own entry, as their privileges can differ')
    assert.equal(user.topicCount, 2)

    // Changing what one view got doesn't change the next one.
    guest.recent[0].title = 'Changed'
    assert.equal((await featured.getListSummary(0, 1, 'Cached')).recent[0].title, 'One')

    time += 61 * 1000
    assert.equal((await featured.getListSummary(0, 1, 'Cached')).topicCount, 2)
  } finally {
    Date.now = now
  }
})

test('a deleted first post is not shown, and no post shows its author\'s IP address', async () => {
  Topics.add({tid: 1, timestamp: 1000, post: {content: 'Secret', sourceContent: 'Secret', deleted: 1, ip: '192.0.2.1'}})
  Topics.add({tid: 2, timestamp: 2000, post: {content: 'Hello', deleted: 0, ip: '192.0.2.2'}})
  await featured.createList(0, 'Picks')
  await featured.featureTopic(0, 1, 'picks')
  await featured.featureTopic(0, 2, 'picks')

  // Admins can still read the post in the topic itself.
  admins.add(9)
  for (const uid of [0, 1, 9]) {
    for (const topics of [
      await featured.getFeaturedTopics(uid, 0, 'Picks', 1, 10),
      await featured.getWidgetTopics(uid, 0, 'picks', 10),
      await featured.getPickedTopics(uid, 0, 'picks', ['2', '1']),
    ]) {
      assert.deepEqual(topics.map(topic => topic.post.content), ['Hello', '[[topic:post-is-deleted]]'])
      assert.doesNotMatch(JSON.stringify(topics), /Secret|192\.0\.2/)
    }
  }
  admins.clear()
})

test('topics by users the reader blocked are left out of pages, counts and widgets', async () => {
  Topics.add({tid: 1, timestamp: 1000, uid: 7, postcount: 4})
  Topics.add({tid: 2, timestamp: 2000, uid: 8, postcount: 2})
  await featured.createList(0, 'Picks')
  await featured.featureTopic(0, 1, 'picks')
  await featured.featureTopic(0, 2, 'picks')
  ignored.uids.add('1:7')

  const page = await featured.getFeaturedPage(1, 0, 'Picks', 1, 10)
  assert.deepEqual(page.topics.map(topic => topic.tid), [2])
  assert.equal(page.count, 1)
  assert.deepEqual((await featured.getWidgetTopics(1, 0, 'picks', 10)).map(topic => topic.tid), [2])
  assert.equal((await featured.getFeaturedPage(2, 0, 'Picks', 1, 10)).count, 2)
  assert.equal((await featured.getFeaturedPage(0, 0, 'Picks', 1, 10)).count, 2)
})

test('a page past the end is the last page where that is asked for', async () => {
  for (let tid = 1; tid <= 5; tid++) Topics.add({tid, timestamp: tid * 1000})
  await featured.createList(0, 'Picks')
  for (let tid = 1; tid <= 5; tid++) await featured.featureTopic(0, tid, 'picks')

  const load = async (page, options) => {
    const {page: loaded, topics} = await featured.getFeaturedPage(0, 0, 'Picks', page, 2, options)
    return [loaded, topics.map(topic => topic.tid)]
  }
  assert.deepEqual(await load(99, {clamp: true}), [3, [1]])
  assert.deepEqual(await load(-4, {clamp: true}), [1, [5, 4]])
  assert.deepEqual(await load('x', {clamp: true}), [1, [5, 4]])
  assert.deepEqual((await load(99))[1], [])

  await featured.createList(0, 'Empty')
  assert.equal((await featured.getFeaturedPage(0, 0, 'Empty', 7, 2, {clamp: true})).page, 1)
})

test('a widget\'s picked topics are kept in order, without those no longer on the list', async () => {
  for (let tid = 1; tid <= 4; tid++) Topics.add({tid, timestamp: tid * 1000})
  await featured.createList(0, 'Picks')
  for (const tid of [1, 2, 3]) await featured.featureTopic(0, tid, 'picks')
  unreadable.add('2')

  const picked = async uid => (await featured.getPickedTopics(uid, 0, 'picks', ['2', '4', '1', '3'])).map(topic => topic.tid)
  assert.deepEqual(await picked(0), [1, 3])

  await featured.unfeatureTopic(0, 1, 'picks')
  assert.deepEqual(await picked(0), [3])
  assert.deepEqual(await featured.getPickedTopics(0, 0, 'gone', ['1']), [])
})

test('a list being deleted while the lists are read is skipped', async () => {
  await featured.createList(0, 'Picks')
  await featured.createList(0, 'Gone')
  await db.delete('fte:0:list:Gone')

  assert.deepEqual((await featured.getFeaturedTopicsLists(0, 0)).map(list => list.name).sort(), ['News', 'Picks'])
})

test('names that are translation keys are shown in the reader\'s language', async () => {
  const translator = stubs['./src/translator']
  const translate = translator.translate
  translator.translate = async (text, language) => `${language}:${text}`
  try {
    languages.set(1, 'de')
    const user = {username: '[[global:former-user]]', displayname: '[[global:former-user]]'}
    const category = {name: '[[category:uncategorized]]'}
    Topics.add({tid: 1, timestamp: 1000, user, category, teaser: {user}, post: {user, deleted: 1}})
    Topics.add({tid: 2, timestamp: 2000, user: {username: 'sam', displayname: '[[x:y, z]]'}, category: {name: 'News'}})
    await featured.createList(0, 'Picks')
    await featured.featureTopic(0, 1, 'picks')
    await featured.featureTopic(0, 2, 'picks')

    const topics = await featured.getFeaturedTopics(1, 0, 'Picks', 1, 10)
    await i18n.translateNames(topics, await i18n.getLanguage(1))
    const [named, former] = topics
    assert.equal(former.user.displayname, 'de:[[global:former-user]]')
    assert.equal(former.post.user.username, 'de:[[global:former-user]]')
    assert.equal(former.category.name, 'de:[[category:uncategorized]]')
    assert.equal(former.teaser.user.displayname, 'de:[[global:former-user]]')
    assert.equal(former.post.content, 'de:[[topic:post-is-deleted]]')
    // Anything a user could have typed is left alone.
    assert.equal(named.user.displayname, '[[x:y, z]]')
    assert.equal(named.category.name, 'News')
    // Core may share these between topics, so they aren't changed in place.
    assert.equal(category.name, '[[category:uncategorized]]')
    assert.equal(user.username, '[[global:former-user]]')
  } finally {
    translator.translate = translate
  }
})

test('nothing else NodeBB took from a deleted first post is shown', async () => {
  const post = {pid: 9, content: 'Secret', uploads: ['files/secret.png'], attachments: ['abc'], deleted: 1}
  const thumbs = () => [{path: 'files/own.png', url: '/own.png'}, {path: 'files/secret.png', url: '/secret.png'}]
  Topics.add({tid: 1, timestamp: 1000, thumbs: thumbs(), teaser: {pid: 9, content: 'Secret'}, post})
  Topics.add({tid: 2, timestamp: 2000, thumbs: thumbs(), teaser: {pid: 10, content: 'Shown'}, post: {...post, pid: 10, content: 'Shown', deleted: 0}})
  await featured.createList(0, 'Picks')
  await featured.featureTopic(0, 1, 'picks')
  await featured.featureTopic(0, 2, 'picks')
  // The topic's own thumbnails, the way they're saved.
  const {getTopicField} = Topics
  Topics.getTopicField = async (tid, field) => field === 'thumbs' ? ['files/own.png'] : await getTopicField(tid, field)

  try {
    const [shown, hidden] = await featured.getFeaturedTopics(0, 0, 'Picks', 1, 10)
    assert.deepEqual(hidden.thumbs, thumbs().slice(0, 1))
    assert.doesNotMatch(JSON.stringify(hidden), /secret/i)
    assert.equal(shown.thumbs.length, 2)
    assert.equal(shown.teaser.content, 'Shown')
  } finally {
    Topics.getTopicField = getTopicField
  }
})

test('only a slug itself finds a list, not something a database might take for one', async () => {
  await featured.createList(0, 'Picks')
  await featured.createList(0, '2024')

  for (const slug of [['picks'], {picks: 1}, null, undefined, '', true]) assert.equal(await featured.getListNameBySlug(0, slug), null)
  assert.equal(await featured.getListNameBySlug(0, 'picks'), 'Picks')
  assert.equal(await featured.getListNameBySlug(0, 2024), '2024')
})

test('control characters are left out of names and descriptions, and find no list', async () => {
  await featured.createList(1, 'My\u0000\n picks\u0007')
  assert.equal(await featured.getListNameBySlug(1, 'my-picks'), 'My picks')
  assert.equal(await featured.getListNameBySlug(1, 'my-picks\u0000'), null)
  await assert.rejects(featured.createList(1, '\u0000 '), /list-name-empty/)
  assert.equal(await featured.setListDescription(1, 'my-picks', ' One\u0000\n two '), 'One two')
  // The start of an HTML comment is split.
  assert.equal(await featured.setListDescription(1, 'my-picks', 'See <!--here-->'), 'See <! --here-->')
  await featured.createList(1, '<!-- Draft')
  assert.equal(await featured.getListNameBySlug(1, 'draft'), '<! -- Draft')
})

test('a list whose slug would change if slugified again works everywhere', async () => {
  // NodeBB turns İ into an i and a combining dot, and slugifying that again
  // makes the dot a dash.
  const slug = 'i\u0307stanbul'
  Topics.add({tid: 1, timestamp: 1000})
  Topics.add({tid: 2, timestamp: 2000})
  await createOldList(0, '\u0130stanbul', slug)
  await featured.setListSort(0, slug, 'manual')

  await featured.featureTopic(0, 1, slug)
  await featured.autoFeatureTopic(0, 2, '\u0130stanbul')
  assert.deepEqual((await featured.getWidgetTopics(0, 0, slug, 5)).map(topic => topic.tid), [2, 1])
  assert.equal(await featured.moveTopic(0, slug, 2, {offset: 1}), 1)
  await featured.unfeatureTopic(0, 1, slug)
  assert.deepEqual(await featured.getFeaturedTids(0, '\u0130stanbul', 0, -1), ['2'])
  assert.equal(await featured.toListSlug(0, slug), slug)
  assert.equal(await featured.toListSlug(0, 'My List'), 'my-list')
})

test('a list left half made when NodeBB stopped can be made again', async () => {
  for (const [theirid, name, slug] of [[1, 'Blog', 'blog'], [0, 'News', 'news'], [1, 'Picks', 'picks']]) {
    await db.setObject(`fte:${theirid}:list:${name}`, {name, slug, topics: 0, created: 1})
    await db.setObjectField(`fte:${theirid}:lists:slugs`, slug, name)
  }

  assert.deepEqual((await featured.getFeaturedTopicsLists(0, 0)).map(list => list.name), ['News'])
  assert.deepEqual((await featured.getFeaturedTopicsLists(1, 1)).map(list => list.name), ['Blog'])
  assert.deepEqual(await featured.createList(1, 'Picks'), {name: 'Picks', slug: 'picks'})
  await assert.rejects(featured.createList(1, 'picks!'), /list-name-taken/)
})

test('a list name that means something else to the database is refused', async () => {
  await db.setObjectField('fte:0:lists:slugs', '_key', 'fte:0:lists:slugs')

  for (const name of ['_key', '_id', '__proto__']) {
    await assert.rejects(featured.createList(0, name), /list-name-taken/, name)
    assert.equal(await featured.getListNameBySlug(0, name), null, name)
  }
})

const UUID = '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed'

test('guests don\'t get a topic from another server that NodeBB doesn\'t open for them', async () => {
  Topics.add({tid: 1, cid: 5, title: 'Here', timestamp: 1000, posters: ['1']})
  Topics.add({tid: UUID, cid: -1, title: 'There', timestamp: 2000, posters: ['https://remote.test/users/zoe']})
  Topics.add({tid: 3, cid: -1, title: 'Answered here', timestamp: 3000, posters: ['https://remote.test/users/zoe', '2']})
  await featured.createList(0, 'Picks')
  for (const tid of [1, UUID, 3]) await featured.featureTopic(0, tid, 'picks')

  for (const uid of [0, -1]) {
    const {topics, count} = await featured.getFeaturedPage(uid, 0, 'Picks', 1, 10)
    assert.deepEqual([topics.map(topic => topic.title), count], [['Answered here', 'Here'], 2])
    assert.equal((await featured.getListSummary(uid, 0, 'Picks')).topicCount, 2)
  }
  assert.equal((await featured.getFeaturedPage(2, 0, 'Picks', 1, 10)).count, 3)
  assert.equal((await featured.getListSummary(2, 0, 'Picks')).topicCount, 3)
})
