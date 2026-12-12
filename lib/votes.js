// votes.js
// Voting buttons for the main post of featured topics.

const settings = require('./settings')

const meta = require.main.require('./src/meta')
const Posts = require.main.require('./src/posts')

// Where voting buttons can be shown, and the setting that turns each on.
const PLACES = {
  newsPorta: 'votesNewsPorta',
  newsScout: 'votesNewsScout',
  newsCustom: 'votesNewsCustom',
  blocks: 'votesBlocks',
  cards: 'votesCards',
  list: 'votesList',
  sidebar: 'votesSidebar',
  columns: 'votesColumns',
}
exports.SETTINGS = Object.values(PLACES)

// The place for a news page style: porta, Scout or custom.
exports.newsPlace = (template) => ({porta: 'newsPorta', Scout: 'newsScout'})[template] || 'newsCustom'

const render = (topic, upvoted, downvoted) => {
  const {pid, votes} = topic.post
  const button = (delta, icon, active, title) =>
    `<button type="button" component="fte/vote" data-delta="${delta}" class="btn btn-link btn-sm p-0 lh-1 ${active ? 'text-primary' : 'text-muted'}" title="${title}" aria-pressed="${active}">` +
    `<i class="fa ${icon}"></i></button>`

  return `<span component="fte/votes" class="fte-votes d-inline-flex align-items-center gap-1" data-pid="${pid}" data-tid="${topic.tid}" data-upvoted="${upvoted}" data-downvoted="${downvoted}">` +
    button(1, 'fa-chevron-up', upvoted, 'Upvote') +
    `<span component="fte/votes/count" class="fw-semibold">${parseInt(votes, 10) || 0}</span>` +
    (meta.config['downvote:disabled'] ? '' : button(-1, 'fa-chevron-down', downvoted, 'Downvote')) +
    '</span>'
}

// Add `fteVotes`, the voting buttons' HTML, to each topic, if the setting for
// this place is on and the forum has reputation turned on.
exports.addVoteButtons = async (topics, uid, place) => {
  if (meta.config['reputation:disabled'] || !settings.get(PLACES[place])) return

  topics = topics.filter(topic => topic && topic.post && topic.post.pid)
  if (!topics.length) return

  const {upvotes, downvotes} = await Posts.getVoteStatusByPostIDs(topics.map(topic => topic.post.pid), uid)

  topics.forEach((topic, index) => {
    topic.fteVotes = render(topic, upvotes[index], downvotes[index])
  })
}
