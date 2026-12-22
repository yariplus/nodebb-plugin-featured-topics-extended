// compat.js

const nconf = require.main.require('nconf')
const db = require.main.require('./src/database')
const meta = require.main.require('./src/meta')
const Slugify = require.main.require('./src/slugify')
const settings = require('./settings')
const featured = require('./featured')
const styles = require('./styles')

exports.migrate = async () => {
  // Every NodeBB process loads the plugin, and these steps can't safely run
  // in parallel. So, like NodeBB's own upgrades, only the primary process
  // runs them. The other processes see the results via the settings and db caches.
  if (!nconf.get('isPrimary')) return

  // A list create that was running when NodeBB stopped would leave its lock
  // behind, and its owner couldn't create lists again.
  await db.delete(featured.LOCKS)

  await giveListsUniqueSlugs()
  // The news page needs the News list, and this runs before the old display
  // settings are moved so a new News list gets them too.
  await featured.createDefaultFeaturedList(0)
  await cleanStaleAutoFeatures()
  await cleanOrphanedListKeys()
  // Has to run before migrateWidgets, which reads the old News widgets' templates.
  await moveDisplaySettingsToLists()
  // Also before migrateWidgets, so the widgets it creates already have Defaults.
  await setWidgetDefaults()
  await migrateWidgets()

  // Import the old News page list. Deprecated, remove in v1.0.0
  if (await db.exists(`featuredex:tids`)) {
    const tids = await db.getSortedSetRangeByScore('featuredex:tids', 0, 10000, 0, '+inf')

    await Promise.all(tids.map(tid => featured.featureTopic(0, tid, 'news')))

    if (settings.get('autoFeature')) {
      await featured.setAutoFeature(0, 'news', settings.get('autoFeature').replace(/ /g, '').split(',').map(cid => parseInt(cid, 10)).filter(cid => cid))
    }

    await db.delete('featuredex:tids')
  }
}

// Everyone with lists: the forum (0) first, then every user who has any.
async function getListOwners () {
  const owners = [0]
  const uids = await db.getSortedSetRange('users:joindate', 0, -1)
  for (let i = 0; i < uids.length; i += 500) {
    const batch = uids.slice(i, i + 500)
    const exists = await db.exists(batch.map(uid => `fte:${uid}:lists`))
    owners.push(...batch.filter((uid, j) => exists[j]))
  }
  return owners
}

// Before 0.13.x, two lists could have names with the same slug ("My List" and
// "my list!"), or a name with no slug at all ("!!!"). Every page and action
// finds a list by its slug, so opening the first list showed the second one,
// deleting it deleted the second one, and a list with no slug couldn't be
// opened or deleted. This gives each of those lists a slug of its own. The
// list its slug already leads to keeps it. Only runs once.
async function giveListsUniqueSlugs () {
  const flag = 'unique-list-slugs'

  if (await db.isSetMember('fte:migrations', flag)) return

  for (const theirid of await getListOwners()) {
    const slugsKey = `fte:${theirid}:lists:slugs`
    const slugs = await db.getObject(slugsKey) || {}
    const lists = await db.getSortedSetRange(`fte:${theirid}:lists`, 0, -1)

    for (const list of lists) {
      const key = `fte:${theirid}:list:${list}`
      const saved = await db.getObject(key)
      const old = String((saved && saved.slug) || '')
      if (old && !featured.RESERVED_SLUGS.includes(old) && slugs[old] === list) continue

      const own = Slugify(list)
      const base = own && !featured.RESERVED_SLUGS.includes(own) ? own : 'list'
      let slug = base
      for (let i = 2; slugs[slug] && slugs[slug] !== list; i++) slug = `${base}-${i}`

      slugs[slug] = list
      await db.setObjectField(slugsKey, slug, list)
      await db.sortedSetRemove(`fte:${theirid}:lists:byslug`, `${old}:${list}`)
      await db.sortedSetAdd(`fte:${theirid}:lists:byslug`, 0, `${slug}:${list}`)
      // The name is saved too, since a list whose creation failed halfway
      // has nothing saved at all.
      await db.setObject(key, {name: list, slug})
    }

    if (slugs[''] !== undefined) await db.deleteObjectField(slugsKey, '')
  }

  await db.setAdd('fte:migrations', flag)
}

// Before 0.12.x, removeAutoFeature removed the wrong member from
// fte:autofeature:<cid>, so removed categories (and deleted lists) kept
// auto-featuring into the list (#74). This drops every `<theirid>:<list>`
// member whose list is gone or no longer auto-features that category.
// Only runs once.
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
// and the topics were still marked as being on it, so a new list with the
// same name would inherit them. Clean that up for every deleted list.
// Only runs once.
async function cleanOrphanedListKeys () {
  const flag = 'orphaned-list-keys'

  if (await db.isSetMember('fte:migrations', flag)) return

  // A single scan catches every owner, including users with no lists left.
  const keys = await db.scan({match: 'fte:*:list:*'})
  const orphans = new Map()
  for (const key of keys) {
    // List names can contain colons, so take everything between the prefix
    // and the known suffix as the name.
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
// limit, carousel, custom template and voting buttons were plugin-wide
// settings shared by the news page and every user's list pages. Now each list
// has its own, so copy the old values onto every list (nothing looks
// different) and remove them from the plugin settings. Only runs once.
async function moveDisplaySettingsToLists () {
  const flag = 'per-list-display'

  if (await db.isSetMember('fte:migrations', flag)) return

  const old = await db.getObject('settings:featured-topics-extended') || {}
  const style = styles.toStyle(old.newsTemplate)
  const display = {
    style,
    perPage: old.newsTopicsPerPage || undefined,
    paginator: old.newsPaginator || undefined,
    // A blank value used to mean no limit.
    excerpt: old.newsPostCharLimit === undefined || old.newsPostCharLimit === null ? undefined : old.newsPostCharLimit,
    votes: {porta: old.votesNewsPorta, scout: old.votesNewsScout, custom: old.votesNewsCustom}[style] || undefined,
    carousel: old.carousel || undefined,
  }
  Object.keys(display).forEach(key => display[key] === undefined && delete display[key])

  const fields = styles.toFields(display)
  // This goes through the same checks as any custom template. If it uses
  // Benchpress features that aren't allowed, the list falls back to the
  // default style until someone fixes the template.
  if (style === 'custom') fields.customTemplate = String(old.customTemplate || '')

  for (const theirid of await getListOwners()) {
    const lists = await db.getSortedSetRange(`fte:${theirid}:lists`, 0, -1)
    await Promise.all(lists.map(list => db.setObject(`fte:${theirid}:list:${list}`, fields)))
  }

  // News widgets set to Custom showed the template regardless of the news
  // page's style. If no list ended up with it, keep it in the settings so it
  // doesn't get lost.
  const template = String(old.customTemplate || '')
  const kept = style === 'custom' || !template || await giveTemplateToCustomNewsWidgets(template)
  const keys = kept ? settings.LEGACY_DISPLAY_KEYS : settings.LEGACY_DISPLAY_KEYS.filter(key => key !== 'customTemplate')

  // Set the flag before deleting the old values. If this ran again after
  // they were gone, every list would be reset to the default style.
  await db.setAdd('fte:migrations', flag)

  await db.deleteObjectFields('settings:featured-topics-extended', keys)
  // Also clears NodeBB's settings cache.
  await meta.settings.set('featured-topics-extended', {}, true)
  await settings.sync()
}

// The old News widget, when set to Custom, showed the custom template from
// the ACP. It gets migrated to a Featured Topics widget in the Custom style,
// which uses the list's own template instead, so copy the template onto any
// of those lists that don't have one yet. Has to run before migrateWidgets,
// while they're still News widgets. Returns true if any list got the template.
async function giveTemplateToCustomNewsWidgets (template) {
  const slugs = new Set()
  await eachPlacedWidget(widget => {
    const data = widget.data || {}
    if (widget.widget === 'featuredTopicsExNews' && styles.toStyle(data.template) === 'custom') {
      String(data.slugs || data.slug || 'news').split(',').map(slug => slug.trim()).filter(Boolean).forEach(slug => slugs.add(slug))
    }
    return false
  })

  let given = false
  for (const value of slugs) {
    const slug = await featured.toListSlug(0, value)
    const list = await featured.getListNameBySlug(0, slug)
    if (!list) continue

    const key = `fte:0:list:${list}`
    if (await db.getObjectField(key, 'customTemplate')) continue

    await db.setObject(key, {customTemplate: template})
    given = true
  }
  return given
}

// Before 0.13.x there was a separate widget for each style (Sidebar, Blocks,
// Cards, List, Columns and News), and their voting buttons were turned on in
// the ACP. Convert every placed widget (including drafts) to a Featured
// Topics widget with equivalent settings, then remove the old ACP settings.
// Only runs once.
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

// Featured Topics widgets placed before the settings had a Default option
// get whatever values keep them looking the same. Only runs once.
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

// Calls change(widget) on every placed widget, including drafts, and saves
// any area where it returned true.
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
