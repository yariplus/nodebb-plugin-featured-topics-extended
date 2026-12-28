// styles.js
// The different styles a list of topics can be shown in, plus each list's
// display settings. The news page and users' list pages are rendered here.

const crypto = require('crypto')
const vm = require('vm')
const {createRequire} = require.main.require('module')
const benchpress = require.main.require('benchpressjs')
const nconf = require.main.require('nconf')
const meta = require.main.require('./src/meta')
const Posts = require.main.require('./src/posts')
const languages = require.main.require('./src/languages')
const translator = require.main.require('./src/translator')
const Widgets = require.main.require('./src/widgets')
const plugins = require.main.require('./src/plugins')
const validator = require.main.require('validator')
const utils = require.main.require('./src/utils')
const apiController = require.main.require('./src/controllers/api')
const winston = require.main.require('winston')

const helpers = require('./helpers')
const i18n = require('./i18n')
const votes = require('./votes')

// The template for each style. Category uses the theme's own topic list.
const STYLES = {
  porta: 'news-porta',
  scout: 'news-Scout',
  category: 'widgets/featured-topics-ex-list',
  compact: 'widgets/featured-topics-ex-sidebar',
  blocks: 'widgets/featured-topics-ex-blocks',
  cards: 'widgets/featured-topics-ex-cards',
  custom: null,
}
exports.STYLES = Object.keys(STYLES)

const PAGINATORS = ['full', 'simple', 'infinite', 'none']
exports.PAGINATORS = PAGINATORS

exports.DEFAULTS = {
  style: 'porta',
  perPage: 5,
  paginator: 'full',
  excerpt: 800,
  votes: false,
  carousel: false,
  customTemplate: '',
}

const toBoolean = value => value === true || value === 1 || value === '1' || value === 'on' || value === 'true'

const toStyle = style => {
  style = String(style || '').toLowerCase()
  return STYLES.hasOwnProperty(style) ? style : exports.DEFAULTS.style
}
exports.toStyle = toStyle

// Works out how a widget shows a list. Any widget setting left at Default
// (blank) uses the list's own value, otherwise the widget's value wins. Style
// `list` means Default. A widget has no Custom style of its own: a list with a
// custom template shows it at Default, so a widget saved with Custom (or
// migrated from an old Custom News widget) shows the list's own style.
exports.forWidget = (display, data = {}) => {
  const out = {...display}
  const set = value => value !== undefined && value !== null && value !== ''

  const ownStyle = set(data.style) && data.style !== 'list'
  if (ownStyle && toStyle(data.style) !== 'custom') out.style = toStyle(data.style)
  if (set(data.excerpt)) out.excerpt = Math.max(0, parseInt(data.excerpt, 10) || 0)
  if (data.votes === 'on' || data.votes === 'off') out.votes = data.votes === 'on'
  // The widget form only shows this for the widget's own Scout style, so a value
  // left over from before the style was set to Default doesn't count.
  if (ownStyle && (data.carousel === 'on' || data.carousel === 'off')) out.carousel = data.carousel === 'on'

  return exports.withUsableTemplate(out)
}

// Reads a list's display settings from its stored fields, filling in
// defaults for anything missing.
exports.getDisplay = (list) => {
  list = list || {}
  const perPage = parseInt(list.perPage, 10)
  const excerpt = parseInt(list.excerpt, 10)

  return {
    style: toStyle(list.style),
    perPage: perPage > 0 ? Math.min(perPage, 100) : exports.DEFAULTS.perPage,
    paginator: PAGINATORS.includes(list.paginator) ? list.paginator : exports.DEFAULTS.paginator,
    // Blank or 0 means no limit. If it was never saved, use the default.
    excerpt: list.excerpt === undefined || list.excerpt === null ? exports.DEFAULTS.excerpt : (excerpt > 0 ? excerpt : 0),
    votes: toBoolean(list.votes),
    carousel: toBoolean(list.carousel),
    customTemplate: String(list.customTemplate || ''),
  }
}

// Validates the display settings the list editor sent (`display`) and
// returns the fields to store.
exports.toFields = (display) => {
  const fields = {}
  if (display.style !== undefined) fields.style = toStyle(display.style)
  if (display.perPage !== undefined) {
    const perPage = parseInt(display.perPage, 10)
    fields.perPage = perPage > 0 ? Math.min(perPage, 100) : exports.DEFAULTS.perPage
  }
  if (display.paginator !== undefined) fields.paginator = PAGINATORS.includes(display.paginator) ? display.paginator : exports.DEFAULTS.paginator
  if (display.excerpt !== undefined) fields.excerpt = Math.max(0, parseInt(display.excerpt, 10) || 0)
  if (display.votes !== undefined) fields.votes = toBoolean(display.votes) ? 1 : 0
  if (display.carousel !== undefined) fields.carousel = toBoolean(display.carousel) ? 1 : 0
  return fields
}

// Custom templates (including admins') can only use the values below, inside
// `each topics` and `if` blocks, plus the voting buttons and the Content
// Between widgets. Benchpress can reach JavaScript built-ins through paths
// like `../constructor` and calls helpers by name, so everything else is
// rejected, and the rendered output is sanitized like a post.
const USER_FIELDS = [
  'tid', 'slug', 'title', 'timestampISO', 'viewcount', 'postcount', 'replies', 'votes', 'imageurl', 'thumb',
  'date.start', 'date.full', 'date.day', 'date.month', 'date.date', 'date.year',
  'user.uid', 'user.username', 'user.userslug', 'user.displayname', 'user.picture', 'user.icon:text', 'user.icon:bgColor',
  'category.cid', 'category.name', 'category.slug', 'category.icon', 'category.color', 'category.bgColor',
  'post.pid', 'post.votes',
].map(field => `topics.${field}`)
const USER_VALUES = [...USER_FIELDS, 'config.relative_path']
const USER_CONDITIONS = [...USER_VALUES, 'topics.post.content', 'topics.fteVotes', '@first', '@last', 'carousel']
exports.USER_FIELDS = USER_FIELDS

const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const oneOf = names => `(?:${names.map(escapeRegExp).join('|')})`

const USER_TOKENS = [
  // Escaped values, plus the raw post content (which is already sanitized).
  new RegExp(`\\{${oneOf(USER_VALUES)}\\}`, 'g'),
  /\{\{topics\.post\.content\}\}/g,
  // Blocks, in both Benchpress syntaxes.
  /\{\{\{ *each topics *\}\}\}/g,
  new RegExp(`\\{\\{\\{ *if !?${oneOf(USER_CONDITIONS)} *\\}\\}\\}`, 'g'),
  /\{\{\{ *(?:else|end) *\}\}\}/g,
  /<!-- *(?:BEGIN|END) topics *-->/g,
  new RegExp(`<!-- *(?:IF|ENDIF) !?${oneOf(USER_CONDITIONS)} *-->`, 'g'),
  /<!-- *(?:ELSE|END) *-->/g,
  // The voting buttons and Content Between widgets. These are inserted after
  // sanitizing (see placeMarked).
  /\{\{topics\.fteVotes\}\}/g,
  /\{\{\{ *each widgets\.contentbetween *\}\}\}/g,
  /\{\{widgets\.contentbetween\.html\}\}/g,
]

// Max length for a saved custom template, since it gets compiled and run
// every time the list is shown.
const TEMPLATE_MAX = 20000
exports.TEMPLATE_MAX = TEMPLATE_MAX

// Each value in a template is output once per topic, up to 100 topics a page,
// so a short template that repeats a value hundreds of times could make one
// page view hundreds of megabytes (and the sanitizer then stalls the whole
// forum on it). So a template can output at most TEMPLATE_VALUES_MAX values,
// and only TEMPLATE_CONTENT_MAX of them can be the post, which is by far the
// biggest. That's plenty for a topic's title, links, author, category, date,
// counts, post and voting buttons, even shown two ways in an if and else.
const TEMPLATE_VALUES_MAX = 100
exports.TEMPLATE_VALUES_MAX = TEMPLATE_VALUES_MAX
const TEMPLATE_CONTENT_MAX = 2
exports.TEMPLATE_CONTENT_MAX = TEMPLATE_CONTENT_MAX

const VALUE_TOKENS = [USER_TOKENS[0], USER_TOKENS[1], /\{\{topics\.fteVotes\}\}/g, /\{\{widgets\.contentbetween\.html\}\}/g]
const count = (text, token) => (text.match(token) || []).length

// How many blocks can be inside each other. Benchpress can't handle very deep
// ones, and the whole forum uses the same compiler.
const TEMPLATE_DEPTH_MAX = 20
exports.TEMPLATE_DEPTH_MAX = TEMPLATE_DEPTH_MAX

// Reads the blocks of a template that passed the checks on its values. Returns:
// - depth: how many blocks are inside each other, at most.
// - blocks and loops: how many blocks there are, and how many of them are each.
// - nestedLoop: whether an each is inside another one for the same values.
// - extraEnds: how many ends have no block.
// - broken: whether there's any mistake: an extra end, an else with no block, a
//   second else, or a block with no end.
// - template: the same template in Benchpress's newer syntax with every block
//   closed. Benchpress logs the whole template for each block that mixes the
//   two syntaxes and each missing end. With an extra end, it's the template as
//   it was, since Benchpress leaves some of those out to make sense of it.
const BLOCK_TOKEN = /\{\{\{ *(each|if|else|end)\b *([^{}]*?) *\}\}\}|<!-- *(BEGIN|IF|ELSE|ENDIF|END)\b *(.*?) *-->/g
const NEWER_NAMES = {BEGIN: 'each', IF: 'if', ELSE: 'else', ENDIF: 'end', END: 'end'}
const readBlocks = (template) => {
  const open = []
  const found = {depth: 0, blocks: 0, loops: 0, nestedLoop: false, extraEnds: 0, broken: false}

  const newer = template.replace(BLOCK_TOKEN, (token, name, value, oldName, oldValue) => {
    name = name || NEWER_NAMES[oldName]
    value = value || oldValue
    if (name === 'each' || name === 'if') {
      const loop = name === 'each' && value
      found.blocks++
      if (loop) found.loops++
      if (loop && open.some(block => block.loop === loop)) found.nestedLoop = true
      open.push({loop, hasElse: false})
      found.depth = Math.max(found.depth, open.length)
      return `{{{ ${name} ${value} }}}`
    }

    const block = open[open.length - 1]
    if (!block || (name === 'else' && block.hasElse)) {
      found.broken = true
      if (name === 'end') found.extraEnds++
      return ''
    }
    if (name === 'else') block.hasElse = true
    else open.pop()
    return `{{{ ${name} }}}`
  })

  if (open.length) found.broken = true
  found.template = found.extraEnds ? template : newer + '{{{ end }}}'.repeat(open.length)
  return found
}

// A template with an extra end can only be one saved by an older version. Any
// block in it could end up inside any other, and each extra end is logged with
// the whole template, so it can't have many of either.
const isTooBroken = ({extraEnds, blocks, loops}) => extraEnds > 0 && (extraEnds > 20 || blocks > 200 || loops > 4)

// Throws if a custom template uses anything that isn't allowed, too many
// values, or too many blocks inside each other. An each inside another one for
// the same values is a mistake, and each more would multiply how much there is
// to output. Allowed tokens are swapped for a | rather than removed. No token
// can have one, so the text on either side can't join into a new token, and a
// token can't be hidden inside another.
exports.checkUserTemplate = (template) => {
  let rest = String(template || '')

  if (count(rest, USER_TOKENS[1]) > TEMPLATE_CONTENT_MAX) throw new Error(`[[fte:error.custom-template-too-much-content, ${TEMPLATE_CONTENT_MAX}]]`)
  if (VALUE_TOKENS.reduce((total, token) => total + count(rest, token), 0) > TEMPLATE_VALUES_MAX) throw new Error(`[[fte:error.custom-template-too-many-values, ${TEMPLATE_VALUES_MAX}]]`)

  USER_TOKENS.forEach(token => { rest = rest.replace(token, '|') })

  if (/[{}\\]|<!--/.test(rest)) throw new Error('[[fte:error.custom-template-not-allowed]]')

  const blocks = readBlocks(String(template || ''))
  if (blocks.depth > TEMPLATE_DEPTH_MAX) throw new Error(`[[fte:error.custom-template-too-deep, ${TEMPLATE_DEPTH_MAX}]]`)
  if (blocks.nestedLoop) throw new Error('[[fte:error.custom-template-nested-each]]')
  if (isTooBroken(blocks)) throw new Error('[[fte:error.custom-template-broken]]')
}

// Whether a template passes checkUserTemplate. Templates saved before all of
// them were checked (e.g. an admin's from 0.12) might fail, in which case the
// default style is used. Each failure is logged once, not on every page view.
const logged = new Set()
const logOnce = (key, message) => {
  if (logged.has(key)) return
  if (logged.size > 100) logged.clear()
  logged.add(key)
  winston.warn(message)
}

// Some mistakes only show when a template runs, like `if @first` outside of
// `each topics`. This runs one with made up topics before it's saved, and
// throws if that fails.
exports.tryTemplate = async (template) => {
  const topic = {}
  USER_FIELDS.forEach(field => setPath(topic, field.slice('topics.'.length).split('.'), '1'))
  topic.post.content = topic.fteVotes = '1'

  try {
    if (readBlocks(String(template || '')).broken) throw new Error('A block has no end, or an end or else has no block.')
    for (const topics of [[], [topic, topic, topic]]) {
      for (const carousel of [false, true]) {
        await renderCustom(String(template || ''), {topics, carousel, config: {relative_path: ''}, widgets: {contentbetween: topics.map(() => ({html: '1'}))}})
      }
    }
  } catch (err) {
    throw new Error('[[fte:error.custom-template-broken]]')
  }
}

const isUsableTemplate = (template) => {
  try {
    exports.checkUserTemplate(template)
    return true
  } catch (err) {
    logOnce(`refused:${template}`, '[featured-topics-extended] A list\'s custom template uses Benchpress, or more values or nested blocks, than custom templates allow now, so the list shows the default style. Save it again in the list editor to see what is refused.')
    return false
  }
}

// Returns the display settings, swapping in the default style if the custom
// template can't be used.
exports.withUsableTemplate = (display) => {
  if (display.style !== 'custom' || isUsableTemplate(display.customTemplate)) return display
  return {...display, style: exports.DEFAULTS.style}
}

// Returns an image URL that's safe to use in CSS `url()`, or '' if it can't be.
// Image URLs come from posts and end up in style attributes. Benchpress
// escapes quotes there but not `)` or `;`, so without this a post could inject
// its own CSS. Only http(s) and root-relative URLs are allowed, and any
// character that could close `url()` or the declaration is percent-encoded.
// Benchpress's escape decodes entities first using NodeBB's decoder, which
// also accepts them without a `;` (`&#39`, `&quot`), and the browser then
// turns the output back into what the decoder produced. So we decode entities
// the same way here, and don't leave any `&` the decoder would turn into
// something else.
const CSS_URL_UNSAFE = /[()'";\\\s<>{}]/g
const ENTITY = /&(#|[^;\W]+;?)/g
const cssUrl = (value) => {
  // Keep decoding until nothing changes, so `&amp;#39` is caught as the `'` it ends up as.
  value = String(value || '').trim()
  for (let i = 0; ; i++) {
    const decoded = utils.decodeHTMLEntities(value)
    if (decoded === value) break
    if (i === 5) return ''
    value = decoded
  }
  value = value.trim()
  if (!value) return ''

  const rootRelative = /^\/(?![\/\\])/.test(value)
  if (!rootRelative && !/^(?:https?:)?\/\//i.test(value)) return ''

  const base = 'http://localhost'
  let url
  try {
    url = new URL(value, base)
  } catch (err) {
    return ''
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return ''

  // Keep protocol-relative URLs that way, so HTTPS forums don't load them
  // over http.
  let out = url.href
  if (rootRelative && url.origin === base) out = url.pathname + url.search + url.hash
  else if (value.startsWith('//')) out = out.slice(url.protocol.length)
  const percent = char => '%' + char.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')
  // Also encode any `&` that starts an entity. `?a=1&b=2` is left alone, but
  // `&#41` or `&quot` can't turn into `)` or `"`.
  return out.replace(CSS_URL_UNSAFE, percent)
    .replace(ENTITY, entity => entity[1] === '#' || utils.decodeHTMLEntities(entity) !== entity ? '%26' + entity.slice(1) : entity)
}
exports.cssUrl = cssUrl

// Templates of the pages where Content Between widgets are placed inside the
// list's style.
const BETWEEN_PAGES = ['news', 'fte-list']

// Whether a list's style has room for widgets between topics. That's Porta,
// or a custom template that uses them.
exports.hasBetweenArea = (display) => {
  if (display.style === 'porta') return true
  return display.style === 'custom' && /widgets\.contentbetween/.test(display.customTemplate || '') && isUsableTemplate(display.customTemplate)
}

// Posts from other servers can have a content warning. Like NodeBB's topic
// pages, this folds such a post up under its warning. Returns the HTML that
// goes before and after the post, or null if it has no warning.
const getWarning = (post) => {
  if (!post || !post.contentWarning) return null
  const warning = validator.escape(utils.decodeHTMLEntities(String(post.contentWarning)))
  return [`<details class="content-warning"><summary>${warning}</summary>`, '</details>']
}
exports.getWarning = getWarning

// The sanitizer would strip scripts and embeds out of a custom template's
// Content Between widgets, attributes off its voting buttons, and the tags
// that fold up a post with a content warning. To avoid that, the template is
// rendered with a random marker in place of each, and the real HTML (the
// admin's widgets and the plugin's own buttons and tags) is swapped in
// afterwards. Only markers in text are replaced. Sanitized HTML has no raw
// < or > outside of tags, so a marker that follows a > (or no tag at all)
// can't be inside a tag. `byMarker` maps each marker to its HTML.
const placeMarked = (html, byMarker) => {
  let inTag = false
  return html.replace(/[<>]|fte-(?:between|votes|warning|warned)-[0-9a-f]{32}-\d+-/g, (found) => {
    if (found === '<' || found === '>') inTag = found === '<'
    if (!byMarker.has(found)) return found
    return inTag ? '' : byMarker.get(found)
  })
}

// The most tags a custom template's output can have open inside each other.
// The sanitizer gets very slow when a template leaves thousands of them open.
const TAG_DEPTH_MAX = 1000
exports.TAG_DEPTH_MAX = TAG_DEPTH_MAX

// The sanitizer's own HTML parser, so both agree on what a tag is. NodeBB can
// have several versions of it installed, so it's looked up from the sanitizer.
// It's null if a newer NodeBB has another sanitizer.
let foundParser
const getParser = () => {
  if (foundParser !== undefined) return foundParser
  try {
    foundParser = createRequire(createRequire(require.main.filename).resolve('sanitize-html'))('htmlparser2').Parser
  } catch (err) {
    foundParser = null
  }
  return foundParser
}

// Whether a srcset is a list like "/a.png 480w, /b.png 800w". The sanitizer
// logs all of it for each mistake in it, and is slow on many commas in a row.
// SRCSET_IMAGE matches one image of the list. It has no \s, since any other
// kind of space is part of the image's URL.
const SRCSET_MAX = 20000
const SRCSET_IMAGE = /[ \t\n\f\r,]*(?:[^ \t\n\f\r]+(?![^ \t\n\f\r])(?:(?<=,)|[ \t\n\f\r]*(?:(?:[1-9]\d*w(?:[ \t\n\f\r]+[1-9]\d*h)?|[1-9]\d*h|(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?x)[ \t\n\f\r]*)?(?:,|$))|$)/y
const isPlainSrcset = (srcset) => {
  if (srcset.length > SRCSET_MAX || srcset.includes(',,,,,,,,,,')) return false
  SRCSET_IMAGE.lastIndex = 0
  while (SRCSET_IMAGE.lastIndex < srcset.length) {
    if (!SRCSET_IMAGE.test(srcset)) return false
  }
  return true
}

// Finds what the sanitizer can't handle in a custom template's output, and
// returns what the template does wrong, or nothing if it's fine.
const findProblem = (html) => {
  const Parser = getParser()
  if (!Parser) return ''

  let depth = 0
  let problem = ''
  const stop = new Error('stop')
  const refuse = (why) => { problem = why; throw stop }
  const parser = new Parser({
    onopentag: () => { if (++depth > TAG_DEPTH_MAX) refuse(`leaves more than ${TAG_DEPTH_MAX} HTML tags open`) },
    onclosetag: () => { depth-- },
    onattribute: (name, value) => { if (name.endsWith('srcset') && !isPlainSrcset(value)) refuse('has a mistake in a srcset') },
  })
  try {
    parser.write(html)
  } catch (err) {
    if (err !== stop) throw err
  }
  return problem
}

// Sanitizes a custom template's output, or returns nothing if that takes too
// long. The whole forum waits for it, so there's a limit for anything slow that
// findProblem doesn't know of. Only code run by vm can have a time limit.
const SANITIZE_MS = 2000
const timed = vm.createContext({run: null})
const timedScript = new vm.Script('run()')
const sanitizeInTime = (html) => {
  timed.run = () => Posts.sanitize(html)
  try {
    return timedScript.runInContext(timed, {timeout: SANITIZE_MS})
  } catch (err) {
    if (err.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') return undefined
    throw err
  } finally {
    timed.run = null
  }
}

// Renders the widgets in a page's Content Between area. Core only renders a
// page's widgets after the style's HTML has been built, so we render these
// ones here first, the same way core's widgets.render does. Core skips this
// area on these pages (see leaveBetweenToPlugin), so each widget only runs
// once. `template` is the page template: news or fte-list.
exports.getBetweenWidgets = async ({req, res, uid, template}) => {
  const location = 'contentbetween'
  const [own, global] = await Promise.all([
    Widgets.getArea(`${template}.tpl`, location),
    Widgets.getArea('global', location),
  ])
  const widgets = own.concat(global).filter(widget => widget && widget.data)
  if (!widgets.length) return []

  const config = await getPageConfig(req, res)
  const url = req.baseUrl + req.path.replace(/^\/api/, '')
  const area = {template: `${template}.tpl`, url, templateData: {template: {name: template, [template]: true}, url}, req, res}

  const rendered = await Promise.all(widgets.map(async (widget) => {
    if (widget.data['hide-mobile'] && req.useragent && req.useragent.isMobile) return
    if (!await Widgets.checkVisibility(widget.data, uid)) return

    try {
      const data = await plugins.hooks.fire(`filter:widget.render:${widget.widget}`, {
        uid,
        area,
        templateData: {...area.templateData, config},
        data: widget.data,
        req,
        res,
        location,
      })
      if (!data) return

      let {html} = data
      if (widget.data.container && widget.data.container.match('{body}')) {
        html = await benchpress.compileRender(widget.data.container, {
          title: widget.data.title,
          body: html,
          template: data.templateData && data.templateData.template,
          _i18n: res.locals._i18n || languages.getFull(await i18n.getLanguage(uid, req)),
        })
      }
      return {html}
    } catch (err) {
      winston.error(err.stack)
    }
  }))

  return rendered.filter(widget => widget && widget.html)
}

// Core renders every widget area in a page's template, including Content
// Between, which the plugin has already placed inside the style. There's no
// hook to skip an area, so on these pages we drop it from the widget data
// core reads. Only that copy is changed, the area is still saved and shown in
// the ACP.
exports.leaveBetweenToPlugin = () => {
  const original = Widgets.getWidgetDataForTemplates
  if (typeof original !== 'function' || original.fteLeavesBetween) return

  const wrapped = async function (templates) {
    const data = await original.apply(this, arguments)
    const ours = Array.isArray(templates) && templates.some(template => BETWEEN_PAGES.includes(String(template).replace(/\.tpl$/, '')))
    if (ours && data) Object.values(data).forEach(areas => { if (areas) delete areas.contentbetween })
    return data
  }
  wrapped.fteLeavesBetween = true
  Widgets.getWidgetDataForTemplates = wrapped
}

// Finds the src of the first image in a post's HTML that can be the topic's
// picture. The emoji plugin's smileys (images with an emoji class) and the
// website icons in link previews (with favicon as their text) can't. Attribute
// values are skipped entirely, so a `>` or `src=` inside one isn't mistaken for
// the real thing.
const IMG_TAG = /<img\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi
const ATTRIBUTE = /([^\s"'>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g
const firstImage = (html) => {
  for (const [, attributes] of String(html || '').matchAll(IMG_TAG)) {
    const attrs = {}
    for (const [, name, ...values] of attributes.matchAll(ATTRIBUTE)) {
      const key = name.toLowerCase()
      if (!(key in attrs)) attrs[key] = values.find(value => value !== undefined) || ''
    }
    if (/\bemoji\b/i.test(attrs.class || '') || attrs.alt === 'favicon') continue
    if ('src' in attrs) return attrs.src
  }
}
exports.firstImage = firstImage

// The Category style is the theme's own topic list, made for NodeBB's pages.
// NodeBB looks these components up on the whole page: it empties every
// `category` on the page when you go back to one, and on a topic page it writes
// the topic's post count and labels into all of them. So a widget's list gets
// other names. The style's own CSS and script.js match both.
const TAG = /<[a-z](?:[^>"']|"[^"]*"|'[^']*')*>/gi
const CORE_COMPONENTS = /(\scomponent=")(category|category\/topic|topic\/labels|topic\/post-count)"/g
const renameComponents = html => html.replace(TAG, tag => tag.replace(CORE_COMPONENTS, '$1fte/$2"'))

// The page's config, which core only loads for pages and not for API requests.
const getPageConfig = async (req, res) => res.locals.isAPI ? await apiController.loadConfig(req) : (res.locals.config || {})

// The theme's own topic list needs the reader's language for dates, and has
// settings of its own in the config, such as Harmony's topic teasers on phones.
const getThemeConfig = async (req, res, language) => ({
  ...(res ? await getPageConfig(req, res) : {}),
  relative_path: nconf.get('relative_path'),
  userLang: language,
})

// Builds the HTML for a page of topics in a list's style. Note that this
// modifies the topics: it clips their posts and adds image URLs and voting buttons.
exports.render = async ({req, res, uid, topics, display, data = {}}) => {
  display = exports.withUsableTemplate(display)
  const {style} = display

  const language = await i18n.getLanguage(uid, req)
  await i18n.translateNames(topics, language)

  const warnings = new Map()
  topics.forEach(topic => {
    if (!topic.post) return

    const warning = getWarning(topic.post)
    const postImage = firstImage(topic.post.content)
    let imageurl
    if (warning) {
      // The warning can be about the picture. NodeBB doesn't show it either.
      warnings.set(topic, warning.map(html => translator.escape(html)))
      delete topic.imageurl
      delete topic.thumb
    } else if (topic.thumbs && topic.thumbs.length) {
      // Core already prefixes relative_path, or gives a full URL for remote thumbs.
      imageurl = topic.thumbs[0].url
    } else if (topic.thumb) {
      imageurl = topic.thumb
    } else if (postImage !== undefined) {
      imageurl = postImage
    }
    if (imageurl !== undefined) {
      imageurl = cssUrl(imageurl)
      if (imageurl) topic.imageurl = imageurl
      else delete topic.imageurl
    }

    if (display.excerpt > 0) topic.post.content = helpers.clipChars(topic.post.content || '', display.excerpt)
    // NodeBB 4.14 translates every page, which would turn [[...]] in a post
    // into a translation. Core's own pages escape posts the same way.
    topic.post.content = translator.escape(topic.post.content)
  })

  // Category background images go into style attributes too (Blocks and
  // Cards), and a remote category's image comes from another server. The
  // category is copied, since core may share it between topics.
  topics.forEach(topic => {
    if (topic && topic.category && topic.category.backgroundImage) {
      topic.category = {...topic.category, backgroundImage: cssUrl(topic.category.backgroundImage)}
    }
  })

  const templateData = {
    ...data,
    topics,
    carousel: ['scout', 'custom'].includes(style) && display.carousel,
    config: style === 'category' ? await getThemeConfig(req, res, language) : {relative_path: nconf.get('relative_path')},
    'reputation:disabled': meta.config['reputation:disabled'],
    // Without this, NodeBB takes the language from the user's settings, which
    // for a guest isn't always the one the page is in.
    _i18n: languages.getFull(language),
  }

  await votes.addVoteButtonsIf(display.votes, topics, uid, language)

  const renderStyle = async (style) => {
    warnings.forEach(([before, after], topic) => { topic.post.content = before + topic.post.content + after })
    const html = await req.app.renderAsync(STYLES[style], templateData)
    return style === 'category' && !data.isPage ? renameComponents(html) : html
  }
  if (style !== 'custom') return await renderStyle(style)

  // Custom template: it only gets the values it's allowed to use, and the
  // output is sanitized. Voting buttons and widgets replace their markers after.
  const byMarker = new Map()
  const nonce = crypto.randomBytes(16).toString('hex')
  const mark = (kind, i, html) => {
    // Ends with a dash, since a digit could come right after it.
    const marker = `fte-${kind}-${nonce}-${i}-`
    byMarker.set(marker, html)
    return marker
  }
  const showDefault = async (problem, details = '') => {
    logOnce(`${problem}:${display.customTemplate}`, `[featured-topics-extended] A list's custom template ${problem}, so the list shows the default style. ${details}`.trimEnd())
    return await renderStyle(exports.DEFAULTS.style)
  }
  const widgets = ((data.widgets && data.widgets.contentbetween) || []).filter(widget => widget && widget.html)
  const toCustom = (topic, i) => {
    const values = {...pick(topic), fteVotes: display.votes && topic.fteVotes ? mark('votes', i, topic.fteVotes) : ''}
    if (warnings.has(topic)) {
      const [before, after] = warnings.get(topic)
      values.post.content = mark('warning', i, before) + values.post.content + mark('warned', i, after)
    }
    return values
  }
  let html
  try {
    html = await renderCustom(display.customTemplate, {
      topics: topics.map(toCustom),
      carousel: templateData.carousel,
      config: {relative_path: nconf.get('relative_path')},
      widgets: {contentbetween: widgets.map((widget, i) => ({html: mark('between', i, widget.html)}))},
    })
  } catch (err) {
    // tryTemplate catches this when a template is saved, but this one can be older.
    return await showDefault('has a mistake in it', err.message)
  }

  // The limits in checkUserTemplate keep a page to a few megabytes at most,
  // but don't sanitize anything far bigger than that in case they're missed.
  if (html.length > RENDERED_MAX) return await showDefault('made a page too big to show')

  // Newer versions of the sanitizer change these before parsing, and older ones
  // don't, so they're changed here for findProblem to see what it will.
  html = html.replaceAll('<![CDATA[', '<!&#91;CDATA[')
  const problem = findProblem(html)
  if (problem) return await showDefault(problem)

  const sanitized = sanitizeInTime(html)
  if (sanitized === undefined) return await showDefault('takes too long to sanitize')

  // NodeBB 4.14 translates every page, which would turn [[...]] in a
  // template's text into translations, including ones with links. Escaping
  // them the way core does keeps them as plain text.
  // The wrapper is how script.js finds carousels and grids in a template.
  return `<div class="fte-custom">${placeMarked(translator.escape(sanitized), byMarker)}</div>`
}

// The most a custom template may render, in characters, before sanitizing.
const RENDERED_MAX = 8 * 1024 * 1024
exports.RENDERED_MAX = RENDERED_MAX

// Compiled custom templates. Benchpress's own compileRender keeps every
// template it has compiled for an hour, so users saving template after
// template could fill the memory. This keeps the most recently used ones.
const COMPILED_MAX = 100
const compiled = new Map()

const compile = (template) => {
  let fn = compiled.get(template)
  if (fn) {
    compiled.delete(template)
  } else {
    fn = benchpress.precompile(readBlocks(template).template, {}).then(code => benchpress.evaluate(code))
    fn.catch(() => compiled.delete(template))
  }
  compiled.set(template, fn)
  if (compiled.size > COMPILED_MAX) compiled.delete(compiled.keys().next().value)
  return fn
}
exports.compiledCount = () => compiled.size

const renderCustom = async (template, data) => benchpress.runtime(benchpress.helpers, data, await compile(template))

const setPath = (target, path, value) => {
  path.slice(0, -1).forEach(key => { target = target[key] = target[key] || {} })
  target[path[path.length - 1]] = value
}

// Picks out only the values a custom template is allowed to use.
const pick = (topic) => {
  const out = {}
  USER_FIELDS.forEach(field => {
    const path = field.slice('topics.'.length).split('.')
    let value = topic
    for (const key of path) value = value == null ? undefined : value[key]
    if (value !== undefined) setPath(out, path, value)
  })
  out.post = {...(out.post || {}), content: topic.post ? topic.post.content : ''}
  return out
}
