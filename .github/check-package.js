// check-package.js
// Checks that the npm package has every file the plugin needs. It builds the
// real package with `npm pack` and looks inside it, because an ignore file or
// a `files` list in package.json can leave something out without any error.
// NodeBB only logs a warning about most missing files, so a broken package
// would still install.
//
// Runs on every pull request, and again before a release is staged on npm.
// To run it by hand: node .github/check-package.js
//
// Every plugin's repository has the same copy of this file, so it isn't
// checked against this repository's own lint rules.
/* eslint-disable */

const {execFileSync} = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const root = path.join(__dirname, '..')
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'check-package-'))
process.on('exit', () => fs.rmSync(out, {recursive: true, force: true}))

const run = (command, args, cwd = root) => execFileSync(command, args, {cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit']})

run('npm', ['pack', '--silent', '--ignore-scripts', '--pack-destination', out])
const tarball = fs.readdirSync(out).find(name => name.endsWith('.tgz'))
run('tar', ['-xzf', tarball], out)

const packageDir = path.join(out, 'package')
const packed = new Set(fs.readdirSync(packageDir, {recursive: true, withFileTypes: true})
  .filter(entry => entry.isFile())
  .map(entry => path.relative(packageDir, path.join(entry.parentPath, entry.name)).split(path.sep).join('/')))
const tracked = run('git', ['ls-files', '-z']).split('\0').filter(Boolean)

const plugin = JSON.parse(fs.readFileSync(path.join(root, 'plugin.json'), 'utf8'))
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const problems = new Set()

const clean = file => path.posix.normalize(file).replace(/\/$/, '')
const isDotfile = file => /(?:^|\/)\./.test(file)

// Finds what a path without its extension refers to, the way Node does.
const resolve = (file, extensions = ['', '.js', '.json', '.mjs', '.cjs', '/index.js']) =>
  extensions.map(extension => clean(file + extension)).find(name => packed.has(name))

// plugin.json, and the files and folders it and package.json name.
const list = value => typeof value === 'string' ? [value] : Object.values(value || {})
const named = [
  'plugin.json', ...list(pkg.main), ...list(plugin.library), ...list(plugin.templates), ...list(plugin.languages),
  ...['scss', 'acpScss', 'less', 'acpLess', 'css', 'scripts', 'acpScripts', 'modules', 'staticDirs'].flatMap(key => list(plugin[key])),
].map(clean)

for (const file of named) {
  // Paths that start with ../ are in another npm package.
  if (file.startsWith('..')) continue

  const inFolder = name => file === '.' ? !name.includes('/') && name.endsWith('.tpl') : name.startsWith(`${file}/`)
  const contents = tracked.filter(name => inFolder(name) && !isDotfile(name))
  if (!contents.length && !resolve(file)) problems.add(`${file} is needed by NodeBB or named in plugin.json`)
  // Everything in a folder the plugin serves or builds from has to be there.
  for (const name of contents) if (!packed.has(name)) problems.add(`${name} is in ${file}, a folder plugin.json uses`)
}

// The files those files load with a relative path.
for (const file of packed) {
  const source = () => fs.readFileSync(path.join(packageDir, file), 'utf8')
  const from = target => path.posix.join(path.posix.dirname(file), target)

  // Minified libraries have bundled their own files already.
  if (/\.[cm]?js$/.test(file) && !/\.min\.js$/.test(file)) {
    // `.require('./src/user')` is one of NodeBB's own modules, so skip those.
    for (const [, target] of source().matchAll(/(?:(?<![.\w])require(?:\.resolve)?\(\s*|(?<![.\w])import\(\s*|\bfrom\s+)['"](\.{1,2}\/[^'"]+)['"]/g)) {
      if (!resolve(from(target))) problems.add(`${clean(from(target))} is loaded by ${file}`)
    }
  }
  if (/\.(?:scss|less)$/.test(file)) {
    for (const [, target] of source().matchAll(/@(?:import|use|forward)\s+(?:\([^)]*\)\s*)?['"]([^'"]+)['"]/g)) {
      const wanted = clean(from(target))
      const partial = path.posix.join(path.posix.dirname(wanted), `_${path.posix.basename(wanted)}`)
      const options = [wanted, partial].flatMap(name => ['', '.scss', '.less', '.css'].map(extension => name + extension))
      if (options.some(name => tracked.includes(name)) && !options.some(name => packed.has(name))) problems.add(`${wanted} is imported by ${file}`)
    }
  }
}

if (problems.size) {
  console.error(`${pkg.name} ${pkg.version} can't be released. The npm package is missing files:`)
  for (const problem of problems) console.error(`${process.env.GITHUB_ACTIONS ? '::error::' : '  '}${problem}`)
  process.exit(1)
}
console.log(`${pkg.name} ${pkg.version}: the npm package has ${packed.size} files, and nothing the plugin needs is missing.`)
