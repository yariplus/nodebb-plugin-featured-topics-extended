'use strict'

// Lists pages: show ages and counts in their short forms.
define('forum/fte-lists', ['utils'], function (utils) {
  return {
    init () {
      $('.fte-lists .timeago').timeago()
      utils.makeNumbersHumanReadable($('.fte-lists .human-readable-number'))
    },
  }
})
