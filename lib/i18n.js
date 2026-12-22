// i18n.js
// Text in the language of the person reading it.

const translator = require.main.require('./src/translator')
const User = require.main.require('./src/user')

// The language of the page being made for `req`, the same way NodeBB picks it:
// `?lang=` in the address or, for guests, the language NodeBB detected, which
// it puts in the same place. Otherwise, and for sockets, which have no page,
// it's the one in the user's settings.
const getLanguage = async (uid, req) => (req && req.query && req.query.lang) || (await User.getSettings(uid)).userLang
exports.getLanguage = getLanguage

// Without a language, NodeBB translates into the forum's default one.
exports.translateFor = async (uid, req, text) => await translator.translate(text, await getLanguage(uid, req))

// A single key with no arguments, which is all NodeBB uses for these names.
const NAME_KEY = /^\[\[[\w.-]+:[\w.-]+\]\]$/

// NodeBB uses translation keys as the names of guests, deleted accounts and
// the category for uncategorized topics, and templates would show them as is.
// A deleted first post has a key as its text too, see getVisiblePost.
// Users and categories are copied, since core may share them between topics.
exports.translateNames = async (topics, language) => {
  const translate = async (object, fields) => {
    const keys = object ? fields.filter(field => NAME_KEY.test(object[field])) : []
    if (!keys.length) return object

    const out = {...object}
    for (const field of keys) out[field] = await translator.translate(object[field], language)
    return out
  }
  const names = ['username', 'displayname']

  for (const topic of topics) {
    if (!topic) continue
    if (topic.user) topic.user = await translate(topic.user, names)
    if (topic.category) topic.category = await translate(topic.category, ['name'])
    if (topic.teaser && topic.teaser.user) topic.teaser = {...topic.teaser, user: await translate(topic.teaser.user, names)}
    if (topic.post) {
      if (topic.post.user) topic.post.user = await translate(topic.post.user, names)
      if (parseInt(topic.post.deleted, 10)) topic.post = await translate(topic.post, ['content'])
    }
  }
}
