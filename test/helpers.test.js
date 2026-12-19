const {test} = require('node:test')
const assert = require('node:assert/strict')

const {lib} = require('./mocks')
const helpers = lib('helpers')

test('clipWords leaves short text alone', () => {
  assert.equal(helpers.clipWords('<p>one two</p>', 5), '<p>one two</p>')
  assert.equal(helpers.clipWords('<p>one two</p>', 0), '<p>one two</p>')
  assert.equal(helpers.clipWords('', 3), '')
})

test('clipWords cuts after the last word and closes open tags', () => {
  assert.equal(
    helpers.clipWords('<p>one <strong>two three</strong> four</p><p>five</p>', 2),
    '<p>one <strong>two...</strong></p>'
  )
})

test('clipWords does not count tags or void elements as words', () => {
  assert.equal(
    helpers.clipWords('<p>one<br>two <img src="x.png"> three four</p>', 3, '…'),
    '<p>one<br>two <img src="x.png"> three…</p>'
  )
})

test('getDate gives the parts used by the templates', () => {
  const date = helpers.getDate(new Date(2024, 0, 5, 0, 7, 3).getTime())

  assert.equal(date.full, 'Jan 5, 2024')
  assert.equal(date.day, 'Friday')
  assert.equal(date.hour, 12)
  assert.equal(date.mer, 'AM')
  assert.equal(date.min, '07')
  assert.equal(date.start, 'Jan 5, 2024')
})

test('clip shortens HTML to a number of characters', () => {
  const clipped = helpers.clip('<p>' + 'word '.repeat(50) + '</p>', 20, {html: true})

  assert.ok(clipped.length < 60)
  assert.match(clipped, /<\/p>$/)
})
