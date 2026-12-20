const {test, beforeEach} = require('node:test')
const assert = require('node:assert/strict')

const {db, admins, users, lib} = require('./mocks')

// The NodeBB modules only the controllers use.
const main = require.main
const mocked = main.require
const pageStubs = {
  rss: function () {},
  './src/translator': {translate: async text => text},
  './src/controllers/404': {handle404: () => '404'},
  './src/controllers/helpers': {},
  './src/controllers/accounts/helpers': {},
}
main.require = id => Object.prototype.hasOwnProperty.call(pageStubs, id) ? pageStubs[id] : mocked(id)

const featured = lib('featured')
const settings = lib('settings')
const controllers = lib('controllers')

const TEMPLATE = '{{{ each topics }}}{topics.title}{{{ end }}}'

beforeEach(async () => {
  db.reset()
  admins.clear()
  users.clear()
  users.add(1)
  await settings.sync()
})

test('a template an admin saved to their own list is trusted only while they are an admin', async () => {
  admins.add(1)
  await featured.createDefaultFeaturedList(1)
  await featured.setListDisplay(1, 'blog', {style: 'custom'})
  await featured.setCustomTemplate(1, 'blog', TEMPLATE, true)

  let display = await controllers.getEffectiveDisplay(1, 'Blog')
  assert.equal(display.style, 'custom')
  assert.equal(display.customTrusted, true)

  // No longer an admin: with user templates off the list falls back to the
  // default style, and with them on the template is treated as a user's.
  admins.delete(1)
  display = await controllers.getEffectiveDisplay(1, 'Blog')
  assert.equal(display.customTrusted, false)
  assert.equal(display.style, 'porta')

  await db.setObjectField('settings:featured-topics-extended', 'userCustomTemplates', 'on')
  await settings.sync()
  display = await controllers.getEffectiveDisplay(1, 'Blog')
  assert.equal(display.customTrusted, false)
  assert.equal(display.style, 'custom')
})

test('a global list\'s trusted template stays trusted', async () => {
  await featured.createDefaultFeaturedList(0)
  await featured.setListDisplay(0, 'news', {style: 'custom'})
  await featured.setCustomTemplate(0, 'news', TEMPLATE, true)

  const display = await controllers.getEffectiveDisplay(0, 'News')
  assert.equal(display.style, 'custom')
  assert.equal(display.customTrusted, true)
})
