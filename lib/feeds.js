// feeds.js

const featured = require('./featured')
const settings = require('./settings')

const rss = require.main.require('rss')
const translator = require.main.require('./src/translator')
const nconf = require.main.require('nconf')

const meta = require.main.require('./src/meta')
const User = require.main.require('./src/user')
const utils = require.main.require('./src/utils')
const controllers404 = require.main.require('./src/controllers/404')

const GLOBALUID = 0
const FEED_SIZE = 20

// Remove control characters that are invalid in XML.
const stripControlChars = (str) => String(str || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, '')

const feedsDisabled = () => !!meta.config['feeds:disableRSS']

// The rss <link> for a featured page, to put in res.locals.linkTags.
exports.feedLink = (route) => ({
  rel: 'alternate',
  type: 'application/rss+xml',
  href: `${nconf.get('relative_path')}${route}.rss`,
})

// Answer with a 404 rather than falling through to the page routes,
// which would treat `name.rss` as a page number or list slug.
const notFound = (req, res) => controllers404.handle404(req, res)

const sendListFeed = async (req, res, {theirid, slug, title, description, route}) => {
  if (feedsDisabled()) return notFound(req, res)

  const uid = req.uid || 0

  const list = await featured.getListNameBySlug(theirid, slug)
  if (!list || !await featured.canViewList(uid, theirid, slug)) return notFound(req, res)
  const topics = await featured.getFeaturedTopics(uid, theirid, list, 1, FEED_SIZE)
  const url = nconf.get('url')

  const feed = new rss({
    title: utils.stripHTMLTags(stripControlChars(title), utils.tags),
    description,
    feed_url: `${url}${route}.rss`,
    site_url: `${url}${route}`,
    ttl: 60,
  })

  if (topics.length) feed.pubDate = new Date(topics[0].timestamp).toUTCString()

  topics.forEach(topic => {
    const item = {
      title: utils.stripHTMLTags(stripControlChars(topic.title), utils.tags),
      url: `${url}/topic/${topic.slug}`,
      date: new Date(topic.timestamp).toUTCString(),
    }

    if (topic.post && !topic.post.deleted) {
      item.description = stripControlChars(topic.post.content)
      item.author = topic.post.user && topic.post.user.username
    }

    feed.item(item)
  })

  res.type('xml').set('Content-Type', 'application/rss+xml; charset=utf-8').send(feed.xml())
}

// GET /news.rss
exports.newsFeed = async (req, res) => {
  if (!req.uid && settings.get('newsHideAnon')) return notFound(req, res)

  const title = settings.get('newsPageTitle') || await translator.translate('[[fte:news]]')

  await sendListFeed(req, res, {
    theirid: GLOBALUID,
    slug: 'news',
    title,
    description: await translator.translate(translator.compile('fte:feed-news-description', title, meta.config.title || 'NodeBB')),
    route: '/news',
  })
}

// GET /user/:userslug/blog.rss and /user/:userslug/featured/:listslug.rss
exports.userListFeed = async (req, res) => {
  const {userslug} = req.params
  const slug = req.params.listslug || 'blog'

  const theirid = await User.getUidByUserslug(userslug)
  if (!theirid) return notFound(req, res)
  if (!await featured.canViewUser(req.uid || 0, theirid)) return notFound(req, res)

  const [username, listName] = await Promise.all([
    User.getUserField(theirid, 'username'),
    featured.getListNameBySlug(theirid, slug),
  ])
  if (!listName) return notFound(req, res)

  const route = req.params.listslug ? `/user/${userslug}/featured/${slug}` : `/user/${userslug}/blog`

  await sendListFeed(req, res, {
    theirid,
    slug,
    title: `${username}: ${listName}`,
    description: await translator.translate(translator.compile('fte:feed-user-description', username)),
    route,
  })
}
