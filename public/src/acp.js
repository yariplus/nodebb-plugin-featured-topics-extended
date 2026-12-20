;(() => {

  const STYLES = ['porta', 'scout', 'category', 'compact', 'blocks', 'cards']
  const imageUrl = style => `${config.relative_path}/assets/plugins/nodebb-plugin-featured-topics-extended/images/style-${style}.png`

  // Sets up a Featured Topics widget panel: a Global Lists dropdown (stored in
  // the hidden slugs field), buttons for columns, the list editor and a style
  // preview, and shows only the fields the chosen style uses.
  function init (panel) {
    const group = panel.find('.fte-list-group')
    if (!group.length || !ajaxify.data.lists) return
    if (group.children().length) {
      if (panel.get(0).fteReady) return
      // Core's "Clone from" copies a panel along with its jQuery handlers, which
      // still point at the original panel. DOM properties aren't copied, so
      // that's how we spot a clone, strip its handlers and set it up again.
      panel.off('.fte')
      panel.find('.fte-list-columns, .fte-list-preview, .fte-pick').off('.fte')
      group.empty()
    }
    panel.get(0).fteReady = true

    const lists = ajaxify.data.lists
    const $slugs = panel.find('[name="slugs"]')
    const $multiple = panel.find('[name="multiple"]')
    const $columns = panel.find('.fte-list-columns')
    const title = list => $('<div>').html(list.userTitle).text()

    let chosen = String($slugs.val() || '').split(',').map(slug => slug.trim()).filter(slug => lists.some(list => list.slug === slug))
    if (!chosen.length && lists.length) chosen = [lists[0].slug]
    // Widgets saved before the toggle existed: more than one list meant columns.
    let multiple = $multiple.val() === 'on' || chosen.length > 1

    const $menu = $('<ul class="dropdown-menu p-1 w-100">')
    lists.forEach(list => {
      $('<li>').append(
        $('<button type="button" class="dropdown-item rounded-1 d-flex align-items-center gap-2">').attr('data-slug', list.slug).append(
          $('<i class="fa fa-fw fa-check">'),
          $('<span class="text-truncate">').text(title(list))
        )
      ).appendTo($menu)
    })

    const $toggle = $('<button class="btn btn-outline-secondary w-100 d-flex align-items-center justify-content-between text-start dropdown-toggle" type="button" data-bs-toggle="dropdown" aria-expanded="false">')
      .append('<span class="fte-list-label text-truncate"></span>', '<span class="caret"></span>')
    $('<div class="dropdown">').append($toggle, $menu).appendTo(group)

    const withBootstrap = fn => require(['bootstrap'], fn)
    // Hover only: by default a tooltip also shows while its button has focus,
    // and a clicked button keeps focus (the preview's gets it back when its
    // dialog closes), so the tooltip stayed up until something else was clicked.
    // The buttons have aria-labels for keyboard and screen reader users.
    withBootstrap(bootstrap => panel.find('[data-bs-toggle="tooltip"]').each((i, el) => bootstrap.Tooltip.getOrCreateInstance(el, {trigger: 'hover'})))

    // With one list, picking another replaces it and closes the menu. With
    // columns, each pick toggles, the menu stays open, and at least one list
    // always stays selected.
    $menu.on('click.fte', '[data-slug]', function (e) {
      e.preventDefault()
      e.stopPropagation()
      const slug = this.dataset.slug

      if (!multiple) {
        chosen = [slug]
        withBootstrap(bootstrap => bootstrap.Dropdown.getOrCreateInstance($toggle.get(0)).hide())
      } else if (chosen.includes(slug)) {
        if (chosen.length > 1) chosen = chosen.filter(s => s !== slug)
      } else {
        chosen.push(slug)
      }
      update()
    })

    // Turning columns off keeps only the first list.
    $columns.on('click.fte', () => {
      multiple = !multiple
      if (!multiple) chosen = chosen.slice(0, 1)
      update()
    })

    panel.find('.fte-list-preview').on('click.fte', () => preview(panel, effectiveStyles(), multiple))

    const $pick = panel.find('.fte-pick')
    const pick = value => {
      $pick.find('[name="excerpt"]').val(value)
      withBootstrap(bootstrap => bootstrap.Dropdown.getOrCreateInstance($pick.find('.dropdown-toggle').get(0)).hide())
      update()
    }
    $pick.on('click.fte', '[data-value]', function (e) {
      e.preventDefault()
      pick(this.dataset.value)
    })
    $pick.on('click.fte', '.fte-pick-custom button', function () {
      const value = parseInt($pick.find('.fte-pick-custom input').val(), 10)
      if (value > 0) pick(value)
      $pick.find('.fte-pick-custom input').val('')
    })

    // The styles the widget uses: its own, or each list's if left at Default.
    function effectiveStyles () {
      const style = panel.find('[name="style"]').val()
      if (style && style !== 'list') return [style]
      return [...new Set(lists.filter(list => chosen.includes(list.slug)).map(list => (list.display && list.display.style) || 'porta'))]
    }

    function update () {
      // Multiple lists are kept in the same order as the lists page.
      chosen = lists.map(list => list.slug).filter(slug => chosen.includes(slug))
      $slugs.val(chosen.join(','))
      $multiple.val(multiple ? 'on' : '')

      $menu.find('[data-slug]').each((i, item) => {
        $(item).find('.fa-check').toggleClass('invisible', !chosen.includes(item.dataset.slug))
      })
      group.find('.fte-list-label').text(lists.filter(list => chosen.includes(list.slug)).map(title).join(', ') || '-')
      $columns.toggleClass('active', multiple).attr('aria-pressed', String(multiple))
      panel.find('.fte-widget-columns').toggleClass('hidden', !multiple)

      // Blank means Default, i.e. use the list's setting.
      const saved = $pick.find('[name="excerpt"]').val()
      const excerpt = saved === '' || saved === undefined ? '' : String(parseInt(saved, 10) || 0)
      const $item = $pick.find(`[data-value="${excerpt}"]`)
      $pick.find('[data-value]').removeClass('active')
      $item.addClass('active')
      $pick.find('.fte-pick-label').text($item.length ? $item.text() : excerpt)

      // Style-specific fields only show when that style is selected.
      const style = panel.find('[name="style"]').val()
      panel.find('.fte-widget-carousel').toggleClass('hidden', style !== 'scout')
      panel.find('.fte-widget-background').toggleClass('hidden', style !== 'blocks' && style !== 'cards')
      panel.find('.sort-custom').toggleClass('hidden', panel.find('[name="sort"]').val() !== 'custom')
    }

    panel.on('change.fte', '[name="style"], [name="sort"]', update)
    update()
  }

  // Shows an example of each style the widget uses, as columns if it has them.
  async function preview (panel, styles, multiple) {
    const translator = await app.require('translator')
    const known = styles.filter(style => STYLES.includes(style))

    const $body = $('<div class="d-flex flex-column align-items-center gap-3">')
    if (multiple) $body.append($('<p class="text-muted mb-0">').text(await translator.translate('[[fte:acp.widget.preview-columns]]')))
    for (const style of known) {
      const name = await translator.translate(`[[fte:style-${style}]]`)
      $body.append($('<figure class="mb-0">').append(
        $('<img class="img-fluid border rounded">').attr({src: imageUrl(style), alt: name}),
        $('<figcaption class="form-text">').text(name)
      ))
    }
    if (!known.length) $body.append($('<p class="mb-0">').text(await translator.translate('[[fte:acp.widget.preview-custom]]')))

    // The previews are small screenshots, about 520px wide at most, so the
    // dialog fits them instead of leaving them in a corner of a large one.
    const dialog = bootbox.dialog({
      title: await translator.translate('[[fte:acp.widget.preview]]'),
      message: $body,
      onEscape: true,
      backdrop: true,
    })
    dialog.find('.modal-dialog').css('max-width', '600px')
  }

  // TODO: Make this prettier.
  function resort (panel) {
    // Custom selections come from the first list.
    const slug = String(panel.find('[name="slugs"]').val() || 'news').split(',')[0]

    app.loadJQueryUI(() => {
      socket.emit('plugins.FeaturedTopicsExtended.getFeaturedTopics', {uid: app.user.uid, theirid: 0, slug}, (err, data) => {
        if (err) return app.require('alerts').then(alerts => alerts.error(err.message))

        app.parseAndTranslate('modals/fte-topics-sort', { topics: data.topics }, async function (html) {
          // Bootbox doesn't translate, so translate the title ourselves first.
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

      // A widget copied with Clone from can show up already open. Set it up
      // before any click or keypress reaches its controls, otherwise the
      // copied handlers would still change the original widget.
      $('.widget-area').on('mousedown focusin', '> .widget-panel', function () {
        const panel = $(this)
        if (!this.fteReady && panel.find('.fte-list-group').children().length) init(panel)
      })

      $('.widget-area').on('click', '.fte-topics-sort', function () {
        const panel = $(this).closest('.widget-panel')

        resort(panel)
      })
    }
  })
})()
