const {test} = require('node:test')
const assert = require('node:assert/strict')

const {lib, Widgets} = require('./mocks')
const nodebb = require('./nodebb')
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
    '{{{ each topics }}}{{{ if topics.fteVotes }}}<div>{{topics.fteVotes}}</div>{{{ end }}}{{{ end }}}',
    '<!-- BEGIN topics -->{{topics.fteVotes}}<!-- IF !topics.fteVotes -->-<!-- ENDIF !topics.fteVotes --><!-- END topics -->',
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
    '{{{topics.fteVotes}}}',
    '{{topics.fteVotes.length}}',
    '{{topics.fteVotesX}}',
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

  // The form hides the carousel setting at Default, so what it was before doesn't count.
  assert.equal(styles.forWidget(list, {style: 'list', carousel: 'off'}).carousel, true)
  assert.equal(styles.forWidget({...list, carousel: false}, {style: '', carousel: 'on'}).carousel, false)
  assert.equal(styles.forWidget({...list, carousel: false}, {style: 'scout', carousel: 'on'}).carousel, true)
})

test('a widget shows its global list\'s custom template at Default, and has no Custom style of its own', () => {
  const list = {...styles.DEFAULTS, style: 'custom', customTemplate: '{{{ each topics }}}{topics.title}{{{ end }}}'}

  assert.equal(styles.forWidget(list, {}).style, 'custom')
  assert.equal(styles.forWidget(list, {style: 'list'}).style, 'custom')
  // A widget's own style replaces the list's.
  assert.equal(styles.forWidget(list, {style: 'scout'}).style, 'scout')
  // A widget saved with Custom shows the list's own style.
  assert.equal(styles.forWidget({...list, style: 'cards'}, {style: 'custom'}).style, 'cards')
  assert.equal(styles.forWidget(list, {style: 'custom'}).style, 'custom')
  // A template the check refuses falls back.
  assert.equal(styles.forWidget({...list, customTemplate: '{../constructor}'}, {}).style, 'porta')
})

// What a custom template's output is wrapped in.
const inCustom = html => `<div class="fte-custom">${html}</div>`

// Spies on Benchpress and the sanitizer for a custom template's render.
const withRender = async (render, fn) => {
  const benchpress = require.main.require('benchpressjs')
  const Posts = require.main.require('./src/posts')
  const {runtime} = benchpress
  const {sanitize} = Posts
  const calls = {rendered: [], sanitized: []}
  benchpress.runtime = (helpers, data, compiled) => { calls.rendered.push({template: compiled.template, data}); return render(data) }
  Posts.sanitize = html => { calls.sanitized.push(html); return html.replace(/<script>.*?<\/script>/g, '') }
  try {
    await fn(calls)
  } finally {
    benchpress.runtime = runtime
    Posts.sanitize = sanitize
  }
}

test('a global list\'s custom template is given only the allowed values and sanitized', async () => {
  await withRender(() => '<p>Hi</p><script>bad()</script>', async (calls) => {
    const topics = [{tid: 1, title: 'A', fteVotes: '<b>votes</b>', secret: 'x', user: {username: 'u', email: 'e'}, post: {content: '<p>c</p>', pid: 3}}]
    const display = {...styles.getDisplay({style: 'custom', customTemplate: '{{{ each topics }}}{topics.title}{{{ end }}}', customTrusted: '1'})}
    const html = await styles.render({req: {}, uid: 1, topics, display, data: {extra: 'x'}})

    assert.equal(html, inCustom('<p>Hi</p>'), 'a stored customTrusted is ignored')
    assert.equal(calls.sanitized.length, 1)
    const {data} = calls.rendered[0]
    assert.deepEqual(data.topics, [{tid: 1, title: 'A', user: {username: 'u'}, post: {pid: 3, content: '<p>c</p>'}, fteVotes: ''}])
    assert.equal(data.extra, undefined)
  })
})

test('a stored custom template the check refuses shows the default style', async () => {
  await withRender(() => 'never', async (calls) => {
    const rendered = []
    const req = {app: {renderAsync: async (template) => { rendered.push(template); return '<p>porta</p>' }}}
    const display = styles.getDisplay({style: 'custom', customTemplate: '{{{ each topics }}}{{topics.title}}{{{ end }}}'})

    assert.equal(await styles.render({req, uid: 0, topics: [], display}), '<p>porta</p>')
    assert.deepEqual(rendered, ['news-porta'])
    assert.equal(calls.rendered.length, 0)
    assert.equal(styles.withUsableTemplate(display).style, 'porta')
  })
})

test('a custom template places the Content Between widgets as they are, only outside tags', async () => {
  const template = '{{{ each topics }}}{topics.title}{{{ each widgets.contentbetween }}}{{widgets.contentbetween.html}}{{{ end }}}{{{ end }}}'
  assert.doesNotThrow(() => styles.checkUserTemplate(template))
  assert.throws(() => styles.checkUserTemplate('<!-- BEGIN widgets.contentbetween --><!-- END widgets.contentbetween -->'), /custom-template-not-allowed/)
  assert.throws(() => styles.checkUserTemplate('{widgets.contentbetween.html}'), /custom-template-not-allowed/)
  assert.throws(() => styles.checkUserTemplate('{{widgets.contentbetween.title}}'), /custom-template-not-allowed/)

  const render = ({widgets}) => {
    const [a, b] = widgets.contentbetween.map(widget => widget.html)
    return `<div>${a}</div><a title="${b}">x</a><p>${b} fte-between-${'0'.repeat(32)}-0</p>`
  }
  await withRender(render, async (calls) => {
    const display = {...styles.DEFAULTS, style: 'custom', customTemplate: template}
    const widgets = {contentbetween: [{html: '<script>ad()</script>'}, {html: '<p class="w">Two</p>'}]}
    const html = await styles.render({req: {}, uid: 0, topics: [], display, data: {widgets}})

    assert.equal(html, inCustom(`<div><script>ad()</script></div><a title="">x</a><p><p class="w">Two</p> fte-between-${'0'.repeat(32)}-0</p>`))
    assert.doesNotMatch(calls.sanitized[0], /<script>|class="w"/, 'the widgets are not given to the template')
  })
})

// Stands in for the voting buttons: each topic gets buttons naming its tid
// when `show` is on, like votes.addVoteButtonsIf.
const withVotes = async (fn) => {
  const votes = lib('votes')
  const {addVoteButtonsIf} = votes
  const shown = []
  votes.addVoteButtonsIf = async (show, topics) => {
    shown.push(show)
    if (show) topics.forEach(topic => { topic.fteVotes = `<span component="fte/votes" data-tid="${topic.tid}"><button component="fte/vote" data-delta="1"></button></span>` })
  }
  try {
    await fn(shown)
  } finally {
    votes.addVoteButtonsIf = addVoteButtonsIf
  }
}

test('a custom template places each topic\'s voting buttons as they are, only outside tags', async () => {
  const template = '{{{ each topics }}}<p>{topics.title} {{topics.fteVotes}}</p><a title="{{topics.fteVotes}}">x</a>{{{ end }}}'
  assert.doesNotThrow(() => styles.checkUserTemplate(template))

  // Like Benchpress: each topic's values in the template's places.
  const render = ({topics}) => topics.map(topic => `<p>${topic.title} ${topic.fteVotes}</p><a title="${topic.fteVotes}">x</a>`).join('')
  const topics = () => [{tid: 1, title: 'A', post: {pid: 11, content: ''}}, {tid: 2, title: 'B', post: {pid: 12, content: ''}}]

  await withVotes(async (shown) => {
    await withRender(render, async (calls) => {
      const display = {...styles.DEFAULTS, style: 'custom', customTemplate: template, votes: true}
      const html = await styles.render({req: {}, uid: 1, topics: topics(), display})

      assert.deepEqual(shown, [true])
      assert.equal(html, inCustom(
        '<p>A <span component="fte/votes" data-tid="1"><button component="fte/vote" data-delta="1"></button></span></p><a title="">x</a>' +
        '<p>B <span component="fte/votes" data-tid="2"><button component="fte/vote" data-delta="1"></button></span></p><a title="">x</a>'))
      assert.doesNotMatch(calls.sanitized[0], /component=/, 'the buttons are not given to the sanitizer')
    })

    // Off: no buttons, and the value is empty for if blocks.
    await withRender(render, async (calls) => {
      const display = {...styles.DEFAULTS, style: 'custom', customTemplate: template, votes: false}
      const html = await styles.render({req: {}, uid: 1, topics: topics(), display})

      assert.deepEqual(shown, [true, false])
      assert.equal(html, inCustom('<p>A </p><a title="">x</a><p>B </p><a title="">x</a>'))
      assert.deepEqual(calls.rendered[0].data.topics.map(topic => topic.fteVotes), ['', ''])
    })
  })
})

test('a topic cannot put in voting buttons or widgets by writing a marker', async () => {
  const template = '{{{ each topics }}}{{topics.post.content}}{{topics.fteVotes}}{{{ end }}}'
  let markers
  const render = ({topics}) => {
    markers = topics.map(topic => topic.fteVotes)
    // The topic's content guesses at markers, the real ones' form included.
    return topics.map(topic => topic.post.content + topic.fteVotes).join('')
  }

  await withVotes(async () => {
    await withRender(render, async () => {
      const guess = `fte-votes-${'0'.repeat(32)}-0- fte-between-${'a'.repeat(32)}-0-`
      const topics = [{tid: 1, title: 'A', post: {pid: 11, content: `<p>${guess}</p>`}}]
      const display = {...styles.DEFAULTS, style: 'custom', customTemplate: template, votes: true}
      const widgets = {contentbetween: [{html: '<script>ad()</script>'}]}
      const html = await styles.render({req: {}, uid: 1, topics, display, data: {widgets}})

      assert.match(markers[0], /^fte-votes-[0-9a-f]{32}-0-$/)
      assert.ok(!guess.includes(markers[0]))
      assert.equal(html, inCustom(`<p>${guess}</p><span component="fte/votes" data-tid="1"><button component="fte/vote" data-delta="1"></button></span>`))
    })
  })
})

test('a digit right after the voting buttons in a custom template does not hide them', async () => {
  await withVotes(async () => {
    await withRender(({topics}) => topics.map(topic => topic.fteVotes + topic.postcount).join(''), async () => {
      const topics = [{tid: 1, title: 'A', postcount: 7, post: {pid: 11, content: ''}}]
      const display = {...styles.DEFAULTS, style: 'custom', customTemplate: '{{{ each topics }}}{{topics.fteVotes}}{topics.postcount}{{{ end }}}', votes: true}

      assert.equal(await styles.render({req: {}, uid: 1, topics, display}),
        inCustom('<span component="fte/votes" data-tid="1"><button component="fte/vote" data-delta="1"></button></span>7'))
    })
  })
})

// A post from another server with a content warning, and a normal one.
const withWarning = () => [
  {tid: 1, title: 'A', thumb: '/thumb.png', thumbs: [{url: '/thumb.png'}], post: {pid: 1, contentWarning: 'Spoilers &amp; <b>blood</b> [[global:home]]', content: `<p>${'x'.repeat(50)}</p><img src="/a.png">`}},
  {tid: 2, title: 'B', post: {pid: 2, content: '<p>Fine</p><img src="/b.png">'}},
]
const FOLDED = '<details class="content-warning"><summary>Spoilers &amp; &lt;b&gt;blood&lt;/b&gt; &lsqb;&lsqb;global:home&rsqb;&rsqb;</summary>'

test('a post with a content warning is folded up under it, and its picture is not shown', async () => {
  let shown
  const req = {app: {renderAsync: async (template, data) => { shown = data.topics; return '' }}}
  await styles.render({req, uid: 0, topics: withWarning(), display: {...styles.DEFAULTS, excerpt: 10}})

  assert.equal(shown[0].post.content, `${FOLDED}<p>${'x'.repeat(7)}...</p></details>`)
  assert.equal(shown[0].imageurl, undefined)
  assert.equal(shown[0].thumb, undefined)
  assert.equal(shown[1].imageurl, '/b.png')
  assert.doesNotMatch(shown[1].post.content, /details/)
})

test('a content warning stays in a custom template, though the sanitizer takes out such tags', async () => {
  await withRender(({topics}) => topics.map(topic => `<div>${topic.post.content}</div>`).join(''), async (calls) => {
    const display = {...styles.DEFAULTS, style: 'custom', customTemplate: '{{{ each topics }}}<div>{{topics.post.content}}</div>{{{ end }}}', excerpt: 0}
    const html = await styles.render({req: {}, uid: 0, topics: withWarning(), display})

    assert.doesNotMatch(calls.sanitized[0], /details|summary/)
    assert.equal(html, inCustom(`<div>${FOLDED}<p>${'x'.repeat(50)}</p><img src="/a.png"></details></div><div><p>Fine</p><img src="/b.png"></div>`))
    assert.equal(calls.rendered[0].data.topics[0].imageurl, undefined)
  })
})

test('image URLs are kept only when safe in CSS url()', () => {
  const kept = {
    'https://example.com/a.png': 'https://example.com/a.png',
    'http://example.com/a b.png?x=1&amp;y=2': 'http://example.com/a%20b.png?x=1&y=2',
    '//cdn.example.com/a.png': '//cdn.example.com/a.png',
    '/assets/uploads/files/a.png': '/assets/uploads/files/a.png',
    '/forum/assets/a (1).png': '/forum/assets/a%20%281%29.png',
  }
  Object.entries(kept).forEach(([url, expected]) => assert.equal(styles.cssUrl(url), expected, url))

  const refused = [
    '', 'x', 'a.png', 'javascript:alert(1)', 'data:image/png;base64,AAAA', 'ftp://example.com/a.png',
    'x);position:fixed;inset:0;z-index:9999;background:red', 'jav&#x61;script:alert(1)', '&#99999999;',
    '/\\evil.example/a.png',
  ]
  refused.forEach(url => assert.equal(styles.cssUrl(url), '', url))

  // Nothing left in a URL can end url('...') or the declaration.
  const tricky = [
    'https://example.com/x);position:fixed;inset:0;background:red;(',
    "/a.png');background:red;('",
    '/a.png&quot;);background:red',
    '/a.png&#41;;background:red',
    'https://example.com/a\\);b',
    '/a.png\n);color:red',
    "//cdn.example.com/a.png');color:red",
  ]
  tricky.forEach(url => {
    const out = styles.cssUrl(url)
    assert.doesNotMatch(out, /[()'";\\\s<>]/, url)
    assert.match(out, /^(?:(?:https?:)?\/\/[^/\\]|\/[^/\\])/, url)
  })
})

test('entities without a semicolon cannot end url() after the template escapes the URL', () => {
  // What a style attribute holds once the browser decodes Benchpress's escape.
  const BROWSER = {'&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#x27;': "'", '&#x60;': '`', '&#x3D;': '='}
  const inStyle = url => nodebb.escape(url).replace(/&(?:amp|lt|gt|quot|#x27|#x60|#x3D);/g, entity => BROWSER[entity])
  const UNSAFE = /['"();\\\s]/

  const css = ';position&#58fixed&#59inset&#58&#48&#59z-index&#58&#57&#57&#57&#57&#59background&#58red'
  const payloads = [
    `https://evil.example/a.png?&#39&#41${css}`,
    `https://evil.example/a.png?&#x27&#x29${css}`,
    `https://evil.example/a.png?&#X27&#X29${css}`,
    `/a.png?&apos&#41${css}`,
    `/a.png?&quot&#41${css}`,
    `/a.png?&QUOT;&#41${css}`,
    `/a.png?&amp;#39&amp;#41${css}`,
    `/a.png?&amp;amp;#39&amp;amp;#x29${css}`,
    `/a.png?&#38;#39&#38;#x29${css}`,
    `/a.png?&#38;apos&#38;quot${css}`,
    `/a.png?x=&#65575&#65577${css}`,
    '/a.png#&#39&#41;color:red',
  ]
  payloads.forEach(url => {
    const out = styles.cssUrl(url)
    assert.ok(out, url)
    // The escape and the browser give back exactly the URL, with nothing in
    // it that could end url('...') or the declaration.
    assert.equal(inStyle(out), out, url)
    assert.doesNotMatch(out, UNSAFE, url)
  })

  // The post that showed it: markdown makes the image's src from the link.
  const post = '<p><img src="' + payloads[0].replace(/&/g, '&amp;') + '" alt="x"></p>'
  assert.doesNotMatch(inStyle(styles.cssUrl(styles.firstImage(post))), UNSAFE)

  // Query strings keep their `&`.
  const query = 'https://example.com/a.png?w=1&h=2&b=3'
  assert.equal(styles.cssUrl('https://example.com/a.png?w=1&amp;h=2&b=3'), query)
  assert.equal(inStyle(query), query)
})

test('a topic gets a safe image URL from its post, or none', async () => {
  const rendered = []
  const req = {app: {renderAsync: async (template, data) => { rendered.push(data); return '' }}}
  const topics = [
    {tid: 1, post: {content: '<p><img src="x);position:fixed;inset:0;z-index:9999;background:red)" alt=""></p>'}},
    {tid: 2, post: {content: '<img src="javascript:alert(1)">'}},
    {tid: 3, post: {content: '<img src="https://example.com/a.png?w=1&amp;h=2">'}},
    {tid: 4, thumb: '/assets/a);color:red.png', post: {content: ''}},
  ]

  await styles.render({req, uid: 0, topics, display: {...styles.DEFAULTS, style: 'scout', excerpt: 0}})

  assert.equal(rendered.length, 1)
  assert.equal(topics[0].imageurl, undefined)
  assert.equal(topics[1].imageurl, undefined)
  assert.equal(topics[2].imageurl, 'https://example.com/a.png?w=1&h=2')
  assert.equal(topics[3].imageurl, '/assets/a%29%3Bcolor:red.png')
})

test('a thumbnail URL from core is used as it is on a forum under a path', async () => {
  const nconf = require.main.require('nconf')
  const get = nconf.get
  nconf.get = key => key === 'relative_path' ? '/forum' : ''

  try {
    const topics = [
      {post: {content: ''}, thumbs: [{url: '/forum/assets/uploads/files/a.png'}]},
      {post: {content: ''}, thumbs: [{url: 'https://example.com/b.png'}]},
    ]
    // A custom template, so no vote buttons are looked up.
    const display = {...styles.DEFAULTS, style: 'custom', customTemplate: ''}
    await styles.render({req: {}, uid: 0, topics, display})

    assert.equal(topics[0].imageurl, '/forum/assets/uploads/files/a.png')
    assert.equal(topics[1].imageurl, 'https://example.com/b.png')
  } finally {
    nconf.get = get
  }
})

test('only the widgets between news topics are rendered, and only visible ones', async () => {
  Widgets.reset()
  const req = {baseUrl: '', path: '/api/news', useragent: {isMobile: true}}
  const res = {locals: {isAPI: true}}

  assert.deepEqual(await styles.getBetweenWidgets({req, res, uid: 1, template: 'news'}), [])
  assert.equal(Widgets.calls.length, 0, 'an empty area renders nothing')

  Widgets.setArea('news.tpl', 'contentbetween', [
    {widget: 'html', data: {html: '<p>Ad</p>'}},
    {widget: 'html', data: {html: '<p>Hidden</p>', hidden: true}},
    {widget: 'html', data: {html: '<p>Desktop</p>', 'hide-mobile': 'on'}},
    null,
  ])
  Widgets.setArea('global', 'contentbetween', [{widget: 'text', data: {html: '<p>Global</p>'}}])
  Widgets.setArea('news.tpl', 'sidebar', [{widget: 'html', data: {html: '<p>Side</p>'}}])

  assert.deepEqual(await styles.getBetweenWidgets({req, res, uid: 1, template: 'news'}), [{html: '<p>Ad</p>'}, {html: '<p>Global</p>'}])
  assert.deepEqual(Widgets.calls.map(call => call.hook), ['filter:widget.render:html', 'filter:widget.render:text'], 'the sidebar is left to core')

  const {payload} = Widgets.calls[0]
  assert.equal(payload.location, 'contentbetween')
  assert.equal(payload.area.template, 'news.tpl')
  assert.equal(payload.area.url, '/news')
  assert.deepEqual(payload.templateData.template, {name: 'news', news: true})
  assert.deepEqual(payload.templateData.config, {relative_path: ''})
})

test('a global list page renders its own Content Between widgets', async () => {
  Widgets.reset()
  const req = {baseUrl: '', path: '/featured/picks', useragent: {isMobile: false}}
  const res = {locals: {config: {relative_path: '/forum'}}}

  Widgets.setArea('news.tpl', 'contentbetween', [{widget: 'html', data: {html: '<p>News</p>'}}])
  Widgets.setArea('fte-list.tpl', 'contentbetween', [{widget: 'html', data: {html: '<p>List</p>'}}])

  assert.deepEqual(await styles.getBetweenWidgets({req, res, uid: 1, template: 'fte-list'}), [{html: '<p>List</p>'}])

  const {payload} = Widgets.calls[0]
  assert.equal(payload.area.template, 'fte-list.tpl')
  assert.equal(payload.area.url, '/featured/picks')
  assert.deepEqual(payload.templateData.template, {name: 'fte-list', 'fte-list': true})
  assert.deepEqual(payload.templateData.config, {relative_path: '/forum'})
})

test('only a style with a place between its topics gets the widgets', () => {
  const custom = {...styles.DEFAULTS, style: 'custom', customTemplate: '{{{ each widgets.contentbetween }}}{{{ end }}}'}

  assert.equal(styles.hasBetweenArea({...styles.DEFAULTS, style: 'porta'}), true)
  assert.equal(styles.hasBetweenArea(custom), true)
  assert.equal(styles.hasBetweenArea({...custom, customTemplate: '<p>No widgets</p>'}), false)
  assert.equal(styles.hasBetweenArea({...custom, customTemplate: '{{{ each widgets.contentbetween }}}{{widgets.contentbetween.title}}{{{ end }}}'}), false, 'refused by the check')
  for (const style of ['scout', 'category', 'compact', 'blocks', 'cards']) {
    assert.equal(styles.hasBetweenArea({...styles.DEFAULTS, style}), false, style)
  }
})

test('core leaves the Content Between area to the plugin on its pages only', async () => {
  const areas = () => ({header: [{widget: 'html'}], contentbetween: [{widget: 'html'}]})
  const original = Widgets.getWidgetDataForTemplates
  Widgets.getWidgetDataForTemplates = async templates => Object.fromEntries(templates.map(template => [template, areas()]))

  try {
    styles.leaveBetweenToPlugin()
    const wrapped = Widgets.getWidgetDataForTemplates
    styles.leaveBetweenToPlugin()
    assert.equal(Widgets.getWidgetDataForTemplates, wrapped, 'wrapped once')

    for (const template of ['news.tpl', 'fte-list.tpl']) {
      const data = await Widgets.getWidgetDataForTemplates(['global', template])
      assert.deepEqual(Object.keys(data[template]), ['header'], template)
      assert.deepEqual(Object.keys(data.global), ['header'], template)
    }

    const data = await Widgets.getWidgetDataForTemplates(['global', 'category.tpl'])
    assert.deepEqual(Object.keys(data['category.tpl']), ['header', 'contentbetween'])
    assert.deepEqual(Object.keys(data.global), ['header', 'contentbetween'])
  } finally {
    Widgets.getWidgetDataForTemplates = original
  }
})

test('a post\'s first image skips emoji', () => {
  const emoji = '<img class="not-responsive emoji emoji-android emoji--smile" src="/plugins/emoji/smile.png" alt=":smile:">'
  const cases = [
    [`<p>${emoji} Look <img src="/assets/a.png" alt=""></p>`, '/assets/a.png'],
    ['<img src="/e.png" alt=":)" class="emoji"><img src="/b.png">', '/b.png'],
    ['<img class=\'Emoji\' src="/e.png"><img src=\'/c.png\'>', '/c.png'],
    // Only the real class and src attributes count, not text inside others.
    ['<img alt="emoji > src=\'/no.png\'" data-class="emoji" src="/d.png">', '/d.png'],
    ['<IMG SRC=/e.png>', '/e.png'],
    [emoji, undefined],
    // A link preview's website icon.
    ['<img src="https://a.test/icon.png" alt="favicon"><img src="/f.png" alt="My favicon">', '/f.png'],
    ['<p>No images</p>', undefined],
    [undefined, undefined],
  ]
  cases.forEach(([html, expected]) => assert.equal(styles.firstImage(html), expected, html))
})

test('a topic that opens with an emoji gets its first real image', async () => {
  const req = {app: {renderAsync: async () => ''}}
  const topics = [
    {tid: 1, post: {content: '<p><img class="emoji" src="/plugins/emoji/wave.png" alt=":wave:"> Hi <img src="/assets/a.png"></p>'}},
    {tid: 2, post: {content: '<p><img class="emoji" src="/plugins/emoji/wave.png" alt=":wave:"> Hi</p>'}},
  ]

  await styles.render({req, uid: 0, topics, display: {...styles.DEFAULTS, style: 'blocks', excerpt: 0}})

  assert.equal(topics[0].imageurl, '/assets/a.png')
  assert.equal(topics[1].imageurl, undefined)
})

test('allowed tokens cannot be joined into others by the text around one', () => {
  const templates = [
    '{{topics.post.con{topics.tid}tent}}',
    '{{{ if topics.ti{topics.tid}d }}}x{{{ end }}}',
    '{{{ each top{config.relative_path}ics }}}{{{ end }}}',
    '<!-- IF topics.t{topics.tid}id -->x<!-- ENDIF topics.tid -->',
  ]
  for (const template of templates) {
    assert.throws(() => styles.checkUserTemplate(template), {message: '[[fte:error.custom-template-not-allowed]]'}, template)
  }
})


test('a template can show only so many values, and the post only twice', () => {
  const each = body => `{{{ each topics }}}${body}{{{ end }}}`

  assert.doesNotThrow(() => styles.checkUserTemplate(each('{{topics.post.content}}{{{ if topics.title }}}{{topics.post.content}}{{{ end }}}')))
  assert.throws(() => styles.checkUserTemplate(each('{{topics.post.content}}'.repeat(styles.TEMPLATE_CONTENT_MAX + 1))), {message: `[[fte:error.custom-template-too-much-content, ${styles.TEMPLATE_CONTENT_MAX}]]`})

  // Every kind of value counts.
  const many = count => each('{{topics.post.content}} {{topics.fteVotes}} {config.relative_path} ' + '{topics.title} '.repeat(count - 3))
  assert.doesNotThrow(() => styles.checkUserTemplate(many(styles.TEMPLATE_VALUES_MAX)))
  assert.throws(() => styles.checkUserTemplate(many(styles.TEMPLATE_VALUES_MAX + 1)), {message: `[[fte:error.custom-template-too-many-values, ${styles.TEMPLATE_VALUES_MAX}]]`})
  // Conditions and blocks aren't values.
  assert.doesNotThrow(() => styles.checkUserTemplate(each('{{{ if topics.title }}}-{{{ end }}}'.repeat(styles.TEMPLATE_VALUES_MAX + 1))))
})

test('a custom template that renders far too much shows the default style', async () => {
  await withRender(() => 'x'.repeat(styles.RENDERED_MAX + 1), async (calls) => {
    const rendered = []
    const req = {app: {renderAsync: async (template) => { rendered.push(template); return '<p>porta</p>' }}}
    const display = styles.getDisplay({style: 'custom', customTemplate: '{{{ each topics }}}{topics.title}{{{ end }}}<p>big</p>'})

    assert.equal(await styles.render({req, uid: 0, topics: [], display}), '<p>porta</p>')
    assert.deepEqual(rendered, ['news-porta'])
    assert.equal(calls.sanitized.length, 0, 'it is not sanitized')
  })
})

test('blocks can only go so deep, in either syntax', () => {
  const max = styles.TEMPLATE_DEPTH_MAX
  const nested = (open, close, depth) => open.repeat(depth) + 'x' + close.repeat(depth)
  const syntaxes = [
    ['{{{ if carousel }}}', '{{{ end }}}'], ['{{{if !topics.thumb}}}', '{{{end}}}'],
    ['<!--IF @first-->', '<!-- ENDIF @first -->'], ['{{{ if topics.title }}}', '<!-- END -->'], ['<!-- IF @last -->', ''],
  ]
  const refused = {message: `[[fte:error.custom-template-too-deep, ${max}]]`}

  for (const [open, close] of syntaxes) {
    assert.doesNotThrow(() => styles.checkUserTemplate(nested(open, close, max)), open)
    assert.throws(() => styles.checkUserTemplate(nested(open, close, max + 1)), refused, open)
  }
  // Blocks after each other aren't deeper, and an end with no block doesn't
  // make room for another one.
  assert.doesNotThrow(() => styles.checkUserTemplate('{{{ if carousel }}}a{{{ else }}}b{{{ end }}}'.repeat(100)))
  assert.throws(() => styles.checkUserTemplate('{{{ end }}}'.repeat(max) + nested('{{{ if carousel }}}', '{{{ end }}}', max + 1)), refused)

  // A block can't be hidden inside another one's token.
  const hidden = `<!-- IF carousel${'{{{ if carousel }}}'.repeat(max)}-->x<!-- END -->`
  assert.throws(() => styles.checkUserTemplate(hidden), {message: '[[fte:error.custom-template-not-allowed]]'})

  // A saved template that's too deep isn't compiled either.
  const customTemplate = nested('{{{ if carousel }}}', '{{{ end }}}', max + 1)
  assert.equal(styles.withUsableTemplate(styles.getDisplay({style: 'custom', customTemplate})).style, styles.DEFAULTS.style)
})

test('an each can\'t be inside another one for the same values', () => {
  const topics = body => `{{{ each topics }}}${body}{{{ end }}}`
  const widgets = body => `{{{ each widgets.contentbetween }}}${body}{{{ end }}}`
  const refused = {message: '[[fte:error.custom-template-nested-each]]'}

  assert.doesNotThrow(() => styles.checkUserTemplate(topics(`{topics.title}${widgets('')}`) + topics('{topics.tid}') + widgets('')))
  assert.throws(() => styles.checkUserTemplate(topics(topics('x'))), refused)
  assert.throws(() => styles.checkUserTemplate(topics(`<!-- IF carousel --><!-- BEGIN topics -->x<!-- END topics --><!-- ENDIF carousel -->`)), refused)
  assert.throws(() => styles.checkUserTemplate(topics(widgets(topics('x')))), refused)
  assert.throws(() => styles.checkUserTemplate(widgets(topics(widgets('x')))), refused)
})

test('a template is compiled in the newer syntax with every block closed', async () => {
  const cases = [
    ['<!-- BEGIN topics --><!-- IF !topics.thumb -->a<!-- ELSE -->b<!-- ENDIF !topics.thumb --><!-- END topics -->', '{{{ each topics }}}{{{ if !topics.thumb }}}a{{{ else }}}b{{{ end }}}{{{ end }}}'],
    ['<!--IF @first-->{topics.tid}<!--END-->{{{if topics.user.icon:text}}}{{topics.fteVotes}}{{{end}}}', '{{{ if @first }}}{topics.tid}{{{ end }}}{{{ if topics.user.icon:text }}}{{topics.fteVotes}}{{{ end }}}'],
    // Mistakes, which only templates saved by an older version still have.
    ['a{{{ else }}}b', 'ab', true],
    ['{{{ each topics }}}{{{ if carousel }}}a', '{{{ each topics }}}{{{ if carousel }}}a{{{ end }}}{{{ end }}}', true],
    ['{{{ if carousel }}}a{{{ else }}}b{{{ else }}}c{{{ end }}}', '{{{ if carousel }}}a{{{ else }}}bc{{{ end }}}', true],
    // Benchpress works out which end is extra, so it gets the template as it was.
    ['<!-- BEGIN topics --><!-- IF topics.thumb -->a<!-- ENDIF topics.thumb --><!-- ENDIF topics.thumb -->b<!-- END topics -->', undefined, true],
  ]
  const req = {app: {renderAsync: async template => template}}

  for (const [customTemplate, compiled, broken] of cases) {
    await withRender(() => 'ok', async (calls) => {
      const topics = [{tid: 1, title: 'A', post: {content: '<p>c</p>', pid: 3}}]
      assert.match(await styles.render({req, uid: 0, topics, display: styles.getDisplay({style: 'custom', customTemplate})}), /ok/)
      assert.equal(calls.rendered[0].template, compiled || customTemplate)

      if (broken) await assert.rejects(styles.tryTemplate(customTemplate), {message: '[[fte:error.custom-template-broken]]'}, customTemplate)
      else await styles.tryTemplate(customTemplate)
    })
  }
})

test('an old template with an extra end can\'t have many blocks', () => {
  const extra = body => `<!-- END -->${body}`
  assert.throws(() => styles.checkUserTemplate(extra('<!-- END -->'.repeat(30))), {message: '[[fte:error.custom-template-broken]]'})

  assert.doesNotThrow(() => styles.checkUserTemplate(extra('<!-- IF carousel -->x<!-- END -->'.repeat(50) + '<!-- BEGIN topics -->x<!-- END topics -->')))
  for (const block of ['<!-- IF carousel -->x<!-- END -->'.repeat(300), '<!-- BEGIN topics -->x<!-- END topics -->'.repeat(10)]) {
    assert.doesNotThrow(() => styles.checkUserTemplate(block))
    assert.throws(() => styles.checkUserTemplate(extra(block)), {message: '[[fte:error.custom-template-broken]]'})
  }
})

test('a page whose template leaves too many tags open shows the default style', async () => {
  const req = {app: {renderAsync: async template => template}}
  const display = styles.getDisplay({style: 'custom', customTemplate: '{{{ each topics }}}<b>{topics.title}{{{ end }}}<p>open</p>'})
  const page = html => withRender(() => html, async (calls) => {
    page.html = await styles.render({req, uid: 0, topics: [], display})
    page.sanitized = calls.sanitized.length
  })

  await page('<b>'.repeat(styles.TAG_DEPTH_MAX) + 'x')
  assert.match(page.html, /^<div class="fte-custom"><b>/)
  await page('<b>x</b>'.repeat(styles.TAG_DEPTH_MAX * 2))
  assert.match(page.html, /^<div class="fte-custom"><b>/)
  await page('<b>'.repeat(styles.TAG_DEPTH_MAX + 1) + 'x')
  assert.equal(page.html, 'news-porta')
  assert.equal(page.sanitized, 0)
})

test('a custom template with a mistake in a srcset shows the default style', async () => {
  const req = {app: {renderAsync: async template => template}}
  const display = {...styles.DEFAULTS, style: 'custom', customTemplate: 'x'}
  const isShown = async (srcset) => {
    let html
    await withRender(() => `<img srcset="${srcset}">`, async (calls) => {
      html = await styles.render({req, uid: 0, topics: [], display})
      assert.equal(calls.sanitized.length, html === 'news-porta' ? 0 : 1, srcset)
    })
    return html !== 'news-porta'
  }

  const fine = [
    '', '/a.png', '/a.png 480w, /b.png 800w', '/a.png 1x,/b.png 2.5x', ' /a.png .5x , ,/b.png\n1e2x, ', '/a.png 480w 200h',
    'https://example.com/w_100,h_50/a.png 1x, https://example.com/b.png', '/a.png 100w, '.repeat(1000),
    'https://example.com/1.23.45\u202fPM.png 1024w, /b\u00a01x',
  ]
  for (const srcset of fine) assert.equal(await isShown(srcset), true, srcset)

  const mistakes = [
    '/a.png 0w', '/a.png b', '/a.png 480w 2x', '/a.png 480W', '/a.png -1x', '/a.png (1x)', '/a.png 1x /b.png 2x',
    '/a.png\u00a01x /b.png', '/a.png 1x\u00a0', `/a.png${','.repeat(10)}/b.png`, 'a'.repeat(20001),
  ]
  for (const srcset of mistakes) assert.equal(await isShown(srcset), false, srcset)
})

test('a custom template that takes too long to sanitize shows the default style', async () => {
  const Posts = require.main.require('./src/posts')
  const req = {app: {renderAsync: async template => template}}
  const display = {...styles.DEFAULTS, style: 'custom', customTemplate: 'x'}
  const render = () => styles.render({req, uid: 0, topics: [], display})

  await withRender(() => '<p>x</p>', async () => {
    Posts.sanitize = () => { for (;;); }
    assert.equal(await render(), 'news-porta')
    // It works again right after, and other errors aren't hidden.
    Posts.sanitize = html => html
    assert.equal(await render(), inCustom('<p>x</p>'))
    Posts.sanitize = () => { throw new Error('broken') }
    await assert.rejects(render(), {message: 'broken'})
  })
})

test('a custom template can\'t hide tags from the check with a CDATA section', async () => {
  await withRender(() => '<![CDATA[>x', async (calls) => {
    await styles.render({req: {}, uid: 0, topics: [], display: {...styles.DEFAULTS, style: 'custom', customTemplate: 'x'}})
    assert.deepEqual(calls.sanitized, ['<!&#91;CDATA[>x'])
  })
})

test('a custom template can tell whether the list\'s Carousel setting is on', async () => {
  const req = {app: {renderAsync: async template => template}}
  for (const carousel of [true, false]) {
    await withRender(data => String(data.carousel), async () => {
      const display = {...styles.DEFAULTS, style: 'custom', customTemplate: '{{{ if carousel }}}a{{{ end }}}', carousel}
      assert.equal(await styles.render({req, uid: 0, topics: [], display}), inCustom(String(carousel)))
    })
  }
})

test('the theme\'s topic list in a widget doesn\'t have the names NodeBB looks up on the whole page', async () => {
  const list = '<ul component="category"><li component="category/topic" data-tid="1"><span component="topic/labels"><i component="topic/pinned"></i></span>' +
    '<b title="a > b" component="topic/post-count">2</b><p>component="category"</p></li></ul>'
  const req = {app: {renderAsync: async () => list}}
  const render = data => styles.render({req, uid: 0, topics: [], display: {...styles.DEFAULTS, style: 'category'}, data})

  assert.equal(await render({isPage: true}), list)
  assert.equal(await render(), '<ul component="fte/category"><li component="fte/category/topic" data-tid="1"><span component="fte/topic/labels"><i component="topic/pinned"></i></span>' +
    '<b title="a > b" component="fte/topic/post-count">2</b><p>component="category"</p></li></ul>')
})

test('a custom template that breaks when it runs is refused, and an old one shows the default style', async () => {
  const customTemplate = '{{{ each topics }}}{topics.title}{{{ end }}}{{{ if @first }}}<hr>{{{ end }}}'
  // Only breaks with topics.
  const render = data => {
    if (data.topics.length) throw new Error('index is not defined')
    return ''
  }
  await withRender(render, async () => {
    await assert.rejects(styles.tryTemplate(customTemplate), {message: '[[fte:error.custom-template-broken]]'})

    const req = {app: {renderAsync: async template => template}}
    const topics = [{tid: 1, title: 'A', post: {content: '<p>c</p>', pid: 3}}]
    assert.equal(await styles.render({req, uid: 0, topics, display: styles.getDisplay({style: 'custom', customTemplate})}), 'news-porta')
  })
  await withRender(() => '', async (calls) => {
    await styles.tryTemplate(customTemplate)
    const {topics} = calls.rendered.at(-1).data
    assert.equal(topics.length, 3)
    assert.equal(topics[0].category.name, '1')
    assert.equal(topics[0].post.content, '1')
  })
})

test('a custom template\'s text is not translated', async () => {
  await withRender(() => '<p>[[global:home]] and [[fte:x, y]]</p>', async () => {
    const display = styles.getDisplay({style: 'custom', customTemplate: '{{{ each topics }}}{topics.title}{{{ end }}}<p>tx</p>'})
    const html = await styles.render({req: {}, uid: 0, topics: [], display})

    assert.equal(html, inCustom('<p>&lsqb;&lsqb;global:home&rsqb;&rsqb; and &lsqb;&lsqb;fte:x, y&rsqb;&rsqb;</p>'))
  })
})

test('compiled custom templates are kept only up to a limit', async () => {
  await withRender(() => '', async (calls) => {
    for (let i = 0; i < 150; i++) {
      const display = styles.getDisplay({style: 'custom', customTemplate: `{{{ each topics }}}{topics.title}{{{ end }}}<p>${i}</p>`})
      await styles.render({req: {}, uid: 0, topics: [], display})
    }

    assert.equal(calls.rendered.length, 150)
    assert.equal(calls.rendered[149].template, '{{{ each topics }}}{topics.title}{{{ end }}}<p>149</p>')
    assert.ok(styles.compiledCount() <= 100)
  })
})

test('a category background image is kept only when safe, without changing the category', async () => {
  const rendered = []
  const req = {app: {renderAsync: async (template, data) => { rendered.push(data); return '' }}}
  const shared = {cid: 1, backgroundImage: 'https://remote.example/a.png);position:fixed'}
  const topics = [
    {tid: 1, category: shared},
    {tid: 2, category: {cid: 2, backgroundImage: '/assets/uploads/category/a.png'}},
  ]

  await styles.render({req, uid: 0, topics, display: {...styles.DEFAULTS, style: 'blocks'}})

  assert.doesNotMatch(rendered[0].topics[0].category.backgroundImage, /[()'";\s]/)
  assert.equal(rendered[0].topics[1].category.backgroundImage, '/assets/uploads/category/a.png')
  assert.equal(shared.backgroundImage, 'https://remote.example/a.png);position:fixed', 'the shared category is copied, not changed')
})

test('a style is rendered in the page\'s language, with [[...]] in posts kept as text', async () => {
  const User = require.main.require('./src/user')
  const {getSettings} = User
  User.getSettings = async uid => ({userLang: uid === 1 ? 'pl' : 'en-GB'})
  const rendered = []
  const req = query => ({query, app: {renderAsync: async (template, data) => { rendered.push(data); return '' }}})
  const show = async (uid, query) => {
    const topics = [{tid: 1, title: 'A', post: {pid: 1, content: 'See [[global:home]] <b>x</b>'}}]
    await styles.render({req: req(query), uid, topics, display: styles.DEFAULTS})
    return rendered.pop()
  }
  try {
    // ?lang=, or a guest's language when the forum detects it, comes in the query.
    assert.equal((await show(0, {lang: 'de'}))._i18n.language, 'de')
    assert.equal((await show(1, {}))._i18n.language, 'pl')
    assert.equal((await show(0, {}))._i18n.language, 'en-GB')
    assert.equal((await show(0, {})).topics[0].post.content, 'See &lsqb;&lsqb;global:home&rsqb;&rsqb; <b>x</b>')
  } finally {
    User.getSettings = getSettings
  }
})

test('the Category style gets the theme\'s settings and the reader\'s language', async () => {
  const shown = {}
  const req = {app: {renderAsync: async (template, data) => { shown[template] = data; return '' }}}
  const res = {locals: {config: {theme: {mobileTopicTeasers: true}, userLang: 'xx', relative_path: '/wrong'}}}
  const render = style => styles.render({req, res, uid: 0, topics: [], display: {...styles.DEFAULTS, style}})

  await render('category')
  const {config} = shown['widgets/featured-topics-ex-list']
  assert.deepEqual(config.theme, {mobileTopicTeasers: true})
  assert.equal(config.userLang, 'en-GB')
  assert.notEqual(config.relative_path, '/wrong')

  // The other styles only use the path.
  await render('porta')
  assert.deepEqual(Object.keys(shown['news-porta'].config), ['relative_path'])
})

test('styles are told when the reputation system is off', async () => {
  const meta = require.main.require('./src/meta')
  let shown
  const req = {app: {renderAsync: async (template, data) => { shown = data; return '' }}}
  const render = () => styles.render({req, uid: 0, topics: [], display: {...styles.DEFAULTS, style: 'category'}})

  meta.config['reputation:disabled'] = 1
  try {
    await render()
    assert.equal(shown['reputation:disabled'], 1)
  } finally {
    delete meta.config['reputation:disabled']
  }
  await render()
  assert(!shown['reputation:disabled'])
})
