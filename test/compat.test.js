const {test, beforeEach} = require('node:test')
const assert = require('node:assert/strict')

const {db, lib} = require('./mocks')
const featured = lib('featured')
const compat = lib('compat')

beforeEach(() => db.reset())

test('stale auto-feature entries are removed once (#74)', async () => {
  await db.sortedSetAdd('categories:cid', 1, 3)
  await db.sortedSetAdd('categories:cid', 2, 4)
  await featured.createList(1, 'Picks')
  await featured.setAutoFeature(1, 'picks', [3])

  // Left behind by the old bug: a deleted list, and a category taken off a list.
  await db.sortedSetAdd('fte:autofeature:3', 0, '0:Showcase')
  await db.sortedSetAdd('fte:autofeature:4', 0, '1:Picks')
  await db.sortedSetAdd('fte:autofeature:4', 0, 'garbage')

  await compat.migrate()

  assert.deepEqual(await db.getSortedSetRange('fte:autofeature:3', 0, -1), ['1:Picks'])
  assert.equal(await db.exists('fte:autofeature:4'), false)
  assert.equal(await db.isSetMember('fte:migrations', 'autofeature-cleanup-74'), true)

  // It does not run again.
  await db.sortedSetAdd('fte:autofeature:4', 0, '0:Showcase')
  await compat.migrate()
  assert.deepEqual(await db.getSortedSetRange('fte:autofeature:4', 0, -1), ['0:Showcase'])
})

test('the old global display settings move onto every list, once', async () => {
  const compat = lib('compat')
  const settings = lib('settings')

  await db.setObject('settings:featured-topics-extended', {
    newsTemplate: 'Scout', newsTopicsPerPage: '8', newsPaginator: 'infinite', newsPostCharLimit: '',
    carousel: 'on', votesNewsScout: 'on', votesNewsPorta: 'off', customTemplate: '<b>x</b>', newsHideAnon: 'on',
  })
  await db.sortedSetAdd('fte:0:lists', 1, 'News')
  await db.setObject('fte:0:list:News', {name: 'News', slug: 'news'})
  await db.sortedSetAdd('users:joindate', 1, '5')
  await db.sortedSetAdd('users:joindate', 2, '6')
  await db.sortedSetAdd('fte:5:lists', 1, 'Blog')
  await db.setObject('fte:5:list:Blog', {name: 'Blog', slug: 'blog'})
  await settings.sync()

  await compat.migrate()

  for (const key of ['fte:0:list:News', 'fte:5:list:Blog']) {
    const list = await db.getObject(key)
    assert.equal(list.style, 'scout', key)
    assert.equal(list.perPage, 8, key)
    assert.equal(list.paginator, 'infinite', key)
    assert.equal(list.excerpt, 0, key)
    assert.equal(list.votes, 1, key)
    assert.equal(list.carousel, 1, key)
    assert.equal(list.customTemplate, undefined, key)
  }
  assert.equal(await db.exists('fte:6:list:Blog'), false)

  const saved = await db.getObject('settings:featured-topics-extended')
  assert.equal(saved.newsTemplate, undefined)
  // No list took the custom template, so it isn't thrown away.
  assert.equal(saved.customTemplate, '<b>x</b>')
  assert.equal(saved.newsHideAnon, 'on')

  // Once: a list changed afterwards keeps its change.
  await db.setObject('fte:0:list:News', {style: 'cards'})
  await compat.migrate()
  assert.equal((await db.getObject('fte:0:list:News')).style, 'cards')
})

test('a custom template moves onto the lists as the admin wrote it', async () => {
  const compat = lib('compat')

  await db.setObject('settings:featured-topics-extended', {newsTemplate: 'custom', customTemplate: '<b>{topics.title}</b>'})
  await db.sortedSetAdd('fte:0:lists', 1, 'News')
  await db.setObject('fte:0:list:News', {name: 'News', slug: 'news'})

  await compat.migrate()

  const list = await db.getObject('fte:0:list:News')
  assert.equal(list.style, 'custom')
  assert.equal(list.customTemplate, '<b>{topics.title}</b>')
  assert.equal(list.customTrusted, 1)
})

test('a News widget with the Custom template keeps showing it when the news page had another style', async () => {
  const compat = lib('compat')
  const styles = lib('styles')
  const featured = lib('featured')

  await db.setObject('settings:featured-topics-extended', {newsTemplate: 'Porta', customTemplate: '<b>{topics.title}</b>'})
  await db.sortedSetAdd('fte:0:lists', 1, 'News')
  await db.setObject('fte:0:list:News', {name: 'News', slug: 'news'})
  await db.sortedSetAdd('fte:0:lists', 2, 'Picks')
  await db.setObject('fte:0:list:Picks', {name: 'Picks', slug: 'picks'})
  await db.setObject('fte:0:lists:slugs', {news: 'News', picks: 'Picks'})
  await db.setObject('widgets:global', {
    sidebar: JSON.stringify([{widget: 'featuredTopicsExNews', data: {slug: 'news', template: 'custom'}}]),
  })

  await compat.migrate()

  const news = await db.getObject('fte:0:list:News')
  // The news page keeps its own style; the template is there for the widget.
  assert.equal(news.style, 'porta')
  assert.equal(news.customTemplate, '<b>{topics.title}</b>')
  assert.equal(news.customTrusted, 1)
  assert.equal((await db.getObject('fte:0:list:Picks')).customTemplate, undefined)
  assert.equal((await db.getObject('settings:featured-topics-extended')).customTemplate, undefined)

  const widget = JSON.parse((await db.getObject('widgets:global')).sidebar)[0]
  assert.equal(widget.widget, 'featuredTopicsEx')
  const display = styles.forWidget(await featured.getListDisplay(0, 'News'), widget.data)
  assert.equal(display.style, 'custom')
  assert.equal(display.customTemplate, '<b>{topics.title}</b>')
})

test('the old custom template stays in the settings if no list took it', async () => {
  const compat = lib('compat')

  await db.setObject('settings:featured-topics-extended', {newsTemplate: 'Porta', customTemplate: '<b>x</b>'})
  await db.sortedSetAdd('fte:0:lists', 1, 'News')
  await db.setObject('fte:0:list:News', {name: 'News', slug: 'news'})
  await db.setObject('fte:0:lists:slugs', {news: 'News'})
  // A Custom News widget for a list that's gone.
  await db.setObject('widgets:global', {
    sidebar: JSON.stringify([{widget: 'featuredTopicsExNews', data: {slug: 'gone', template: 'custom'}}]),
  })

  await compat.migrate()

  assert.equal((await db.getObject('fte:0:list:News')).customTemplate, undefined)
  const saved = await db.getObject('settings:featured-topics-extended')
  assert.equal(saved.customTemplate, '<b>x</b>')
  assert.equal(saved.newsTemplate, undefined)
})

test('placed widgets of every old type become Featured Topics widgets, once', async () => {
  const compat = lib('compat')

  await db.setObject('settings:featured-topics-extended', {votesSidebar: 'on', votesBlocks: 'off', votesColumns: 'on', newsHideAnon: 'on'})
  await db.sortedSetAdd('fte:0:lists', 1, 'News')
  await db.setObject('fte:0:list:News', {name: 'News', slug: 'news', excerpt: 300, votes: 1})
  await db.setObject('fte:0:lists:slugs', {news: 'News'})

  const legacy = (widget, data) => ({widget, data: {title: 'T', container: '', ...data}})
  await db.setObject('widgets:global', {
    sidebar: JSON.stringify([
      legacy('featuredTopicsExSidebar', {slug: 'news', sort: 'votes', max: '4'}),
      {widget: 'html', data: {html: '<b>keep</b>'}},
      legacy('featuredTopicsExBlocks', {slug: 'news', maxWords: '10'}),
      legacy('featuredTopicsExBlocks', {slug: 'news'}),
    ]),
    footer: JSON.stringify([legacy('featuredTopicsExColumns', {slugs: 'news, announcements', max: '3', columns: '2'})]),
    drafts: JSON.stringify([legacy('featuredTopicsExCards', {slug: 'news', backgroundOpacity: '0.5'})]),
  })
  await db.setObject('widgets:categories.tpl', {
    header: JSON.stringify([legacy('featuredTopicsExNews', {slug: 'news', template: 'Scout', carousel: 'on'}), legacy('featuredTopicsExList', {slug: 'news'})]),
    footer: '[]',
  })

  await compat.migrate()

  const global = await db.getObject('widgets:global')
  const sidebar = JSON.parse(global.sidebar)
  assert.deepEqual(sidebar.map(w => w.widget), ['featuredTopicsEx', 'html', 'featuredTopicsEx', 'featuredTopicsEx'])
  assert.deepEqual(
    {style: sidebar[0].data.style, slugs: sidebar[0].data.slugs, sort: sidebar[0].data.sort, max: sidebar[0].data.max, votes: sidebar[0].data.votes, title: sidebar[0].data.title},
    {style: 'compact', slugs: 'news', sort: 'votes', max: '4', votes: 'on', title: 'T'})
  assert.equal(sidebar[1].data.html, '<b>keep</b>')
  assert.deepEqual([sidebar[2].data.style, sidebar[2].data.excerpt, sidebar[2].data.votes, sidebar[2].data.carousel], ['blocks', '60', 'off', 'off'])
  assert.equal(sidebar[3].data.excerpt, '300', 'Blocks clipped at 50 words by default')
  assert.equal(sidebar[3].data.max, '10', 'Max Topics left blank showed 10')

  const columns = JSON.parse(global.footer)[0]
  assert.deepEqual([columns.widget, columns.data.style, columns.data.slugs, columns.data.columns, columns.data.votes], ['featuredTopicsEx', 'compact', 'news, announcements', '2', 'on'])
  assert.equal(columns.data.multiple, 'on')
  assert.equal(columns.data.max, '3')
  const cards = JSON.parse(global.drafts)[0]
  assert.deepEqual([cards.widget, cards.data.style, cards.data.backgroundOpacity], ['featuredTopicsEx', 'cards', '0.5'])

  const header = JSON.parse((await db.getObject('widgets:categories.tpl')).header)
  // News showed the list's post length and votes: Default.
  assert.deepEqual([header[0].data.style, header[0].data.carousel, header[0].data.excerpt, header[0].data.votes], ['scout', 'on', '', ''])
  assert.deepEqual([header[1].data.style, header[1].data.excerpt, header[1].data.votes], ['category', '0', 'off'])

  const saved = await db.getObject('settings:featured-topics-extended')
  assert.equal(saved.votesSidebar, undefined)
  assert.equal(saved.newsHideAnon, 'on')
})

test('Featured Topics widgets placed before Defaults keep their look, once', async () => {
  const compat = lib('compat')

  const placed = (data) => ({widget: 'featuredTopicsEx', data: {slugs: 'news', title: 'T', ...data}})
  await db.setObject('widgets:global', {
    sidebar: JSON.stringify([
      placed({style: 'list', excerpt: '300', votes: 'on'}),
      placed({style: 'compact', excerpt: '', votes: 'on'}),
      placed({style: 'blocks', excerpt: '120'}),
      {widget: 'html', data: {html: 'keep'}},
    ]),
  })

  await compat.migrate()

  const [list, compact, blocks, html] = JSON.parse((await db.getObject('widgets:global')).sidebar)
  // The Default style showed the list's own display.
  assert.deepEqual([list.data.excerpt, list.data.votes, list.data.carousel], ['', '', ''])
  // A style of its own: blank was no limit, unchecked was off.
  assert.deepEqual([compact.data.excerpt, compact.data.votes, compact.data.carousel], ['0', 'on', 'off'])
  assert.deepEqual([blocks.data.excerpt, blocks.data.votes], ['120', 'off'])
  assert.deepEqual(html, {widget: 'html', data: {html: 'keep'}})

  // Once: a widget set to Default since stays Default.
  await db.setObject('widgets:global', {sidebar: JSON.stringify([placed({style: 'compact', excerpt: '', votes: ''})])})
  await compat.migrate()
  const again = JSON.parse((await db.getObject('widgets:global')).sidebar)[0]
  assert.deepEqual([again.data.excerpt, again.data.votes], ['', ''])
})
