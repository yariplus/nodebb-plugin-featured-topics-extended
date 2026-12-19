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
