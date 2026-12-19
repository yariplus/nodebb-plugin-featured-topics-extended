;(() => {

  // Prepare a Featured Topics widget's panel: a checkbox for each Global
  // List, kept in its hidden slugs field, and only the fields its style uses.
  function init (panel) {
    const group = panel.find('.fte-list-group')
    if (!group.length || group.children().length || !ajaxify.data.lists) return

    const $slugs = panel.find('[name="slugs"]')
    const chosen = String($slugs.val() || '').split(',').map(slug => slug.trim()).filter(Boolean)

    ajaxify.data.lists.forEach(list => {
      const id = `fte-list-${Math.random().toString(36).slice(2)}`
      $('<div class="form-check">')
        .append($('<input class="form-check-input" type="checkbox">').attr({id, value: list.slug}).prop('checked', chosen.includes(list.slug)))
        .append($('<label class="form-check-label">').attr('for', id).text($('<div>').html(list.userTitle).text()))
        .appendTo(group)
    })

    const update = () => {
      const slugs = group.find(':checked').map((i, box) => box.value).get()
      $slugs.val(slugs.join(','))

      const style = panel.find('[name="style"]').val()
      panel.find('.fte-widget-own-style').toggleClass('hidden', style === 'list')
      panel.find('.fte-widget-carousel').toggleClass('hidden', style !== 'scout')
      panel.find('.fte-widget-background').toggleClass('hidden', style !== 'blocks' && style !== 'cards')
      panel.find('.fte-widget-columns').toggleClass('hidden', slugs.length < 2)
      panel.find('.sort-custom').toggleClass('hidden', panel.find('[name="sort"]').val() !== 'custom')
    }

    group.on('change', 'input', update)
    panel.on('change', '[name="style"], [name="sort"]', update)
    update()
  }

  // TODO: Make this prettier.
  function resort (panel) {
    // A custom selection is from the first list.
    const slug = String(panel.find('[name="slugs"]').val() || 'news').split(',')[0]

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
      $('.widget-area').on('mouseup', '> .card > .card-header', function () { init($(this).parent()) })

      $('.widget-area').on('click', '.fte-topics-sort', function () {
        const panel = $(this).closest('.widget-panel')

        resort(panel)
      })
    }
  })
})()
