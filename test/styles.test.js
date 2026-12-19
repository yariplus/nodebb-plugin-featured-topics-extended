const {test} = require('node:test')
const assert = require('node:assert/strict')

const {lib} = require('./mocks')
const styles = lib('styles')

test('a list with no display settings gets the defaults', () => {
  assert.deepEqual(styles.getDisplay({name: 'Blog'}), styles.DEFAULTS)
})

test('stored display settings are read and checked', () => {
  const display = styles.getDisplay({style: 'Scout', perPage: '500', paginator: 'bogus', excerpt: '', votes: '1', carousel: 'on'})

  assert.equal(display.style, 'scout')
  assert.equal(display.perPage, 100)
  assert.equal(display.paginator, 'full')
  assert.equal(display.excerpt, 0, 'a saved blank means no limit')
  assert.equal(display.votes, true)
  assert.equal(display.carousel, true)
  assert.equal(styles.getDisplay({style: 'nope'}).style, 'porta')
})

test('only the display settings sent are saved', () => {
  assert.deepEqual(styles.toFields({excerpt: '300'}), {excerpt: 300})
  assert.deepEqual(styles.toFields({style: 'CARDS', votes: false}), {style: 'cards', votes: 0})
  assert.deepEqual(styles.toFields({perPage: '-3', paginator: 'infinite'}), {perPage: 5, paginator: 'infinite'})
})

test('a user template may show plain topic values in each and if blocks', () => {
  const ok = [
    '{{{ each topics }}}<a href="{config.relative_path}/topic/{topics.slug}">{topics.title}</a>{{{ end }}}',
    '{{{ each topics }}}{{{ if topics.imageurl }}}<img src="{topics.imageurl}">{{{ else }}}-{{{ end }}}{{topics.post.content}}{{{ end }}}',
    '<!-- BEGIN topics --><!-- IF !@last -->{topics.user.username}<!-- ENDIF !@last --><!-- END topics -->',
    '<div style="color: {topics.category.color}">{topics.user.icon:bgColor}</div>',
  ]
  ok.forEach(template => assert.doesNotThrow(() => styles.checkUserTemplate(template), template))
})

test('a user template may not reach anything else', () => {
  const refused = [
    '{../constructor.constructor}',
    '{{../../constructor}}',
    '{{constructor("x")}}',
    '{{hasOwnProperty("a")}}',
    '{{tx("global:home")}}',
    '{function.buildMetaTag}',
    '{topics.fteVotes}',
    '{{topics.title}}',
    '{{{ each constructor }}}{{{ end }}}',
    '{{{ if constructor.constructor("x")() }}}{{{ end }}}',
    '{topics.__proto__}',
    '\\{topics.title}',
    '<!-- IMPORT partials/topic.tpl -->',
    '{{{{ each topics }}}}',
    '{topics.title',
  ]
  refused.forEach(template => assert.throws(() => styles.checkUserTemplate(template), /custom-template-not-allowed/, template))
})

test('a widget setting left at Default is the list\'s own', () => {
  const list = {...styles.DEFAULTS, style: 'scout', excerpt: 800, votes: true, carousel: true}

  assert.deepEqual(styles.forWidget(list, {style: 'list', excerpt: '', votes: '', carousel: ''}), list)
  assert.deepEqual(styles.forWidget(list, {}), list)

  const own = styles.forWidget(list, {style: 'blocks', excerpt: '0', votes: 'off', carousel: 'off'})
  assert.deepEqual([own.style, own.excerpt, own.votes, own.carousel], ['blocks', 0, false, false])

  // Each setting on its own.
  const mixed = styles.forWidget(list, {style: 'list', excerpt: '200', votes: ''})
  assert.deepEqual([mixed.style, mixed.excerpt, mixed.votes, mixed.carousel], ['scout', 200, true, true])
})

test('a widget shows a user\'s custom template only while users may have them', () => {
  const list = {...styles.DEFAULTS, style: 'porta', customTemplate: 'x', customTrusted: false}

  assert.equal(styles.forWidget(list, {style: 'custom'}).style, 'porta')
  assert.equal(styles.forWidget(list, {style: 'custom'}, {allowUserCustom: true}).style, 'custom')
  assert.equal(styles.forWidget({...list, customTrusted: true}, {style: 'custom'}).style, 'custom')
})
