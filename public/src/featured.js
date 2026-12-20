define('forum/fte-featured', ['alerts', 'bootbox', 'translator', 'api', 'categoryFilter', 'bootstrap'], function (alerts, bootbox, translator, api, categoryFilter, bootstrap) {
	let fte = {}

  // The list whose settings and topics the editor shows. Replies can arrive
  // out of order, so a reply for a list that's no longer picked is dropped,
  // and the auto-feature dropdowns save to the list they show.
  let shownSlug
  let loads = 0

  // A reply updates the editor only if its list is still shown and no other
  // list is loading.
  const isShown = slug => slug === shownSlug && $('.fte-editor-list-select').val() === shownSlug

  // Blog is always public. Global lists have who can see them instead.
  const showPrivate = (slug, isPrivate) => {
    $('#fte-editor-list-private-group').toggleClass('d-none', slug === 'blog')
    $('#fte-editor-list-private').prop('checked', !!isPrivate)
  }

  const showDescription = (description) => {
    $('#fte-editor-list-description').val(description || '')
  }

  // The saved value is kept, to show again if a change isn't saved.
  const showAccess = (access) => {
    $('#fte-editor-list-access').val(access || 'all').data('saved', access || 'all')
  }

  // The eye button opens the list's own page.
  const showView = (slug) => {
    const {userslug, theirid} = ajaxify.data
    let route
    if (theirid && userslug) route = slug === 'blog' ? `/user/${userslug}/blog` : `/user/${userslug}/featured/${slug}`
    else route = slug === 'news' ? '/news' : `/featured/${slug}`
    $('#fte-editor-list-view').attr('href', `${config.relative_path}${route}`)
  }

  // Shows the auto-feature categories in core's category filter dropdown. The
  // choice is saved when the dropdown closes.
  const showAutoFeature = async (theirid, slug, cids) => {
    const $container = $('#fte-editor-list-autofeature')
    if (!$container.length) return

    const html = await app.parseAndTranslate('partials/category/filter-dropdown-left', {hideAll: true})
    // Another list was shown while the template loaded.
    if (slug !== shownSlug) return
    $container.empty().append(html)

    const $dropdown = $container.find('[component="category/dropdown"]')
    $dropdown.find('.dropdown-toggle')
      .removeClass('btn-ghost btn-sm')
      .addClass('btn-outline-secondary w-100 justify-content-between text-start')
    labelAutoFeature($dropdown, cids)

    // What the list has saved, to show again if a change isn't saved.
    let saved = cids

    categoryFilter.init($dropdown, {
      selectedCids: cids.map(String),
      hideAll: true,
      // World (cid -1) holds fediverse topics, not new local ones.
      hideUncategorized: true,
      // Remote categories can't be saved (only local cids are kept), so
      // they aren't offered.
      localOnly: true,
      updateButton: false,
      onHidden: ({changed, selectedCids}) => {
        if (!changed) return

        const autoFeature = selectedCids.join(',')

        socket.emit('plugins.FeaturedTopicsExtended.setAutoFeature', {theirid, slug, autoFeature}, err => {
          if (err) {
            // Core's dropdown already counts the choice as its starting
            // point, so it's built again with the saved categories ticked.
            if (isShown(slug)) showAutoFeature(theirid, slug, saved)
            return alerts.error(err.message)
          }

          saved = selectedCids
          labelAutoFeature($dropdown, selectedCids)
          alerts.success('[[fte:autofeature-categories-saved]]')
        })
      },
    })
  }

  // Names the chosen categories on the dropdown's button.
  const labelAutoFeature = async ($dropdown, cids) => {
    const categories = await Promise.all(cids.map(cid => api.get(`/categories/${cid}`).catch(() => null)))
    const names = categories.filter(Boolean).map(c => c.name)
    // Category names may be escaped and may hold translation keys, so
    // they're translated, then their entities decoded and shown as plain
    // text. Not parsed as HTML: a remote category's name is stored raw, and
    // even a detached element loads an <img> and runs its onerror.
    const label = names.length ? await translator.translate(names.join(', ')) : await translator.translate('[[fte:autofeature-none]]')

    $dropdown.find('.dropdown-toggle').empty().append(
      $('<span class="text-truncate">').text(utils.decodeHTMLEntities(label)),
      $('<span class="caret">')
    )
  }

  // The auto-feature tags use core's tag filter dropdown: tick the forum's
  // tags, search for more, and the choice is saved when it closes. The list
  // is filled here rather than by core's tagFilter, so the list's own tags
  // always show (and can be unticked) even if no topic uses them, and there's
  // no "All tags" item.
  const showTags = async (theirid, slug, tags) => {
    const $container = $('#fte-editor-list-autofeature-tags')
    if (!$container.length) return

    let saved = tags.slice()
    let selected = tags.slice()

    const html = await app.parseAndTranslate('partials/tags/filter-dropdown-left', {tagItems: []})
    if (slug !== shownSlug) return
    $container.empty().append(html)

    const $dropdown = $container.find('[component="tag/filter"]')
    const $search = $dropdown.find('[component="tag/filter/search"]').removeClass('hidden')
    const $input = $search.find('input')
    $dropdown.find('.dropdown-toggle')
      .removeClass('btn-ghost btn-sm')
      .addClass('btn-outline-secondary w-100 justify-content-between text-start')
    labelTags($dropdown, saved)

    const render = async found => {
      const query = $input.val().trim().toLowerCase()
      const values = [...selected.filter(tag => !query || tag.toLowerCase().includes(query)), ...found.map(tag => tag.value)]
      const tagItems = [...new Set(values)].map(value => ({value, selected: selected.includes(value)}))

      const html = await app.parseAndTranslate('partials/tags/filter-dropdown-left', {tagItems})
      $dropdown.find('[component="tag/filter/list"]').html(html.find('[component="tag/filter/list"]').html())
      $dropdown.find('[component="tag/filter/list"] [data-tag=""]').remove()

      const bsDropdown = bootstrap.Dropdown.getInstance($dropdown.find('.dropdown-toggle').get(0))
      if (bsDropdown) bsDropdown.update()
    }

    // Without a query, core sends the forum's most used tags.
    const load = () => {
      socket.emit('topics.tagFilterSearch', {query: $input.val().trim()}, (err, found) => render(err ? [] : found || []))
    }

    $dropdown.on('show.bs.dropdown', () => {
      $input.val('')
      load()
    })
    $dropdown.on('shown.bs.dropdown', () => $input.trigger('focus'))
    $input.on('input', utils.debounce(load, 300))
    $search.on('click', e => e.stopPropagation())

    $dropdown.on('click', '[component="tag/filter/list"] [data-tag]', function (e) {
      e.preventDefault()
      e.stopPropagation()

      const tag = this.getAttribute('data-tag')
      selected = selected.includes(tag) ? selected.filter(value => value !== tag) : [...selected, tag]
      $(this).find('[component="tag/select/icon"]').toggleClass('invisible', !selected.includes(tag))
    })

    $dropdown.on('hidden.bs.dropdown', () => {
      if ([...selected].sort().join() === [...saved].sort().join()) return

      socket.emit('plugins.FeaturedTopicsExtended.setAutoFeatureTags', {theirid, slug, tags: selected.join(',')}, (err, cleaned) => {
        if (err) return alerts.error(err.message)

        // The server cleans tags as NodeBB does, so keep what it kept.
        saved = cleaned.slice()
        selected = cleaned.slice()
        labelTags($dropdown, saved)
        alerts.success('[[fte:autofeature-tags-saved]]')
      })
    })
  }

  // Names the chosen tags on the dropdown's button.
  const labelTags = async ($dropdown, tags) => {
    const label = tags.length ? tags.join(', ') : await translator.translate('[[fte:autofeature-tags-none]]')

    $dropdown.find('.dropdown-toggle').empty().append(
      $('<span class="text-truncate">').text(label),
      $('<span class="caret">')
    )
  }

  // The days dropdown shows the list's setting and saves a pick at once.
  const showExpire = async days => {
    days = parseInt(days, 10) || 0
    const key = !days ? '[[fte:expire-never]]' : days === 1 ? '[[fte:expire-one-day]]' : translator.compile('fte:expire-n-days', days)

    $('#fte-editor-list-expire .fte-expire-label').text(await translator.translate(key))
    $('#fte-editor-list-expire-group [data-days]').each(function () {
      $(this).toggleClass('active', parseInt(this.dataset.days, 10) === days)
    })
  }

  const setupExpire = theirid => {
    const $group = $('#fte-editor-list-expire-group')
    if (!$group.length) return

    const save = days => {
      const slug = shownSlug

      bootstrap.Dropdown.getOrCreateInstance($group.find('.dropdown-toggle').get(0)).hide()

      socket.emit('plugins.FeaturedTopicsExtended.setExpireDays', {theirid, slug, days}, (err, saved) => {
        if (err) return alerts.error(err.message)

        if (isShown(slug)) showExpire(saved)
        alerts.success(saved ? translator.compile('fte:expire-saved', saved) : '[[fte:expire-none]]')

        // Reload the topics so the expired ones are marked.
        showTopics(theirid, slug)
      })
    }

    $group.on('click', '[data-days]', function (e) {
      e.preventDefault()
      save(this.dataset.days)
    })

    $group.find('.fte-expire-custom').on('submit', function (e) {
      e.preventDefault()
      const days = parseInt($(this).find('input').val(), 10)
      if (days > 0) save(days)
      $(this).find('input').val('')
    })
  }

  // The editor shows the whole list, in its order, with no pages. Nothing is
  // shown if another list was picked meanwhile.
  const showTopics = (theirid, slug) => {
    socket.emit('plugins.FeaturedTopicsExtended.getFeaturedTopics', {theirid, slug}, (err, data) => {
      if (!isShown(slug)) return
      if (err) return alerts.error(err.message)

      app.parseAndTranslate('partials/fte-topic-list', {topics: data.topics, isSelf: ajaxify.data.isSelf}, html => {
        if (!isShown(slug)) return
        $('.fte-topic-list').html(html)
      })
    })
  }

  // Moves a topic, then shows the list again. Where to is relative
  // ({after} or {before} a tid), so it's right even if the list
  // shown is out of date.
  const moveTopic = (theirid, tid, where) => {
    const slug = shownSlug

    socket.emit('plugins.FeaturedTopicsExtended.moveTopic', {theirid, slug, tid, ...where}, err => {
      if (err) alerts.error(err.message)
      showTopics(theirid, slug)
    })
  }

  // The move controls show, and dragging works, only in a Manual list.
  const showSort = sort => {
    const manual = sort === 'manual'

    $('#fte-editor-list-sort').val(sort)
    $('#fte-editor-topics').toggleClass('fte-manual', manual)
    // jQuery UI loads later; setupReorder reads the class when it does.
    if ($.fn.sortable && $('.fte-topic-list').sortable('instance')) $('.fte-topic-list').sortable(manual ? 'enable' : 'disable')
  }

  const setupSort = theirid => {
    $('#fte-editor-list-sort').on('change', function () {
      const slug = shownSlug

      socket.emit('plugins.FeaturedTopicsExtended.setListSort', {theirid, slug, sort: $(this).val()}, (err, saved) => {
        if (err) return alerts.error(err.message)

        if (isShown(slug)) showSort(saved)
        showTopics(theirid, slug)
      })
    })
  }

  // The list's display settings: style, pages, post length, voting buttons,
  // carousel and custom template.
  const showDisplay = display => {
    if (!display) return
    const $display = $('#fte-editor-display')

    $display.find('[data-field]').each(function () {
      const value = display[$(this).attr('data-field')]
      if ($(this).is(':checkbox')) $(this).prop('checked', !!value)
      else $(this).val(value)
    })
    // Lists already using Custom keep it, even where it can't be picked.
    if (!$('#fte-display-style').val()) $('#fte-display-style').val('porta')
    showPicks()
    showDisplayFields(display)
  }

  // The custom template is only filled when a list is loaded. Saving another
  // display setting must not throw away a template that is typed but not saved.
  const showTemplate = display => {
    $('#fte-display-template').val((display && display.customTemplate) || '')
  }

  const showDisplayFields = ({style, paginator}) => {
    $('#fte-editor-display .fte-display-carousel').toggleClass('d-none', style !== 'scout')
    $('#fte-editor-display .fte-display-custom').toggleClass('d-none', style !== 'custom')
    $('#fte-editor-display .fte-display-per-page').toggleClass('d-none', paginator === 'none')
  }

  // The number dropdowns (topics per page, max post characters) name their
  // value on the button: a preset's own text, or the number.
  const showPicks = () => {
    $('#fte-editor-display .fte-pick').each(function () {
      const value = String(parseInt($(this).find('[data-field]').val(), 10) || 0)
      const $item = $(this).find(`[data-value="${value}"]`)

      $(this).find('[data-value]').removeClass('active')
      $item.addClass('active')
      $(this).find('.fte-pick-label').text($item.length ? $item.text() : value)
    })
  }

  // A pick sets the hidden field, whose change saves it.
  const setupPicks = () => {
    const pick = ($pick, value) => {
      bootstrap.Dropdown.getOrCreateInstance($pick.find('.dropdown-toggle').get(0)).hide()
      $pick.find('[data-field]').val(value).trigger('change')
    }

    $('#fte-editor-display').on('click', '.fte-pick [data-value]', function (e) {
      e.preventDefault()
      pick($(this).closest('.fte-pick'), this.dataset.value)
    })

    $('#fte-editor-display').on('submit', '.fte-pick-custom', function (e) {
      e.preventDefault()
      const value = parseInt($(this).find('input').val(), 10)
      if (value > 0) pick($(this).closest('.fte-pick'), value)
      $(this).find('input').val('')
    })
  }

  const setupDisplay = theirid => {
    const $display = $('#fte-editor-display')

    setupPicks()

    $display.on('change', '[data-field]', function () {
      const slug = shownSlug
      const field = $(this).attr('data-field')
      const value = $(this).is(':checkbox') ? $(this).is(':checked') : $(this).val()

      socket.emit('plugins.FeaturedTopicsExtended.setListDisplay', {theirid, slug, display: {[field]: value}}, (err, saved) => {
        if (err) {
          alerts.error(err.message)
          // Put the controls back as saved.
          return socket.emit('plugins.FeaturedTopicsExtended.getFeaturedTopics', {theirid, slug}, (err, data) => {
            if (!err && isShown(slug)) showDisplay(data.list.display)
          })
        }

        if (isShown(slug)) showDisplay(saved)
        alerts.success('[[fte:display-saved]]')
      })
    })

    $('#fte-display-template-save').on('click', () => {
      const slug = shownSlug
      const template = $('#fte-display-template').val()

      socket.emit('plugins.FeaturedTopicsExtended.setCustomTemplate', {theirid, slug, template}, err => {
        if (err) return alerts.error(err.message)
        alerts.success('[[fte:display-custom-template-saved]]')
      })
    })
  }

  const setupReorder = theirid => {
    $('#fte-editor').on('click', '.fte-move-up, .fte-move-down', function () {
      // Relative to the topic shown above or below, not an offset, since the
      // list can hold topics the editor doesn't show (deleted, unreadable or
      // purged), and moving past one of those would change nothing visible.
      const $row = $(this).closest('tr')
      const up = $(this).hasClass('fte-move-up')
      const other = (up ? $row.prev('tr') : $row.next('tr')).data('tid')
      if (other === undefined) return

      moveTopic(theirid, $row.data('tid'), up ? {before: other} : {after: other})
    })

    app.loadJQueryUI(() => {
      $('.fte-topic-list').sortable({
        handle: '.fte-drag',
        axis: 'y',
        items: '> tr',
        disabled: !$('#fte-editor-topics').hasClass('fte-manual'),
        update: (e, ui) => {
          const after = ui.item.prev('tr').data('tid')
          const before = ui.item.next('tr').data('tid')

          moveTopic(theirid, ui.item.data('tid'), after !== undefined ? {after} : {before})
        },
      })
    })
  }

  fte.setupEditor = (theirid) => {
    // Bootbox doesn't translate, so its text is translated first.
    $('#fte-editor-list-add').click(async () => {
      bootbox.prompt(await translator.translate('[[fte:create-list]]'), list => {
        // Cancel gives null. The server checks the name and says what's wrong.
        if (list === null) return

        list = list.trim()

        socket.emit('plugins.FeaturedTopicsExtended.createList', {theirid, list}, (err, created) => {
          if (err) return alerts.error(err.message)

          const {name, slug} = created
          const $select = $('.fte-editor-list-select')

          alerts.success(translator.compile('fte:list-created', name))

          // Only add the option once, even if the list is already shown.
          if (!$select.find('option').filter((i, option) => option.value === slug).length) {
            $select.append($('<option>').val(slug).text(name))
          }

          $select.val(slug).change()
        })
      })
    })

    $('#fte-editor-list-delete').click(async () => {
      const slug = $('.fte-editor-list-select').val()
      // compile escapes the name, so it can't add HTML or break the translation.
      const list = $('.fte-editor-list-select option:selected').text()

      // Only the global News list and a user's Blog are kept.
      const isDefault = (parseInt(theirid, 10) || 0) ? slug === 'blog' : slug === 'news'
      if (isDefault) return alerts.error(translator.compile('fte:list-cannot-delete', list))

      bootbox.confirm(await translator.translate(translator.compile('fte:list-delete-confirm', list)), confirm => {
        if (!confirm) return

        socket.emit('plugins.FeaturedTopicsExtended.deleteList', {theirid, slug}, err => {
          if (err) return alerts.error(err.message)

          alerts.success(translator.compile('fte:list-deleted', list))

          $('.fte-editor-list-select option:selected').remove()
          $(`.fte-editor-list-select`).val($(`.fte-editor-list-select option`).first().val())
          $(`.fte-editor-list-select`).change()
        })
      })
    })

    $('.fte-editor-list-select').change(function () {
      const slug = $(this).val()
      // Only the last pick's reply is shown.
      const loading = ++loads

      socket.emit('plugins.FeaturedTopicsExtended.getFeaturedTopics', {theirid, slug}, (err, data) => {
        if (loading !== loads) return
        if (err) {
          // The editor still shows the last list, so the select names it again.
          $('.fte-editor-list-select').val(shownSlug)
          return alerts.error(err.message)
        }

        shownSlug = slug

        app.parseAndTranslate('partials/fte-topic-list', {topics: data.topics, isSelf: ajaxify.data.isSelf}, html => {
          if (loading !== loads) return
          $('.fte-topic-list').html(html)
        })

        showSort(data.list.sort)
        showDisplay(data.list.display)
        showTemplate(data.list.display)
        showAutoFeature(theirid, slug, data.list.autoFeature)
        showTags(theirid, slug, data.list.autoFeatureTags)
        showExpire(data.list.expireDays)
        showPrivate(slug, data.list.isPrivate)
        showAccess(data.list.access)
        showDescription(data.list.description)
        showView(slug)
      })
    })

    $('#fte-editor-list-description').change(function () {
      const slug = shownSlug

      socket.emit('plugins.FeaturedTopicsExtended.setListDescription', {theirid, slug, description: $(this).val()}, (err, saved) => {
        if (err) return alerts.error(err.message)

        if (isShown(slug)) $(this).val(saved)
        alerts.success('[[fte:list-description-saved]]')
      })
    })

    $('#fte-editor-list-access').change(function () {
      const access = $(this).val()
      const slug = shownSlug

      socket.emit('plugins.FeaturedTopicsExtended.setListAccess', {slug, access}, (err) => {
        if (err) {
          if (isShown(slug)) $(this).val($(this).data('saved'))
          return alerts.error(err.message)
        }

        if (isShown(slug)) $(this).data('saved', access)
        alerts.success('[[fte:list-access-saved]]')
      })
    })

    $('#fte-editor-list-private').change(function () {
      const isPrivate = $(this).is(':checked')
      const slug = shownSlug

      socket.emit('plugins.FeaturedTopicsExtended.setListPrivate', {theirid, slug, isPrivate}, (err, saved) => {
        if (err) {
          if (isShown(slug)) $(this).prop('checked', !isPrivate)
          return alerts.error(err.message)
        }

        alerts.success(saved ? '[[fte:list-made-private]]' : '[[fte:list-made-public]]')
      })
    })

    setupExpire(theirid)

    if (ajaxify.data.isSelf) {
      showSort(ajaxify.data.lists[0].sort)
      setupSort(theirid)
      showDisplay(ajaxify.data.lists[0].display)
      showTemplate(ajaxify.data.lists[0].display)
      setupDisplay(theirid)
      setupReorder(theirid)
    }

    $('#fte-editor').on('click', '.fa-close', function () {
      const slug = shownSlug
      const tid = $(this).data('tid')
      const row = $(this).closest('tr')

      socket.emit('plugins.FeaturedTopicsExtended.unfeatureTopic', {theirid, slug, tid}, (err, data) => {
        if (err) return alerts.error(err.message)

        alerts.success('[[fte:topic-unfeatured]]')
        showTopics(theirid, slug)
      })
    })

    $('.fte-editor-list-select').val($('.fte-editor-list-select [selected]').val())
    shownSlug = ajaxify.data.lists[0].slug
    showAutoFeature(theirid, shownSlug, ajaxify.data.lists[0].autoFeature)
    showTags(theirid, shownSlug, ajaxify.data.lists[0].autoFeatureTags)
    showExpire(ajaxify.data.lists[0].expireDays)
    showPrivate(ajaxify.data.lists[0].slug, ajaxify.data.lists[0].isPrivate)
    showAccess(ajaxify.data.lists[0].access)
    showDescription(ajaxify.data.lists[0].description)
    showView(ajaxify.data.lists[0].slug)
    $('#fte-editor-list-view').each((i, el) => bootstrap.Tooltip.getOrCreateInstance(el))
  }

	fte.init = function () {
    console.debug.apply(console, ['featured.js loaded!'])

    console.debug.apply(console, ['Loaded featured list:', ajaxify.data.theirid ? ajaxify.data.theirid : "Admin Lists"])

    // List pages load this module too, but only the lists page has an editor.
    // Setting one up without it threw, which stopped NodeBB finishing the
    // page: no infinite scroll, no voting buttons in the Category style.
    if (!$('#fte-editor').length || !ajaxify.data.lists || !ajaxify.data.lists.length) return

    fte.setupEditor(ajaxify.data.theirid)
	}

	return fte
})
