// compat.js

const nconf = require.main.require('nconf')
const db = require.main.require('./src/database')
const meta = require.main.require('./src/meta')
const Slugify = require.main.require('./src/slugify')
const settings = require('./settings')
const featured = require('./featured')
const styles = require('./styles')

exports.migrate = async () => {
  // Every NodeBB process loads the plugin, and the steps below aren't safe to
  // run at the same time. Like NodeBB's own upgrades, only the primary runs
  // them; the others pick up the changes through the settings and db caches.
  if (!nconf.get('isPrimary')) return

  await cleanStaleAutoFeatures()
  await cleanOrphanedListKeys()
  // Before migrateWidgets: it reads the old News widgets' templates.
  await moveDisplaySettingsToLists()
  // Before migrateWidgets: the widgets that makes already have Defaults.
  await setWidgetDefaults()
  await migrateWidgets()

  // Import News Page list. Depreciated. Remove in v1.0.0
  if (await db.exists(`featuredex:tids`)) {
    const tids = await db.getSortedSetRangeByScore('featuredex:tids', 0, 10000, 0, '+inf')

    // The News list may already exist, and its topics are kept.
    await featured.createDefaultFeaturedList(0)

    await Promise.all(tids.map(tid => featured.featureTopic(0, tid, 'News')))

    if (settings.get('autoFeature')) {
      await featured.setAutoFeature(0, 'news', settings.get('autoFeature').replace(/ /g, '').split(',').map(cid => parseInt(cid, 10)).filter(cid => cid))
    }

    await db.delete('featuredex:tids')
  }
}

// Before 0.12.x, removeAutoFeature removed the wrong member from
// fte:autofeature:<cid>, so categories taken off a list (or deleted lists)
// kept auto-featuring into it (#74). Drop every `<theirid>:<list>` member whose list no longer exists or
// no longer auto-features that category. Runs once.
async function cleanStaleAutoFeatures () {
  const flag = 'autofeature-cleanup-74'

  if (await db.isSetMember('fte:migrations', flag)) return

  const cids = await db.getSortedSetRange('categories:cid', 0, -1)
  const keys = cids.map(cid => `fte:autofeature:${cid}`)
  const members = await db.getSortedSetsMembers(keys)

  await Promise.all(cids.map(async (cid, i) => {
    await Promise.all((members[i] || []).map(async member => {
      const sep = member.indexOf(':')
      const theirid = member.slice(0, sep)
      const list = member.slice(sep + 1)

      const [listExists, hasCid] = sep === -1 ? [false, false] : await Promise.all([
        db.isSortedSetMember(`fte:${theirid}:lists`, list),
        db.isSortedSetMember(`fte:${theirid}:list:${list}:autofeature`, cid)
      ])

      if (!listExists || !hasCid) await db.sortedSetRemove(keys[i], member)
    }))
  }))

  await db.setAdd('fte:migrations', flag)
}

// Before 0.13.x, deleting a list left its topics and auto-features behind,
// and the topics kept their mark for it. A new list of the same name got them
// back. Remove them for every list that no longer exists. Runs once.
async function cleanOrphanedListKeys () {
  const flag = 'orphaned-list-keys'

  if (await db.isSetMember('fte:migrations', flag)) return

  // One scan finds every owner's, even users without lists left.
  const keys = await db.scan({match: 'fte:*:list:*'})
  const orphans = new Map()
  for (const key of keys) {
    // List names can hold colons, so the name is what is between the prefix
    // and the known ending.
    const match = key.match(/^fte:(\d+):list:(.+):(tids|autofeature|autofeaturetags)$/)
    if (!match) continue
    const [, theirid, list] = match
    if (!orphans.has(theirid)) orphans.set(theirid, new Set())
    orphans.get(theirid).add(list)
  }

  for (const [theirid, names] of orphans) {
    const lists = new Set(await db.getSortedSetRange(`fte:${theirid}:lists`, 0, -1))
    for (const list of names) {
      if (!lists.has(list)) await featured.clearListKeys(theirid, list)
    }
  }

  await db.setAdd('fte:migrations', flag)
}

// Before 0.13.x, the news page's style, topics per page, paginator, character
// limit, carousel, custom template and voting buttons were plugin settings,
// used by the news page and every user's list pages. Each list now has its
// own: give every list the old values, so nothing changes, and drop them from
// the plugin's settings. Runs once.
async function moveDisplaySettingsToLists () {
  const flag = 'per-list-display'

  if (await db.isSetMember('fte:migrations', flag)) return

  const old = await db.getObject('settings:featured-topics-extended') || {}
  const style = styles.toStyle(old.newsTemplate)
  const display = {
    style,
    perPage: old.newsTopicsPerPage || undefined,
    paginator: old.newsPaginator || undefined,
    // A saved blank meant no limit.
    excerpt: old.newsPostCharLimit === undefined || old.newsPostCharLimit === null ? undefined : old.newsPostCharLimit,
    votes: {porta: old.votesNewsPorta, scout: old.votesNewsScout, custom: old.votesNewsCustom}[style] || undefined,
    carousel: old.carousel || undefined,
  }
  Object.keys(display).forEach(key => display[key] === undefined && delete display[key])

  const fields = styles.toFields(display)
  // The custom template was written by an admin, so it stays trusted.
  if (style === 'custom') Object.assign(fields, {customTemplate: String(old.customTemplate || ''), customTrusted: 1})

  // The global lists, then every user with lists.
  const owners = [0]
  const uids = await db.getSortedSetRange('users:joindate', 0, -1)
  for (let i = 0; i < uids.length; i += 500) {
    const batch = uids.slice(i, i + 500)
    const exists = await db.exists(batch.map(uid => `fte:${uid}:lists`))
    owners.push(...batch.filter((uid, j) => exists[j]))
  }

  for (const theirid of owners) {
    const lists = await db.getSortedSetRange(`fte:${theirid}:lists`, 0, -1)
    await Promise.all(lists.map(list => db.setObject(`fte:${theirid}:list:${list}`, fields)))
  }

  // News widgets with the Custom template showed it whatever the news page's
  // style was. Keep it in the settings if no list took it, so it isn't lost.
  const template = String(old.customTemplate || '')
  const kept = style === 'custom' || !template || await giveTemplateToCustomNewsWidgets(template)
  const keys = kept ? settings.LEGACY_DISPLAY_KEYS : settings.LEGACY_DISPLAY_KEYS.filter(key => key !== 'customTemplate')

  // Flagged before the old values go: run again without them, it would give
  // every list the default style.
  await db.setAdd('fte:migrations', flag)

  await db.deleteObjectFields('settings:featured-topics-extended', keys)
  // Also clears NodeBB's settings cache.
  await meta.settings.set('featured-topics-extended', {}, true)
  await settings.sync()
}

// The old News widget with the Custom template showed the ACP's custom
// template. It becomes a Featured Topics widget in the Custom style, which
// shows its list's template, so give the template, trusted, to the lists those
// widgets show that don't have one. Must run before migrateWidgets, while the
// widgets are still News widgets. True if any list took it.
async function giveTemplateToCustomNewsWidgets (template) {
  const slugs = new Set()
  await eachPlacedWidget(widget => {
    const data = widget.data || {}
    if (widget.widget === 'featuredTopicsExNews' && styles.toStyle(data.template) === 'custom') {
      String(data.slugs || data.slug || 'news').split(',').map(slug => Slugify(slug.trim())).filter(Boolean).forEach(slug => slugs.add(slug))
    }
    return false
  })

  let given = false
  for (const slug of slugs) {
    const list = await featured.getListNameBySlug(0, slug)
    if (!list) continue

    const key = `fte:0:list:${list}`
    if (await db.getObjectField(key, 'customTemplate')) continue

    await db.setObject(key, {customTemplate: template, customTrusted: 1})
    given = true
  }
  return given
}

// Before 0.13.x there was a widget for each style (Sidebar, Blocks, Cards,
// List, Columns and News), with their voting buttons turned on in the ACP.
// Turn every placed one, drafts too, into the Featured Topics widget, with
// the settings that show the same, and drop the ACP settings. Runs once.
async function migrateWidgets () {
  const flag = 'single-widget'

  if (await db.isSetMember('fte:migrations', flag)) return

  const widgets = require('./legacy-widgets')

  const old = await db.getObject('settings:featured-topics-extended') || {}
  const toBoolean = value => value === true || value === 'on' || value === '1' || value === 1 || value === 'true'

  await eachPlacedWidget(widget => {
    if (!widgets.NAMES.includes(widget.widget)) return false
    widget.data = widgets.fromLegacy(widget.widget, widget.data || {}, {votes: toBoolean(old[widgets.VOTES[widget.widget]])})
    widget.widget = widgets.WIDGET
    return true
  })

  await db.deleteObjectFields('settings:featured-topics-extended', Object.values(widgets.VOTES))
  // Also clears NodeBB's settings cache.
  await meta.settings.set('featured-topics-extended', {}, true)
  await settings.sync()

  await db.setAdd('fte:migrations', flag)
}

// Featured Topics widgets placed before their settings had a Default get
// the settings that show the same. Runs once.
async function setWidgetDefaults () {
  const flag = 'widget-defaults'

  if (await db.isSetMember('fte:migrations', flag)) return

  const widgets = require('./legacy-widgets')

  await eachPlacedWidget(widget => {
    if (widget.widget !== widgets.WIDGET) return false
    widget.data = widgets.withDefaults(widget.data || {})
    return true
  })

  await db.setAdd('fte:migrations', flag)
}

// Calls change(widget) for every placed widget, drafts too, and saves the
// areas where it returned true.
async function eachPlacedWidget (change) {
  const keys = await db.scan({match: 'widgets:*'})
  for (const key of keys) {
    const areas = await db.getObject(key)
    if (!areas) continue

    const changed = {}
    for (const [area, json] of Object.entries(areas)) {
      if (area === '_key' || typeof json !== 'string' || !json.includes('featuredTopicsEx')) continue

      let placed
      try {
        placed = JSON.parse(json)
      } catch (e) {
        continue
      }
      if (!Array.isArray(placed)) continue

      let found = false
      for (const widget of placed) {
        if (widget && await change(widget)) found = true
      }
      if (found) changed[area] = JSON.stringify(placed)
    }

    if (Object.keys(changed).length) await db.setObject(key, changed)
  }
}
