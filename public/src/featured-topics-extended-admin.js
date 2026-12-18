define('admin/plugins/featured-topics-extended', ['settings', 'ace/ace'], (settings, ace) => {
  return { async init () {
    const $form = $('#fte-admin-page')

    settings.load('featured-topics-extended', $form, () => {
      let templateEditor = ace.edit('template-editor')

      templateEditor.setTheme('ace/theme/twilight')
      templateEditor.getSession().setMode('ace/mode/html')
      templateEditor.setValue($('[name="customTemplate"]').val() || '', -1)

      templateEditor.on('change', function (e) {
        $('[name="customTemplate"]').val(templateEditor.getValue())
      })
    })

    $('#save').on('click', () => settings.save('featured-topics-extended', $form))
  }}
})
