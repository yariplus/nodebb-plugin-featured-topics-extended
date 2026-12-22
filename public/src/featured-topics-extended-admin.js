define('admin/plugins/featured-topics-extended', ['settings', 'alerts'], (settings, alerts) => {
  return { async init () {
    const $form = $('#fte-admin-page')
    const $save = $('#save')

    // Saving before the form is filled in would save it blank over the stored
    // settings, so Save stays off until the settings load, and if they fail to.
    $save.prop('disabled', true)

    settings.load('featured-topics-extended', $form, (err) => {
      if (err) return alerts.error(err)
      $save.prop('disabled', false)
    })

    $save.on('click', () => settings.save('featured-topics-extended', $form))
  }}
})
