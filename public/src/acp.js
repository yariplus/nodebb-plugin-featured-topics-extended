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

  // Titles come from the server HTML-escaped. DOMParser decodes them without
  // running anything, so they can go into the page with .text().
  const decode = html => new DOMParser().parseFromString(String(html), 'text/html').documentElement.textContent

  // Opens the Custom Selection dialog for a widget. It lists every topic in
  // the widget's first list. Ticked topics are shown, in the order they're
  // listed here, and the result is saved to the widget's hidden sorted field.
  // Topics picked before are ticked and come first, in their saved order.
  async function resort (panel) {
    const [translator, alerts] = await Promise.all([app.require('translator'), app.require('alerts')])
    const tx = key => translator.translate(`[[${key}]]`)

    const slug = String(panel.find('[name="slugs"]').val() || 'news').split(',')[0]
    const $sorted = panel.find('[name="sorted"]')

    let topics
    try {
      ({topics} = await socket.emit('plugins.FeaturedTopicsExtended.getFeaturedTopics', {theirid: 0, slug}))
    } catch (err) {
      return alerts.error(err.message)
    }

    const saved = String($sorted.val() || '').split(',').map(tid => tid.trim()).filter(Boolean)
    const picked = new Set(saved)
    const byTid = new Map(topics.map(topic => [String(topic.tid), topic]))
    const ordered = saved.filter(tid => byTid.has(tid)).map(tid => byTid.get(tid))
      .concat(topics.filter(topic => !picked.has(String(topic.tid))))
    // With nothing saved yet, start with every topic ticked.
    const ticked = topic => !saved.length || picked.has(String(topic.tid))

    const [help, empty, up, down, drag, title] = await Promise.all([
      tx('fte:acp.widget.topic-order-help'), tx('fte:no-topics'), tx('fte:move-up'),
      tx('fte:move-down'), tx('fte:drag-to-reorder'), tx('fte:acp.widget.topic-order'),
    ])

    const $list = $('<ul class="list-group fte-sort-featured">')
    for (const topic of ordered) {
      const id = `fte-sort-${String(topic.tid).replace(/[^\w-]/g, '')}-${Math.random().toString(36).slice(2, 8)}`
      $list.append($('<li class="list-group-item d-flex align-items-center gap-2 px-2">').attr('data-tid', topic.tid).append(
        $('<span class="fte-drag text-secondary px-1" style="cursor: grab;" aria-hidden="true">').attr('title', drag).append('<i class="fa fa-fw fa-grip-vertical"></i>'),
        $('<input type="checkbox" class="form-check-input flex-shrink-0 m-0">').attr('id', id).prop('checked', ticked(topic)),
        $('<label class="flex-grow-1 text-break">').attr('for', id).append(
          $('<span class="fw-semibold">').text(decode(topic.title)),
          ' ',
          $('<small class="text-muted text-nowrap timeago">').attr('title', topic.timestampISO || '')
        ),
        $('<div class="d-flex flex-shrink-0">').append(
          $('<button type="button" class="fte-sort-up btn btn-light btn-sm"><i class="fa fa-fw fa-chevron-up"></i></button>').attr({title: up, 'aria-label': up}),
          $('<button type="button" class="fte-sort-down btn btn-light btn-sm"><i class="fa fa-fw fa-chevron-down"></i></button>').attr({title: down, 'aria-label': down})
        )
      ))
    }

    const $body = $('<div>').append(
      $('<p class="form-text mt-0">').text(topics.length ? help : empty),
      $list
    )

    const dialog = bootbox.confirm({
      title,
      message: $body,
      callback: confirm => {
        if (!confirm) return
        const tids = $list.find('> li').filter((i, li) => $(li).find('input[type="checkbox"]').prop('checked'))
          .map((i, li) => li.getAttribute('data-tid')).get()
        $sorted.val(tids.join(','))
      },
    })

    // The arrows work on touch screens and with the keyboard, where dragging doesn't.
    $list.on('click', '.fte-sort-up, .fte-sort-down', function () {
      const $item = $(this).closest('li')
      if ($(this).hasClass('fte-sort-up')) $item.prev().before($item)
      else $item.next().after($item)
      $(this).trigger('focus')
    })

    dialog.on('shown.bs.modal', () => {
      if ($.fn.timeago) $list.find('.timeago').timeago()
      app.loadJQueryUI(() => $list.sortable({handle: '.fte-drag', axis: 'y', items: '> li'}))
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
