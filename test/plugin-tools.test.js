const {test} = require('node:test')
const assert = require('node:assert/strict')

const {admins, lib} = require('./mocks')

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
