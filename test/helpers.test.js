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

test('clipChars counts only the visible text, not the markup', () => {
  const html = '<p>Hello <a href="https://example.com/a/very/long/link/address/here" rel="nofollow ugc">world</a>, this is the post text.</p>'

  // 39 characters of text: nothing to clip, however long the link address.
  assert.equal(helpers.clipChars(html, 40), html)
})

test('clipChars takes HTML it cannot clip', () => {
  // The sanitizer writes these with a closing tag.
  assert.equal(helpers.clipChars('<p>averyvery<wbr></wbr>longword</p>', 100), '<p>averyvery<wbr>longword</p>')
  assert.equal(helpers.clipChars('<picture><source srcset="a.webp"></source><img src="a.png"></picture> <p>nice and long</p>', 8), '<picture><source srcset="a.webp"><img src="a.png"></picture> <p>ni...</p>')
  assert.equal(helpers.clipChars('<p>one <!-- never closed</p>', 100), '<p>one ')
  // Broken by another plugin, say.
  assert.equal(helpers.clipChars('<p>one <b>two</p></b>', 100), '<p>one <b>two</p></b>')
})

test('clipChars clips the text and closes the tags left open', () => {
  const clipped = helpers.clipChars('<p>Hello <strong>bold words here</strong> and more text after them.</p>', 15)

  assert.equal(clipped, '<p>Hello <strong>bold w...</strong></p>')
})
