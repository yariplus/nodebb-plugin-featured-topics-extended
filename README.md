# Featured Topics Extended
Featured Topics Extended is a plugin for creating lists of topics and featuring them on different areas of the forum.

Requires NodeBB 4.14.0 or greater.

There are two types of lists: *User Lists* and *Global Lists*.

#### User Lists

The default user list is "Blog".
Each user has their own unique set of lists.
Topics are added manually to a User List by using the `Post Tools` menu on the **FIRST POST** of a topic.
The `/user/<user>/featured` page shows a user's lists, each with its description, how many topics, replies and views it has, and its three newest topics. The user manages their lists from there, with `Manage lists`.

##### Private Lists

A user can make any of their lists private on its list page, except Blog, which is always public. Only the user and admins can see a private list: its page, RSS feed and unread page answer 404 to everyone else, and it's left out of the lists others see on `/user/<user>/featured`. Lists are public when created. Global Lists have their own setting, below.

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
The `/featured` page shows the Global Lists the same way, and admins and global moderators manage them from there, with `Manage lists` (`/featured?edit`). Each list can have a description, set in the list editor.

##### News Page

The topics featured in the default `News` list are automatically displayed on the `/news` page.

The plugin's ACP settings page sets the news page's title, whether guests can see it (guests are sent to the categories page, and its nav item is hidden from them), and whether a visit counts as a view of each topic on it.

##### List Pages

Every other Global List has a page too, at `/featured/<list>`, shown in the list's own style. The list editor's eye button opens it, as it opens a User List's page. These pages share their own widget areas, `Featured List Header` and so on.

##### Who Can See a Global List

Each Global List can be seen by everyone, by signed in users only, or by admins and global moderators only, set in the list editor. Anyone else gets a 404 on its pages, feed and unread page, doesn't find it on `/featured`, and doesn't see it in widgets: a widget with no lists left for them isn't shown at all.

The ACP settings page can also keep the `/featured` pages, each list's page and the Global Lists' unread pages to admins and global moderators. Widgets and the news page still show, as their own settings allow.

##### How Lists Look

Each list sets how its page looks, in the Display section of the list manager. The news page shows the `News` list this way, and each user's blog and list pages show their lists.

- **Style:** `Porta`, `Scout` (which can also be shown as a carousel), `Category` (the theme's own topic list), `Compact`, `Blocks`, `Cards` or `Custom`.
- **Pagination:** how pages are reached: page numbers, previous and next only, infinite scroll (the next page's topics load as you reach the bottom), or none; and, unless none, how many topics a page shows.
- **Max post characters:** how many characters of each post to show, counting only its text, or no limit.
- **Voting buttons:** see below.

`Custom` renders a Benchpress template written in the list manager, given the page's topics as `topics`. Admins can always use it on any list; other users only if the ACP setting allows it (while it's off, their lists show the default style). Every template, admins' too, may only show plain topic values inside `each topics` and `if` blocks, and what it shows is cleaned like a post, so it can't add scripts. `{{topics.fteVotes}}` places a topic's voting buttons, when the list's Voting buttons setting is on (otherwise it's empty). On the news page and global list pages, `{{{ each widgets.contentbetween }}}{{widgets.contentbetween.html}}{{{ end }}}` places the Content Between widgets, as they are. A saved template that uses anything else (one from 0.12, say) shows the default style instead, until it's changed.

#### Unread Pages

Each list has an unread page for signed-in users, listing the list's topics they haven't read: `/featured/<list>/unread` for Global Lists and `/user/<user>/featured/<list>/unread` for User Lists. An `Unread News` item can be added to the forum's navigation from the ACP, so it can stand in for the normal unread page.

#### RSS Feeds

The news page, blog pages and user lists each have an RSS feed of their 20 latest topics: `/news.rss`, `/user/<user>/blog.rss` and `/user/<user>/featured/<list>.rss`. Pages link to their feed so feed readers can find it. The feeds follow NodeBB's own setting for disabling RSS, and the news feed is hidden from guests when the news page is.

#### Widgets

The `Featured Topics` widget places one or more Global Lists almost anywhere on your forum. Pick the Featured Topics List to show. The buttons beside it turn on columns, to pick several lists and show them side by side, and open the list editor. The button beside the style shows an example of it. The widget has the list editor's display settings: style (Porta, Scout, Category, Compact, Blocks, Cards or the list's Custom template), max post characters, voting buttons and Scout's carousel. Each left at Default is the list's own, as set in the list editor, so a change there shows in the widget too. The widget also sets its topic order (the list's own, newest or oldest first, most voted first, or a hand-picked selection), how many topics to show, up to 50, and the background for Blocks and Cards.

With more than one list, the lists are shown side by side, each in a card, such as News next to Announcements. The widget can set how many lists make a row; on small screens they stack.

Before version 0.13.x there was a widget for each style (Sidebar, Blocks, Cards, List, Columns and News). Placed ones are changed to the `Featured Topics` widget when the forum starts, showing the same as before.

#### Voting Buttons

Upvote and downvote buttons for each topic's first post can be turned on for each list's pages, in its display settings, and for each widget in its settings. They are off by default, and follow the forum's own settings for reputation and downvotes. Custom templates show them where they use `{{topics.fteVotes}}`.

## Development

`npm test` runs the tests with Node's built-in test runner. They don't need NodeBB: `test/mocks.js` stands in for the NodeBB modules the plugin loads, including an in-memory database.

The plugin's text is in `public/language/<language>/fte.json`. Templates use NodeBB's `{{tx("fte:key")}}` helper, and client scripts use `[[fte:key]]` keys (translated before they're passed to bootbox, which doesn't translate). Keys missing from a language fall back to English.
