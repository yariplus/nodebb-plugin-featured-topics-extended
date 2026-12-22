const {test} = require('node:test')
const assert = require('node:assert/strict')
const {execFileSync} = require('node:child_process')
const path = require('node:path')

const plugin = require('../plugin.json')
const pkg = require('../package.json')

// The files npm would put in the package.
const packedFiles = () => {
  const output = execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
    cwd: path.join(__dirname, '..'),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    shell: process.platform === 'win32',
  })
  // npm 12 returns an object keyed by package name. Older versions return an array.
  const [{files}] = Object.values(JSON.parse(output))
  return files.map(file => file.path)
}

// NodeBB only logs a warning when a file named in plugin.json is missing, so
// a package without its client scripts installs fine and then most of it
// doesn't work. That's what happened to 0.11, 0.12 and 0.13, because
// .npmignore left out public/src.
test('the npm package has every file that plugin.json uses', () => {
  const packed = packedFiles()
  const used = [
    pkg.main,
    plugin.templates,
    plugin.languages,
    ...plugin.scss,
    ...plugin.scripts,
    ...plugin.acpScripts,
    ...Object.values(plugin.modules),
    ...Object.values(plugin.staticDirs),
  ].map(file => path.posix.normalize(file))

  const missing = used.filter(file => !packed.some(name => name === file || name.startsWith(`${file}/`)))
  assert.deepEqual([...new Set(missing)], [])
})

test('the npm package leaves out the tests and dotfiles', () => {
  assert.deepEqual(packedFiles().filter(name => /^test\/|(?:^|\/)\./.test(name)), [])
})
