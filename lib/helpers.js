// helpers.js

// Date parsing helper.
exports.getDate = (timestamp) => {
  let date = new Date(parseInt(timestamp, 10))

  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const days   = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

  const hours = date.getHours()

  date = {
    full  : `${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`,
    year  : date.getFullYear(),
    month : months[date.getMonth()],
    date  : date.getDate(),
    day   : days[date.getDay()],
    mer   : hours >= 12 ? 'PM' : 'AM',
    hour  : hours === 0 ? 12 : (hours > 12 ? hours - 12 : hours),
    min   : date.getMinutes() < 10 ? `0${date.getMinutes()}` : date.getMinutes(),
    sec   : date.getSeconds() < 10 ? `0${date.getSeconds()}` : date.getSeconds()
  }

  date.start = (Date.now() - parseInt(timestamp, 10))/1000 < 604800 ? `${date.day} at ${date.hour}:${date.min} ${date.mer}` : date.full

  return date
}

// Text cutting helper
exports.clip = require('../modules/text-clipper').default

const VOID_ELEMENTS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
])

// NodeBB's sanitizer writes some elements that have no closing tag with one
// anyway, like <wbr></wbr>. Browsers ignore it, but the clipper throws. It also
// never finishes on a comment that isn't closed.
const UNCLIPPABLE = new RegExp(`</(?:${[...VOID_ELEMENTS].join('|')})\\s*>|<!--[\\s\\S]*?(?:-->|$)`, 'gi')

// Cuts HTML off after maxChars characters of visible text and closes any
// open tags. Markup (like a link's href) isn't counted, and images count as 2.
// If a post's HTML still can't be clipped, the whole post is better than no page.
exports.clipChars = (html, maxChars, indicator = '...') => {
  html = html.replace(UNCLIPPABLE, '')
  try {
    return exports.clip(html, maxChars, {html: true, breakWords: true, indicator})
  } catch (err) {
    return html
  }
}

// Counts the words in an HTML string's visible text.
const countWords = (html) => {
  const text = html.replace(/<[^>]*>/g, ' ')
  return (text.match(/\S+/g) || []).length
}

// Cuts HTML off after maxWords words and closes any open tags.
// Expects sanitized post HTML, such as NodeBB's parsed post content.
exports.clipWords = (html, maxWords, indicator = '...') => {
  if (!html || !(maxWords > 0) || countWords(html) <= maxWords) return html

  const openTags = []
  let words = 0
  let output = ''

  for (const token of html.split(/(<[^>]*>)/)) {
    if (token.startsWith('<')) {
      const tag = token.match(/^<(\/?)([a-zA-Z][\w-]*)/)

      if (tag) {
        const name = tag[2].toLowerCase()

        if (tag[1]) {
          const index = openTags.lastIndexOf(name)
          if (index !== -1) openTags.splice(index)
        } else if (!VOID_ELEMENTS.has(name) && !token.endsWith('/>')) {
          openTags.push(name)
        }
      }

      output += token
      continue
    }

    const wordPattern = /\S+/g
    let match
    while ((match = wordPattern.exec(token))) {
      words++

      if (words === maxWords) {
        output += token.slice(0, match.index + match[0].length) + indicator
        return output + openTags.reverse().map(name => `</${name}>`).join('')
      }
    }

    output += token
  }

  return output
}
