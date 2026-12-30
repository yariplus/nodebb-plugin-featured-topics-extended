// routes.js

const controllers = require('./controllers')
const feeds = require('./feeds')
const unread = require('./unread')

const routeHelpers = require.main.require('./src/routes/helpers')

// Core's profile pages also accept a userslug with capitals, like /user/Alice.
const lowercaseUserslug = (req, res, next) => {
  req.params.userslug = req.params.userslug.toLowerCase()
  next()
}

exports.setup = async ({router, middleware}) => {
  // Same as core's profile pages: you need view:users unless it's your own page.
  const userPage = [lowercaseUserslug, middleware.exposeUid, middleware.canViewUsers]

  // The same checks NodeBB makes before its pages, in the same order. pluginHooks
  // is where other plugins make theirs.
  const feedChecks = [
    middleware.applyBlacklist,
    middleware.authenticateRequest,
    middleware.redirectToHomeIfBanned,
    middleware.maintenanceMode,
    middleware.pluginHooks,
    middleware.registrationComplete,
  ].map(check => routeHelpers.tryRoute(check))

  // Feeds go first so `.rss` doesn't get read as a page number or list slug.
  router.get('/news.rss', feedChecks, routeHelpers.tryRoute(feeds.newsFeed))
  router.get('/user/:userslug/blog.rss', feedChecks, routeHelpers.tryRoute(feeds.userListFeed))
  router.get('/user/:userslug/featured/:listslug.rss', feedChecks, routeHelpers.tryRoute(feeds.userListFeed))

  routeHelpers.setupPageRoute(router, '/featured', controllers.renderAdminLists)
  routeHelpers.setupPageRoute(router, '/user/:userslug/featured', userPage, controllers.renderUserLists)

  routeHelpers.setupPageRoute(router, '/news', controllers.renderNewsPage)
  routeHelpers.setupPageRoute(router, '/news/:page', controllers.renderNewsPage)

  // Has to come before the list page routes, which would read `unread` as a page number.
  routeHelpers.setupPageRoute(router, '/featured/:listslug/unread', unread.renderUnreadPage)
  routeHelpers.setupPageRoute(router, '/user/:userslug/featured/:listslug/unread', userPage, unread.renderUnreadPage)

  routeHelpers.setupPageRoute(router, '/featured/:listslug', controllers.renderGlobalListPage)
  routeHelpers.setupPageRoute(router, '/featured/:listslug/:page', controllers.renderGlobalListPage)

  routeHelpers.setupPageRoute(router, '/user/:userslug/blog', userPage, controllers.renderBlogPage)
  routeHelpers.setupPageRoute(router, '/user/:userslug/blog/:page', userPage, controllers.renderBlogPage)
  routeHelpers.setupPageRoute(router, '/user/:userslug/featured/:listslug', userPage, controllers.renderBlogPage)
  routeHelpers.setupPageRoute(router, '/user/:userslug/featured/:listslug/:page', userPage, controllers.renderBlogPage)

  routeHelpers.setupAdminPageRoute(router, '/admin/plugins/featured-topics-extended', controllers.renderAdmin)
}
