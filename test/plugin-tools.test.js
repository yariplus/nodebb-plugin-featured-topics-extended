const {test} = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')

const {db, Topics, admins, lib} = require('./mocks')

// plugin.js pulls in the routes, feeds and sockets, which need NodeBB modules
// the mocks don't cover. Only the hooks are tested here, so stand in empty
// modules for those.
const main = require.main
const mocked = main.require
main.require = (id) => {
  try {
    return mocked(id)
  } catch (err) {
    if (err.code === 'MODULE_NOT_FOUND') return {}
    throw err
  }
}
const plugin = lib('plugin')
main.require = mocked

const tools = async uid => (await plugin.addThreadTools({uid, topic: {tid: 1}, tools: []})).tools.map(tool => tool.class)

test('topic tools give signed in users their own lists, and staff the global ones too', async () => {
  admins.clear()
  admins.add(9)

  assert.deepEqual(await tools(0), [])
  assert.deepEqual(await tools(-1), [])
  assert.deepEqual(await tools(2), ['mark-featured-mine'])
  assert.deepEqual(await tools(9), ['mark-featured', 'mark-featured-mine'])

  admins.clear()
})

test('a forked topic is auto-featured by its category and tags', async () => {
  const featured = lib('featured')
  await featured.createList(0, 'By category')
  await featured.createList(0, 'By tag')
  await featured.setAutoFeature(0, 'by-category', [3])
  await featured.setAutoFeatureTags(0, 'by-tag', ['guide'])
  Topics.add({tid: 8, cid: 3, tags: ['guide']})
  Topics.add({tid: 9, cid: 4, tags: []})

  await plugin.topicFork({tid: 8})
  await plugin.topicFork({tid: 9})

  assert.deepEqual(await db.getSortedSetRange('fte:0:list:By category:tids', 0, -1), ['8'])
  assert.deepEqual(await db.getSortedSetRange('fte:0:list:By tag:tids', 0, -1), ['8'])
})

test('profile links are only added for users of this forum', async () => {
  const links = async uid => (await plugin.userProfileMenu({uid, links: []})).links.length

  assert.equal(await links(4), 2)
  assert.equal(await links('4'), 2)
  assert.equal(await links('https://remote.example/users/sam'), 0)
})

test('News and Unread News can be shown right away when added to the navigation', () => {
  plugin.addNavs([], (err, items) => {
    assert.deepEqual(items.map(item => item.route), ['/news', '/featured/news/unread'])
    assert.ok(items.every(item => item.enabled === undefined))
  })
})

test('Unread News is not in the navigation for guests', async () => {
  const featured = lib('featured')
  await featured.createDefaultFeaturedList(0)
  const shown = async (uid) => {
    const navigation = ['/recent', '/news', '/featured/news/unread'].map(route => ({route}))
    return (await plugin.hideNewsNav({req: {uid}, templateData: {navigation}})).templateData.navigation.map(item => item.route)
  }

  assert.deepEqual(await shown(1), ['/recent', '/news', '/featured/news/unread'])
  assert.deepEqual(await shown(0), ['/recent', '/news'])
  assert.deepEqual(await shown(-1), ['/recent', '/news'])
})

test('NodeBB\'s admin search only finds the settings page, not the widget forms', () => {
  const root = path.join(__dirname, '../public/templates')
  const templates = fs.readdirSync(path.join(root, 'admin'), {recursive: true}).filter(file => file.endsWith('.tpl')).map(file => file.split(path.sep).join('/'))

  // It takes every admin template that isn't in a partials folder for a page.
  assert.deepEqual(templates.filter(file => !file.startsWith('partials/')), ['plugins/featured-topics-extended.tpl'])
  assert.ok(templates.includes('partials/widgets/fte-widget.tpl'))
})

test('until NodeBB is rebuilt after an update, the ACP keeps the settings of saved widgets', async () => {
  let built = true
  const app = {
    renderAsync: async (template) => {
      if (!built) throw new Error(`Failed to lookup view "${template}"`)
      return `<form>${template}</form>`
    },
  }
  const real = main.require
  main.require = id => id === './src/webserver' ? {app} : real(id)
  const other = {widget: 'html'}

  try {
    let widgets = await plugin.getWidgets([other])
    assert.deepEqual(widgets.map(({widget}) => widget), ['html', 'featuredTopicsEx'])
    assert.equal(widgets[1].content, '<form>admin/partials/widgets/fte-widget.tpl</form>')

    built = false
    widgets = await plugin.getWidgets([other])
    assert.deepEqual(widgets.map(({widget}) => widget), ['html', 'featuredTopicsEx'])

    // Every field of the form has to be there, or the ACP would save it as blank.
    const names = html => [...html.matchAll(/ name="([^"]+)"/g)].map(match => match[1]).sort()
    const folder = path.join(__dirname, '../public/templates/admin/partials/widgets')
    const form = fs.readdirSync(folder).map(file => fs.readFileSync(path.join(folder, file), 'utf8')).join('')
    assert.deepEqual(names(widgets[1].content), names(form))
  } finally {
    main.require = real
  }
})
