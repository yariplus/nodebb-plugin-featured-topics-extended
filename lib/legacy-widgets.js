// legacy-widgets.js
// Before 0.13.x there was a separate widget for each style: Sidebar, Blocks,
// Cards, List, Columns and News. This maps each of them to the Featured
// Topics widget settings that look the same.

const styles = require('./styles')

exports.WIDGET = 'featuredTopicsEx'

const toBoolean = value => value === true || value === 1 || value === '1' || value === 'on' || value === 'true'

// The old widgets showed 10 topics if Max Topics was blank, 0 or not a
// number, but the Featured Topics widget defaults to 5. (Columns already used 5.)
const legacyMax = max => parseInt(max, 10) > 0 ? max : '10'

// Builds Featured Topics widget settings that match what an old widget
// showed. `votes` is the old ACP voting setting for that widget. The old
// widgets didn't clip posts or use the list's display settings, so we set
// explicit values instead of leaving them at Default. The exception is the
// News widget, which did use the list's settings.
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
      // Blocks were clipped by word count (50 by default). Assume ~6 characters per word.
      const words = data.maxWords === undefined || data.maxWords === '' ? 50 : Math.max(0, parseInt(data.maxWords, 10) || 0)
      return {...data, ...common, style: 'blocks', excerpt: words ? String(words * 6) : '0'}
    }
    case 'featuredTopicsExColumns':
      return {...data, ...common, style: 'compact', sort: 'reverse', multiple: 'on', max: data.max}
    case 'featuredTopicsExNews':
      return {
        ...data,
        ...common,
        // Custom is the list's own style now: the template went to the list.
        style: styles.toStyle(data.template) === 'custom' ? 'list' : styles.toStyle(data.template),
        excerpt: '',
        votes: '',
        carousel: toBoolean(data.carousel) ? 'on' : 'off',
      }
    default:
      return data
  }
}

// Which ACP voting setting each old widget used.
exports.VOTES = {
  featuredTopicsExSidebar: 'votesSidebar',
  featuredTopicsExList: 'votesList',
  featuredTopicsExCards: 'votesCards',
  featuredTopicsExBlocks: 'votesBlocks',
  featuredTopicsExColumns: 'votesColumns',
}
exports.NAMES = [...Object.keys(exports.VOTES), 'featuredTopicsExNews']


// In pre-release 0.13.x, a Featured Topics widget with its own style treated
// blank as "no limit" or "off", and with the Default style it ignored its
// post length, voting buttons and carousel. Blank now means Default (use the
// list's setting), so this works out the values that keep it looking the same.
exports.withDefaults = (data = {}) => {
  if (!data.style || data.style === 'list') return {...data, excerpt: '', votes: '', carousel: ''}

  return {
    ...data,
    excerpt: data.excerpt === undefined || data.excerpt === '' ? '0' : String(data.excerpt),
    votes: data.votes === 'on' ? 'on' : 'off',
    carousel: data.carousel === 'on' ? 'on' : 'off',
  }
}
