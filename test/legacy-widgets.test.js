const {test} = require('node:test')
const assert = require('node:assert/strict')

const {lib} = require('./mocks')
const legacy = lib('legacy-widgets')

test('old widgets with Max Topics left blank keep showing 10 topics', () => {
  const names = ['featuredTopicsExSidebar', 'featuredTopicsExBlocks', 'featuredTopicsExCards', 'featuredTopicsExList', 'featuredTopicsExNews']

  for (const name of names) {
    assert.equal(legacy.fromLegacy(name, {slug: 'news'}).max, '10', `${name}, no max`)
    assert.equal(legacy.fromLegacy(name, {slug: 'news', max: ''}).max, '10', `${name}, blank`)
    assert.equal(legacy.fromLegacy(name, {slug: 'news', max: '0'}).max, '10', `${name}, 0`)
    assert.equal(legacy.fromLegacy(name, {slug: 'news', max: 'lots'}).max, '10', `${name}, not a number`)
    assert.equal(legacy.fromLegacy(name, {slug: 'news', max: '-3'}).max, '10', `${name}, negative`)
  }
})

test('old widgets keep the Max Topics they were given', () => {
  assert.equal(legacy.fromLegacy('featuredTopicsExSidebar', {max: '4'}).max, '4')
  assert.equal(legacy.fromLegacy('featuredTopicsExNews', {max: '20'}).max, '20')
  assert.equal(legacy.fromLegacy('featuredTopicsExList', {max: 7}).max, 7)
})

test('old Columns widgets already showed 5 by default, so Max Topics is left alone', () => {
  assert.equal(legacy.fromLegacy('featuredTopicsExColumns', {slugs: 'news'}).max, undefined)
  assert.equal(legacy.fromLegacy('featuredTopicsExColumns', {slugs: 'news', max: ''}).max, '')
  assert.equal(legacy.fromLegacy('featuredTopicsExColumns', {slugs: 'news', max: '3'}).max, '3')
})

test('widgets that are not old ones are left alone', () => {
  assert.deepEqual(legacy.fromLegacy('featuredTopicsEx', {style: 'compact'}), {style: 'compact'})
})
