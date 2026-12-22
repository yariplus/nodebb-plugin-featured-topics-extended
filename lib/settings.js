// settings.js

const meta = require.main.require('./src/meta')
const pubsub = require.main.require('./src/pubsub')
const db = require.main.require('./src/database')
const nconf = require.main.require('nconf')

const HASH = 'featured-topics-extended'

exports.defaultSettings = {
  newsPageTitle: '',
  newsHideAnon: false,
  newsCountViews: false,
  // Allows non-admins to give their lists a custom template.
  userCustomTemplates: false,
  // Limits the /featured pages to admins and global moderators.
  featuredStaffOnly: false,
  // Most topics a user list can hold. See getUserListTopicsMax in featured.js.
  userListTopicsMax: 500,
}

// Display settings that were global before each list got its own. compat.js
// copies them onto every list (once).
exports.LEGACY_DISPLAY_KEYS = [
  'newsTemplate', 'newsTopicsPerPage', 'newsPaginator', 'newsPostCharLimit', 'carousel', 'customTemplate',
  'votesNewsPorta', 'votesNewsScout', 'votesNewsCustom',
]

// Checkbox settings, which the ACP form saves as 'on' or 'off'.
const BOOLEAN_KEYS = Object.keys(exports.defaultSettings).filter(key => exports.defaultSettings[key] === false)


let current = {...exports.defaultSettings}

const toBoolean = (value) => value === true || value === 1 || value === '1' || value === 'on' || value === 'true'

const normalize = (values) => {
  values = {...values}

  for (const key of BOOLEAN_KEYS) values[key] = toBoolean(values[key])

  return values
}

// Older versions stored all settings as a single JSON object in the `_`
// field, which the NodeBB 4 settings form can't read. Split it into separate fields.
const migrateLegacy = async () => {
  const key = `settings:${HASH}`
  const legacyJson = await db.getObjectField(key, '_')

  if (typeof legacyJson !== 'string') return

  let legacy = {}
  try {
    legacy = JSON.parse(legacyJson) || {}
  } catch (e) {}

  const fields = await db.getObject(key)
  const values = {}

  for (const [name, value] of Object.entries(legacy)) {
    // If a setting is already saved as a field, it takes priority over the old one.
    if (fields[name] !== undefined) continue
    if (value === null || typeof value === 'object') continue

    values[name] = BOOLEAN_KEYS.includes(name) ? (toBoolean(value) ? 'on' : 'off') : String(value)
  }

  // Save the values before deleting the old field, so nothing is lost if
  // NodeBB stops in between.
  await meta.settings.set(HASH, values, true)
  await db.deleteObjectFields(key, ['_', 'v'])
  // Setting nothing clears NodeBB's settings cache.
  await meta.settings.set(HASH, {}, true)
}

exports.setup = async () => {
  // Pick up changes saved in the ACP on every process. This has to be in place
  // before the first sync, or a change made in between would be missed.
  pubsub.on(`action:settings.set.${HASH}`, () => exports.sync())

  // Only the primary process moves the old settings (see compat.js). The
  // others hear about it above.
  if (nconf.get('isPrimary')) await migrateLegacy()
  await exports.sync()
}

exports.sync = async () => {
  current = normalize(await meta.settings.get(HASH))
}

exports.get = (key) => current[key] || exports.defaultSettings[key]
