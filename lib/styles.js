// styles.js
// The ways a list of topics can be shown, and each list's display settings.
// The news page and users' list pages render through here.

const crypto = require('crypto')
const benchpress = require.main.require('benchpressjs')
const nconf = require.main.require('nconf')
const Posts = require.main.require('./src/posts')
const Widgets = require.main.require('./src/widgets')
const plugins = require.main.require('./src/plugins')
const utils = require.main.require('./src/utils')
const apiController = require.main.require('./src/controllers/api')
const winston = require.main.require('winston')

const helpers = require('./helpers')
const votes = require('./votes')

// Each style's template. Category is the theme's own topic list.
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

// How a widget shows a list: each of its display settings left at Default
// (blank) is the list's own, and any other replaces it. Style `list` is the
// Default style. Widgets show global lists, whose custom templates only admins
// write, so the Custom style is there whatever the user setting is.
exports.forWidget = (display, data = {}) => {
  const out = {...display}
  const set = value => value !== undefined && value !== null && value !== ''

  if (set(data.style) && data.style !== 'list') {
    out.style = toStyle(data.style)
  }
  if (set(data.excerpt)) out.excerpt = Math.max(0, parseInt(data.excerpt, 10) || 0)
  if (data.votes === 'on' || data.votes === 'off') out.votes = data.votes === 'on'
  if (data.carousel === 'on' || data.carousel === 'off') out.carousel = data.carousel === 'on'

  return exports.withUsableTemplate(out)
}

// A list's display settings, from its stored fields, with defaults for any
// it doesn't have.
exports.getDisplay = (list) => {
  list = list || {}
  const perPage = parseInt(list.perPage, 10)
  const excerpt = parseInt(list.excerpt, 10)

  return {
    style: toStyle(list.style),
    perPage: perPage > 0 ? Math.min(perPage, 100) : exports.DEFAULTS.perPage,
    paginator: PAGINATORS.includes(list.paginator) ? list.paginator : exports.DEFAULTS.paginator,
    // Blank or 0 means no limit; never saved means the default.
    excerpt: list.excerpt === undefined || list.excerpt === null ? exports.DEFAULTS.excerpt : (excerpt > 0 ? excerpt : 0),
    votes: toBoolean(list.votes),
    carousel: toBoolean(list.carousel),
    customTemplate: String(list.customTemplate || ''),
  }
}

// The stored fields for display settings, checked. `display` is what the
// list editor sent.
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

// Custom templates, admins' too, may only use the values below, inside
// `each topics` and `if` blocks, the voting buttons and the Content Between
// widgets. Benchpress can reach JavaScript's built-ins through paths like
// `../constructor` and runs helpers by name, so anything else is refused, and
// what they render is sanitized like a post.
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
  // Escaped values, and the post's content, raw (it's sanitized).
  new RegExp(`\\{${oneOf(USER_VALUES)}\\}`, 'g'),
  /\{\{topics\.post\.content\}\}/g,
  // Blocks, in both of Benchpress's syntaxes.
  /\{\{\{ *each topics *\}\}\}/g,
  new RegExp(`\\{\\{\\{ *if !?${oneOf(USER_CONDITIONS)} *\\}\\}\\}`, 'g'),
  /\{\{\{ *(?:else|end) *\}\}\}/g,
  /<!-- *(?:BEGIN|END) topics *-->/g,
  new RegExp(`<!-- *(?:IF|ENDIF) !?${oneOf(USER_CONDITIONS)} *-->`, 'g'),
  /<!-- *(?:ELSE|END) *-->/g,
  // The voting buttons and the Content Between widgets, put in after
  // sanitizing (see placeMarked).
  /\{\{topics\.fteVotes\}\}/g,
  /\{\{\{ *each widgets\.contentbetween *\}\}\}/g,
  /\{\{widgets\.contentbetween\.html\}\}/g,
]

// The longest custom template that can be saved. It is compiled and run
// each time the list is shown.
const TEMPLATE_MAX = 20000
exports.TEMPLATE_MAX = TEMPLATE_MAX

// Throws if a custom template uses anything not allowed.
// Each allowed token is replaced by a space, not removed, so two pieces of
// text around one can't join up into a token the template doesn't have.
exports.checkUserTemplate = (template) => {
  let rest = String(template || '')
  USER_TOKENS.forEach(token => { rest = rest.replace(token, ' ') })

  if (/[{}\\]|<!--/.test(rest)) throw new Error('[[fte:error.custom-template-not-allowed]]')
}

// Whether a template passes checkUserTemplate. Templates saved before every
// one was checked (an admin's, from 0.12) may not, and show the default style
// instead. Each is logged once, not on every page view.
const refusedLogged = new Set()
const isUsableTemplate = (template) => {
  try {
    exports.checkUserTemplate(template)
    return true
  } catch (err) {
    if (!refusedLogged.has(template)) {
      if (refusedLogged.size > 100) refusedLogged.clear()
      refusedLogged.add(template)
      winston.warn('[featured-topics-extended] A list\'s custom template uses Benchpress that custom templates no longer allow, so the list shows the default style. Save it again in the list editor to see what is refused.')
    }
    return false
  }
}

// The display, with the default style in place of a custom template that
// can't be shown.
exports.withUsableTemplate = (display) => {
  if (display.style !== 'custom' || isUsableTemplate(display.customTemplate)) return display
  return {...display, style: exports.DEFAULTS.style}
}

// An image URL that is safe to put in CSS `url()`, or '' if it isn't one.
// Image URLs come from posts, and templates print them in style attributes,
// where Benchpress escapes quotes but not `)` or `;`, so a post could add its
// own CSS. Only http(s) and root-relative URLs are kept, and the characters
// that could end `url()` or the declaration are percent-encoded.
// Benchpress's escape decodes entities first, with NodeBB's decoder, which
// also takes them without a `;` (`&#39`, `&quot`), and the browser turns its
// output back into what that decoder gave. So entities are decoded here the
// same way, and no `&` is left that the decoder would turn into something.
const CSS_URL_UNSAFE = /[()'";\\\s<>{}]/g
const ENTITY = /&(#|[^;\W]+;?)/g
const cssUrl = (value) => {
  // Decoded until nothing changes, so `&amp;#39` is seen for the `'` it becomes.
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

  // Protocol-relative URLs stay protocol-relative, so HTTPS forums don't load
  // them over http.
  let out = url.href
  if (rootRelative && url.origin === base) out = url.pathname + url.search + url.hash
  else if (value.startsWith('//')) out = out.slice(url.protocol.length)
  const percent = char => '%' + char.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')
  // An `&` that starts an entity is encoded too, so `?a=1&b=2` stays as it is
  // but `&#41` or `&quot` can't become a `)` or `"`.
  return out.replace(CSS_URL_UNSAFE, percent)
    .replace(ENTITY, entity => entity[1] === '#' || utils.decodeHTMLEntities(entity) !== entity ? '%26' + entity.slice(1) : entity)
}
exports.cssUrl = cssUrl

// The pages whose Content Between widgets go into the list's style, by
// template.
const BETWEEN_PAGES = ['news', 'fte-list']

// Whether a list's style has a place for the widgets between its topics:
// Porta, or a custom template that uses them.
exports.hasBetweenArea = (display) => {
  if (display.style === 'porta') return true
  return display.style === 'custom' && /widgets\.contentbetween/.test(display.customTemplate || '') && isUsableTemplate(display.customTemplate)
}

// A custom template's Content Between widgets would lose their scripts and
// embeds to the sanitizer, and its voting buttons their attributes, so the
// template is rendered with a random marker for each, and their HTML (the
// admin's widgets, and the plugin's own buttons) replaces the markers after.
// Only markers in text go: sanitized HTML has no raw < or > outside its tags,
// so one that comes after a > (or none) isn't inside a tag. `byMarker` maps
// each marker to its HTML.
const placeMarked = (html, byMarker) => {
  return html.replace(/fte-(?:between|votes)-[0-9a-f]{32}-\d+/g, (marker, offset) => {
    if (!byMarker.has(marker)) return marker
    const before = html.slice(0, offset)
    return before.lastIndexOf('<') > before.lastIndexOf('>') ? '' : byMarker.get(marker)
  })
}

// The widgets placed in a page's Content Between area. Core renders a page's
// widgets only after the style's HTML is made, so the ones between topics are
// rendered here first, each the way core's widgets.render does it. Core
// leaves this area out on these pages (see leaveBetweenToPlugin), so each
// widget runs once. `template` is the page's: news or fte-list.
exports.getBetweenWidgets = async ({req, res, uid, template}) => {
  const location = 'contentbetween'
  const [own, global] = await Promise.all([
    Widgets.getArea(`${template}.tpl`, location),
    Widgets.getArea('global', location),
  ])
  const widgets = own.concat(global).filter(widget => widget && widget.data)
  if (!widgets.length) return []

  const config = res.locals.isAPI ? await apiController.loadConfig(req) : (res.locals.config || {})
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
          _i18n: res.locals._i18n,
        })
      }
      return {html}
    } catch (err) {
      winston.error(err.stack)
    }
  }))

  return rendered.filter(widget => widget && widget.html)
}

// Core renders every widget area of a page's template, Content Between too,
// which the plugin has already put into the style. NodeBB has no hook to
// leave an area out, so on these pages its widget data is read without it.
// Only that call's copy changes: the area is still saved and shown in the ACP.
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

// The src of the first image in a post's HTML that isn't an emoji. The emoji
// plugin's smileys are images with an emoji class, and a topic that opens
// with one shouldn't get it as its picture. Attribute values are skipped
// whole, so a `>` or `src=` inside one isn't taken for the real thing.
const IMG_TAG = /<img\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi
const ATTRIBUTE = /([^\s"'>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g
const firstImage = (html) => {
  for (const [, attributes] of String(html || '').matchAll(IMG_TAG)) {
    const attrs = {}
    for (const [, name, ...values] of attributes.matchAll(ATTRIBUTE)) {
      const key = name.toLowerCase()
      if (!(key in attrs)) attrs[key] = values.find(value => value !== undefined) || ''
    }
    if (/\bemoji\b/i.test(attrs.class || '')) continue
    if ('src' in attrs) return attrs.src
  }
}
exports.firstImage = firstImage

// The HTML for a page of topics in a list's style. Changes the topics: clips
// their posts, adds image URLs and voting buttons.
exports.render = async ({req, uid, topics, display, data = {}}) => {
  display = exports.withUsableTemplate(display)
  const {style} = display

  topics.forEach(topic => {
    if (!topic.post) return

    const postImage = firstImage(topic.post.content)
    let imageurl
    if (topic.thumbs && topic.thumbs.length) {
      // Core already puts relative_path in front, or gives a full URL for remote thumbs.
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
  })

  const templateData = {
    ...data,
    topics,
    carousel: style === 'scout' && display.carousel,
    config: {relative_path: nconf.get('relative_path')},
  }

  await votes.addVoteButtonsIf(display.votes, topics, uid)
  if (style !== 'custom') return await req.app.renderAsync(STYLES[style], templateData)

  // A custom template: given only the values it may use, and sanitized. The
  // voting buttons and widgets go in after, in place of their markers.
  const byMarker = new Map()
  const nonce = crypto.randomBytes(16).toString('hex')
  const mark = (kind, i, html) => {
    const marker = `fte-${kind}-${nonce}-${i}`
    byMarker.set(marker, html)
    return marker
  }
  const widgets = ((data.widgets && data.widgets.contentbetween) || []).filter(widget => widget && widget.html)
  const html = await benchpress.compileRender(display.customTemplate, {
    topics: topics.map((topic, i) => ({...pick(topic), fteVotes: display.votes && topic.fteVotes ? mark('votes', i, topic.fteVotes) : ''})),
    carousel: templateData.carousel,
    config: templateData.config,
    widgets: {contentbetween: widgets.map((widget, i) => ({html: mark('between', i, widget.html)}))},
  })
  return placeMarked(Posts.sanitize(html), byMarker)
}

// Only the values a custom template may use.
const pick = (topic) => {
  const out = {}
  USER_FIELDS.forEach(field => {
    const path = field.slice('topics.'.length).split('.')
    let value = topic
    for (const key of path) value = value == null ? undefined : value[key]
    if (value === undefined) return

    let target = out
    path.slice(0, -1).forEach(key => { target = target[key] = target[key] || {} })
    target[path[path.length - 1]] = value
  })
  out.post = {...(out.post || {}), content: topic.post ? topic.post.content : ''}
  return out
}
