const {test} = require('node:test')
const assert = require('node:assert/strict')

const {Topics, lib} = require('./mocks')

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

test('a custom topic order keeps ActivityPub topics, whose tids are UUIDs', async () => {
  await featured.createDefaultFeaturedList(0)
  const uuid = 'c2a8b4e1-4f7a-4c1d-9e3f-4a5b6c7d8e9f'
  Topics.add({tid: uuid, timestamp: 1000})
  Topics.add({tid: 7, timestamp: 1000})

  // The topics the widget would show, as given to the style.
  let shown
  styles.render = async ({topics}) => { shown = topics.map(topic => String(topic.tid)); return '' }

  await widgets.render({uid: 0, req: {}, data: {slugs: 'news', sort: 'custom', sorted: `${uuid}, 7`}})

  assert.deepEqual(shown, [uuid, '7'])
})

test('a custom style shows on a global list whatever the user setting, on a user\'s list only with it', async () => {
  const {db} = require('./mocks')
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
  await db.setObject('fte:0:list:Picks', {customTemplate: '{{topics.fteVotes}}', customTrusted: 1})
  assert.equal((await controllers.getEffectiveDisplay(0, 'Picks')).style, 'porta')
})
