'use strict'

define('fte-dialogs', function () {
  return {
    // Closes a dialog when the user goes to another page, since core leaves
    // it open. Bootstrap ignores hide() while a dialog is still fading in, so
    // one that isn't fully open yet closes as soon as it is.
    closeOnLeave ($dialog) {
      let open = false
      let left = false

      const leave = () => {
        left = true
        if (open) $dialog.modal('hide')
      }
      $dialog.on('shown.bs.modal', () => {
        open = true
        if (left) $dialog.modal('hide')
      })
      $dialog.on('hidden.bs.modal', () => $(window).off('action:ajaxify.start', leave))
      $(window).on('action:ajaxify.start', leave)
    },
  }
})
