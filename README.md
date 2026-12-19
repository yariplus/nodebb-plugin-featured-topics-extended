# Featured Topics Extended
Featured Topics Extended is a plugin for creating lists of topics and featuring them on different areas of the forum.

Requires NodeBB 4.14.0 or greater.

There are two types of lists: *User Lists* and *Global Lists*.

#### User Lists

The default user list is "Blog".
Each user has their own unique set of lists.
Topics are added manually to a User List by using the `Post Tools` menu on the **FIRST POST** of a topic.
Lists are managed on the `/user/<user>/featured` page.

##### Private Lists

A user can make any of their lists private on its list page, except Blog, which is always public. Only the user and admins can see a private list: its page, RSS feed and unread page answer 404 to everyone else, and it's left out of the lists others see on `/user/<user>/featured`. Lists are public when created. Global Lists are always public.

##### Auto-featuring

Each list can feature topics automatically, set up on its list page. New topics in the chosen categories are featured, and so are topics given one of the chosen tags, whether they are new or tagged later. This works for both User Lists and Global Lists.

##### Expiring Topics

Each list can hide topics older than a number of days, set up on its list page. Expired topics are left out of the list's pages, widgets, RSS feed and unread page, but stay in the list: the list page still shows them, marked as expired, and they come back if the limit is raised or set to 0. This works for both User Lists and Global Lists.

##### Blog Page

The topics featured in the default `Blog` list are automatically displayed on the `/user/<user>/blog` page.

#### Global Lists

The default admin list is "News"
All admins and global moderators share the same set of lists.
Topics are added manually to a Global List by using the `Topic Tools` menu of a topic.
Lists are managed on the `/featured` page.

##### News Page

The topics featured in the default `News` list are automatically displayed on the `/news` page.

The plugin's ACP settings page sets the news page's title, whether guests can see it (guests are sent to the categories page, and its nav item is hidden from them), and whether a visit counts as a view of each topic on it.

##### How Lists Look

Each list sets how its page looks, in the Display section of the list manager. The news page shows the `News` list this way, and each user's blog and list pages show their lists.

- **Style:** `Porta`, `Scout` (which can also be shown as a carousel), `Category` (the theme's own topic list), `Compact`, `Blocks`, `Cards` or `Custom`.
- **Pages:** how many topics a page shows, and how pages are reached: page numbers, previous and next only, infinite scroll (the next page's topics load as you reach the bottom), or none.
- **Post length:** how many characters of each post to show, counting only its text; blank shows the whole post.
- **Voting buttons:** see below.

`Custom` renders a Benchpress template written in the list manager, given the page's topics as `topics`. Admins can use all of Benchpress. Other users can only use Custom if the ACP setting allows it, and then only plain topic values inside `each topics` and `if` blocks; what their template shows is cleaned like a post, so it can't add scripts.

#### Unread Pages

Each list has an unread page for signed-in users, listing the list's topics they haven't read: `/featured/<list>/unread` for Global Lists and `/user/<user>/featured/<list>/unread` for User Lists. An `Unread News` item can be added to the forum's navigation from the ACP, so it can stand in for the normal unread page.

#### RSS Feeds

The news page, blog pages and user lists each have an RSS feed of their 20 latest topics: `/news.rss`, `/user/<user>/blog.rss` and `/user/<user>/featured/<list>.rss`. Pages link to their feed so feed readers can find it. The feeds follow NodeBB's own setting for disabling RSS, and the news feed is hidden from guests when the news page is.

#### Widgets

The are an extensive amount of widgets for `Featured Topics Extended`. With widgets, you can place a `Featured Topic List` almost anywhere on your forum. Widgets are available that match parts of your forum's theme exactly or that mimic widgets from other plugins such as widget-essentials.

The news page itself is also available in widget form. In this way, you can have any page display blog-like topics using their own list and their own style.

The `Featured Topics Columns` widget shows several Global Lists side by side, one list per column, such as News next to Announcements. Its lists are entered by slug, in column order; it can also set how many topics each list shows and how many columns make a row. On small screens the columns stack.

#### Voting Buttons

Upvote and downvote buttons for each topic's first post can be turned on for each list's pages, in its display settings, and for the Blocks, Cards, List, Sidebar and Columns widgets on the plugin's ACP settings page. They are off by default, and follow the forum's own settings for reputation and downvotes. Admins' Custom templates place the buttons with `{{topics.fteVotes}}`.

## Development

`npm test` runs the tests with Node's built-in test runner. They don't need NodeBB: `test/mocks.js` stands in for the NodeBB modules the plugin loads, including an in-memory database.

The plugin's text is in `public/language/<language>/fte.json`. Templates use NodeBB's `{{tx("fte:key")}}` helper, and client scripts use `[[fte:key]]` keys (translated before they're passed to bootbox, which doesn't translate). Keys missing from a language fall back to English.
