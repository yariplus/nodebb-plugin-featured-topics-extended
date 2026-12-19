const {test, beforeEach} = require('node:test')
const assert = require('node:assert/strict')

const {db, lib} = require('./mocks')
const settings = lib('settings')

const HASH = 'featured-topics-extended'

const save = (values) => db.setObject(`settings:${HASH}`, values)

beforeEach(() => {
  db.reset()
})

test('unsaved settings use the defaults', async () => {
  await settings.sync()

  assert.equal(settings.get('newsHideAnon'), false)
  assert.equal(settings.get('userCustomTemplates'), false)
})

test('checkbox settings saved as on/off become booleans', async () => {
  await save({userCustomTemplates: 'on', newsHideAnon: 'off'})
  await settings.sync()

  assert.equal(settings.get('userCustomTemplates'), true)
  assert.equal(settings.get('newsHideAnon'), false)
})

test('legacy JSON settings move to separate fields', async () => {
  await save({
    _: JSON.stringify({newsTemplate: 'scout', newsHideAnon: true, newsTopicsPerPage: 8, nested: {a: 1}}),
    v: '1',
    newsTopicsPerPage: '12',
  })

  await settings.setup()

  assert.equal(await db.getObjectField(`settings:${HASH}`, '_'), null)
  assert.equal(await db.getObjectField(`settings:${HASH}`, 'v'), null)
  assert.equal(settings.get('newsTemplate'), 'scout')
  assert.equal(settings.get('newsHideAnon'), true)
  assert.equal(settings.get('newsTopicsPerPage'), '12')
  assert.equal(settings.get('nested'), undefined)
})
