const {test} = require('node:test')
const assert = require('node:assert/strict')

const register = require('../public/src/tx-fallback')

const fakeBenchpress = (helpers = {}) => ({
  helpers,
  registerHelper (name, fn) { this.helpers[name] = fn },
})

test('NodeBB 4.14 and later keep their own tx and concat', () => {
  const tx = () => 'core'
  const concat = () => 'core'
  const Benchpress = fakeBenchpress({tx, concat})

  assert.deepEqual(register(Benchpress), [])
  assert.equal(Benchpress.helpers.tx, tx)
  assert.equal(Benchpress.helpers.concat, concat)
})

test('before NodeBB 4.14, tx returns a token for the page translation', () => {
  const Benchpress = fakeBenchpress()

  assert.deepEqual(register(Benchpress), ['tx', 'concat'])

  const {tx, concat} = Benchpress.helpers
  assert.equal(tx('fte:news'), '[[fte:news]]')
  assert.equal(tx('fte:replies', 3), '[[fte:replies, 3]]')
  assert.equal(tx(concat('global:', 'online')), '[[global:online]]')
  assert.equal(tx(''), '')
})

test('tx arguments cannot add HTML or break out of the token', () => {
  const Benchpress = fakeBenchpress()
  register(Benchpress)

  assert.equal(
    Benchpress.helpers.tx('fte:no-unread', '<b>A</b>, 50% [[x:y]] &amp;'),
    '[[fte:no-unread, &lt;b&gt;A&lt;/b&gt;&#44; 50&#37; &#91;&#91;x:y&#93;&#93; &amp;]]'
  )
})
