const {test, beforeEach} = require('node:test')
const assert = require('node:assert/strict')

const {db, stubs, Topics, users, lib} = require('./mocks')

// Records what goes into the feed instead of writing XML.
let items
stubs.rss = function () {
  items = []
  this.item = item => items.push(item)
  this.xml = () => 'feed'
}
stubs['./src/controllers/404'] = {handle404: () => '404'}
stubs['./src/utils'].stripHTMLTags = text => text
Object.assign(stubs['./src/user'], {
  getUidByUserslug: async slug => slug === 'sam' ? 3 : null,
  getUserField: async () => 'sam',
})

const featured = lib('featured')
const feeds = lib('feeds')

// The tids in a feed, from its items' links.
const read = async (feed, req) => {
  const res = {type: () => res, set: () => res, send: () => {}}
  items = null
  await feed({uid: 0, params: {}, ...req}, res)
  return items && items.map(item => item.url.split('/').pop())
}

beforeEach(() => {
  db.reset()
  Topics.reset()
  users.clear()
  users.add(3)
})

test('a feed has the newest topics first, whatever order its list is in', async () => {
  await featured.createDefaultFeaturedList(0)
  for (let tid = 1; tid <= 25; tid++) {
    Topics.add({tid, slug: String(tid), timestamp: tid * 1000, upvotes: 30 - tid})
    await featured.featureTopic(0, tid, 'news')
  }
  const newest = Array.from({length: 20}, (_, i) => String(25 - i))

  for (const sort of ['newest', 'oldest', 'votes', 'manual']) {
    await featured.setListSort(0, 'news', sort)
    assert.deepEqual(await read(feeds.newsFeed), newest, sort)
  }
})

test('a user\'s blog has a feed before anything else made the list, also with capitals in the link', async () => {
  assert.deepEqual(await read(feeds.userListFeed, {params: {userslug: 'Sam'}}), [])
  assert.equal(await read(feeds.userListFeed, {params: {userslug: 'nobody'}}), null)
})

test('a list whose name ends in .rss keeps its page', async () => {
  await featured.createList(3, 'Planet.rss')
  await featured.createList(3, 'Moon')
  const goesOn = async (listslug, uid = 3) => {
    let went = false
    const req = {uid, params: {userslug: 'sam', listslug}, path: `/user/sam/featured/${listslug}.rss`}
    const res = {type: () => res, set: () => res, send: () => {}}
    await feeds.userListFeed(req, res, () => { went = true })
    return went
  }

  assert.equal(await goesOn('planet'), true)
  assert.equal(await goesOn('planet.rss'), false)
  assert.equal(await goesOn('moon'), false)

  // A private list looks the same to other people as one that doesn't exist.
  await featured.setListPrivate(3, 'moon', true)
  assert.equal(await goesOn('moon'), false)
  assert.equal(await goesOn('moon', 0), true)
  assert.equal(await goesOn('venus', 0), true)
})

test('a post with a content warning is folded up under it in the feed', async () => {
  await featured.createDefaultFeaturedList(0)
  Topics.add({tid: 1, slug: '1', timestamp: 1000, post: {content: 'Ending', contentWarning: 'Spoilers'}})
  await featured.featureTopic(0, 1, 'news')

  await read(feeds.newsFeed)
  assert.equal(items[0].description, '<details class="content-warning"><summary>Spoilers</summary>Ending</details>')
})

test('the text of a deleted first post is not in the feed', async () => {
  await featured.createDefaultFeaturedList(0)
  Topics.add({tid: 1, slug: '1', timestamp: 1000, post: {content: 'Secret', deleted: 1}})
  await featured.featureTopic(0, 1, 'news')

  await read(feeds.newsFeed)
  assert.doesNotMatch(JSON.stringify(items), /Secret/)
})
