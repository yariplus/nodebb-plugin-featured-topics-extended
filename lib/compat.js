// compat.js

const db = require.main.require('./src/database')
const settings = require('./settings')
const featured = require('./featured')

exports.migrate = async () => {
  await cleanStaleAutoFeatures()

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
