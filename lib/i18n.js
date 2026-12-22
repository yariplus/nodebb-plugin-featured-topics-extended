// i18n.js
// Text in the language of the person reading the page.

const translator = require.main.require('./src/translator')
const User = require.main.require('./src/user')

const getLanguage = async uid => (await User.getSettings(uid)).userLang

// Without a language, NodeBB translates into the forum's default one.
exports.translateFor = async (uid, text) => await translator.translate(text, await getLanguage(uid))

// A single key with no arguments, which is all NodeBB uses for these names.
const NAME_KEY = /^\[\[[\w.-]+:[\w.-]+\]\]$/

// NodeBB uses translation keys as the names of guests, deleted accounts and
// the category for uncategorized topics, and templates would show them as is.
// Users and categories are copied, since core may share them between topics.
exports.translateNames = async (uid, topics) => {
  let language
  const translate = async (object, fields) => {
    const keys = object ? fields.filter(field => NAME_KEY.test(object[field])) : []
    if (!keys.length) return object

    language = language || await getLanguage(uid)
    const out = {...object}
    for (const field of keys) out[field] = await translator.translate(object[field], language)
    return out
  }

  for (const topic of topics) {
    if (topic.user) topic.user = await translate(topic.user, ['username', 'displayname'])
    if (topic.post && topic.post.user) topic.post.user = await translate(topic.post.user, ['username', 'displayname'])
    if (topic.category) topic.category = await translate(topic.category, ['name'])
  }
}
