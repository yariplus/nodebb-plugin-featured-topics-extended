// tx-fallback.js
//
// Templates translate with NodeBB's {{tx("ns:key", ...args)}} helper, which
// NodeBB 4.14 added. NodeBB 4.15 stopped translating [[ns:key]] tokens in
// rendered pages (NodeBB/NodeBB#14376), so tx is the only way there.
//
// Before 4.14 there is no tx helper, but NodeBB translates every [[ns:key]]
// token in a rendered page. So on those versions these stand-ins return the
// token, and the page translation turns it into text. Where NodeBB has its
// own helpers, they are left alone.
//
// Used on the server (lib/plugin.js) and in the browser (script.js, acp.js).

(function (factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory()
  else define('fte/tx-fallback', [], factory)
})(function () {
  const escapeHTML = str => String(str)
    .replace(/&(?!#?\w+;)/g, '&amp;')
    .replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;')

  // Like NodeBB's translator.escape: an argument can't add or end a token.
  const escapeArg = str => escapeHTML(str)
    .replace(/\[/g, '&#91;').replace(/\]/g, '&#93;')
    .replace(/,/g, '&#44;').replace(/%/g, '&#37;')

  const helpers = {
    tx (token, ...args) {
      if (Array.isArray(token)) [token, ...args] = token
      if (!token) return ''

      return `[[${[token, ...args.map(escapeArg)].join(', ')}]]`
    },

    concat (...args) {
      return args.join('')
    },
  }

  // Add the helpers NodeBB doesn't have. Returns the names added.
  return function register (Benchpress) {
    return Object.keys(helpers).filter(name => {
      if (Benchpress.helpers && Benchpress.helpers[name]) return false

      Benchpress.registerHelper(name, helpers[name])
      return true
    })
  }
})
