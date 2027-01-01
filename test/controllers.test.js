const {test, beforeEach} = require('node:test')
const assert = require('node:assert/strict')

const {db, stubs, Topics, users, languages, lib} = require('./mocks')

// What the pages use from NodeBB besides the usual mocks.
stubs.rss = function () {}
stubs['./src/controllers/404'] = {handle404: () => '404'}
stubs['./src/controllers/accounts/helpers'] = {
  getUserDataByUserSlug: async slug => slug === 'sam' ? {uid: 3, theirid: 3, username: 'Sam', userslug: 'sam', isSelf: false} : null,
}
stubs['./src/controllers/helpers'] = {
  buildBreadcrumbs: crumbs => crumbs,
  redirect: (res, url) => { res.redirected = url },
  notAllowed: (req, res) => { res.refused = true },
}
stubs['./src/routes/helpers'] = {
  tryRoute: handler => handler,
  setupPageRoute: (router, path, ...rest) => router.get(path, ...rest.flat()),
  setupAdminPageRoute: (router, path, handler) => router.get(path, handler),
}

const featured = lib('featured')
const settings = lib('settings')
const controllers = lib('controllers')
const routes = lib('routes')

// Opens a page and returns what it's rendered with.
const open = async (controller, {uid = 0, params = {}, address = '/', lang} = {}) => {
  const query = Object.fromEntries(new URLSearchParams(address.split('?')[1]))
  if (lang) query.lang = lang
  const req = {uid, params, query, originalUrl: address, path: '/', app: {renderAsync: async (template, {topics}) => topics.map(topic => topic.tid).join()}}
  const res = {locals: {}, render: (template, data) => { res.template = template; res.data = data }}
  await controller(req, res, () => { res.next = true })
  return res
}

// A News list with `count` topics, two on a page.
const withNews = async (count) => {
  await featured.createDefaultFeaturedList(0)
  await featured.setListDisplay(0, 'news', {perPage: 2})
  for (let tid = 1; tid <= count; tid++) {
    Topics.add({tid, timestamp: tid * 1000})
    await featured.featureTopic(0, tid, 'news')
  }
}

const {translate} = stubs['./src/translator']

beforeEach(async () => {
  db.reset()
  Topics.reset()
  users.clear()
  users.add(3)
  languages.clear()
  await settings.sync()
  stubs['./src/translator'].translate = async (text, language) => text.replace(/\[\[(.+?)\]\]/g, `$1 in ${language}`)
})
test.after(() => { stubs['./src/translator'].translate = translate })

test('a page number that does not exist shows the nearest page that does', async () => {
  await withNews(5)
  const show = async page => {
    const {data} = await open(controllers.renderNewsPage, {params: {page}})
    return [data.page, data.featuredTemplate, data.prevpage, data.nextpage]
  }

  assert.deepEqual(await show(undefined), [1, '5,4', false, 2])
  assert.deepEqual(await show('2'), [2, '3,2', 1, 3])
  assert.deepEqual(await show('3'), [3, '1', 2, false])
  assert.deepEqual(await show('99'), [3, '1', 2, false])
  for (const page of ['0', '-4', 'abc']) assert.deepEqual(await show(page), [1, '5,4', false, 2], page)
})

test('an empty list has one empty page', async () => {
  await withNews(0)
  const {data} = await open(controllers.renderNewsPage, {params: {page: '7'}})
  assert.deepEqual([data.page, data.topics, data.paginator, data.prevpage, data.nextpage], [1, [], false, false, false])
})

test('page titles are in the reader\'s language', async () => {
  await withNews(1)
  languages.set(1, 'pl')
  const title = async (controller, options) => (await open(controller, options)).data.title

  assert.equal(await title(controllers.renderNewsPage, {uid: 1}), 'fte:news in pl')
  assert.equal(await title(controllers.renderNewsPage, {lang: 'de'}), 'fte:news in de')
  assert.equal(await title(controllers.renderAdminLists, {uid: 1}), 'fte:featuredtopics in pl')
  assert.equal(await title(controllers.renderUserLists, {uid: 1, params: {userslug: 'sam'}}), 'Sam fte:featuredtopics in pl')
  assert.equal(await title(controllers.renderBlogPage, {uid: 1, params: {userslug: 'sam'}}), 'Sam fte:blog in pl')

  // The title set in the ACP is used as it is.
  await db.setObjectField('settings:featured-topics-extended', 'newsPageTitle', 'Our news')
  await settings.sync()
  assert.equal(await title(controllers.renderNewsPage, {uid: 1}), 'Our news')
})

test('links to other pages keep ?lang= only if it is in the address', async () => {
  await withNews(5)
  const query = async options => (await open(controllers.renderNewsPage, options)).data.pageQuery

  assert.equal(await query({address: '/news?lang=de'}), '?lang=de')
  assert.equal(await query({address: '/api/news/2?foo=1&lang=pt-BR&_=17'}), '?lang=pt-BR')
  assert.equal(await query({address: '/news'}), '')
  // NodeBB fills in the language it detected for a guest.
  assert.equal(await query({address: '/news', lang: 'de'}), '')
  assert.equal(await query({address: '/news?foo=lang', lang: 'de'}), '')
})

test('infinite scroll can leave topics out of a page', async () => {
  await withNews(5)
  const {data} = await open(controllers.renderNewsPage, {params: {page: '2'}, address: '/api/news/2?skip=3,7'})
  assert.equal(data.featuredTemplate, '2')
  assert.deepEqual(data.topics.map(topic => topic.tid), [2])
  assert.deepEqual([data.page, data.nextpage], [2, 3])
})

// The style puts Content Between widgets after the page's last topic then (#188).
test('a style knows whether infinite scroll adds more topics after the page', async () => {
  await withNews(4)
  const moreTopics = async (paginator, page) => {
    await featured.setListDisplay(0, 'news', {perPage: 2, paginator})
    let data
    const renderAsync = async (template, values) => { data = values; return '' }
    await controllers.renderNewsPage({uid: 0, params: {page}, query: {}, originalUrl: '/news', path: '/', app: {renderAsync}}, {locals: {}, render () {}}, () => {})
    return data.moreTopics
  }

  assert.equal(await moreTopics('infinite', '1'), true)
  assert.equal(await moreTopics('infinite', '2'), false)
  assert.equal(await moreTopics('full', '1'), false)
})

test('feeds make the checks NodeBB makes before its pages, and come before the pages', async () => {
  const added = []
  const checks = ['applyBlacklist', 'authenticateRequest', 'redirectToHomeIfBanned', 'maintenanceMode', 'pluginHooks', 'registrationComplete']
  const middleware = Object.fromEntries([...checks, 'exposeUid', 'canViewUsers'].map(name => [name, () => {}]))
  await routes.setup({router: {get: (path, ...handlers) => added.push({path, handlers})}, middleware})

  const feeds = added.filter(route => route.path.endsWith('.rss'))
  assert.equal(feeds.length, 3)
  feeds.forEach(({path, handlers}) => assert.deepEqual(handlers[0], checks.map(name => middleware[name]), path))
  assert.equal(added.findIndex(route => !route.path.endsWith('.rss')), 3)
})

test('the page with the global lists opens when there are none to show', async () => {
  await withNews(1)
  await featured.setListAccess('news', 'registered')

  // It can be the homepage, so sending people there would go in circles.
  const page = await open(controllers.renderAdminLists)
  assert.equal(page.redirected, undefined)
  assert.deepEqual([page.template, page.data.lists], ['fte-lists', []])
  assert.equal((await open(controllers.renderAdminLists, {uid: 1})).data.lists.length, 1)
})

test('the settings page has a heading', async () => {
  const {data} = await open(controllers.renderAdmin)
  assert.equal(data.title, 'Featured Topics Extended')
})
