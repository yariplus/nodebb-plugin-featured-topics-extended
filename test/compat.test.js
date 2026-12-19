const {test, beforeEach} = require('node:test')
const assert = require('node:assert/strict')

const {db, lib} = require('./mocks')
const featured = lib('featured')
const compat = lib('compat')

beforeEach(() => db.reset())

test('stale auto-feature entries are removed once (#74)', async () => {
  await db.sortedSetAdd('categories:cid', 1, 3)
  await db.sortedSetAdd('categories:cid', 2, 4)
  await featured.createList(1, 'Picks')
  await featured.setAutoFeature(1, 'picks', [3])

  // Left behind by the old bug: a deleted list, and a category taken off a list.
  await db.sortedSetAdd('fte:autofeature:3', 0, '0:Showcase')
  await db.sortedSetAdd('fte:autofeature:4', 0, '1:Picks')
  await db.sortedSetAdd('fte:autofeature:4', 0, 'garbage')

  await compat.migrate()

  assert.deepEqual(await db.getSortedSetRange('fte:autofeature:3', 0, -1), ['1:Picks'])
  assert.equal(await db.exists('fte:autofeature:4'), false)
  assert.equal(await db.isSetMember('fte:migrations', 'autofeature-cleanup-74'), true)

  // It does not run again.
  await db.sortedSetAdd('fte:autofeature:4', 0, '0:Showcase')
  await compat.migrate()
  assert.deepEqual(await db.getSortedSetRange('fte:autofeature:4', 0, -1), ['0:Showcase'])
})

test('the old global display settings move onto every list, once', async () => {
  const compat = lib('compat')
  const settings = lib('settings')

  await db.setObject('settings:featured-topics-extended', {
    newsTemplate: 'Scout', newsTopicsPerPage: '8', newsPaginator: 'infinite', newsPostCharLimit: '',
    carousel: 'on', votesNewsScout: 'on', votesNewsPorta: 'off', customTemplate: '<b>x</b>', newsHideAnon: 'on',
  })
  await db.sortedSetAdd('fte:0:lists', 1, 'News')
  await db.setObject('fte:0:list:News', {name: 'News', slug: 'news'})
  await db.sortedSetAdd('users:joindate', 1, '5')
  await db.sortedSetAdd('users:joindate', 2, '6')
  await db.sortedSetAdd('fte:5:lists', 1, 'Blog')
  await db.setObject('fte:5:list:Blog', {name: 'Blog', slug: 'blog'})
  await settings.sync()

  await compat.migrate()

  for (const key of ['fte:0:list:News', 'fte:5:list:Blog']) {
    const list = await db.getObject(key)
    assert.equal(list.style, 'scout', key)
    assert.equal(list.perPage, 8, key)
    assert.equal(list.paginator, 'infinite', key)
    assert.equal(list.excerpt, 0, key)
    assert.equal(list.votes, 1, key)
    assert.equal(list.carousel, 1, key)
    assert.equal(list.customTemplate, undefined, key)
  }
  assert.equal(await db.exists('fte:6:list:Blog'), false)

  const saved = await db.getObject('settings:featured-topics-extended')
  assert.equal(saved.newsTemplate, undefined)
  assert.equal(saved.customTemplate, undefined)
  assert.equal(saved.newsHideAnon, 'on')

  // Once: a list changed afterwards keeps its change.
  await db.setObject('fte:0:list:News', {style: 'cards'})
  await compat.migrate()
  assert.equal((await db.getObject('fte:0:list:News')).style, 'cards')
})

test('a custom template moves onto the lists as the admin wrote it', async () => {
  const compat = lib('compat')

  await db.setObject('settings:featured-topics-extended', {newsTemplate: 'custom', customTemplate: '<b>{topics.title}</b>'})
  await db.sortedSetAdd('fte:0:lists', 1, 'News')
  await db.setObject('fte:0:list:News', {name: 'News', slug: 'news'})

  await compat.migrate()

  const list = await db.getObject('fte:0:list:News')
  assert.equal(list.style, 'custom')
  assert.equal(list.customTemplate, '<b>{topics.title}</b>')
  assert.equal(list.customTrusted, 1)
})
