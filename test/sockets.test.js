const {test, beforeEach} = require('node:test')
const assert = require('node:assert/strict')

const {db, Topics, admins, globalMods, users, unreadable, deniedPrivileges, categories, hiddenCids, lib} = require('./mocks')
const featured = lib('featured')
const sockets = lib('sockets')
const settings = lib('settings')
const styles = lib('styles')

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
  globalMods.clear()
  users.clear()
  unreadable.clear()
  deniedPrivileges.clear()
  categories.clear()
  hiddenCids.clear()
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
  // UUIDs starting with a digit, a letter and 0: parsed as numbers, the
  // last two would be NaN and 0.
  for (const tid of ['6f1d3c2a-8b4e-4f7a-9c1d-2e3f4a5b6c7d', 'c2a8b4e1-4f7a-4c1d-9e3f-4a5b6c7d8e9f', '0a1b2c3d-4e5f-4a7b-8c9d-0e1f2a3b4c5d']) {
    db.reset()
    Topics.reset()
    await withBlog()
    Topics.add({tid, timestamp: Date.now()})

    await sockets.featureTopic({uid: 1}, {theirid: 1, slug: 'blog', tid})

    assert.deepEqual(await tids(), [tid])
    // And it is shown wherever the list is read.
    assert.equal(await featured.countFeaturedTopics(1, 'Blog'), 1, tid)
    assert.deepEqual(await featured.getFeaturedTids(1, 'Blog', 0, -1), [tid])
    assert.deepEqual(await featured.getRecentlyActiveTids(1, 'Blog', 5), [tid])
    assert.deepEqual((await featured.getFeaturedTopics(0, 1, 'Blog', 1, 10)).map(topic => topic.tid), [tid])
    assert.deepEqual((await featured.getWidgetTopics(0, 1, 'blog', 5, 'newest')).map(topic => topic.tid), [tid])
    assert.equal((await featured.getListSummary(1, 1, 'Blog')).topicCount, 1)
  }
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

test('moving and unfeaturing need a positive whole tid or a UUID too', async () => {
  await withBlog()
  Topics.add({tid: 5, timestamp: 1000})
  await sockets.featureTopic({uid: 1}, {theirid: 1, slug: 'blog', tid: 5})
  const before = keys()

  for (const tid of [undefined, '', 'junk', '-5', '0', 1.5, 'x'.repeat(1000), {}]) {
    await assert.rejects(sockets.moveTopic({uid: 1}, {theirid: 1, slug: 'blog', tid, offset: 1}), /invalid-tid/)
    await assert.rejects(sockets.unfeatureTopic({uid: 1}, {theirid: 1, slug: 'blog', tid}), /invalid-tid/)
  }

  assert.deepEqual(keys(), before)
  await sockets.unfeatureTopic({uid: 1}, {theirid: 1, slug: 'blog', tid: '5'})
  assert.deepEqual(await tids(), [])
})

test('featuring a topic that does not exist is refused', async () => {
  await withBlog()
  await featured.setListSort(1, 'blog', 'manual')

  await assert.rejects(sockets.featureTopic({uid: 1}, {theirid: 1, slug: 'blog', tid: 99}), /no-topic/)

  assert.deepEqual(await tids(), [])
  assert.equal(await db.exists('tid:99:featured'), false)
})

test('a missing payload gives a permission error, not a crash', async () => {
  const methods = ['featureTopic', 'setListSort', 'moveTopic', 'unfeatureTopic', 'createList', 'deleteList',
    'setAutoFeature', 'setAutoFeatureTags', 'setListPrivate', 'setListAccess', 'setListDescription', 'setExpireDays',
    'setListDisplay', 'setCustomTemplate']

  for (const method of methods) {
    await assert.rejects(sockets[method]({uid: 1}, null), /no-privileges/, method)
  }
})

test('featuring a topic the user cannot read is refused', async () => {
  await withBlog()
  Topics.add({tid: 5, timestamp: 1000})
  unreadable.add('5')

  await assert.rejects(sockets.featureTopic({uid: 1}, {theirid: 1, slug: 'blog', tid: 5}), /no-privileges/)

  assert.deepEqual(await tids(), [])
})

test('featuring on a list that no longer exists is refused', async () => {
  await withBlog()
  Topics.add({tid: 5, timestamp: 1000})

  await assert.rejects(sockets.featureTopic({uid: 1}, {theirid: 1, slug: 'gone', tid: 5}), /List gone does not exist/)

  assert.equal(await db.exists('tid:5:featured'), false)
  assert.equal(await db.exists('fte:1:list:null:tids'), false)
})

test('auto-feature keeps only local categories that exist and the user can read', async () => {
  await withBlog()
  categories.add(3)
  categories.add(4)
  categories.add(5)
  hiddenCids.add(5)

  await sockets.setAutoFeature({uid: 1}, {theirid: 1, slug: 'blog', autoFeature: '3, 3, 4, 5, 99, 0, -4, 4abc, https://remote.example/c/1'})

  assert.deepEqual(await featured.getAutoFeature(1, 'blog'), ['3', '4'])
  assert.deepEqual(await featured.getAutoFeatureLists(5, []), [])
  assert.equal(await db.exists('fte:autofeature:99'), false)
  assert.equal(await db.exists('fte:autofeature:5'), false)
})

test('auto-feature on a list that does not exist is refused and writes nothing', async () => {
  await withBlog()
  categories.add(3)
  const before = keys()

  await assert.rejects(sockets.setAutoFeature({uid: 1}, {theirid: 1, slug: 'gone', autoFeature: '3'}), /List gone does not exist/)
  await assert.rejects(sockets.setAutoFeatureTags({uid: 1}, {theirid: 1, slug: 'gone', tags: 'guide'}), /List gone does not exist/)

  assert.deepEqual(keys(), before)
})

test('changing auto-feature keeps what someone else changed in the meantime', async () => {
  globalMods.add(5)
  for (const cid of [3, 4, 5, 6]) categories.add(cid)
  await featured.createList(0, 'Picks')
  await featured.setAutoFeature(0, 'picks', [3, 5])
  await featured.setAutoFeatureTags(0, 'picks', ['news', 'guide'])

  // Both editors showed 3 and 4. Since then someone unticked 4 and ticked 5.
  // This one unticks 3 and ticks 6.
  assert.deepEqual(await sockets.setAutoFeature({uid: 5}, {theirid: 0, slug: 'picks', autoFeature: '4,6', was: '3,4'}), ['5', '6'])
  assert.deepEqual(await featured.getAutoFeature(0, 'picks'), ['5', '6'])

  // Someone added guide after the editor showed only news.
  assert.deepEqual(await sockets.setAutoFeatureTags({uid: 5}, {theirid: 0, slug: 'picks', tags: 'Tips', was: 'news'}), ['guide', 'tips'])
  assert.deepEqual((await featured.getAutoFeatureTags(0, 'picks')).sort(), ['guide', 'tips'])
})

test('auto-feature changes sent at the same time are all kept', async () => {
  globalMods.add(5)
  for (const cid of [3, 4, 5, 6]) categories.add(cid)
  await featured.createList(0, 'Picks')
  await featured.setAutoFeature(0, 'picks', [3])
  await featured.setAutoFeatureTags(0, 'picks', ['news'])

  // Two editors that both showed 3, then a second change in the first one.
  const setCids = (autoFeature, was) => sockets.setAutoFeature({uid: 5}, {theirid: 0, slug: 'picks', autoFeature, was})
  await Promise.all([setCids('3,4', '3'), setCids('5', '3'), setCids('3,6', '3,4')])
  assert.deepEqual(await featured.getAutoFeature(0, 'picks'), ['5', '6'])
  // Ticked and right away unticked again.
  await Promise.all([setCids('3,5,6', '5,6'), setCids('', '3')])
  assert.deepEqual(await featured.getAutoFeature(0, 'picks'), ['5', '6'])
  assert.deepEqual(await featured.getAutoFeatureLists(3, []), [])
  assert.deepEqual(await featured.getAutoFeatureLists(6, []), ['0:Picks'])

  const setTags = (tags, was) => sockets.setAutoFeatureTags({uid: 5}, {theirid: 0, slug: 'picks', tags, was})
  await Promise.all([setTags('news,guide', 'news'), setTags('tips', 'news'), setTags('news', 'news,guide')])
  assert.deepEqual(await featured.getAutoFeatureTags(0, 'picks'), ['tips'])
})

test('changes by two NodeBB processes at the same time are all kept', async () => {
  await featured.createList(0, 'Picks')
  await featured.setAutoFeature(0, 'picks', [3, 4])

  await Promise.all([
    featured.changeAutoFeature(0, 'picks', {add: ['5'], remove: ['3']}),
    featured.changeAutoFeature(0, 'picks', {add: ['6']}),
  ])
  assert.deepEqual(await featured.getAutoFeature(0, 'picks'), ['4', '5', '6'])
})

test('a failed auto-feature change does not hold up the next one', async () => {
  await withBlog()
  const tags = Array.from({length: 51}, (_, i) => `tag${i}`).join(',')

  const [failed, saved] = await Promise.allSettled([tags, 'guide'].map(tags => sockets.setAutoFeatureTags({uid: 1}, {theirid: 1, slug: 'blog', tags})))
  assert.match(failed.reason.message, /autofeature-too-many-tags/)
  assert.deepEqual(saved.value, ['guide'])
})

test('auto-feature tags are capped', async () => {
  await withBlog()
  const tags = n => Array.from({length: n}, (_, i) => `tag${i}`).join(',')

  assert.equal((await sockets.setAutoFeatureTags({uid: 1}, {theirid: 1, slug: 'blog', tags: tags(50)})).length, 50)
  await assert.rejects(sockets.setAutoFeatureTags({uid: 1}, {theirid: 1, slug: 'blog', tags: tags(51)}), /autofeature-too-many-tags, 50/)

  // Duplicates count once.
  assert.equal((await sockets.setAutoFeatureTags({uid: 1}, {theirid: 1, slug: 'blog', tags: `${tags(50)},tag0,TAG1`})).length, 50)

  // A list with more from before the limit can still have some taken off.
  await featured.setAutoFeatureTags(1, 'blog', tags(60).split(','))
  assert.equal((await sockets.setAutoFeatureTags({uid: 1}, {theirid: 1, slug: 'blog', tags: tags(55)})).length, 55)
  await assert.rejects(sockets.setAutoFeatureTags({uid: 1}, {theirid: 1, slug: 'blog', tags: `${tags(54)},new`}), /autofeature-too-many-tags, 50/)
})

const DAY = 24 * 60 * 60 * 1000

// A global list with settings only its editors should see, and two topics,
// one older than the list's expiry.
const withGlobalList = async () => {
  Topics.add({tid: 5, timestamp: Date.now()})
  Topics.add({tid: 6, timestamp: Date.now() - 60 * DAY})
  await featured.createList(0, 'Picks')
  await featured.featureTopic(0, 5, 'picks')
  await featured.featureTopic(0, 6, 'picks')
  await featured.setAutoFeature(0, 'picks', [7])
  await featured.setAutoFeatureTags(0, 'picks', ['secret'])
  await featured.setExpireDays(0, 'picks', 30)
  await featured.setCustomTemplate(0, 'picks', '<p>{title}</p>')
  await featured.setListDescription(0, 'picks', 'Our picks')
}

test('someone who cannot edit a list gets only what a viewer needs', async () => {
  await withGlobalList()
  users.add(2)

  for (const uid of [0, 2]) {
    const lists = await sockets.getFeaturedTopicsLists({uid}, {theirid: 0})
    const picks = lists.find(list => list.slug === 'picks')
    assert.deepEqual(picks, {name: 'Picks', slug: 'picks', userTitle: 'Picks', description: 'Our picks', isPrivate: false, access: 'all'})

    const {list, topics} = await sockets.getFeaturedTopics({uid}, {theirid: 0, slug: 'picks'})
    assert.deepEqual(list, picks)
    // Not the expired topic, and no expired marks.
    assert.deepEqual(topics.map(topic => String(topic.tid)), ['5'])
    assert.equal(topics[0].expired, undefined)
  }

  // A user reading another user's lists gets the same.
  users.add(1)
  await featured.createDefaultFeaturedList(1)
  const [blog] = await sockets.getFeaturedTopicsLists({uid: 2}, {theirid: 1})
  assert.deepEqual(blog, {name: 'Blog', slug: 'blog', userTitle: 'Blog', isPrivate: false})
  const {list} = await sockets.getFeaturedTopics({uid: 2}, {theirid: 1, slug: 'blog'})
  assert.deepEqual(list, blog)
})

test('a viewer gets a page of a list, not the whole list', async () => {
  for (let tid = 1; tid <= 15; tid++) Topics.add({tid, timestamp: tid * 1000})
  await featured.createList(0, 'Picks')
  for (let tid = 1; tid <= 15; tid++) await featured.featureTopic(0, tid, 'picks')

  const read = async (uid, data) => (await sockets.getFeaturedTopics({uid}, {theirid: 0, slug: 'picks', ...data})).topics.length

  assert.equal(await read(0), 10)
  assert.equal(await read(0, {page: 2}), 5)
  assert.equal(await read(0, {size: 3}), 3)
  assert.equal(await read(0, {size: 1000}), 15)

  // Admins editing the list get all of it.
  admins.add(1)
  assert.equal(await read(1), 15)
})

test('the list editor gets the whole list and its settings', async () => {
  await withGlobalList()
  admins.add(1)

  const picks = (await sockets.getFeaturedTopicsLists({uid: 1}, {theirid: 0})).find(list => list.slug === 'picks')
  assert.deepEqual(picks.autoFeature, ['7'])
  assert.deepEqual(picks.autoFeatureTags, ['secret'])
  assert.equal(picks.expireDays, 30)
  assert.equal(picks.display.customTemplate, '<p>{title}</p>')

  const {list, topics} = await sockets.getFeaturedTopics({uid: 1}, {theirid: 0, slug: 'picks'})
  assert.equal(list.display.customTemplate, '<p>{title}</p>')
  assert.deepEqual(topics.map(topic => [String(topic.tid), topic.expired]), [['5', false], ['6', true]])

  // A user editing their own lists too.
  users.add(2)
  await featured.createDefaultFeaturedList(2)
  const [blog] = await sockets.getFeaturedTopicsLists({uid: 2}, {theirid: 2})
  assert.ok('autoFeature' in blog && 'display' in blog)
})

test('Hide news from guests keeps News from guests\' list reads', async () => {
  Topics.add({tid: 5, timestamp: Date.now()})
  await featured.createDefaultFeaturedList(0)
  await featured.featureTopic(0, 5, 'news')
  admins.add(1)
  users.add(2)

  const slugs = async uid => (await sockets.getFeaturedTopicsLists({uid}, {theirid: 0})).map(list => list.slug)

  await db.setObject('settings:featured-topics-extended', {newsHideAnon: 'on'})
  await settings.sync()
  try {
    assert.deepEqual(await slugs(0), [])
    await assert.rejects(sockets.getFeaturedTopics({uid: 0}, {theirid: 0, slug: 'news'}), /no-privileges/)

    // Signed in users still see it.
    assert.deepEqual(await slugs(2), ['news'])
    assert.equal((await sockets.getFeaturedTopics({uid: 2}, {theirid: 0, slug: 'news'})).topics.length, 1)
    assert.deepEqual(await slugs(1), ['news'])
  } finally {
    await db.setObject('settings:featured-topics-extended', {newsHideAnon: 'off'})
    await settings.sync()
  }

  assert.deepEqual(await slugs(0), ['news'])
})

test('an admin\'s custom template is checked like anyone\'s', async () => {
  users.add(1)
  admins.add(1)
  await featured.createList(0, 'Picks')
  await db.setObject('fte:0:list:Picks', {customTemplate: '<p>old</p>', customTrusted: 1})

  for (const template of ['{{topics.title}}', '{../constructor}', '{{tx("global:home")}}']) {
    await assert.rejects(sockets.setCustomTemplate({uid: 1}, {theirid: 0, slug: 'picks', template}), /custom-template-not-allowed/, template)
  }
  assert.equal((await db.getObject('fte:0:list:Picks')).customTemplate, '<p>old</p>', 'nothing saved')

  await sockets.setCustomTemplate({uid: 1}, {theirid: 0, slug: 'picks', template: '{{{ each topics }}}{topics.title}{{{ end }}}'})
  const list = await db.getObject('fte:0:list:Picks')
  assert.equal(list.customTemplate, '{{{ each topics }}}{topics.title}{{{ end }}}')
  assert.equal(list.customTrusted, undefined, 'the old field goes')
})

test('a custom template longer than the limit is not saved', async () => {
  users.add(1)
  admins.add(1)
  await featured.createList(0, 'Picks')

  const template = '{{{ each topics }}}{topics.title}{{{ end }}}'
  await assert.rejects(sockets.setCustomTemplate({uid: 1}, {theirid: 0, slug: 'picks', template: template + 'x'.repeat(styles.TEMPLATE_MAX)}), /custom-template-too-long/)
  assert.equal((await db.getObject('fte:0:list:Picks')).customTemplate, undefined)

  await sockets.setCustomTemplate({uid: 1}, {theirid: 0, slug: 'picks', template})
})

test('a global moderator saving a global list keeps categories only an admin can read', async () => {
  globalMods.add(5)
  for (const cid of [3, 4, 5]) categories.add(cid)
  await featured.createList(0, 'Picks')
  await featured.setAutoFeature(0, 'picks', [3, 5])
  hiddenCids.add(5)

  // The editor showed 3 and 4, and the moderator swapped them.
  await sockets.setAutoFeature({uid: 5}, {theirid: 0, slug: 'picks', autoFeature: '4'})
  assert.deepEqual((await featured.getAutoFeature(0, 'picks')).sort(), ['4', '5'])

  // On a user's own list, a category they can't read any more is dropped.
  await withBlog()
  await featured.setAutoFeature(1, 'blog', [3, 5])
  await sockets.setAutoFeature({uid: 1}, {theirid: 1, slug: 'blog', autoFeature: '3'})
  assert.deepEqual(await featured.getAutoFeature(1, 'blog'), ['3'])
})
