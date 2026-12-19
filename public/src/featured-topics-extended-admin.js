define('admin/plugins/featured-topics-extended', ['settings'], (settings) => {
  return { async init () {
    const $form = $('#fte-admin-page')

    settings.load('featured-topics-extended', $form)

    $('#save').on('click', () => settings.save('featured-topics-extended', $form))
  }}
})
