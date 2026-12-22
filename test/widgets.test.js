const {test} = require('node:test')
const assert = require('node:assert/strict')

const {db, Topics, admins, lib} = require('./mocks')

// The NodeBB modules the widget's pages need, though this test doesn't use them.
const main = require.main
const mocked = main.require
const pageStubs = {
  rss: function () {},
  './src/translator': {translate: async text => text},
  './src/pagination': {create: () => ({})},
  './src/controllers/404': {handle404: () => '404'},
  './src/controllers/accounts/helpers': {},
  './src/controllers/helpers': {},
}
main.require = id => Object.prototype.hasOwnProperty.call(pageStubs, id) ? pageStubs[id] : mocked(id)

const featured = lib('featured')
const styles = lib('styles')
const widgets = lib('widgets')

// The tids a widget with this data shows, one array for each list, as they're
// given to the style.
const showAll = async (data) => {
  const shown = new Map()
  const render = styles.render
  styles.render = async ({topics}) => {
    const html = `list ${shown.size}`
    shown.set(html, topics.map(topic => String(topic.tid)))
    return html
  }
  try {
    let order
    const req = {app: {renderAsync: async (template, {lists}) => { order = lists.map(list => list.html); return '' }}}
    const {html} = await widgets.render({uid: 0, req, data})
    return (order || [html]).map(html => shown.get(html))
  } finally {
    styles.render = render
  }
}

test('a custom topic order keeps ActivityPub topics, whose tids are UUIDs', async () => {
  await featured.createDefaultFeaturedList(0)
  const uuid = 'c2a8b4e1-4f7a-4c1d-9e3f-4a5b6c7d8e9f'
  Topics.add({tid: uuid, timestamp: 1000})
  Topics.add({tid: 7, timestamp: 1000})
  await featured.featureTopic(0, uuid, 'News')
  await featured.featureTopic(0, 7, 'News')

  assert.deepEqual(await showAll({slugs: 'news', sort: 'custom', sorted: `${uuid}, 7`}), [[uuid, '7']])
})

test('a custom style shows on a global list whatever the user setting, on a user\'s list only with it', async () => {
  const settings = lib('settings')
  const controllers = lib('controllers')
  const template = '{{{ each topics }}}{topics.title}{{{ end }}}'

  await featured.createList(0, 'Picks')
  await db.setObject('fte:0:list:Picks', {style: 'custom', customTemplate: template})
  await featured.createList(1, 'Blog')
  await db.setObject('fte:1:list:Blog', {style: 'custom', customTemplate: template, customTrusted: 1})

  for (const allowed of ['off', 'on']) {
    await db.setObject('settings:featured-topics-extended', {userCustomTemplates: allowed})
    await settings.sync()
    assert.equal((await controllers.getEffectiveDisplay(0, 'Picks')).style, 'custom', allowed)
    assert.equal((await controllers.getEffectiveDisplay(1, 'Blog')).style, allowed === 'on' ? 'custom' : 'porta', allowed)
  }

  // An old template the check refuses falls back, on any list.
  await db.setObject('fte:0:list:Picks', {customTemplate: '{{topics.title}}', customTrusted: 1})
  assert.equal((await controllers.getEffectiveDisplay(0, 'Picks')).style, 'porta')
})

test('a selection belongs to the list it was picked from', async () => {
  for (let tid = 1; tid <= 4; tid++) Topics.add({tid, timestamp: tid * 1000})
  await featured.createList(0, 'First')
  await featured.createList(0, 'Second')
  for (const tid of [1, 2]) await featured.featureTopic(0, tid, 'First')
  for (const tid of [3, 4]) await featured.featureTopic(0, tid, 'Second')

  const custom = {sort: 'custom', sorted: '3'}
  assert.deepEqual(await showAll({...custom, slugs: 'first,second', sortedList: 'second'}), [['2', '1'], ['3']])
  // Widgets from before that was saved picked from the first list.
  assert.deepEqual(await showAll({...custom, slugs: 'second,first'}), [['3'], ['2', '1']])
  // With nothing picked yet, the list shows as it is.
  assert.deepEqual(await showAll({sort: 'custom', slugs: 'second'}), [['4', '3']])
})

test('Max Topics below one is the default of five', async () => {
  await featured.createList(0, 'Many')
  for (let tid = 11; tid <= 18; tid++) {
    Topics.add({tid, timestamp: tid * 1000})
    await featured.featureTopic(0, tid, 'Many')
  }

  for (const [max, count] of [['-3', 5], ['0', 5], ['', 5], ['3', 3], ['100', 8]]) {
    assert.equal((await showAll({slugs: 'many', max}))[0].length, count, max)
  }
})

test('the News column has no link for guests who can\'t open it', async () => {
  const settings = lib('settings')
  await db.setObject('settings:featured-topics-extended', {newsHideAnon: 'on'})
  await settings.sync()

  const urls = async (uid) => {
    let data
    const req = {app: {renderAsync: async (template, values) => { data = values; return '' }}}
    await widgets.render({uid, req, data: {slugs: 'news,many'}})
    return data.lists.map(list => list.url)
  }
  assert.deepEqual(await urls(0), ['', '/featured/many'])
  assert.deepEqual(await urls(1), ['/news', '/featured/many'])

  await db.setObject('settings:featured-topics-extended', {newsHideAnon: 'off'})
  await settings.sync()
})

test('an admin\'s own lists can use Custom without the user setting', async () => {
  const controllers = lib('controllers')
  await db.setObject('settings:featured-topics-extended', {userCustomTemplates: 'off'})
  await lib('settings').sync()
  await featured.createList(3, 'Blog')
  await db.setObject('fte:3:list:Blog', {style: 'custom', customTemplate: '{{{ each topics }}}{topics.title}{{{ end }}}'})
  assert.equal((await controllers.getEffectiveDisplay(3, 'Blog')).style, 'porta')

  admins.add(3)
  assert.equal((await controllers.getEffectiveDisplay(3, 'Blog')).style, 'custom')
  admins.clear()
})
