// legacy-widgets.js
// Before 0.13.x there was a widget for each style: Sidebar, Blocks, Cards,
// List, Columns and News. What a Featured Topics widget needs to show the
// same as each.

const styles = require('./styles')

exports.WIDGET = 'featuredTopicsEx'

const toBoolean = value => value === true || value === 1 || value === '1' || value === 'on' || value === 'true'

// The old widgets showed 10 topics when Max Topics was blank, 0 or not a
// number; the Featured Topics widget shows 5. Columns already showed 5.
const legacyMax = max => parseInt(max, 10) > 0 ? max : '10'

// The settings for the Featured Topics widget that show what an old one
// showed. `votes` is the old ACP setting for that widget's voting buttons.
// The old widgets didn't clip posts or use the list's display, so their
// settings are set rather than left at Default, but for the News widget's,
// which were the list's.
exports.fromLegacy = (name, data = {}, {votes = false} = {}) => {
  const common = {
    slugs: data.slugs || data.slug || 'news',
    sort: data.sort || 'reverse',
    max: legacyMax(data.max),
    excerpt: '0',
    votes: votes ? 'on' : 'off',
    carousel: 'off',
  }

  switch (name) {
    case 'featuredTopicsExSidebar':
      return {...data, ...common, style: 'compact'}
    case 'featuredTopicsExList':
      return {...data, ...common, style: 'category'}
    case 'featuredTopicsExCards':
      return {...data, ...common, style: 'cards'}
    case 'featuredTopicsExBlocks': {
      // Blocks were clipped by words, 50 by default; about 6 characters a word.
      const words = data.maxWords === undefined || data.maxWords === '' ? 50 : Math.max(0, parseInt(data.maxWords, 10) || 0)
      return {...data, ...common, style: 'blocks', excerpt: words ? String(words * 6) : '0'}
    }
    case 'featuredTopicsExColumns':
      return {...data, ...common, style: 'compact', sort: 'reverse', multiple: 'on', max: data.max}
    case 'featuredTopicsExNews':
      return {
        ...data,
        ...common,
        style: styles.toStyle(data.template),
        excerpt: '',
        votes: '',
        carousel: toBoolean(data.carousel) ? 'on' : 'off',
      }
    default:
      return data
  }
}

// The ACP voting setting each old widget used.
exports.VOTES = {
  featuredTopicsExSidebar: 'votesSidebar',
  featuredTopicsExList: 'votesList',
  featuredTopicsExCards: 'votesCards',
  featuredTopicsExBlocks: 'votesBlocks',
  featuredTopicsExColumns: 'votesColumns',
}
exports.NAMES = [...Object.keys(exports.VOTES), 'featuredTopicsExNews']


// Before 0.13.x was released, a Featured Topics widget with a style of its
// own used blank for no limit and off, and with the Default style ignored
// its post length, voting buttons and carousel. Now blank is Default, the
// list's own. The settings that show the same now.
exports.withDefaults = (data = {}) => {
  if (!data.style || data.style === 'list') return {...data, excerpt: '', votes: '', carousel: ''}

  return {
    ...data,
    excerpt: data.excerpt === undefined || data.excerpt === '' ? '0' : String(data.excerpt),
    votes: data.votes === 'on' ? 'on' : 'off',
    carousel: data.carousel === 'on' ? 'on' : 'off',
  }
}
