;(() => {

  // Prepare a Featured Topics widget's panel: a dropdown of the Global Lists,
  // kept in its hidden slugs field, and only the fields its style can use.
  function init (panel) {
    const group = panel.find('.fte-list-group')
    if (!group.length || group.children().length || !ajaxify.data.lists) return

    const $slugs = panel.find('[name="slugs"]')
    const chosen = String($slugs.val() || '').split(',').map(slug => slug.trim()).filter(Boolean)
    const title = list => $('<div>').html(list.userTitle).text()

    const $menu = $('<ul class="dropdown-menu p-1 w-100">')
    ajaxify.data.lists.forEach(list => {
      $('<li>').append(
        $('<button type="button" class="dropdown-item rounded-1 d-flex align-items-center gap-2">').attr('data-slug', list.slug).append(
          $('<i class="fa fa-fw fa-check">').toggleClass('invisible', !chosen.includes(list.slug)),
          $('<span class="text-truncate">').text(title(list))
        )
      ).appendTo($menu)
    })

    $('<div class="dropdown">').append(
      $('<button class="btn btn-outline-secondary w-100 d-flex align-items-center justify-content-between text-start dropdown-toggle" type="button" data-bs-toggle="dropdown" data-bs-auto-close="outside" aria-expanded="false">')
        .append('<span class="fte-list-label text-truncate"></span>', '<span class="caret"></span>'),
      $menu
    ).appendTo(group)

    // Several lists are kept in the lists page's order.
    $menu.on('click', '[data-slug]', function (e) {
      e.preventDefault()
      $(this).find('.fa-check').toggleClass('invisible')
      update()
    })

    const $pick = panel.find('.fte-pick')
    const pick = value => {
      $pick.find('[name="excerpt"]').val(value)
      require(['bootstrap'], bootstrap => bootstrap.Dropdown.getOrCreateInstance($pick.find('.dropdown-toggle').get(0)).hide())
      update()
    }
    $pick.on('click', '[data-value]', function (e) {
      e.preventDefault()
      pick(this.dataset.value)
    })
    $pick.on('click', '.fte-pick-custom button', function () {
      const value = parseInt($pick.find('.fte-pick-custom input').val(), 10)
      if (value > 0) pick(value)
      $pick.find('.fte-pick-custom input').val('')
    })

    function update () {
      const slugs = $menu.find('[data-slug]').filter((i, item) => !$(item).find('.fa-check').hasClass('invisible')).map((i, item) => item.dataset.slug).get()
      $slugs.val(slugs.join(','))
      const titles = ajaxify.data.lists.filter(list => slugs.includes(list.slug)).map(title)
      group.find('.fte-list-label').text(titles.join(', ') || '-')

      // Blank is Default, the list's own.
      const saved = $pick.find('[name="excerpt"]').val()
      const excerpt = saved === '' || saved === undefined ? '' : String(parseInt(saved, 10) || 0)
      const $item = $pick.find(`[data-value="${excerpt}"]`)
      $pick.find('[data-value]').removeClass('active')
      $item.addClass('active')
      $pick.find('.fte-pick-label').text($item.length ? $item.text() : excerpt)

      // A Default style may be any, so its fields show too.
      const style = panel.find('[name="style"]').val()
      panel.find('.fte-widget-carousel').toggleClass('hidden', !['list', 'scout'].includes(style))
      panel.find('.fte-widget-background').toggleClass('hidden', !['list', 'blocks', 'cards'].includes(style))
      panel.find('.fte-widget-columns').toggleClass('hidden', slugs.length < 2)
      panel.find('.sort-custom').toggleClass('hidden', panel.find('[name="sort"]').val() !== 'custom')
    }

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
