// test-package.js
// Installs the npm package on a fresh NodeBB and tries it out. It builds the
// real package with `npm pack`, installs that file, activates the plugin,
// builds and starts the forum, and opens its pages in a real browser. After
// that the plugin's own tests run against the installed package.
//
// It fails if NodeBB logs an error, if a page doesn't load or has a script
// error, if a script from plugin.json can't be loaded, or if a widget is empty.
//
// Runs on every pull request, and again before a release is staged on npm.
// To run it by hand you need Redis, Playwright, and an unused copy of NodeBB
// where `npm install` has been run. The Redis database is emptied first:
//   node .github/test-package.js path/to/nodebb [package.tgz]
//
// .github/test-package.json has the settings for this plugin, all optional:
//   pages         forum pages to open besides the usual ones
//   adminPages    admin pages to open besides the ones with a script in plugin.json
//   setup         socket calls to make first, so there is something to show
//   emptyWidgets  widgets that show nothing without data this test doesn't have
//   test          the command for tests that need all of NodeBB, if not `npm test`
//   testFiles     files the tests need from outside the test folder
//
// Every plugin's repository has the same copy of this file, so it isn't
// checked against this repository's own lint rules.
/* eslint-disable */

const {execFileSync, spawn, spawnSync} = require('node:child_process')
const fs = require('node:fs')
const net = require('node:net')
const os = require('node:os')
const path = require('node:path')

const root = path.join(__dirname, '..')
const nodebb = path.resolve(process.argv[2] || 'nodebb')
const port = process.env.PORT || 4567
const redisPort = process.env.REDIS_PORT || 6379
const redisDatabase = process.env.REDIS_DATABASE || 0
// NodeBB's own test tools empty this database.
const testDatabase = Number(redisDatabase) + 1
const url = `http://127.0.0.1:${port}`
const password = 'hAN3Eg8W'

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const configFile = path.join(__dirname, 'test-package.json')
const config = fs.existsSync(configFile) ? JSON.parse(fs.readFileSync(configFile, 'utf8')) : {}
const installed = path.join(nodebb, 'node_modules', pkg.name)

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'test-package-'))
const problems = new Set()
let server
process.on('exit', () => {
  if (server) server.kill()
  fs.rmSync(temp, {recursive: true, force: true})
})

const step = text => console.log(`\n== ${text}`)
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const run = (command, args, cwd = nodebb, env = {}) => {
  try {
    return execFileSync(command, args, {cwd, env: {...process.env, ...env}, encoding: 'utf8', maxBuffer: 1e9, stdio: ['ignore', 'pipe', 'pipe']})
  } catch (err) {
    console.error(`${err.stdout || ''}${err.stderr || ''}`)
    throw new Error(`\`${command} ${args[0]}\` failed`)
  }
}

// NodeBB carries on after most problems, so look for them in what it prints.
// An entry starts with the time and can have a stack trace on the lines below.
// Errors that don't mention the plugin come from NodeBB or its other plugins,
// for example when it can't reach the internet, and don't stop a release.
// NodeBB's own folder is left out, since its path can have the plugin's name.
const checkLog = (text, when) => {
  const entries = text.replace(/\x1b\[[0-9;]*m/g, '').replaceAll(nodebb, '').split(/\n(?=\d{4}-\d\d-\d\dT)/)
  for (const entry of entries) {
    if (!/^\S+ \[\d+\/\d+\] - (?:warn|error): /.test(entry)) continue
    const message = entry.trim().replace(/^.*? - /, '')
    if (message.includes(pkg.name)) problems.add(`${when}: ${message}`)
    else if (message.startsWith('error')) console.log(`Not from this plugin: ${message.split('\n').slice(0, 2).join(' ')}`)
  }
}

const emptyRedis = () => new Promise((resolve, reject) => {
  const socket = net.connect(redisPort, '127.0.0.1', () => socket.write(`SELECT ${redisDatabase}\r\nFLUSHDB\r\nQUIT\r\n`))
  let reply = ''
  socket.on('data', data => { reply += data })
  socket.on('error', reject)
  socket.on('close', () => /^\+OK\r\n\+OK/.test(reply) ? resolve() : reject(new Error(`Redis answered ${reply}`)))
})

const install = async () => {
  step('Install the package')
  let tarball = process.argv[3] && path.resolve(process.argv[3])
  if (!tarball) {
    run('npm', ['pack', '--silent', '--ignore-scripts', '--pack-destination', temp], root)
    tarball = path.join(temp, fs.readdirSync(temp).find(name => name.endsWith('.tgz')))
  }
  run('npm', ['install', '--omit=dev', '--no-audit', '--no-fund', tarball])
  const {version} = JSON.parse(fs.readFileSync(path.join(installed, 'package.json'), 'utf8'))
  const core = JSON.parse(fs.readFileSync(path.join(nodebb, 'package.json'), 'utf8'))
  console.log(`${pkg.name} ${version} on NodeBB ${core.version}, Node.js ${process.version}`)

  step('Set up NodeBB')
  await emptyRedis()
  fs.rmSync(path.join(nodebb, 'config.json'), {force: true})
  const redis = {'redis:host': '127.0.0.1', 'redis:port': redisPort, 'redis:password': '', 'redis:database': redisDatabase}
  run('node', ['app', `--setup=${JSON.stringify({
    url, port, secret: 'abcdef', database: 'redis', ...redis,
    'admin:username': 'admin', 'admin:email': 'test@example.org', 'admin:password': password, 'admin:password:confirm': password,
  })}`, `--ci=${JSON.stringify({host: '127.0.0.1', port: redisPort, password: '', database: testDatabase})}`])

  step('Activate the plugin and build')
  checkLog(run('./nodebb', ['activate', pkg.name]), 'Activating')
  checkLog(run('./nodebb', ['build']), 'Building')
}

const start = async () => {
  step('Start NodeBB')
  let log = ''
  server = spawn('node', ['app.js'], {cwd: nodebb, stdio: ['ignore', 'pipe', 'pipe']})
  for (const stream of [server.stdout, server.stderr]) stream.on('data', data => { log += data })
  for (let i = 0; !/NodeBB is now listening/.test(log); i++) {
    if (server.exitCode !== null || i > 240) {
      console.error(log)
      throw new Error('NodeBB did not start')
    }
    await sleep(500)
  }
  return () => log
}

const browse = async () => {
  step('Open the pages in a browser')
  const {chromium} = require('playwright')
  const browser = await chromium.launch()
  const plugin = JSON.parse(fs.readFileSync(path.join(installed, 'plugin.json'), 'utf8'))
  const modules = Object.keys(plugin.modules || {}).map(name => name.replace(/\.js$/, ''))
  const adminModules = modules.filter(name => name.startsWith('../admin/')).map(name => name.slice(3))
  const forumModules = modules.filter(name => !name.startsWith('../admin/')).map(name => name.replace(/^\.\.\/client\//, 'forum/'))
  let widgets = (plugin.hooks || []).map(({hook}) => hook).filter(hook => hook.startsWith('filter:widget.render:')).map(hook => hook.split(':')[2])

  const open = async name => {
    const context = await browser.newContext({baseURL: url})
    const page = await context.newPage()
    let where = ''
    const report = text => problems.add(`${where} as ${name}: ${text}`)
    page.on('pageerror', err => report(`script error: ${err.message}`))
    page.on('console', message => {
      // Failed requests are reported below, with their address.
      if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) report(`console error: ${message.text()}`)
    })
    page.on('response', response => {
      const isPage = response.request().isNavigationRequest()
      if (response.status() >= (isPage ? 500 : 400) && response.url().startsWith(url)) report(`${response.status()} for ${response.url()}`)
    })
    const visit = async (address, mustOpen = true) => {
      where = address
      const response = await page.goto(address, {waitUntil: 'load'})
      // Some versions, such as 4.9, only open the socket once the mouse moves.
      await page.mouse.move(5, 5)
      await page.mouse.move(10, 10)
      await page.waitForFunction(() => window.ajaxify && window.ajaxify.data && window.socket && window.socket.connected, null, {timeout: 20000})
        .catch(async () => report(`the page never finished loading: ${await page.evaluate(() => {
          const {ajaxify, socket} = window
          return !ajaxify ? "NodeBB's script didn't run" : !ajaxify.data ? 'it has no page data' : !socket ? 'it has no socket' : "the socket isn't connected"
        })}`))
      await sleep(700)
      if (mustOpen && response.status() !== 200) report(`the page answered ${response.status()}`)
      const keys = (await page.locator('body').innerText()).match(/\[\[[\w/.-]+:[^\]]*\]\]/g)
      if (keys) report(`untranslated text: ${[...new Set(keys)].join(' ')}`)
      console.log(`${response.status()} ${address} (${name})${page.url() === url + address ? '' : `, sent to ${page.url().replace(url, '')}`}`)
    }
    // Scripts from plugin.json that NodeBB couldn't find only fail once used.
    const load = async names => {
      const failed = await page.evaluate(async names => {
        const loaded = await window.app.require(names)
        return names.filter((name, i) => !loaded[i])
      }, names)
      for (const name of failed) report(`the script ${name} can't be loaded`)
    }
    return {page, visit, load, report}
  }

  const guest = await open('guest')
  const admin = await open('admin')

  await admin.visit('/login')
  const token = await admin.page.evaluate(() => window.config.csrf_token)
  const login = await admin.page.request.post('/login', {headers: {'x-csrf-token': token}, form: {username: 'admin', password}})
  if (!login.ok()) throw new Error(`Logging in failed: ${login.status()}`)

  await admin.visit('/')
  await admin.page.evaluate(async () => {
    const post = (url, body) => fetch(url, {
      method: 'POST', headers: {'content-type': 'application/json', 'x-csrf-token': window.config.csrf_token}, body: JSON.stringify(body),
    }).then(response => response.json())
    const {response} = await post('/api/v3/topics', {cid: 1, title: 'Testing the package', content: 'This is the first post of a test topic.', tags: ['testing']})
    await post(`/api/v3/topics/${response.tid}`, {content: 'This is a reply to the test topic.'})
  })

  // Put every widget on the category list, with the settings its form starts with.
  await admin.visit('/admin/extend/widgets')
  if (widgets.length) {
    const offered = await admin.page.evaluate(async names => {
      const form = name => document.querySelector(`.available-widgets [data-widget="${name}"] form`)
      const chosen = names.filter(form).map(name => {
        const data = Object.fromEntries(window.jQuery(form(name)).serializeArray().map(({name, value}) => [name, value]))
        return {widget: name, data: {...data, container: `<div data-package-test="${name}">{{body}}</div>`}}
      })
      await window.socket.emit('admin.widgets.set', [{template: 'categories.tpl', location: 'sidebar', widgets: chosen}])
      return names.filter(form)
    }, widgets)
    // A plugin can keep showing old widgets it doesn't offer any more.
    if (!offered.length) admin.report('the plugin offers no widgets')
    widgets = offered
  }

  const adminPages = adminModules.map(name => `/${name}`)
  for (const address of [...new Set([...adminPages, ...(config.adminPages || [])])]) await admin.visit(address)
  await admin.load(adminModules)

  // Socket calls that give the pages and widgets something to show.
  for (const [event, data] of config.setup || []) {
    await admin.page.evaluate(([event, data]) => window.socket.emit(event, data), [event, data])
      .catch(err => admin.report(`${event} failed: ${err.message}`))
  }

  const pages = ['/', '/categories', '/category/1', '/topic/1', '/recent', '/user/admin', ...(config.pages || [])]
  for (const address of pages) await admin.visit(address)
  await admin.load(forumModules)
  for (const address of pages) await guest.visit(address, !(config.pages || []).includes(address))
  await guest.load(forumModules)

  await admin.visit('/categories')
  for (const name of widgets) {
    const widget = admin.page.locator(`[data-package-test="${name}"]`)
    const html = await widget.count() ? await widget.innerHTML() : ''
    if (!html.trim() && !(config.emptyWidgets || []).includes(name)) admin.report(`the widget ${name} shows nothing`)
  }
  if (widgets.length) console.log(`Widgets tested: ${widgets.join(', ')}`)
  await browser.close()
}

// The tests aren't in the package, so they are copied into the installed one.
const test = () => {
  if (!fs.existsSync(path.join(root, 'test'))) return
  step("Run the plugin's tests on the installed package")
  fs.cpSync(path.join(root, 'test'), path.join(installed, 'test'), {recursive: true})
  for (const file of config.testFiles || []) fs.cpSync(path.join(root, file), path.join(installed, file), {recursive: true})
  if (Object.keys(pkg.devDependencies || {}).length) run('npm', ['install', '--no-audit', '--no-fund', '--no-package-lock', '--ignore-scripts'], installed)
  if ((pkg.devDependencies || {}).playwright) run('npx', ['playwright', 'install', 'chromium'], installed)
  // Tests that need all of NodeBB start in its folder instead of the plugin's.
  const [command, ...args] = config.test || ['npm', 'test']
  const {status} = spawnSync(command, args, {cwd: config.test ? nodebb : installed, env: {...process.env, NODEBB_PATH: nodebb}, stdio: 'inherit'})
  if (status !== 0) problems.add("The plugin's tests failed")
}

const main = async () => {
  await install()
  const log = await start()
  await browse()
  checkLog(log(), 'Running')
  server.kill()
  test()
}

main().catch(err => problems.add(err.stack)).then(() => {
  if (problems.size) {
    console.error(`\n${pkg.name} can't be released:`)
    for (const problem of problems) console.error(`${process.env.GITHUB_ACTIONS ? '::error::' : '  '}${problem}`)
    process.exit(1)
  }
  console.log(`\nThe ${pkg.name} package works on a fresh NodeBB.`)
  process.exit(0)
})
