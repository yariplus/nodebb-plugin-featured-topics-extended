// mocks.js
//
// The plugin loads NodeBB's modules with require.main.require. These tests run
// without NodeBB, so that is pointed at small in-memory stand-ins instead.
// Require this file before any file in lib/.

const path = require('path')

// An in-memory version of the NodeBB database calls the plugin uses.
const store = new Map()

const zset = (key) => {
  if (!store.has(key)) store.set(key, new Map())
  return store.get(key)
}
const sorted = (key) => [...(store.get(key) || new Map()).entries()]
  .sort((a, b) => a[1] - b[1] || String(a[0]).localeCompare(String(b[0])))
const bound = (value, inf) => value === '-inf' ? -Infinity : value === '+inf' ? Infinity : (value === undefined ? inf : Number(value))
const slice = (items, start, stop) => items.slice(start, stop < 0 ? items.length + stop + 1 : stop + 1)

const db = {
  reset: () => store.clear(),
  dump: () => store,

  exists: async key => Array.isArray(key) ? key.map(key => store.has(key)) : store.has(key),
  // Glob patterns with `*`, like NodeBB's.
  scan: async ({match}) => {
    const glob = new RegExp('^' + match.replace(/[.+^$?{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$')
    return [...store.keys()].filter(key => glob.test(key))
  },
  delete: async key => { store.delete(key) },

  getObject: async key => store.has(key) ? {...store.get(key)} : null,
  getObjects: async keys => Promise.all(keys.map(db.getObject)),
  getObjectField: async (key, field) => (store.get(key) || {})[field] ?? null,
  setObject: async (key, data) => { store.set(key, {...(store.get(key) || {}), ...data}) },
  setObjectField: async (key, field, value) => db.setObject(key, {[field]: value}),
  // Like Redis, an object with no fields left is gone.
  deleteObjectField: async (key, field) => db.deleteObjectFields(key, [field]),
  deleteObjectFields: async (key, fields) => {
    const object = store.get(key)
    if (!object) return
    fields.forEach(field => delete object[field])
    if (!Object.keys(object).length) store.delete(key)
  },
  // Like NodeBB's, adds one and returns the new value.
  incrObjectField: async (key, field) => {
    const value = (parseInt((store.get(key) || {})[field], 10) || 0) + 1
    await db.setObjectField(key, field, value)
    return value
  },

  setAdd: async (key, value) => {
    if (!store.has(key)) store.set(key, new Set())
    store.get(key).add(String(value))
  },
  isSetMember: async (key, value) => !!store.get(key)?.has(String(value)),

  // Like NodeBB's, takes one score and value, or arrays of them.
  sortedSetAdd: async (key, score, value) => {
    if (!Array.isArray(score)) return zset(key).set(String(value), Number(score))
    score.forEach((s, i) => zset(key).set(String(value[i]), Number(s)))
  },
  sortedSetRemove: async (key, value) => {
    const set = store.get(key)
    if (!set) return
    set.delete(String(value))
    if (!set.size) store.delete(key)
  },
  sortedSetScore: async (key, value) => store.get(key)?.get(String(value)) ?? null,
  isSortedSetMember: async (key, value) => !!store.get(key)?.has(String(value)),
  sortedSetCount: async (key, min, max) => sorted(key)
    .filter(([, score]) => score >= bound(min, -Infinity) && score <= bound(max, Infinity)).length,
  sortedSetCard: async key => (store.get(key) || new Map()).size,
  getSortedSetRange: async (key, start, stop) => slice(sorted(key), start, stop).map(([value]) => value),
  getSortedSetRevRange: async (key, start, stop) => slice(sorted(key).reverse(), start, stop).map(([value]) => value),
  getSortedSetRevRangeWithScores: async (key, start, stop) => slice(sorted(key).reverse(), start, stop).map(([value, score]) => ({value, score})),
  getSortedSetRangeByScore: async (key, start, count, min, max) => {
    const items = sorted(key)
      .filter(([, score]) => score >= bound(min, -Infinity) && score <= bound(max, Infinity))
      .map(([value]) => value)
    return items.slice(start, count < 0 ? undefined : start + count)
  },
  getSortedSetsMembers: async keys => Promise.all(keys.map(key => db.getSortedSetRange(key, 0, -1))),
}

// Topics: timestamps and main posts come from this map, by tid as a string
// so UUID tids (ActivityPub topics) work too.
const topics = new Map()

const Topics = {
  reset: () => topics.clear(),
  // `posters` is the uids of who posted in it.
  add: ({posters = [], ...topic}) => {
    topics.set(String(topic.tid), {deleted: 0, postcount: 1, timestamp: Date.now(), ...topic})
    posters.forEach(poster => db.sortedSetAdd(`tid:${topic.tid}:posters`, 1, poster))
  },
  exists: async tid => topics.has(String(tid)),
  getTopicField: async (tid, field) => topics.get(String(tid))?.[field] ?? null,
  getTopicsFields: async (tids, fields) => tids.map(tid => {
    const topic = topics.get(String(tid))
    // Like NodeBB, a topic that doesn't exist has its fields, all empty.
    return Object.fromEntries(fields.map(field => [field, topic ? topic[field] : null]))
  }),
  // Like NodeBB, only the topics uid may read.
  getTopics: async (tids, uid) => (await privileges.topics.filterTids('topics:read', tids, uid))
    .map(tid => topics.get(String(tid))).filter(Boolean).map(topic => ({...topic})),
  // Like NodeBB, the whole post, with everything stored on it. A topic can
  // have its own `post` fields.
  getMainPost: async (tid) => ({pid: tid, content: `Post of topic ${tid}`, ...topics.get(String(tid))?.post}),
  getTopicTags: async tid => topics.get(String(tid))?.tags || [],
  filterNotIgnoredTids: async (tids, uid) => tids.filter(tid => !ignored.tids.has(`${uid}:${tid}`)),
}

// What users ignore and who they block, as `<uid>:<id>`.
const ignored = {tids: new Set(), cids: new Set(), uids: new Set()}
const ofUser = (set, uid) => [...set].filter(entry => entry.startsWith(`${uid}:`)).map(entry => entry.slice(`${uid}:`.length))

// Admins and the users that exist, by uid.
const admins = new Set()
const globalMods = new Set()
const users = new Set()
// The language of users who picked one, by uid.
const languages = new Map()

const User = {
  exists: async uid => users.has(Number(uid)),
  isAdministrator: async uid => admins.has(Number(uid)),
  isAdminOrGlobalMod: async uid => admins.has(Number(uid)) || globalMods.has(Number(uid)),
  getSettings: async uid => ({userLang: languages.get(Number(uid)) || 'en-GB'}),
  getIgnoredCategories: async uid => ofUser(ignored.cids, uid),
  blocks: {list: async uid => ofUser(ignored.uids, uid)},
}

// Topics only admins may read, by tid as a string.
const unreadable = new Set()

// Global privileges nobody has, like view:users. Anything else, everyone has.
const deniedPrivileges = new Set()

// Local categories that exist, and those nobody may read, by cid.
const categories = new Set()
const hiddenCids = new Set()

const Categories = {
  exists: async cids => cids.map(cid => categories.has(Number(cid))),
  getCategoriesFields: async (cids) => cids.map(cid => ({cid, name: `Category ${cid}`})),
}

const privileges = {
  global: {
    can: async (privilege) => !deniedPrivileges.has(privilege),
  },
  topics: {
    // Like NodeBB, deleted topics only for those who may view them (admins here).
    filterTids: async (privilege, tids, uid) => admins.has(Number(uid)) ? tids : tids.filter(tid =>
      !unreadable.has(String(tid)) && !parseInt(topics.get(String(tid))?.deleted, 10)),
  },
  categories: {
    filterCids: async (privilege, cids) => cids.filter(cid => !hiddenCids.has(Number(cid))),
  },
}

// Widget areas, by template and location. A widget with data.hidden isn't
// visible. Rendering a widget fires its hook, which is recorded and gives
// the widget's data.html.
const areas = new Map()

const Widgets = {
  reset: () => { areas.clear(); Widgets.calls = [] },
  calls: [],
  setArea: (template, location, widgets) => areas.set(`${template}:${location}`, widgets),
  getArea: async (template, location) => areas.get(`${template}:${location}`) || [],
  checkVisibility: async data => !data.hidden,
}

const plugins = {
  hooks: {
    fire: async (hook, payload) => {
      Widgets.calls.push({hook, payload})
      return {...payload, html: payload.data.html}
    },
  },
}

// Whether this is the primary NodeBB process.
const primary = {value: true}

const stubs = {
  winston: {info () {}, warn () {}, error () {}, verbose () {}},
  validator: {
    escape: value => String(value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#x27;'),
    isUUID: value => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value),
  },
  './src/slugify': value => String(value).toLowerCase().trim()
    .replace(/[^\w\s@.-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, ''),
  './src/database': db,
  './src/topics': Topics,
  './src/categories': Categories,
  './src/user': User,
  './src/privileges': privileges,
  './src/pubsub': {on () {}},
  nconf: {get: key => key === 'isPrimary' ? primary.value : ''},
  // Custom templates are compiled with precompile and evaluate, and rendered
  // with runtime. Here a "compiled" template just remembers its source.
  benchpressjs: {
    compileRender: async () => '',
    helpers: {},
    precompile: async template => template,
    evaluate: template => Object.assign(() => '', {template}),
    runtime: (helpers, data, fn) => fn(helpers, data),
  },
  './src/posts': {
    sanitize: html => html,
    // Only the topics' first posts exist here.
    getPostsFields: async pids => pids.map(pid => [...topics.values()].map(topic => topic.post).find(post => post && post.pid === pid) || {}),
  },
  './src/translator': {
    translate: async text => text,
    compile: (...parts) => `[[${parts.join(', ')}]]`,
    escape: text => typeof text === 'string' ? text.replace(/\[\[/g, '&lsqb;&lsqb;').replace(/\]\]/g, '&rsqb;&rsqb;') : text,
  },
  './src/utils': {
    decodeHTMLEntities: require('./nodebb').decodeHTMLEntities,
    isNumber: value => /^-?\d+$/.test(String(value)),
    // A short form of NodeBB's tag cleaning: lower case, trimmed.
    cleanUpTag: (tag, maxLength) => String(tag || '').trim().toLowerCase().slice(0, maxLength || 15),
  },
  './src/languages': {getFull: language => ({language})},
  './src/pagination': {
    // Every page, without the separators NodeBB adds in a long row.
    create: (page, pageCount) => ({pages: Array.from({length: pageCount}, (_, i) => ({page: i + 1, active: i + 1 === page}))}),
  },
  './src/widgets': Widgets,
  './src/plugins': plugins,
  './src/controllers/api': {loadConfig: async () => ({relative_path: ''})},

  './src/meta': {
    config: {},
    settings: {
      // Like NodeBB, settings are kept in the settings:<hash> object.
      get: async hash => ({...(await db.getObject(`settings:${hash}`))}),
      set: async (hash, values) => db.setObject(`settings:${hash}`, values),
    },
  },
}

// Finds NodeBB's HTML parser, which is a simple one here: every tag that's
// opened stays open until it's closed.
stubs.module = {
  createRequire: () => Object.assign(() => ({
    Parser: class {
      constructor (handlers) { this.handlers = handlers }
      write (html) {
        for (const [tag, slash] of html.matchAll(/<(\/?)[a-z][^>]*>/g)) {
          for (const [, name, value] of tag.matchAll(/ ([a-z]+)="([^"]*)"/g)) this.handlers.onattribute(name, value)
          this.handlers[slash ? 'onclosetag' : 'onopentag']()
        }
      }
    },
  }), {resolve: id => id}),
}

const main = require.main
const original = main.require.bind(main)
main.require = (id) => Object.prototype.hasOwnProperty.call(stubs, id) ? stubs[id] : original(id)

const lib = (name) => require(path.join(__dirname, '..', 'lib', name))

module.exports = {db, stubs, Topics, admins, globalMods, users, languages, ignored, primary, unreadable, deniedPrivileges, categories, hiddenCids, Widgets, lib}
