// widgets.js
// The Featured Topics widget, which shows one or more Global Lists in any style.

const featured = require('./featured')
const controllers = require('./controllers')
const settings = require('./settings')
const styles = require('./styles')

const nconf = require.main.require('nconf')
const validator = require.main.require('validator')

const legacy = require('./legacy-widgets')

// The widget's list slugs, in order. Older widgets stored a single one as `slug`.
const getSlugs = async (data) => {
  const values = String(data.slugs || data.slug || 'news').split(',').map(value => value.trim()).filter(Boolean)
  return [...new Set(await Promise.all(values.map(value => featured.toListSlug(0, value))))].filter(Boolean)
}

// Hook filter:widget.render:featuredTopicsEx
exports.render = async (widget) => {
  const {uid, req, res, data} = widget
  const slugs = await getSlugs(data)
  const max = parseInt(data.max, 10) > 0 ? Math.min(50, parseInt(data.max, 10)) : 5

  // A hand-picked selection belongs to one of the lists. Widgets saved before
  // that was stored picked from the first one. With nothing picked, the list
  // shows in its own order. Keep tids as strings, since ActivityPub tids are UUIDs.
  const picked = data.sort === 'custom' ? String(data.sorted || '').split(',').map(tid => tid.trim()).filter(Boolean) : []
  const pickedFrom = data.sortedList || slugs[0]

  const canOpenPages = await featured.canOpenGlobalPages(uid)

  let lists = await Promise.all(slugs.map(async (slug) => {
    const name = await featured.getListNameBySlug(0, slug)
    // Lists this user can't see are skipped, as if they didn't exist.
    if (!name || !await featured.canViewList(uid, 0, slug)) return null

    const topics = picked.length && slug === pickedFrom
      ? await featured.getPickedTopics(uid, 0, slug, picked)
      : await featured.getWidgetTopics(uid, 0, slug, max, data.sort)

    const html = await styles.render({req, res, uid, topics, display: await getDisplay(name, data), data: getStyleData(data)})

    // The list's page, unless this user can't open it.
    let url = ''
    if (slug !== 'news') url = canOpenPages ? `/featured/${slug}` : ''
    else if (!featured.isNewsHiddenFrom(uid, 0, slug)) url = '/news'

    return {slug, title: validator.escape(String(name)), url, html}
  }))
  lists = lists.filter(Boolean)

  // Nothing to show, so NodeBB leaves out the whole widget, container included.
  if (!lists.length) return null

  if (lists.length === 1) {
    widget.html = lists[0].html
    return widget
  }

  // Several lists side by side. Missing lists don't count as columns. Uses
  // Bootstrap's 12 column grid, with 1 to 4 lists per row.
  const perRow = Math.min(4, parseInt(data.columns, 10) || lists.length || 1)
  widget.html = await req.app.renderAsync('widgets/featured-topics-ex-columns', {
    lists,
    columnClass: `col-12 col-md-${12 / Math.min(perRow, 2)} col-lg-${12 / perRow}`,
    config: {relative_path: nconf.get('relative_path')},
  })

  return widget
}

// How the widget shows a list: the list's own display settings, overridden by
// any widget settings that aren't left at Default.
const getDisplay = async (list, data) => styles.forWidget(await controllers.getEffectiveDisplay(0, list), data)

// Background settings for the Blocks and Cards styles.
const getStyleData = (data) => ({
  backgroundSize: data.backgroundSize || 'cover',
  backgroundPosition: data.backgroundPosition || 'center',
  backgroundOpacity: data.backgroundOpacity || '1.0',
  textShadow: data.textShadow || 'none',
})

// Old widgets that weren't migrated (say, from a restored backup) still render.
exports.renderLegacy = name => async (widget) => {
  widget.data = legacy.fromLegacy(name, widget.data, {votes: settings.get(legacy.VOTES[name])})
  return await exports.render(widget)
}
