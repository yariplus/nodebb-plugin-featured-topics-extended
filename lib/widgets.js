// widgets.js
// The Featured Topics widget: one or more Global Lists, in any style.

const featured = require('./featured')
const controllers = require('./controllers')
const settings = require('./settings')
const styles = require('./styles')

const nconf = require.main.require('nconf')
const validator = require.main.require('validator')
const Slugify = require.main.require('./src/slugify')

const legacy = require('./legacy-widgets')

// The widget's lists, by slug, in order. Older widgets had one, as `slug`.
const getSlugs = (data) => {
  const slugs = String(data.slugs || data.slug || 'news').split(',').map(slug => Slugify(slug.trim())).filter(Boolean)
  return [...new Set(slugs)]
}

// Hook filter:widget.render:featuredTopicsEx
exports.render = async (widget) => {
  const {uid, req, data} = widget
  const slugs = getSlugs(data)
  const max = Math.min(50, parseInt(data.max, 10) || 5)

  const canOpenPages = await featured.canOpenGlobalPages(uid)

  let lists = await Promise.all(slugs.map(async (slug, i) => {
    const name = await featured.getListNameBySlug(0, slug)
    // Lists hidden from this user don't show, as if they didn't exist.
    if (!name || !await featured.canViewList(uid, 0, slug)) return null

    // A custom selection of topics belongs to the first list. Tids stay
    // strings: an ActivityPub topic's tid is a UUID.
    const topics = data.sort === 'custom' && i === 0
      ? await featured.getTopicsWithMainPost(uid, String(data.sorted || '').split(',').map(tid => tid.trim()).filter(Boolean))
      : await featured.getWidgetTopics(uid, 0, slug, max, data.sort)

    const html = await styles.render({req, uid, topics, display: await getDisplay(name, data), data: getStyleData(data)})

    return {slug, title: validator.escape(String(name)), url: slug === 'news' ? '/news' : canOpenPages ? `/featured/${slug}` : '', html}
  }))
  lists = lists.filter(Boolean)

  // Nothing to show: NodeBB then leaves out the widget, container and all.
  if (!lists.length) return null

  if (lists.length === 1) {
    widget.html = lists[0].html
    return widget
  }

  // Several lists side by side. Lists that don't exist don't count toward
  // the columns. Bootstrap's 12 column grid: 1 to 4 lists a row.
  const perRow = Math.min(4, parseInt(data.columns, 10) || lists.length || 1)
  widget.html = await req.app.renderAsync('widgets/featured-topics-ex-columns', {
    lists,
    columnClass: `col-12 col-md-${12 / Math.min(perRow, 2)} col-lg-${12 / perRow}`,
    config: {relative_path: nconf.get('relative_path')},
  })

  return widget
}

// How the widget shows a list: the list's own display, with the widget's
// settings that aren't left at Default.
const getDisplay = async (list, data) => styles.forWidget(
  await controllers.getEffectiveDisplay(0, list),
  data,
  {allowUserCustom: !!settings.get('userCustomTemplates')}
)

// The Blocks and Cards styles' background settings.
const getStyleData = (data) => ({
  backgroundSize: data.backgroundSize || 'cover',
  backgroundPosition: data.backgroundPosition || 'center',
  backgroundOpacity: data.backgroundOpacity || '1.0',
  textShadow: data.textShadow || 'none',
})

// Old widgets not migrated, from a restored backup say, still render.
exports.renderLegacy = name => async (widget) => {
  widget.data = legacy.fromLegacy(name, widget.data, {votes: settings.get(legacy.VOTES[name])})
  return await exports.render(widget)
}
