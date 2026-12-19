// widgets.js

const featured = require('./featured')
const controllers = require('./controllers')
const helpers = require('./helpers')
const votes = require('./votes')
const styles = require('./styles')

const nconf = require.main.require('nconf')
const validator = require.main.require('validator')
const Slugify = require.main.require('./src/slugify')
const Topics = require.main.require('./src/topics')

// Hook filter:widget.render:featuredTopicsExSidebar
exports.renderFeaturedTopicsSidebar = async (widget) => {
  const renderWidgetTopics = await getRenderWidgetTopics('widgets/featured-topics-ex-sidebar', widget)

  const topics = await getWidgetTopics(widget)

  await votes.addVoteButtons(topics, widget.uid, 'sidebar')

  widget.html = await renderWidgetTopics(topics)

  return widget
}

// Hook filter:widget.render:featuredTopicsExBlocks
exports.renderFeaturedTopicsBlocks = async (widget) => {
  const renderWidgetTopics = await getRenderWidgetTopics('widgets/featured-topics-ex-blocks', widget)

  const topics = await getWidgetTopics(widget)

  // Default to 50 words so long posts don't stretch the blocks; 0 disables.
  const maxWordsSetting = parseInt(widget.data.maxWords, 10)
  const maxWords = Number.isNaN(maxWordsSetting) ? 50 : maxWordsSetting

  topics.forEach(topic => {
    if (topic.post && topic.post.content) {
      topic.post.content = helpers.clipWords(topic.post.content, maxWords)
    }
  })

  await votes.addVoteButtons(topics, widget.uid, 'blocks')

  widget.html = await renderWidgetTopics(topics)

  return widget
}

// Hook filter:widget.render:featuredTopicsExCards
exports.renderFeaturedTopicsCards = async (widget) => {
  let templateData = {
    backgroundSize: widget.data.backgroundSize || 'cover',
    backgroundPosition: widget.data.backgroundPosition || 'center',
    backgroundOpacity: widget.data.backgroundOpacity || '1.0',
    textShadow: widget.data.textShadow || 'none',
  }
  widget.data = {...widget.data, ...templateData}

  const renderWidgetTopics = await getRenderWidgetTopics('widgets/featured-topics-ex-cards', widget)

  let topics = await getWidgetTopics(widget)

  for (let i in topics) {
    const {tid} = topics[i]

    topics[i].posts = await Topics.getTopicPosts(tid, `tid:${tid}:posts`, 0, 4, widget.uid, true)
  }

  await votes.addVoteButtons(topics, widget.uid, 'cards')

  widget.html = await renderWidgetTopics(topics)

  return widget
}

// Hook filter:widget.render:featuredTopicsExList
exports.renderFeaturedTopicsList = async (widget, next) => {
  const renderWidgetTopics = await getRenderWidgetTopics('widgets/featured-topics-ex-list', widget)

  let topics = await getWidgetTopics(widget)

  for (let i in topics) {
    const {tid} = topics[i]

    topics[i].posts = await Topics.getTopicPosts(tid, `tid:${tid}:posts`, 0, 4, widget.uid, true)
  }

  await votes.addVoteButtons(topics, widget.uid, 'list')

  widget.html = await renderWidgetTopics(topics)

  return widget
}

// Hook filter:widget.render:featuredTopicsExNews
// TODO
exports.renderFeaturedTopicsNews = async (widget) => {
  const {template, slug} = widget.data

  const topics = await getWidgetTopics(widget)

  // The list's display settings, in the widget's style. A custom style uses
  // the list's custom template.
  const list = await featured.getListNameBySlug(0, Slugify(slug || 'news'))
  const display = list ? await controllers.getEffectiveDisplay(0, list) : styles.getDisplay({})
  display.style = styles.toStyle(template)
  display.carousel = widget.data.carousel === 'on'

  widget.html = await styles.render({req: widget.req, uid: widget.uid, topics, display})

  return widget
}

// Hook filter:widget.render:featuredTopicsExColumns
// Several Global Lists side by side, one list per column.
exports.renderFeaturedTopicsColumns = async (widget) => {
  const {uid} = widget

  const slugs = [...new Set(String(widget.data.slugs || '').split(',').map(slug => Slugify(slug.trim())).filter(Boolean))]
  const max = Math.min(50, parseInt(widget.data.max, 10) || 5)

  let lists = await Promise.all(slugs.map(async (slug) => {
    const name = await featured.getListNameBySlug(0, slug)
    if (!name) return null

    const topics = await featured.getFeaturedTopics(uid, 0, name, 1, max)
    await votes.addVoteButtons(topics, uid, 'columns')

    return {
      slug,
      title: validator.escape(String(name)),
      url: slug === 'news' ? '/news' : '',
      topics,
    }
  }))
  lists = lists.filter(Boolean)

  // Lists that don't exist are skipped, so they don't count toward the columns.
  const perRow = Math.min(4, parseInt(widget.data.columns, 10) || lists.length || 1)

  // Bootstrap's 12 column grid: 1, 2, 3 or 4 lists a row on wide screens.
  widget.data.columnClass = `col-12 col-md-${12 / Math.min(perRow, 2)} col-lg-${12 / perRow}`
  widget.data.lists = lists
  widget.data.config = {relative_path: nconf.get('relative_path')}

  widget.html = await widget.req.app.renderAsync('widgets/featured-topics-ex-columns', widget.data)

  return widget
}

async function getWidgetTopics (widget) {
  const {slug, sort, sorted, max} = widget.data
  const {uid} = widget

  if (sort === 'custom') {
    const tids = String(sorted || '').replace(/ /g, '').split(',').map(i => parseInt(i, 10)).filter(Boolean)
    return await featured.getTopicsWithMainPost(uid, tids)
  }

  // Reverse Chronological, Chronological or Votes.
  return await featured.getWidgetTopics(uid, 0, slug, max, sort)
}

async function getRenderWidgetTopics (template, widget) {
  if (!widget.req.params.wnum) widget.req.params.wnum = 0
  widget.req.params.wnum++

  let renderWidgetTopics = async (topics) => {
    widget.data.topics = topics
    widget.data.config = {relative_path: nconf.get('relative_path')}
    widget.data.fteWidget = widget.req.params.wnum

    return await widget.req.app.renderAsync(template, widget.data)
  }

  return renderWidgetTopics
}
