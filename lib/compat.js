// compat.js

const db = require.main.require('./src/database')
const meta = require.main.require('./src/meta')
const settings = require('./settings')
const featured = require('./featured')
const styles = require('./styles')

exports.migrate = async () => {
  await cleanStaleAutoFeatures()
  await moveDisplaySettingsToLists()

  // Import News Page list. Depreciated. Remove in v1.0.0
  if (await db.exists(`featuredex:tids`)) {
    const tids = await db.getSortedSetRangeByScore('featuredex:tids', 0, 10000, 0, '+inf')

    await featured.createList(0, 'News')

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
    const exists = await Promise.all(batch.map(uid => db.exists(`fte:${uid}:lists`)))
    owners.push(...batch.filter((uid, j) => exists[j]))
  }

  for (const theirid of owners) {
    const lists = await db.getSortedSetRange(`fte:${theirid}:lists`, 0, -1)
    await Promise.all(lists.map(list => db.setObject(`fte:${theirid}:list:${list}`, fields)))
  }

  await db.deleteObjectFields('settings:featured-topics-extended', settings.LEGACY_DISPLAY_KEYS)
  // Also clears NodeBB's settings cache.
  await meta.settings.set('featured-topics-extended', {}, true)
  await settings.sync()

  await db.setAdd('fte:migrations', flag)
}
