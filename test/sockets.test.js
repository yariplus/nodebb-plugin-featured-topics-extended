const {test, beforeEach} = require('node:test')
const assert = require('node:assert/strict')

const {db, Topics, admins, users, lib} = require('./mocks')
const sockets = lib('sockets')

const keys = () => [...db.dump().keys()].sort()

beforeEach(() => {
  db.reset()
  Topics.reset()
  admins.clear()
  users.clear()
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
