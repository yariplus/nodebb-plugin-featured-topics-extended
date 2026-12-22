const {test, beforeEach} = require('node:test')
const assert = require('node:assert/strict')

const {db, Topics, lib} = require('./mocks')
const featured = lib('featured')
const compat = lib('compat')

beforeEach(() => db.reset())

test('stale auto-feature entries are removed once (#74)', async () => {
  await db.sortedSetAdd('categories:cid', 1, 3)
  await db.sortedSetAdd('categories:cid', 2, 4)
  await featured.createList(1, 'Picks')
  await featured.setAutoFeature(1, 'picks', [3])

  // Leftovers from the old bug: a deleted list, and a category removed from a list.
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

test('what deleted lists left behind is removed once', async () => {
  await featured.createDefaultFeaturedList(0)
  await featured.createList(0, 'Showcase')
  Topics.add({tid: 8, timestamp: 8000})
  await featured.featureTopic(0, 8, 'showcase')
  await featured.setAutoFeature(0, 'showcase', [3])
  // Lists made before 0.13 could have colons in their names; new ones can't.
  await db.sortedSetAdd('fte:5:lists', 1, 'Picks:tids')
  await db.setObjectField('fte:5:lists:slugs', 'pickstids', 'Picks:tids')
  await db.setObject('fte:5:list:Picks:tids', {name: 'Picks:tids', topics: 0, slug: 'pickstids'})
  const kept = [...db.dump().keys()].sort()

  // What deleting a list before 0.13 left behind, for the forum and a user.
  await db.sortedSetAdd('fte:0:list:Old:tids', 1, 8)
  await db.sortedSetAdd('tid:8:featured', 0, '0:Old')
  await db.sortedSetAdd('fte:0:list:Old:autofeature', 0, 3)
  await db.sortedSetAdd('fte:5:list:A:b:tids', 1, 9)
  await db.sortedSetAdd('tid:9:featured', 0, '5:A:b')
  await db.sortedSetAdd('fte:5:list:A:b:autofeaturetags', 0, 'guide')
  await db.sortedSetAdd('fte:autofeature:tag:guide', 0, '5:A:b')
  // A user whose lists are all gone.
  await db.sortedSetAdd('fte:6:list:Gone:autofeature', 0, 4)

  await compat.migrate()

  // Only the leftovers are removed. The existing lists are kept, including
  // `Picks:tids`, whose settings key looks like the topics key of a list `Picks`.
  const now = [...db.dump().keys()].filter(key => key !== 'fte:migrations' && !key.startsWith('settings:')).sort()
  assert.deepEqual(now, kept)
  assert.deepEqual(await db.getSortedSetRange('tid:8:featured', 0, -1), ['0:Showcase'])
  assert.equal(await db.isSetMember('fte:migrations', 'orphaned-list-keys'), true)

  // It does not run again.
  await db.sortedSetAdd('fte:0:list:Old:tids', 1, 8)
  await compat.migrate()
  assert.equal(await db.exists('fte:0:list:Old:tids'), true)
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
  // No list got the custom template, so it's kept instead of thrown away.
  assert.equal(saved.customTemplate, '<b>x</b>')
  assert.equal(saved.newsHideAnon, 'on')

  // Only runs once, so a list changed afterwards keeps the change.
  await db.setObject('fte:0:list:News', {style: 'cards'})
  await compat.migrate()
  assert.equal((await db.getObject('fte:0:list:News')).style, 'cards')
})

test('a custom template moves onto the lists as the admin wrote it, rendered sanitized', async () => {
  const compat = lib('compat')
  const styles = lib('styles')
  const featured = lib('featured')

  await db.setObject('settings:featured-topics-extended', {newsTemplate: 'custom', customTemplate: '<b>{topics.title}</b>'})
  await db.sortedSetAdd('fte:0:lists', 1, 'News')
  await db.setObject('fte:0:list:News', {name: 'News', slug: 'news'})

  await compat.migrate()

  const list = await db.getObject('fte:0:list:News')
  assert.equal(list.style, 'custom')
  assert.equal(list.customTemplate, '<b>{topics.title}</b>')
  assert.equal(list.customTrusted, undefined)

  // Rendered like any other custom template: allowed values only, then sanitized.
  const benchpress = require.main.require('benchpressjs')
  const Posts = require.main.require('./src/posts')
  const {runtime} = benchpress
  const {sanitize} = Posts
  let given
  benchpress.runtime = (helpers, data) => { given = data; return '<b>A</b><script>x()</script>' }
  Posts.sanitize = html => html.replace(/<script>.*?<\/script>/g, '')
  try {
    const topics = [{tid: 1, title: 'A', fteVotes: '<b>votes</b>', post: {content: ''}}]
    const html = await styles.render({req: {}, uid: 0, topics, display: await featured.getListDisplay(0, 'News')})
    assert.equal(html, '<div class="fte-custom"><b>A</b></div>')
    assert.equal(given.topics[0].fteVotes, '', 'votes are off, so no buttons')
  } finally {
    benchpress.runtime = runtime
    Posts.sanitize = sanitize
  }
})

test('a News widget with the Custom template gives the template to its list, and shows the list style', async () => {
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
  // The news page keeps its own style. The template is there for the widget.
  assert.equal(news.style, 'porta')
  assert.equal(news.customTemplate, '<b>{topics.title}</b>')
  assert.equal(news.customTrusted, undefined)
  assert.equal((await db.getObject('fte:0:list:Picks')).customTemplate, undefined)
  assert.equal((await db.getObject('settings:featured-topics-extended')).customTemplate, undefined)

  const widget = JSON.parse((await db.getObject('widgets:global')).sidebar)[0]
  assert.equal(widget.widget, 'featuredTopicsEx')
  // Widgets have no Custom style of their own: it shows the list's style, and
  // the list's template once the list is set to Custom.
  assert.equal(widget.data.style, 'list')
  const display = styles.forWidget(await featured.getListDisplay(0, 'News'), widget.data)
  assert.equal(display.style, 'porta')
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
  // News used the list's post length and votes, so those become Default.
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
  // The Default style used the list's own display settings.
  assert.deepEqual([list.data.excerpt, list.data.votes, list.data.carousel], ['', '', ''])
  // With its own style, blank meant no limit and unchecked meant off.
  assert.deepEqual([compact.data.excerpt, compact.data.votes, compact.data.carousel], ['0', 'on', 'off'])
  assert.deepEqual([blocks.data.excerpt, blocks.data.votes], ['120', 'off'])
  assert.deepEqual(html, {widget: 'html', data: {html: 'keep'}})

  // Only runs once, so a widget set to Default afterwards stays that way.
  await db.setObject('widgets:global', {sidebar: JSON.stringify([placed({style: 'compact', excerpt: '', votes: ''})])})
  await compat.migrate()
  const again = JSON.parse((await db.getObject('widgets:global')).sidebar)[0]
  assert.deepEqual([again.data.excerpt, again.data.votes], ['', ''])
})

test('only the primary process runs the migrations', async () => {
  const nconf = require.main.require('nconf')
  const get = nconf.get

  await db.setObject('settings:featured-topics-extended', {newsTemplate: 'Porta'})
  await db.sortedSetAdd('fte:0:lists', 1, 'News')
  await db.setObject('fte:0:list:News', {name: 'News', slug: 'news'})

  nconf.get = key => key === 'isPrimary' ? false : ''
  try {
    await compat.migrate()
  } finally {
    nconf.get = get
  }

  assert.equal(await db.exists('fte:migrations'), false)
  assert.equal((await db.getObject('fte:0:list:News')).style, undefined)
  assert.equal((await db.getObject('settings:featured-topics-extended')).newsTemplate, 'Porta')

  await compat.migrate()
  assert.equal((await db.getObject('fte:0:list:News')).style, 'porta')
})

test('the display settings are marked moved before the old ones are dropped', async () => {
  await db.setObject('settings:featured-topics-extended', {newsTemplate: 'Porta'})
  await db.sortedSetAdd('fte:0:lists', 1, 'News')
  await db.setObject('fte:0:list:News', {name: 'News', slug: 'news'})
  await db.sortedSetAdd('users:joindate', 1, '5')
  await db.sortedSetAdd('fte:5:lists', 1, 'Blog')
  await db.setObject('fte:5:list:Blog', {name: 'Blog', slug: 'blog'})

  // Once the old values are deleted, running this again would reset every
  // list to the default style.
  const deleteObjectFields = db.deleteObjectFields
  const exists = db.exists
  let flagged
  const checked = []
  db.deleteObjectFields = async (key, fields) => {
    if (fields.includes('newsTemplate')) flagged = await db.isSetMember('fte:migrations', 'per-list-display')
    return deleteObjectFields(key, fields)
  }
  db.exists = async key => {
    checked.push(key)
    return exists(key)
  }
  try {
    await compat.migrate()
  } finally {
    db.deleteObjectFields = deleteObjectFields
    db.exists = exists
  }

  assert.equal(flagged, true)
  // The users' lists are looked up together, not one by one.
  assert.ok(checked.some(key => Array.isArray(key) && key.includes('fte:5:lists')))
  assert.ok(!checked.includes('fte:5:lists'))
  assert.equal((await db.getObject('fte:5:list:Blog')).style, 'porta')
})

test('list create locks left by a stop are cleared at startup', async () => {
  await db.setObjectField(featured.LOCKS, 'lists:1', 1)

  await compat.migrate()

  assert.equal(await db.exists(featured.LOCKS), false)
  await featured.createList(1, 'Picks')
})

test('a new forum gets its News list at startup', async () => {
  await compat.migrate()

  assert.equal(await featured.getListNameBySlug(0, 'news'), 'News')
})

// A list the way versions before 0.13 made it, which didn't check whether its
// slug was free, or whether it had one.
const createOldList = async (theirid, list, slug, created) => {
  await db.sortedSetAdd(`fte:${theirid}:lists`, created, list)
  await db.sortedSetAdd(`fte:${theirid}:lists:byslug`, 0, `${slug}:${list}`)
  await db.setObjectField(`fte:${theirid}:lists:slugs`, slug, list)
  await db.setObject(`fte:${theirid}:list:${list}`, {name: list, topics: 0, slug, created})
}

test('old lists that share a slug, or have none, each get their own', async () => {
  await db.sortedSetAdd('users:joindate', 1, 5)
  for (const theirid of [0, 5]) {
    await createOldList(theirid, 'My List', 'my-list', 1)
    await createOldList(theirid, 'my list!', 'my-list', 2)
    await createOldList(theirid, '!!!', '', 3)
    await createOldList(theirid, 'Other', 'other', 4)
  }

  await compat.migrate()

  for (const theirid of [0, 5]) {
    const slugs = {}
    for (const name of ['My List', 'my list!', '!!!', 'Other']) {
      const {slug} = await db.getObject(`fte:${theirid}:list:${name}`)
      slugs[name] = slug
      assert.equal(await featured.getListNameBySlug(theirid, slug), name)
      assert.equal(await db.isSortedSetMember(`fte:${theirid}:lists:byslug`, `${slug}:${name}`), true)
    }
    // The list the slug already led to keeps it, so links stay the same.
    assert.deepEqual(slugs, {'My List': 'my-list-2', 'my list!': 'my-list', '!!!': 'list', Other: 'other'})
  }

  // Now deleting one leaves the other.
  await featured.deleteList(0, 'my-list-2')
  assert.equal(await featured.getListNameBySlug(0, 'my-list'), 'my list!')
  assert.equal(await db.isSortedSetMember('fte:0:lists', 'My List'), false)
})

test('after that, auto-feature adds topics to the list that chose the category', async () => {
  Topics.add({tid: 5, timestamp: 5000})
  await createOldList(0, 'My List', 'my-list', 1)
  await createOldList(0, 'my list!', 'my-list', 2)
  await createOldList(0, '!!!', '', 3)
  for (const list of ['My List', '!!!']) {
    await db.sortedSetAdd('fte:autofeature:3', 0, `0:${list}`)
    await db.sortedSetAdd(`fte:0:list:${list}:autofeature`, 0, 3)
  }
  await compat.migrate()

  for (const member of await featured.getAutoFeatureLists(3, [])) await featured.autoFeatureTopic(0, 5, member.slice(2))

  const on = async list => (await db.getSortedSetRange(`fte:0:list:${list}:tids`, 0, -1)).length
  assert.deepEqual([await on('My List'), await on('my list!'), await on('!!!')], [1, 0, 1])
})
