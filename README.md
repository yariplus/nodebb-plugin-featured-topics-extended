# Featured Topics Extended
Featured Topics Extended is a plugin for creating lists of topics and featuring them on different areas of the forum.

Requires NodeBB 4.14.0 or greater.

https://github.com/user-attachments/assets/7eb76b81-1a03-46ee-874d-5d568debb7f9

There are two types of lists: *Global Lists* and *User Lists*.

#### Global Lists

The default admin list is "News"
All admins and global moderators share the same set of lists.
Topics are added manually to a Global List with `Feature on a Global List` in a topic's `Topic Tools` menu.
The `/featured` page shows all the Global Lists, with each list's description, topic, reply and view counts, and its three newest topics. Admins and global moderators can manage them there with `Manage lists` (`/featured?edit`). Each list can have a description, which you set in the list editor.

##### News Page

The topics featured in the default `News` list are automatically displayed on the `/news` page.

On the plugin's ACP settings page you can set the news page's title, choose whether guests can see it (if not, they're redirected to the categories page and the nav item is hidden for them), and choose whether a visit counts as a view for each topic on it.

##### List Pages

Every other Global List gets its own page too, at `/featured/<list>`, in the list's own style. The eye button in the list editor opens it, the same as it does for User Lists. These pages share their own set of widget areas, like `Featured List Header`.

##### Who Can See a Global List

In the list editor, each Global List can be made visible to everyone, to signed in users only, or to admins and global moderators only. Anyone else can't open its pages, feed or unread page, and won't see it on `/featured` or in widgets. If someone can't see any of a widget's lists, the widget is hidden for them entirely.

The ACP settings page can also restrict the `/featured` pages, the individual list pages and the Global Lists' unread pages to admins and global moderators. Anyone else is told they don't have access, and guests are asked to log in. Widgets and the news page still follow their own settings.

##### How Lists Look

Each list controls how its page looks, from the Display section of the list manager. This also applies to the news page (which shows the `News` list) and to each user's blog and list pages.

- **Style:** `Porta`, `Scout` (which can also be shown as a carousel), `Category` (the theme's own topic list), `Compact`, `Blocks`, `Cards` or `Custom`.
- **Pagination:** page numbers, previous and next only, infinite scroll (more topics load as you reach the bottom), or none.
- **Topics per page:** up to 100. With no pagination, the list shows this many topics and has no links to the rest.
- **Max post characters:** how many characters of each post to show (only the text counts), or no limit.
- **Voting buttons:** see below.

`Custom` renders a Benchpress template that you write in the list manager, with the page's topics passed in as `topics`. Admins can always use it on any list. Other users can only use it if the ACP setting allows it, and while it's off their lists use the default style. All templates, including admins', can only show plain topic values inside `each topics` and `if` blocks, and the output is sanitized like a post, so templates can't add scripts. `{{topics.fteVotes}}` adds a topic's voting buttons when the list's Voting buttons setting is on (otherwise it's empty), and `if carousel` follows its Carousel setting. On the news page and global list pages, `{{{ each widgets.contentbetween }}}{{widgets.contentbetween.html}}{{{ end }}}` adds the Content Between widgets unchanged. A template can use at most 100 values, and the post's content at most twice, so a page can't grow too big to show. Blocks can go at most 20 deep, and an `each` can't be inside another one for the same values. If a saved template uses anything else (for example, one from 0.12), the list shows the default style until the template is fixed. The same happens on pages where it leaves more than 1,000 HTML tags open, has a mistake in a `srcset`, or takes too long to sanitize. The forum's log says what's wrong.

#### User Lists

The default user list is "Blog".
Each user has their own unique set of lists.
Topics are added manually to a User List with `Feature on My Lists`, in a topic's `Topic Tools` menu or in the first post's menu. Every signed in user gets it, and it lets them pick which of their lists to add the topic to.
Each user can have up to 50 lists, counting Blog, and each list can hold up to 500 topics (admins can change that in the plugin's ACP page). When auto-featuring adds a topic to a full list, the oldest topic drops off to make room (or the one at the bottom, if the list is in Manual order). Global Lists have no such limits.
The `/user/<user>/featured` page shows all of a user's lists in the same way as `/featured`. Users manage their lists from there with `Manage lists`.

##### Private Lists

Users can make any of their lists private from the list's page, except Blog, which is always public. Only the user and admins can see a private list. Nobody else can open its page, RSS feed or unread page, and it won't show up for them on `/user/<user>/featured`. New lists start out public. Global Lists have a separate setting, covered above.

##### Auto-featuring

Each list can feature topics automatically. You set this up on the list's page. New topics in the chosen categories get featured, including ones forked from another topic, and so do topics with any of the chosen tags, whether the tag was there from the start or added later by editing the topic. Topics from before you chose a category or tag aren't added (unless their tags are edited later), and neither are topics moved into a chosen category or made by merging others. When an admin renames a tag in the ACP, the lists that use it change to the new name. This works for both User Lists and Global Lists.

##### Expiring Topics

Each list can hide topics older than a certain number of days, also set on the list's page. Expired topics don't appear on the list's pages, widgets, RSS feed or unread page, but they aren't removed from the list. The list page still shows them (marked as expired), and they come back if you raise the limit or set it to 0. This works for both User Lists and Global Lists.

##### Blog Page

The topics featured in the default `Blog` list are automatically displayed on the `/user/<user>/blog` page.

#### Unread Pages

Each list has an unread page for signed-in users, listing the list's topics they haven't read: `/featured/<list>/unread` for Global Lists and `/user/<user>/featured/<list>/unread` for User Lists. Like NodeBB's own unread page, they leave out old topics (past the unread cutoff in the forum's settings), and topics or categories the user ignores. You can add an `Unread News` item to the forum's navigation from the ACP, to use in place of the normal unread page. Guests don't see it.

#### RSS Feeds

The news page, blog pages and user lists each have an RSS feed of their 20 latest topics: `/news.rss`, `/user/<user>/blog.rss` and `/user/<user>/featured/<list>.rss`. Pages link to their feed so feed readers can find it. Feeds are in the forum's default language. The feeds follow NodeBB's own setting for disabling RSS, and the news feed is hidden from guests when the news page is.

#### Widgets

The `Featured Topics` widget lets you put one or more Global Lists almost anywhere on your forum. Choose which Featured Topics List to show. The buttons next to it turn on columns (so you can pick several lists and show them side by side) and open the list editor, and the button next to the style shows a preview of it. The widget has the same display settings as the list editor: style (Porta, Scout, Category, Compact, Blocks or Cards; a list with a Custom template shows it at Default), max post characters, voting buttons and Scout's carousel. Anything left at Default uses the list's own setting from the list editor, so changes there show up in the widget too. The widget also has its own topic order (the list's own, newest or oldest first, most votes first, or a selection you pick by hand), the number of topics to show (up to 50), and the background for Blocks and Cards.

With more than one list, they're shown side by side in cards, for example News next to Announcements. You can set how many lists go in each row, and on small screens they stack.

For a hand-picked selection, set the order to Custom Selection, then tick the topics to show and put them in order. A widget with several lists has one selection, from one of its lists, and the others keep their own order. Topics that are later taken off the list, or expire, disappear from the widget too. Until you pick any, the widget shows the list in its own order.

If a widget's list is deleted, its settings show the list as not found until you choose another one.

Before version 0.13.x there was a separate widget for each style (Sidebar, Blocks, Cards, List, Columns and News). Any that are already placed get converted to the `Featured Topics` widget when the forum starts, and look the same as before. The one exception is a News widget set to the Custom template: the template is copied to its list, but the widget shows the list's own style until you set that list's style to Custom.

#### Voting Buttons

Upvote and downvote buttons for each topic's first post can be turned on per list (in its display settings) and per widget (in the widget's settings). They're off by default, and respect the forum's reputation and downvote settings. Custom templates show them wherever they use `{{topics.fteVotes}}`.

## Development

`npm test` runs the tests with Node's built-in test runner. They don't need NodeBB, because `test/mocks.js` stands in for the NodeBB modules the plugin loads, including an in-memory database.

The plugin's text is in `public/language/<language>/fte.json`. Templates use NodeBB's `{{tx("fte:key")}}` helper, and client scripts use `[[fte:key]]` keys (bootbox doesn't translate, so those get translated before they're passed to it). Any key missing from a language falls back to English.
