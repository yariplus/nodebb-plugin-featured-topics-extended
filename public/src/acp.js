;(() => {

  const STYLES = ['porta', 'scout', 'category', 'compact', 'blocks', 'cards']
  const imageUrl = style => `${config.relative_path}/assets/plugins/nodebb-plugin-featured-topics-extended/images/style-${style}.png`

  // Counts the pages the admin has been to, to notice when they left one while
  // a dialog for it was still loading.
  let page = 0
  $(window).on('action:ajaxify.start', () => { page++ })

  // While a dialog loads, a double click can't open another. This runs out
  // after 10 seconds, in case the reply never comes.
  let opening = 0
  async function openOnce (open) {
    if (opening > Date.now() || $('.bootbox').length) return
    opening = Date.now() + 10000
    try {
      await open()
    } finally {
      opening = 0
    }
  }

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

    const $sorted = panel.find('[name="sorted"]')
    const $sortedList = panel.find('[name="sortedList"]')
    const exists = slug => lists.some(list => list.slug === slug)

    // A list that was deleted stays chosen until another one is picked, so
    // that opening the widget and saving doesn't switch it to a different list.
    let chosen = String($slugs.val() || '').split(',').map(slug => slug.trim()).filter(Boolean)
    if (!chosen.length && lists.length) chosen = [lists[0].slug]
    // Selections saved before the list was stored came from the first one.
    if ($sorted.val() && !$sortedList.val()) $sortedList.val(chosen[0])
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
    // The focus goes back to the button, since what had it is hidden now.
    const closeMenu = $toggle => withBootstrap(bootstrap => {
      bootstrap.Dropdown.getOrCreateInstance($toggle.get(0)).hide()
      $toggle.trigger('focus')
    })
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

      chosen = chosen.filter(exists)
      if (!multiple) {
        chosen = [slug]
        closeMenu($toggle)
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

    panel.find('.fte-list-preview').on('click.fte', () => openOnce(() => preview(effectiveStyles(), multiple)))

    const $pick = panel.find('.fte-pick')
    const pick = value => {
      $pick.find('[name="excerpt"]').val(value)
      closeMenu($pick.find('.dropdown-toggle'))
      update()
    }
    $pick.on('click.fte', '[data-value]', function (e) {
      e.preventDefault()
      pick(this.dataset.value)
    })
    $pick.on('keydown.fte', '.fte-pick-custom input', function (e) {
      if (e.key !== 'Enter') return
      e.preventDefault()
      $pick.find('.fte-pick-custom button').trigger('click')
    })
    $pick.on('click.fte', '.fte-pick-custom button', function () {
      const value = parseInt($pick.find('.fte-pick-custom input').val(), 10)
      if (!(value > 0)) return $pick.find('.fte-pick-custom input').get(0).reportValidity()
      pick(value)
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
      chosen = lists.map(list => list.slug).filter(slug => chosen.includes(slug)).concat(chosen.filter(slug => !exists(slug)))
      // Topics picked from a list the widget no longer shows are no use.
      if (!chosen.includes($sortedList.val())) {
        $sorted.val('')
        $sortedList.val('')
      }
      $slugs.val(chosen.join(','))
      $multiple.val(multiple ? 'on' : '')

      $menu.find('[data-slug]').each((i, item) => {
        $(item).find('.fa-check').toggleClass('invisible', !chosen.includes(item.dataset.slug))
      })
      const names = chosen.map(slug => exists(slug) ? title(lists.find(list => list.slug === slug)) : `${group.attr('data-missing')} (${slug})`)
      group.find('.fte-list-label').text(names.join(', ') || '-')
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
      const custom = panel.find('[name="sort"]').val() === 'custom'
      panel.find('.sort-custom').toggleClass('hidden', !custom)
      // The selection decides how many topics show.
      panel.find('.fte-widget-max').toggleClass('hidden', custom && !multiple)
    }

    panel.on('change.fte', '[name="style"], [name="sort"]', update)
    update()
  }

  // Shows an example of each style the widget uses, as columns if it has them.
  async function preview (styles, multiple) {
    const here = page
    const [translator, dialogs] = await Promise.all([app.require('translator'), app.require('fte-dialogs')])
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

    const title = await translator.translate('[[fte:acp.widget.preview]]')
    if (page !== here) return

    // The previews are small screenshots, about 520px wide at most, so the
    // dialog fits them instead of leaving them in a corner of a large one.
    const dialog = bootbox.dialog({
      title,
      message: $body,
      onEscape: true,
      backdrop: true,
    })
    dialog.find('.modal-dialog').css('max-width', '600px')
    dialogs.closeOnLeave(dialog)
  }

  // List names come from the server HTML-escaped, and so do topic titles on
  // older NodeBB. Only entities are decoded, since a title can have text in it
  // that looks like a tag. The result goes into the page with .text().
  const decode = html => utils.decodeHTMLEntities(String(html))

  // Opens the Custom Selection dialog for a widget. It lists every topic in
  // the list the current selection is from, or else the widget's first list.
  // Ticked topics are shown, in the order they're listed here, and the result
  // is saved to the widget's hidden sorted field.
  // Topics picked before are ticked and come first, in their saved order.
  async function resort (panel) {
    const here = page
    const [translator, alerts, dialogs] = await Promise.all([app.require('translator'), app.require('alerts'), app.require('fte-dialogs')])
    const tx = key => translator.translate(`[[${key}]]`)

    const $sorted = panel.find('[name="sorted"]')
    const $sortedList = panel.find('[name="sortedList"]')
    const slug = $sortedList.val() || String(panel.find('[name="slugs"]').val() || 'news').split(',')[0]
    const list = (ajaxify.data.lists || []).find(list => list.slug === slug)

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

    const [help, empty, up, down, drag, title, expired, deleted, scheduled, deletedTopic, none] = await Promise.all([
      tx('fte:acp.widget.topic-order-help'), tx('fte:no-topics'), tx('fte:move-up'),
      tx('fte:move-down'), tx('fte:drag-to-reorder'), tx('fte:acp.widget.topic-order'),
      tx('fte:expired'), tx('fte:deleted'), tx('topic:scheduled'), tx('fte:deleted-topic'), tx('fte:acp.widget.topic-order-none'),
    ])

    const $list = $('<ul class="list-group fte-sort-featured">')
    for (const topic of ordered) {
      const id = `fte-sort-${String(topic.tid).replace(/[^\w-]/g, '')}-${Math.random().toString(36).slice(2, 8)}`
      $list.append($('<li class="list-group-item d-flex align-items-center gap-2 px-2">').attr('data-tid', topic.tid).append(
        $('<span class="fte-drag text-secondary px-1" style="cursor: grab;" aria-hidden="true">').attr('title', drag).append('<i class="fa fa-fw fa-grip-vertical"></i>'),
        $('<input type="checkbox" class="form-check-input flex-shrink-0 m-0">').attr('id', id).prop('checked', ticked(topic)),
        $('<label class="flex-grow-1 text-break">').attr('for', id).append(
          $('<span class="fw-semibold">').text(topic.stub ? deletedTopic : decode(topic.title)),
          ' ',
          // The widget leaves these out for now, even when they're ticked.
          topic.deleted ? $('<span class="badge text-bg-danger me-1">').text(deleted) : '',
          topic.scheduled ? $('<span class="badge text-bg-info me-1">').text(scheduled) : '',
          topic.expired ? $('<span class="badge text-bg-secondary me-1">').text(expired) : '',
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

    // The widgets page may be gone by the time the topics have loaded.
    if (page !== here) return

    const dialog = bootbox.confirm({
      title: $('<span>').text(list ? `${title}: ${decode(list.userTitle)}` : title),
      message: $body,
      callback: confirm => {
        if (!confirm) return
        const tids = $list.find('> li').filter((i, li) => $(li).find('input[type="checkbox"]').prop('checked'))
          .map((i, li) => li.getAttribute('data-tid')).get()
        // Nothing ticked would be an empty widget. Keep the dialog open.
        if (topics.length && !tids.length) {
          alerts.error(none)
          return false
        }
        $sorted.val(tids.join(','))
        $sortedList.val(tids.length ? slug : '')
      },
    })

    dialogs.closeOnLeave(dialog)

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

      // A widget copied with Clone from can show up already open. It has to be
      // set up before any click or keypress reaches its controls, otherwise the
      // copied handlers would still change the original widget.
      const setUpCopy = function () {
        const panel = $(this)
        if (!this.fteReady && panel.find('.fte-list-group').children().length) init(panel)
      }
      $('.widget-area').on('mousedown focusin', '> .widget-panel', setUpCopy)

      // Core also opens a widget when a container is dropped on it.
      $('.widget-area').on('drop', '> .widget-panel', function () { init($(this)) })

      $('.widget-area').on('click', '.fte-topics-sort', function () {
        openOnce(() => resort($(this).closest('.widget-panel')))
      })

      // Core's "Clone from" copies widgets with cloneNode, which forgets what's
      // chosen in dropdowns unless the option has the selected attribute. This
      // listener captures the click, so it runs before core's.
      $('[component="clone/button"]').each((i, button) => button.addEventListener('click', () => {
        $('.widget-area [data-widget="featuredTopicsEx"] select').each((i, select) => {
          Array.from(select.options).forEach(option => option.toggleAttribute('selected', option.selected))
        })
        // Once core has added the copies.
        setTimeout(() => $('.widget-area > .widget-panel').each(setUpCopy))
      }, true))
    }
  })
})()
