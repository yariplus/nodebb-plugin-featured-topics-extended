// nodebb.js
//
// NodeBB's entity decoder and Benchpress's escape helper. When a NodeBB
// checkout is found (NODEBB_PATH, or a `nodebb` folder next to any folder
// above this one) its real code is used; otherwise, as on CI, a stand-in that
// decodes the same way, with only a few of NodeBB's named entities.

const fs = require('fs')
const path = require('path')

const findNodeBB = () => {
  const candidates = process.env.NODEBB_PATH ? [process.env.NODEBB_PATH] : []
  for (let dir = __dirname; dir !== path.dirname(dir); dir = path.dirname(dir)) candidates.push(path.join(dir, 'nodebb'))
  return candidates.find(dir => fs.existsSync(path.join(dir, 'public/src/modules/helpers.common.js')))
}

const load = (root) => {
  const utils = require(path.join(root, 'public/src/utils.common.js'))
  const tx = {escape: x => x, escapeArg: x => x, escapeHTML: utils.escapeHTML, fixDoubleEscaped: x => x}
  const helpers = require(path.join(root, 'public/src/modules/helpers.common.js'))(utils, {setGlobal () {}}, tx, '')
  return {real: true, decodeHTMLEntities: utils.decodeHTMLEntities, escape: helpers.__escape}
}

const ENTITIES = {amp: '&', gt: '>', lt: '<', quot: '"', apos: "'", copy: 169}
const decodeHTMLEntities = html => String(html)
  .replace(/&#(\d+);?/g, (m, code) => String.fromCharCode(code))
  .replace(/&#[xX]([A-Fa-f0-9]+);?/g, (m, hex) => String.fromCharCode(parseInt(hex, 16)))
  .replace(/&([^;\W]+;?)/g, (m, e) => {
    const target = ENTITIES[e] || (e.endsWith(';') && ENTITIES[e.slice(0, -1)])
    if (typeof target === 'number') return String.fromCharCode(target)
    return typeof target === 'string' ? target : m
  })
const ESCAPES = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#x27;', '`': '&#x60;', '=': '&#x3D;'}
const standIn = {
  real: false,
  decodeHTMLEntities,
  escape: str => decodeHTMLEntities(str).replace(/[&<>"'`=]/g, char => ESCAPES[char]),
}

const root = findNodeBB()
module.exports = root ? load(root) : standIn
