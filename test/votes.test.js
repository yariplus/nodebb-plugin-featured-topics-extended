const {test} = require('node:test')
const assert = require('node:assert/strict')

const {lib} = require('./mocks')

// The NodeBB modules only the voting buttons use, for their own tests.
const main = require.main
const mocked = main.require
const translations = {
  fr: {'[[topic:upvote-post]]': 'Voter pour', '[[topic:downvote-post]]': 'Voter "contre"'},
}
const voteStubs = {
  './src/posts': {getVoteStatusByPostIDs: async pids => ({upvotes: pids.map(() => true), downvotes: pids.map(() => false)})},
  './src/translator': {translate: async (text, lang) => translations[lang]?.[text] ?? text},
}
main.require = id => Object.prototype.hasOwnProperty.call(voteStubs, id) ? voteStubs[id] : mocked(id)

const User = main.require('./src/user')
User.getSettings = async uid => ({userLang: uid === 2 ? 'fr' : 'en-GB'})

const votes = lib('votes')

test('the voting buttons have titles in the user\'s language', async () => {
  const topics = [{tid: 1, post: {pid: 1, votes: 3}}]
  await votes.addVoteButtonsIf(true, topics, 2)

  assert.match(topics[0].fteVotes, /title="Voter pour"/)
  // Escaped, as the title is an HTML attribute.
  assert.match(topics[0].fteVotes, /title="Voter &quot;contre&quot;"/)
  assert.doesNotMatch(topics[0].fteVotes, /\[\[/)
})

test('a remote post\'s id is escaped in the buttons', async () => {
  const topics = [{tid: 'b5a3c1de-0f4e-4b8a-9c3d-2e1f0a9b8c7d', post: {pid: 'https://remote.example/notes/"1"&x', votes: 0}}]
  await votes.addVoteButtonsIf(true, topics, 1)

  assert.match(topics[0].fteVotes, /data-pid="https:\/\/remote\.example\/notes\/&quot;1&quot;&amp;x"/)
  assert.match(topics[0].fteVotes, /data-tid="b5a3c1de-0f4e-4b8a-9c3d-2e1f0a9b8c7d"/)
})
