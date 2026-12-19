define('forum/fte-featured', ['alerts', 'bootbox', 'translator', 'api', 'categoryFilter', 'autocomplete', 'bootstrap'], function (alerts, bootbox, translator, api, categoryFilter, autocomplete, bootstrap) {
	let fte = {}

  // Blog and the global lists are always public.
  const showPrivate = (slug, isPrivate) => {
    $('#fte-editor-list-private-group').toggleClass('d-none', slug === 'blog')
    $('#fte-editor-list-private').prop('checked', !!isPrivate)
  }

  // Shows the auto-feature categories in core's category filter dropdown. The
  // choice is saved when the dropdown closes.
  const showAutoFeature = async (theirid, cids) => {
    const $container = $('#fte-editor-list-autofeature')
    if (!$container.length) return

    const html = await app.parseAndTranslate('partials/category/filter-dropdown-left', {hideAll: true})
    $container.empty().append(html)

    const $dropdown = $container.find('[component="category/dropdown"]')
    $dropdown.find('.dropdown-toggle')
      .removeClass('btn-ghost btn-sm')
      .addClass('btn-outline-secondary w-100 justify-content-between text-start')
    labelAutoFeature($dropdown, cids)

    categoryFilter.init($dropdown, {
      selectedCids: cids.map(String),
      hideAll: true,
      // World (cid -1) holds fediverse topics, not new local ones.
      hideUncategorized: true,
      updateButton: false,
      onHidden: ({changed, selectedCids}) => {
        if (!changed) return

        const slug = $('.fte-editor-list-select').val()
        const autoFeature = selectedCids.join(',')

        socket.emit('plugins.FeaturedTopicsExtended.setAutoFeature', {theirid, slug, autoFeature}, err => {
          if (err) return alerts.error(err.message)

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
    // Category names are stored escaped and may hold translation keys, so
    // they're translated, then decoded and shown as plain text.
    const label = names.length ? await translator.translate(names.join(', ')) : await translator.translate('[[fte:autofeature-none]]')

    $dropdown.find('.dropdown-toggle').empty().append(
      $('<span class="text-truncate">').text($('<div>').html(label).text()),
      $('<span class="caret">')
    )
  }

  // The auto-feature tags use core's tag input. showTags fills it without
  // saving; a change the user makes is saved at once.
  let showingTags = false
  const showTags = tags => {
    const $tags = $('#fte-editor-list-autofeature-tags')
    showingTags = true
    $tags.tagsinput('removeAll')
    tags.forEach(tag => $tags.tagsinput('add', tag))
    showingTags = false
  }

  const setupTags = theirid => {
    const $tags = $('#fte-editor-list-autofeature-tags')
    if (!$tags.length) return

    $tags.tagsinput({tagClass: 'badge rounded-1 fw-normal', confirmKeys: [13, 44], trimValue: true})
    const $wrapper = $tags.siblings('.bootstrap-tagsinput').addClass('tag-list border-0 p-0 m-0')
    const $input = $wrapper.find('input')

    // Picking a suggestion adds it, as pressing Enter does.
    autocomplete.tag($input, () => {
      const e = $.Event('keypress')
      e.which = 13
      setTimeout(() => $input.trigger(e), 100)
    })

    $tags.on('itemAdded itemRemoved', () => {
      if (showingTags) return

      const slug = $('.fte-editor-list-select').val()

      socket.emit('plugins.FeaturedTopicsExtended.setAutoFeatureTags', {theirid, slug, tags: $tags.val()}, (err, saved) => {
        if (err) return alerts.error(err.message)

        // The server cleans tags as NodeBB does, so show what it kept.
        showTags(saved)
        alerts.success('[[fte:autofeature-tags-saved]]')
      })
    })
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
      const slug = $('.fte-editor-list-select').val()

      bootstrap.Dropdown.getOrCreateInstance($group.find('.dropdown-toggle').get(0)).hide()

      socket.emit('plugins.FeaturedTopicsExtended.setExpireDays', {theirid, slug, days}, (err, saved) => {
        if (err) return alerts.error(err.message)

        showExpire(saved)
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

  // The editor shows the whole list, in its order, with no pages.
  const showTopics = (theirid, slug) => {
    socket.emit('plugins.FeaturedTopicsExtended.getFeaturedTopics', {theirid, slug}, (err, data) => {
      if (err) return alerts.error(err.message)

      app.parseAndTranslate('partials/fte-topic-list', {topics: data.topics, isSelf: ajaxify.data.isSelf}, html => {
        $('.fte-topic-list').html(html)
      })
    })
  }

  // Moves a topic, then shows the list again. Where to is relative
  // ({offset}, or {after} or {before} a tid), so it's right even if the list
  // shown is out of date.
  const moveTopic = (theirid, tid, where) => {
    const slug = $('.fte-editor-list-select').val()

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
      const slug = $('.fte-editor-list-select').val()

      socket.emit('plugins.FeaturedTopicsExtended.setListSort', {theirid, slug, sort: $(this).val()}, (err, saved) => {
        if (err) return alerts.error(err.message)

        showSort(saved)
        showTopics(theirid, slug)
      })
    })
  }

  const setupReorder = theirid => {
    $('#fte-editor').on('click', '.fte-move-up, .fte-move-down', function () {
      const offset = $(this).hasClass('fte-move-up') ? -1 : 1

      moveTopic(theirid, $(this).closest('tr').data('tid'), {offset})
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
        if (!list) return

        socket.emit('plugins.FeaturedTopicsExtended.createList', {theirid, list}, (err, created) => {
          if (err) return alerts.error(err.message)

          const {name, slug} = created

          alerts.success(translator.compile('fte:list-created', name))

          $('.fte-editor-list-select')
            .append($('<option>').val(slug).text(name))
            .val(slug)
            .change()
        })
      })
    })

    $('#fte-editor-list-delete').click(async () => {
      const slug = $('.fte-editor-list-select').val()
      // compile escapes the name, so it can't add HTML or break the translation.
      const list = $('.fte-editor-list-select option:selected').text()

      if (slug === 'news' || slug === 'blog') return alerts.error(translator.compile('fte:list-cannot-delete', list))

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

      socket.emit('plugins.FeaturedTopicsExtended.getFeaturedTopics', {theirid, slug}, (err, data) => {
        if (err) return alerts.error(err.message)

        app.parseAndTranslate('partials/fte-topic-list', {topics: data.topics, isSelf: ajaxify.data.isSelf}, html => {
          $('.fte-topic-list').html(html)
        })

        showSort(data.list.sort)
        showAutoFeature(theirid, data.list.autoFeature)
        showTags(data.list.autoFeatureTags)
        showExpire(data.list.expireDays)
        showPrivate(slug, data.list.isPrivate)
      })
    })

    $('#fte-editor-list-private').change(function () {
      const isPrivate = $(this).is(':checked')
      const slug = $('.fte-editor-list-select').val()

      socket.emit('plugins.FeaturedTopicsExtended.setListPrivate', {theirid, slug, isPrivate}, (err, saved) => {
        if (err) {
          $(this).prop('checked', !isPrivate)
          return alerts.error(err.message)
        }

        alerts.success(saved ? '[[fte:list-made-private]]' : '[[fte:list-made-public]]')
      })
    })

    setupTags(theirid)
    setupExpire(theirid)

    if (ajaxify.data.isSelf) {
      showSort(ajaxify.data.lists[0].sort)
      setupSort(theirid)
      setupReorder(theirid)
    }

    $('#fte-editor').on('click', '.fa-close', function () {
      const slug = $('.fte-editor-list-select').val()
      const tid = $(this).data('tid')
      const row = $(this).closest('tr')

      socket.emit('plugins.FeaturedTopicsExtended.unfeatureTopic', {theirid, slug, tid}, (err, data) => {
        if (err) return alerts.error(err.message)

        alerts.success('[[fte:topic-unfeatured]]')
        showTopics(theirid, slug)
      })
    })

    $('.fte-editor-list-select').val($('.fte-editor-list-select [selected]').val())
    showAutoFeature(theirid, ajaxify.data.lists[0].autoFeature)
    if ($('#fte-editor-list-autofeature-tags').length) showTags(ajaxify.data.lists[0].autoFeatureTags)
    showExpire(ajaxify.data.lists[0].expireDays)
    showPrivate(ajaxify.data.lists[0].slug, ajaxify.data.lists[0].isPrivate)
  }

	fte.init = function () {
    console.debug.apply(console, ['featured.js loaded!'])

    console.debug.apply(console, ['Loaded featured list:', ajaxify.data.theirid ? ajaxify.data.theirid : "Admin Lists"])

    fte.setupEditor(ajaxify.data.theirid)
	}

	return fte
})
