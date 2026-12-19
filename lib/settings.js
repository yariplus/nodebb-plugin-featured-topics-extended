// settings.js

const meta = require.main.require('./src/meta')
const pubsub = require.main.require('./src/pubsub')
const db = require.main.require('./src/database')

const HASH = 'featured-topics-extended'

exports.defaultSettings = {
  newsPageTitle: '',
  newsPostCharLimit: 800,
  newsTopicsPerPage: 5,
  newsPaginator: 'full',
  newsTemplate: 'porta',
  newsHideAnon: false,
  newsCountViews: false,
  carousel: false,
  customTemplate: '',
  votesNewsPorta: false,
  votesNewsScout: false,
  votesNewsCustom: false,
  votesBlocks: false,
  votesCards: false,
  votesList: false,
  votesSidebar: false,
  votesColumns: false,
}

// Settings saved by checkboxes, which the ACP form saves as 'on' or 'off'.
const BOOLEAN_KEYS = Object.keys(exports.defaultSettings).filter(key => exports.defaultSettings[key] === false)

// Settings where a saved blank or 0 is meaningful (here: no limit), so the
// default only applies when the setting was never saved.
const KEEP_EMPTY_KEYS = ['newsPostCharLimit']

let current = {...exports.defaultSettings}

const toBoolean = (value) => value === true || value === 1 || value === '1' || value === 'on' || value === 'true'

const normalize = (values) => {
  values = {...values}

  for (const key of BOOLEAN_KEYS) values[key] = toBoolean(values[key])

  return values
}

// Older versions saved every setting as one JSON object in the `_` field,
// which the NodeBB 4 settings form can't read. Move it to separate fields.
const migrateLegacy = async () => {
  const key = `settings:${HASH}`
  const legacyJson = await db.getObjectField(key, '_')

  if (typeof legacyJson !== 'string') return

  let legacy = {}
  try {
    legacy = JSON.parse(legacyJson)
  } catch (e) {}

  const fields = await db.getObject(key)
  const values = {}

  for (const [name, value] of Object.entries(legacy)) {
    // Settings already saved as fields win over the legacy ones.
    if (fields[name] !== undefined) continue
    if (value === null || typeof value === 'object') continue

    values[name] = BOOLEAN_KEYS.includes(name) ? (toBoolean(value) ? 'on' : 'off') : String(value)
  }

  await db.deleteObjectFields(key, ['_', 'v'])

  // Also clears NodeBB's settings cache, even when there is nothing to set.
  await meta.settings.set(HASH, values, true)
}

exports.setup = async () => {
  await migrateLegacy()
  await exports.sync()

  // Pick up changes saved from the ACP, on every process.
  pubsub.on(`action:settings.set.${HASH}`, () => exports.sync())
}

exports.sync = async () => {
  current = normalize(await meta.settings.get(HASH))
}

exports.get = (key) => {
  if (KEEP_EMPTY_KEYS.includes(key) && current[key] !== undefined && current[key] !== null) return current[key]

  return current[key] || exports.defaultSettings[key]
}
