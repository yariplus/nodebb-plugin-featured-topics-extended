define('forum/fte-featured', ['alerts', 'bootbox', 'translator', 'api', 'categoryFilter', 'bootstrap'], function (alerts, bootbox, translator, api, categoryFilter, bootstrap) {
	let fte = {}

  // The list currently shown in the editor. Replies can come back out of
  // order, so replies for a list that's no longer selected are ignored, and
  // the auto-feature dropdowns save to the list they're showing.
  let shownSlug
  let loads = 0

  // Only update the editor if the reply's list is still shown and no other
  // list is loading.
  const isShown = slug => slug === shownSlug && $('.fte-editor-list-select').val() === shownSlug

  // Set while a dialog is being prepared, so a double click can't open two.
  let openingDialog = false
  const openDialog = async (open) => {
    if (openingDialog || $('.bootbox').length) return
    openingDialog = true
    try {
      await open()
    } finally {
      openingDialog = false
    }
  }

  // Blog is always public. Global lists use the access setting instead.
  const showPrivate = (slug, isPrivate) => {
    $('#fte-editor-list-private-group').toggleClass('d-none', slug === 'blog')
    $('#fte-editor-list-private').prop('checked', !!isPrivate)
  }

  const showDescription = (description) => {
    $('#fte-editor-list-description').val(description || '')
  }

  // Remember the saved value so we can put it back if a change fails to save.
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

  // Shows the auto-feature categories using core's category filter dropdown.
  // The selection is saved when the dropdown closes.
  const showAutoFeature = async (theirid, slug, cids) => {
    const $container = $('#fte-editor-list-autofeature')
    if (!$container.length) return

    const html = await app.parseAndTranslate('partials/category/filter-dropdown-left', {hideAll: true})
    // A different list was selected while the template was loading.
    if (slug !== shownSlug) return
    $container.empty().append(html)

    const $dropdown = $container.find('[component="category/dropdown"]')
    $dropdown.find('.dropdown-toggle')
      .removeClass('btn-ghost btn-sm')
      .addClass('btn-outline-secondary w-100 justify-content-between text-start')
    labelAutoFeature($dropdown, cids)

    // The list's saved value, to put back if a change fails to save.
    let saved = cids

    categoryFilter.init($dropdown, {
      selectedCids: cids.map(String),
      hideAll: true,
      // World (cid -1) holds fediverse topics, not new local ones.
      hideUncategorized: true,
      // Remote categories can't be saved (only local cids are stored), so
      // don't offer them.
      localOnly: true,
      updateButton: false,
      onHidden: ({changed, selectedCids}) => {
        if (!changed) return

        const autoFeature = selectedCids.join(',')

        socket.emit('plugins.FeaturedTopicsExtended.setAutoFeature', {theirid, slug, autoFeature}, err => {
          if (err) {
            // Core's dropdown treats the current selection as its starting
            // point, so rebuild it with the saved categories checked.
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

  // Shows the selected categories' names on the dropdown button.
  const labelAutoFeature = async ($dropdown, cids) => {
    const categories = await Promise.all(cids.map(cid => api.get(`/categories/${cid}`).catch(() => null)))
    const names = categories.filter(Boolean).map(c => c.name)
    // Category names can be escaped and can contain translation keys, so
    // translate them, decode the entities, and show them as plain text. Don't
    // parse them as HTML: remote category names are stored raw, and even a
    // detached element will load an <img> and run its onerror.
    const label = names.length ? await translator.translate(names.join(', ')) : await translator.translate('[[fte:autofeature-none]]')

    $dropdown.find('.dropdown-toggle').empty().append(
      $('<span class="text-truncate">').text(utils.decodeHTMLEntities(label)),
      $('<span class="caret">')
    )
  }

  // The auto-feature tags use core's tag filter dropdown. You check the
  // forum's tags or search for more, and the selection is saved when it
  // closes. We fill the dropdown ourselves instead of using core's tagFilter,
  // so the list's own tags always show up (and can be unchecked) even if no
  // topic uses them, and there's no "All tags" option.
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

    // With no search query, core returns the forum's most used tags.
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
        if (err) {
          // Show the tags that are still saved again.
          if (isShown(slug)) showTags(theirid, slug, saved)
          return alerts.error(err.message)
        }

        // The server cleans tags the same way NodeBB does, so use what it sent back.
        saved = cleaned.slice()
        selected = cleaned.slice()
        labelTags($dropdown, saved)
        alerts.success('[[fte:autofeature-tags-saved]]')
      })
    })
  }

  // Shows the selected tags on the dropdown button.
  const labelTags = async ($dropdown, tags) => {
    const label = tags.length ? tags.join(', ') : await translator.translate('[[fte:autofeature-tags-none]]')

    $dropdown.find('.dropdown-toggle').empty().append(
      $('<span class="text-truncate">').text(label),
      $('<span class="caret">')
    )
  }

  // The days dropdown shows the list's setting and saves as soon as you pick.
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

        // Reload the topics so expired ones get marked.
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

  // The editor shows the whole list in order, without pagination. Does
  // nothing if a different list was picked in the meantime, or if the topics
  // were asked for again and this reply is the older one.
  let topicLoads = 0
  const showTopics = (theirid, slug) => {
    const loading = ++topicLoads

    socket.emit('plugins.FeaturedTopicsExtended.getFeaturedTopics', {theirid, slug}, (err, data) => {
      if (!isShown(slug) || loading !== topicLoads) return
      if (err) return alerts.error(err.message)

      app.parseAndTranslate('partials/fte-topic-list', {topics: data.topics, isSelf: ajaxify.data.isSelf}, html => {
        if (!isShown(slug) || loading !== topicLoads) return
        $('.fte-topic-list').html(html)
      })
    })
  }

  // Moves a topic and then reloads the list. The target is relative
  // ({after} or {before} a tid), so it still works if the list on screen
  // is out of date. Each move waits for the one before it, since every move
  // counts on the order that one left, and the list reloads after the last.
  // If a reply never comes (the connection dropped), carry on after a while.
  let moving = Promise.resolve()
  let moves = 0
  const moveTopic = (theirid, tid, where) => {
    const slug = shownSlug

    moves++
    moving = moving.then(() => new Promise(resolve => {
      const timer = setTimeout(resolve, 10000)
      socket.emit('plugins.FeaturedTopicsExtended.moveTopic', {theirid, slug, tid, ...where}, err => {
        clearTimeout(timer)
        if (err) alerts.error(err.message)
        resolve()
      })
    })).then(() => {
      if (!--moves) showTopics(theirid, slug)
    })
  }

  // The move buttons and drag-and-drop only work in a Manual list.
  const showSort = sort => {
    const manual = sort === 'manual'

    // Remember the saved value so we can put it back if a change fails to save.
    $('#fte-editor-list-sort').val(sort).data('saved', sort)
    $('#fte-editor-topics').toggleClass('fte-manual', manual)
    // jQuery UI loads later, and setupReorder checks the class once it does.
    if ($.fn.sortable && $('.fte-topic-list').sortable('instance')) $('.fte-topic-list').sortable(manual ? 'enable' : 'disable')
  }

  const setupSort = theirid => {
    $('#fte-editor-list-sort').on('change', function () {
      const slug = shownSlug

      socket.emit('plugins.FeaturedTopicsExtended.setListSort', {theirid, slug, sort: $(this).val()}, (err, saved) => {
        if (err) {
          if (isShown(slug)) $(this).val($(this).data('saved'))
          return alerts.error(err.message)
        }

        if (isShown(slug)) showSort(saved)
        showTopics(theirid, slug)
      })
    })
  }

  // The list's display settings: style, pagination, post length, voting
  // buttons, carousel and custom template.
  const showDisplay = display => {
    if (!display) return
    const $display = $('#fte-editor-display')

    $display.find('[data-field]').each(function () {
      const value = display[$(this).attr('data-field')]
      if ($(this).is(':checkbox')) $(this).prop('checked', !!value)
      else $(this).val(value)
    })
    // Lists already set to Custom keep it, even if it can't be selected anymore.
    if (!$('#fte-display-style').val()) $('#fte-display-style').val('porta')
    showPicks()
    showDisplayFields(display)
  }

  // The custom template field is only filled in when a list loads. Saving some
  // other display setting shouldn't wipe out a template that's been typed but
  // not saved yet.
  const showTemplate = display => {
    $('#fte-display-template').val((display && display.customTemplate) || '')
  }

  const showDisplayFields = ({style, paginator}) => {
    $('#fte-editor-display .fte-display-carousel').toggleClass('d-none', style !== 'scout')
    $('#fte-editor-display .fte-display-custom').toggleClass('d-none', style !== 'custom')
    $('#fte-editor-display .fte-display-per-page').toggleClass('d-none', paginator === 'none')
  }

  // The number dropdowns (topics per page, max post characters) show their
  // value on the button, either the preset's label or the number.
  const showPicks = () => {
    $('#fte-editor-display .fte-pick').each(function () {
      const value = String(parseInt($(this).find('[data-field]').val(), 10) || 0)
      const $item = $(this).find(`[data-value="${value}"]`)

      $(this).find('[data-value]').removeClass('active')
      $item.addClass('active')
      $(this).find('.fte-pick-label').text($item.length ? $item.text() : value)
    })
  }

  // Picking an option sets the hidden field, and changing that saves it.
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
    let saves = 0

    setupPicks()

    $display.on('change', '[data-field]', function () {
      const slug = shownSlug
      const field = $(this).attr('data-field')
      const value = $(this).is(':checkbox') ? $(this).is(':checked') : $(this).val()
      // Only show the reply to the latest change. An older one doesn't have
      // that change yet, and would undo it on the page.
      const saving = ++saves

      socket.emit('plugins.FeaturedTopicsExtended.setListDisplay', {theirid, slug, display: {[field]: value}}, (err, saved) => {
        if (err) {
          alerts.error(err.message)
          // Reset the controls to the saved values.
          return socket.emit('plugins.FeaturedTopicsExtended.getFeaturedTopics', {theirid, slug}, (err, data) => {
            if (!err && isShown(slug) && saving === saves) showDisplay(data.list.display)
          })
        }

        if (isShown(slug) && saving === saves) showDisplay(saved)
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
      // Move relative to the topic above or below instead of by an offset.
      // The list can contain topics the editor doesn't show (unreadable or
      // purged), and moving past one of those would look like nothing
      // happened.
      const $row = $(this).closest('tr')
      const up = $(this).hasClass('fte-move-up')
      const $other = up ? $row.prev('tr') : $row.next('tr')
      const other = $other.data('tid')
      if (other === undefined) return

      // Move the row right away, so the next click moves it on from there.
      if (up) $other.before($row)
      else $other.after($row)
      $(this).trigger('focus')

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
    // Bootbox doesn't translate, so translate the text ourselves first.
    $('#fte-editor-list-add').click(() => openDialog(async () => {
      // Longest name the server accepts (LIST_NAME_MAX in lib/featured.js).
      bootbox.prompt({title: await translator.translate('[[fte:create-list]]'), maxlength: 100, callback: list => {
        // Cancel returns null. The server validates the name and reports any problem.
        if (list === null) return

        list = list.trim()

        socket.emit('plugins.FeaturedTopicsExtended.createList', {theirid, list}, (err, created) => {
          if (err) return alerts.error(err.message)

          const {name, slug} = created
          const $select = $('.fte-editor-list-select')

          alerts.success(translator.compile('fte:list-created', name))

          // Don't add the option twice if the list is already there.
          if (!$select.find('option').filter((i, option) => option.value === slug).length) {
            $select.append($('<option>').val(slug).text(name))
          }

          $select.val(slug).change()
        })
      }})
    }))

    $('#fte-editor-list-delete').click(() => openDialog(async () => {
      const slug = $('.fte-editor-list-select').val()
      // compile escapes the name, so it can't inject HTML or break the translation.
      const list = $('.fte-editor-list-select option:selected').text()

      // The global News list and each user's Blog can't be deleted.
      const isDefault = (parseInt(theirid, 10) || 0) ? slug === 'blog' : slug === 'news'
      if (isDefault) return alerts.error(translator.compile('fte:list-cannot-delete', list))

      bootbox.confirm(await translator.translate(translator.compile('fte:list-delete-confirm', list)), confirm => {
        if (!confirm) return

        socket.emit('plugins.FeaturedTopicsExtended.deleteList', {theirid, slug}, err => {
          if (err) return alerts.error(err.message)

          alerts.success(translator.compile('fte:list-deleted', list))

          // Another list may have been selected while this one was being deleted.
          const $select = $('.fte-editor-list-select')
          const wasSelected = $select.val() === slug
          $select.find('option').filter((i, option) => option.value === slug).remove()
          if (wasSelected) $select.val($select.find('option').first().val()).change()
        })
      })
    }))

    $('.fte-editor-list-select').change(function () {
      const slug = $(this).val()
      // Only show the reply for the most recent selection.
      const loading = ++loads

      socket.emit('plugins.FeaturedTopicsExtended.getFeaturedTopics', {theirid, slug}, (err, data) => {
        if (loading !== loads) return
        if (err) {
          // The editor is still showing the previous list, so switch the select back to it.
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
      const description = $(this).val()

      socket.emit('plugins.FeaturedTopicsExtended.setListDescription', {theirid, slug, description}, (err, saved) => {
        if (err) return alerts.error(err.message)

        // Leave it alone if more was typed in the meantime.
        if (isShown(slug) && $(this).val() === description) $(this).val(saved)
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
    // Trying to set one up without it threw an error, which stopped NodeBB
    // from finishing the page (breaking infinite scroll and the voting
    // buttons in the Category style).
    if (!$('#fte-editor').length || !ajaxify.data.lists || !ajaxify.data.lists.length) return

    fte.setupEditor(ajaxify.data.theirid)
	}

	return fte
})
