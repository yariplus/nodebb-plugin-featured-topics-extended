// votes.js
// Voting buttons for the first post of featured topics.

const meta = require.main.require('./src/meta')
const Posts = require.main.require('./src/posts')
const translator = require.main.require('./src/translator')
const User = require.main.require('./src/user')
const validator = require.main.require('validator')

const render = (topic, upvoted, downvoted, titles) => {
  const {votes} = topic.post
  // ActivityPub pids are the remote post's URL, which may contain quotes, so
  // escape the ids like every other value put into an attribute.
  const pid = validator.escape(String(topic.post.pid))
  const tid = validator.escape(String(topic.tid))
  const button = (delta, icon, active, title) =>
    `<button type="button" component="fte/vote" data-delta="${delta}" class="btn btn-link btn-sm p-0 lh-1 ${active ? 'text-primary' : 'text-muted'}" title="${title}" aria-pressed="${active}">` +
    `<i class="fa ${icon}"></i></button>`

  return `<span component="fte/votes" class="fte-votes d-inline-flex align-items-center gap-1" data-pid="${pid}" data-tid="${tid}" data-upvoted="${upvoted}" data-downvoted="${downvoted}">` +
    button(1, 'fa-chevron-up', upvoted, titles.upvote) +
    `<span component="fte/votes/count" class="fw-semibold">${parseInt(votes, 10) || 0}</span>` +
    (meta.config['downvote:disabled'] ? '' : button(-1, 'fa-chevron-down', downvoted, titles.downvote)) +
    '</span>'
}

// Adds `fteVotes` (the voting buttons' HTML) to each topic, if `show` is true
// and reputation is enabled on the forum.
exports.addVoteButtonsIf = async (show, topics, uid) => {
  if (meta.config['reputation:disabled'] || !show) return

  topics = topics.filter(topic => topic && topic.post && topic.post.pid)
  if (!topics.length) return

  const {upvotes, downvotes} = await Posts.getVoteStatusByPostIDs(topics.map(topic => topic.post.pid), uid)

  // Translate these here, in the user's language. NodeBB doesn't translate
  // keys inside values passed to a template, and widgets aren't translated later.
  const {userLang} = await User.getSettings(uid)
  const translate = async key => validator.escape(await translator.translate(key, userLang))
  const titles = {
    upvote: await translate('[[topic:upvote-post]]'),
    downvote: await translate('[[topic:downvote-post]]'),
  }

  topics.forEach((topic, index) => {
    topic.fteVotes = render(topic, upvotes[index], downvotes[index], titles)
  })
}
