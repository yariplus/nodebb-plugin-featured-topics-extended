define('admin/plugins/featured-topics-extended', ['settings', 'alerts'], (settings, alerts) => {
  return { async init () {
    const $form = $('#fte-admin-page')
    const $save = $('#save')
    let loaded = false

    // Saving before the form is filled in would save it blank over the stored
    // settings, and filling it in would undo anything typed before that. So
    // both stay off until the settings load, and if they fail to.
    $save.prop('disabled', true)
    $form.prop('inert', true)

    const load = () => settings.load('featured-topics-extended', $form, (err) => {
      if (loaded) return
      if (err) return alerts.error(err)
      loaded = true
      $save.prop('disabled', false)
      $form.prop('inert', false)
    })
    load()

    // If the connection dropped before the answer came, it never will. Wait a
    // moment first, since NodeBB sends what was asked while it was down itself.
    const retry = () => setTimeout(() => { if (!loaded) load() }, 1000)
    $(window).on('action:reconnected', retry)
    $(window).one('action:ajaxify.start', () => $(window).off('action:reconnected', retry))

    $save.on('click', () => settings.save('featured-topics-extended', $form))
  }}
})
