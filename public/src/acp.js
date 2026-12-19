;(() => {
  // Lets the templates' tx calls work before NodeBB 4.14, see tx-fallback.js.
  require(['benchpress', 'fte/tx-fallback'], (Benchpress, register) => register(Benchpress))

  let $ListSelect

  // Prepare the widget panel.
  function init (panel) {
    // The Columns widget takes list slugs: show which lists there are.
    const slugHint = panel.find('.fte-list-slugs')
    if (slugHint.length && !slugHint.text() && ajaxify.data.lists) {
      const slugs = ajaxify.data.lists.map(list => list.slug).join(', ')
      app.require('translator')
        .then(translator => translator.translate(translator.compile('fte:acp.widget.list-slugs', slugs)))
        .then(text => slugHint.html(text))
    }

    let group = panel.find('.fte-list-group')

    // Return if there are no slugs or the list is already populated.
    if (!group.length) return
    if (group.find('option').length) return

    group.append($ListSelect.clone())

    let sel = panel.find('.fte-editor-list-select')
    let slug = panel.find('[name="slug"]')

    // Set the select option.
    if (sel.find(`[value="${slug.val()}"]`).length) sel.val(slug.val())

    // Change the list slug when the select changes.
    sel.change(() => slug.val(sel.val()))

    // TODO
    // if (!!panel.find('[name="sorted"]').val()) $('.fte-topics-sort').text('Use All Topics')
  }

  // TODO: Make this prettier.
  function resort (panel) {
    const slug = panel.find('.fte-editor-list-select').val()

    app.loadJQueryUI(() => {
      socket.emit('plugins.FeaturedTopicsExtended.getFeaturedTopics', {uid: app.user.uid, theirid: 0, slug}, (err, data) => {
        if (err) return app.require('alerts').then(alerts => alerts.error(err.message))

        app.parseAndTranslate('modals/fte-topics-sort', { topics: data.topics }, async function (html) {
          // Bootbox doesn't translate, so the title is translated first.
          const translator = await app.require('translator')
          const box = bootbox.confirm({
            title: await translator.translate('[[fte:acp.widget.topic-order]]'),
            message: $('<a>').append(html).html(),
            callback: function (confirm) {
              if (!confirm) return

              let tids = []
              box.find('.featured-topic').each(function (i) {
                tids.push(this.getAttribute('data-tid'))
              })
              if (!tids.length) return
              tids = tids.join(',')

              panel.find('[name="sorted"]').val(tids)
            }
          }).on("shown.bs.modal", function () {
            $('span.timeago').timeago()
            $('.fte-sort-featured').sortable().css('user-select', 'none')

            $('.delete-featured').on('click', function () {
              $(this).closest('li').remove()
            })
          })
        })
      })
    })
  }

  $(window).on('action:ajaxify.end', function (event, data) {
    if (data.url.match('admin/extend/widgets')) {
      // Populate the list select.
      app.parseAndTranslate('partials/fte-list-select', { lists: ajaxify.data.lists }, html => $ListSelect = $(html))

      $('.widget-area').on('mouseup', '> .card > .card-header', function () { init($(this).parent()) })

      $('.widget-area').on('click', '.fte-topics-sort', function () {
        const panel = $(this).closest('.widget-panel')

        resort(panel)
      })
    }
  })
})()
