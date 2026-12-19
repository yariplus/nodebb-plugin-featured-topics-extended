const {test, beforeEach} = require('node:test')
const assert = require('node:assert/strict')

const {db, Topics, lib} = require('./mocks')
const featured = lib('featured')

beforeEach(() => {
  db.reset()
  Topics.reset()
})

const featureAll = async (list, tids) => {
  for (const tid of tids) await featured.featureTopic(1, tid, list)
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
