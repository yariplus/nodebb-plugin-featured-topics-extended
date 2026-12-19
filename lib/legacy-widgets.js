// legacy-widgets.js
// Before 0.13.x there was a widget for each style: Sidebar, Blocks, Cards,
// List, Columns and News. What a Featured Topics widget needs to show the
// same as each.

const styles = require('./styles')

exports.WIDGET = 'featuredTopicsEx'

const toBoolean = value => value === true || value === 1 || value === '1' || value === 'on' || value === 'true'

// The settings for the Featured Topics widget that show what an old one
// showed. `votes` is the old ACP setting for that widget's voting buttons,
// `listDisplay` the list's display settings (the old News widget used them).
exports.fromLegacy = (name, data = {}, {votes = false, listDisplay = styles.DEFAULTS} = {}) => {
  const common = {
    slugs: data.slugs || data.slug || 'news',
    sort: data.sort || 'reverse',
    excerpt: '',
    votes: votes ? 'on' : '',
    carousel: '',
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
      return {...data, ...common, style: 'compact', sort: 'reverse'}
    case 'featuredTopicsExNews':
      return {
        ...data,
        ...common,
        style: styles.toStyle(data.template),
        excerpt: String(listDisplay.excerpt || 0),
        votes: listDisplay.votes ? 'on' : '',
        carousel: toBoolean(data.carousel) ? 'on' : '',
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

