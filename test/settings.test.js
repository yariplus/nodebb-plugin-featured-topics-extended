const {test, beforeEach} = require('node:test')
const assert = require('node:assert/strict')

const {db, stubs, primary, lib} = require('./mocks')
const settings = lib('settings')

const HASH = 'featured-topics-extended'

const save = (values) => db.setObject(`settings:${HASH}`, values)

beforeEach(() => {
  db.reset()
  primary.value = true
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

test('legacy settings are saved separately before the old field is deleted', async () => {
  await save({_: JSON.stringify({newsTemplate: 'scout'}), v: '1'})
  const deleteObjectFields = db.deleteObjectFields
  db.deleteObjectFields = async () => { throw new Error('NodeBB stopped here') }
  try {
    await assert.rejects(settings.setup(), /stopped here/)
  } finally {
    db.deleteObjectFields = deleteObjectFields
  }

  assert.equal(await db.getObjectField(`settings:${HASH}`, 'newsTemplate'), 'scout')
  await settings.setup()
  assert.equal(settings.get('newsTemplate'), 'scout')
})

test('only the primary process moves legacy settings, and every process follows changes', async () => {
  const pubsub = stubs['./src/pubsub']
  const on = pubsub.on
  let changed
  pubsub.on = (event, listener) => { changed = listener }
  try {
    primary.value = false
    await save({_: JSON.stringify({newsTemplate: 'scout'}), v: '1'})
    await settings.setup()
    assert.notEqual(await db.getObjectField(`settings:${HASH}`, '_'), null)

    await save({newsHideAnon: 'on'})
    await changed()
    assert.equal(settings.get('newsHideAnon'), true)
  } finally {
    pubsub.on = on
  }
})

test('legacy settings that aren\'t an object are only removed', async () => {
  for (const json of ['null', '3', 'not json']) {
    await save({_: json, v: '1'})
    await settings.setup()
    assert.equal(await db.getObjectField(`settings:${HASH}`, '_'), null)
  }
})
