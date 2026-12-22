define('forum/fte-featured', ['alerts', 'bootbox', 'translator', 'api', 'categoryFilter', 'bootstrap', 'fte-dialogs'], function (alerts, bootbox, translator, api, categoryFilter, bootstrap, dialogs) {
  // Counts the pages the user has been to, to notice when they left one while
  // a dialog for it was still loading.
  let page = 0
  $(window).on('action:ajaxify.start', () => { page++ })

  // Sets up the list editor. Everything it does stays inside its own $editor,
  // so a reply that comes after the user went to another list editor can't
  // change that one.
  const setupEditor = ($editor, {theirid, userslug, isSelf, lists, templateMax}) => {
    const $select = $editor.find('.fte-editor-list-select')
    const $rows = $editor.find('.fte-topic-list')

    // The list the editor shows, which is still the previous one while another
    // is loading. Changes are saved to it, and replies for any other list are
    // ignored, since they can come after a different one was picked.
    let shownSlug
    let loads = 0
    const isShown = slug => slug === shownSlug

    // Set while a dialog is being prepared, so a double click can't open two.
    // `open` returns the text for the dialog, and `show` opens it with that.
    let openingDialog = false
    const openDialog = async (open, show) => {
      if (openingDialog || $('.bootbox').length) return
      openingDialog = true
      const here = page
      try {
        const text = await open()
        if (page === here) dialogs.closeOnLeave(show(text))
      } finally {
        openingDialog = false
      }
    }

    // Blog is always public. Global lists use the access setting instead.
    // Remember the saved value so we can put it back if a change fails to save.
    const showPrivate = (slug, isPrivate) => {
      $editor.find('#fte-editor-list-private-group').toggleClass('d-none', slug === 'blog')
      $editor.find('#fte-editor-list-private').prop('checked', !!isPrivate).data('saved', !!isPrivate)
    }

    const showDescription = (description) => {
      $editor.find('#fte-editor-list-description').val(description || '')
    }

    // Remember the saved value so we can put it back if a change fails to save.
    const showAccess = (access) => {
      $editor.find('#fte-editor-list-access').val(access || 'all').data('saved', access || 'all')
    }

    // The eye button opens the list's own page.
    const showView = (slug) => {
      let route
      if (theirid && userslug) route = slug === 'blog' ? `/user/${userslug}/blog` : `/user/${userslug}/featured/${slug}`
      else route = slug === 'news' ? '/news' : `/featured/${slug}`
      $editor.find('#fte-editor-list-view').attr('href', `${config.relative_path}${route}`)
    }

    // Shows the auto-feature categories using core's category filter dropdown.
    // The selection is saved when the dropdown closes.
    const showAutoFeature = async (slug, cids) => {
      const $container = $editor.find('#fte-editor-list-autofeature')
      if (!$container.length) return

      const html = await app.parseAndTranslate('partials/category/filter-dropdown-left', {hideAll: true})
      // A different list was selected while the template was loading.
      if (slug !== shownSlug) return
      $container.empty().append(html)

      const $dropdown = $container.find('[component="category/dropdown"]')
      $dropdown.find('.dropdown-toggle')
        .removeClass('btn-ghost btn-sm')
        .addClass('btn-outline-secondary w-100 justify-content-between text-start')
      labelToggle($dropdown, 'fte-editor-list-autofeature')
      labelAutoFeature($dropdown, cids)

      // The list's saved value, to put back if a change fails to save.
      let saved = cids.map(String)
      // What was sent last, since the next change can come before the reply.
      let sent = saved
      // Whether the dropdown shows something else than what's saved.
      let outdated = false

      categoryFilter.init($dropdown, {
        selectedCids: saved.slice(),
        hideAll: true,
        // World (cid -1) holds fediverse topics, not new local ones.
        hideUncategorized: true,
        // Remote categories can't be saved (only local cids are stored), so
        // don't offer them.
        localOnly: true,
        updateButton: false,
        onHidden: ({changed, selectedCids}) => {
          if (!changed) {
            if (outdated && isShown(slug)) showAutoFeature(slug, saved)
            return
          }

          const autoFeature = selectedCids.join(',')
          const picked = selectedCids.map(String)

          socket.emit('plugins.FeaturedTopicsExtended.setAutoFeature', {theirid, slug, autoFeature, was: sent.join(',')}, (err, now) => {
            if (err) {
              alerts.error(err.message)
            } else {
              saved = now
              alerts.success('[[fte:autofeature-categories-saved]]')
            }

            // The reply to a later change has everything.
            if (sent !== picked) return

            if (sameValues(saved, picked)) return labelAutoFeature($dropdown, saved)

            // It wasn't saved, or someone else changed this list's categories
            // too. Core's dropdown can't be given another selection, so make a
            // new one, but not while it's being used.
            if (isOpen($dropdown)) outdated = true
            else if (isShown(slug)) showAutoFeature(slug, saved)
          })
          sent = picked
          outdated = false
        },
      })
    }

    const isOpen = $dropdown => $dropdown.find('.dropdown-toggle').hasClass('show')

    const sameValues = (a, b) => [...a].sort().join() === [...b].sort().join()

    // The two dropdowns come from core without a name of their own, so screen
    // readers get it from the heading above, followed by what's selected.
    const labelToggle = ($dropdown, id) => {
      $dropdown.find('.dropdown-toggle').attr({id: `${id}-toggle`, 'aria-labelledby': `${id}-label ${id}-toggle`})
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
    const showTags = async (slug, tags) => {
      const $container = $editor.find('#fte-editor-list-autofeature-tags')
      if (!$container.length) return

      let saved = tags.slice()
      let selected = tags.slice()
      // What was sent last, since the next change can come before the reply.
      let sent = saved

      const html = await app.parseAndTranslate('partials/tags/filter-dropdown-left', {tagItems: []})
      if (slug !== shownSlug) return
      $container.empty().append(html)

      const $dropdown = $container.find('[component="tag/filter"]')
      const $search = $dropdown.find('[component="tag/filter/search"]').removeClass('hidden')
      const $input = $search.find('input')
      $dropdown.find('.dropdown-toggle')
        .removeClass('btn-ghost btn-sm')
        .addClass('btn-outline-secondary w-100 justify-content-between text-start')
      labelToggle($dropdown, 'fte-editor-list-autofeature-tags')
      labelTags($dropdown, saved)

      // Only the results of the latest search are shown.
      let searches = 0

      const render = async (found, search) => {
        const query = $input.val().trim().toLowerCase()
        const values = [...selected.filter(tag => !query || tag.toLowerCase().includes(query)), ...found.map(tag => tag.value)]
        const tagItems = [...new Set(values)].map(value => ({value, selected: selected.includes(value)}))

        const html = await app.parseAndTranslate('partials/tags/filter-dropdown-left', {tagItems})
        if (search !== searches) return
        $dropdown.find('[component="tag/filter/list"]').html(html.find('[component="tag/filter/list"]').html())
        $dropdown.find('[component="tag/filter/list"] [data-tag=""]').remove()

        const bsDropdown = bootstrap.Dropdown.getInstance($dropdown.find('.dropdown-toggle').get(0))
        if (bsDropdown) bsDropdown.update()
      }

      // With no search query, core returns the forum's most used tags.
      const load = () => {
        const search = ++searches
        socket.emit('topics.tagFilterSearch', {query: $input.val().trim()}, (err, found) => {
          if (search === searches) render(err ? [] : found || [], search)
        })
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
        if (sameValues(selected, sent)) return
        const picked = selected.slice()

        socket.emit('plugins.FeaturedTopicsExtended.setAutoFeatureTags', {theirid, slug, tags: picked.join(','), was: sent.join(',')}, (err, cleaned) => {
          if (err) {
            alerts.error(err.message)
          } else {
            // Use what the server sent back. It cleans tags the same way NodeBB
            // does, and keeps the ones someone else added in the meantime.
            saved = cleaned.slice()
            alerts.success('[[fte:autofeature-tags-saved]]')
          }

          // The reply to a later change has everything.
          if (sent !== picked) return

          // Keep what was ticked or unticked since then.
          selected = saved.filter(tag => selected.includes(tag) || !picked.includes(tag))
            .concat(selected.filter(tag => !picked.includes(tag) && !saved.includes(tag)))
          sent = saved
          labelTags($dropdown, saved)
          if (isOpen($dropdown)) load()
        })
        sent = picked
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

    // Closes a dropdown after picking from it. The focus goes back to its
    // button, since what had it is hidden now.
    const closeMenu = ($group) => {
      const toggle = $group.find('.dropdown-toggle').get(0)
      bootstrap.Dropdown.getOrCreateInstance(toggle).hide()
      toggle.focus()
    }

    // The days dropdown shows the list's setting and saves as soon as you pick.
    const showExpire = async days => {
      days = parseInt(days, 10) || 0
      const key = !days ? '[[fte:expire-never]]' : days === 1 ? '[[fte:expire-one-day]]' : translator.compile('fte:expire-n-days', days)

      $editor.find('#fte-editor-list-expire .fte-expire-label').text(await translator.translate(key))
      $editor.find('#fte-editor-list-expire-group [data-days]').each(function () {
        $(this).toggleClass('active', parseInt(this.dataset.days, 10) === days)
      })
    }

    const setupExpire = () => {
      const $group = $editor.find('#fte-editor-list-expire-group')
      if (!$group.length) return

      const save = days => {
        const slug = shownSlug

        closeMenu($group)

        socket.emit('plugins.FeaturedTopicsExtended.setExpireDays', {theirid, slug, days}, (err, saved) => {
          if (err) return alerts.error(err.message)

          if (isShown(slug)) showExpire(saved)
          alerts.success(saved ? translator.compile('fte:expire-saved', saved) : '[[fte:expire-none]]')

          // Reload the topics so expired ones get marked.
          showTopics(slug)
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

    // Puts the list's topics in the table. If one of the buttons there had the
    // focus, the same button gets it again, or the one in the same place if its
    // topic is gone.
    const BUTTONS = ['.fte-move-up', '.fte-move-down', '.fte-remove']
    const showRows = html => {
      const $focused = $(document.activeElement)
      const button = $rows.has(document.activeElement).length && BUTTONS.find(selector => $focused.is(selector))
      const $row = $focused.closest('tr')
      const tid = $row.attr('data-tid')
      const index = $row.index()

      $rows.html(html)
      if (!button) return

      const $all = $rows.children('tr')
      const $same = $all.filter((i, row) => row.getAttribute('data-tid') === tid)
      const target = ($same.length ? $same : $all.eq(Math.min(index, $all.length - 1))).find(button).get(0)
      if (target) target.focus({preventScroll: true})
    }

    // Loads the topics again after something changed. The editor shows the whole
    // list in order, without pagination. Does nothing if a different list was
    // picked in the meantime, or if the topics were asked for again and this
    // reply is the older one. While a topic is being dragged, its row can't be
    // replaced, so that waits until it's dropped.
    let topicLoads = 0
    let dragging = false
    let waiting = false
    const showTopics = slug => {
      const loading = ++topicLoads
      const outdated = () => {
        if (!isShown(slug) || loading !== topicLoads) return true
        waiting = waiting || dragging
        return dragging
      }

      socket.emit('plugins.FeaturedTopicsExtended.getFeaturedTopics', {theirid, slug}, (err, data) => {
        if (outdated()) return
        if (err) return alerts.error(err.message)

        app.parseAndTranslate('partials/fte-topic-list', {topics: data.topics, isSelf}, html => {
          if (!outdated()) showRows(html)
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
    const moveTopic = (tid, where) => {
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
        if (!--moves) showTopics(slug)
      })
    }

    // The move buttons and drag-and-drop only work in a Manual list.
    const showSort = sort => {
      const manual = sort === 'manual'

      // Remember the saved value so we can put it back if a change fails to save.
      $editor.find('#fte-editor-list-sort').val(sort).data('saved', sort)
      $editor.find('#fte-editor-topics').toggleClass('fte-manual', manual)
      // jQuery UI loads later, and setupReorder checks the class once it does.
      if ($.fn.sortable && $rows.sortable('instance')) $rows.sortable(manual ? 'enable' : 'disable')
    }

    const setupSort = () => {
      $editor.find('#fte-editor-list-sort').on('change', function () {
        const slug = shownSlug

        socket.emit('plugins.FeaturedTopicsExtended.setListSort', {theirid, slug, sort: $(this).val()}, (err, saved) => {
          if (err) {
            if (isShown(slug)) $(this).val($(this).data('saved'))
            return alerts.error(err.message)
          }

          if (isShown(slug)) showSort(saved)
          showTopics(slug)
        })
      })
    }

    // The list's display settings: style, pagination, post length, voting
    // buttons, carousel and custom template.
    const showDisplay = display => {
      if (!display) return
      const $display = $editor.find('#fte-editor-display')

      $display.find('[data-field]').each(function () {
        const value = display[$(this).attr('data-field')]
        if ($(this).is(':checkbox')) $(this).prop('checked', !!value)
        else $(this).val(value)
      })
      // Lists already set to Custom keep it, even if it can't be selected anymore.
      if (!$editor.find('#fte-display-style').val()) $editor.find('#fte-display-style').val('porta')
      showPicks()
      showDisplayFields(display)
    }

    // The custom template field is only filled in when a list loads. Saving some
    // other display setting shouldn't wipe out a template that's been typed but
    // not saved yet.
    const showTemplate = display => {
      $editor.find('#fte-display-template').val((display && display.customTemplate) || '')
    }

    const showDisplayFields = ({style, paginator}) => {
      $editor.find('#fte-editor-display .fte-display-carousel').toggleClass('d-none', !['scout', 'custom'].includes(style))
      $editor.find('#fte-editor-display .fte-display-custom').toggleClass('d-none', style !== 'custom')
      $editor.find('#fte-editor-display .fte-display-per-page').toggleClass('d-none', paginator === 'none')
    }

    // The number dropdowns (topics per page, max post characters) show their
    // value on the button, either the preset's label or the number.
    const showPicks = () => {
      $editor.find('#fte-editor-display .fte-pick').each(function () {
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
        closeMenu($pick)
        $pick.find('[data-field]').val(value).trigger('change')
      }

      $editor.find('#fte-editor-display').on('click', '.fte-pick [data-value]', function (e) {
        e.preventDefault()
        pick($(this).closest('.fte-pick'), this.dataset.value)
      })

      $editor.find('#fte-editor-display').on('submit', '.fte-pick-custom', function (e) {
        e.preventDefault()
        const value = parseInt($(this).find('input').val(), 10)
        if (value > 0) pick($(this).closest('.fte-pick'), value)
        $(this).find('input').val('')
      })
    }

    const setupDisplay = () => {
      const $display = $editor.find('#fte-editor-display')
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

      $editor.find('#fte-display-template-save').on('click', () => {
        const slug = shownSlug
        const template = $editor.find('#fte-display-template').val()
        // NodeBB closes the connection when it's sent more than a megabyte,
        // so the server's own check would never get to say what's wrong.
        if (template.length > templateMax) return alerts.error(translator.compile('fte:error.custom-template-too-long', templateMax))

        socket.emit('plugins.FeaturedTopicsExtended.setCustomTemplate', {theirid, slug, template}, err => {
          if (err) return alerts.error(err.message)
          alerts.success('[[fte:display-custom-template-saved]]')
        })
      })
    }

    const setupReorder = () => {
      let dragged

      $editor.on('click', '.fte-move-up, .fte-move-down', function () {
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

        moveTopic($row.data('tid'), up ? {before: other} : {after: other})
      })

      app.loadJQueryUI(() => {
        $rows.sortable({
          handle: '.fte-drag',
          axis: 'y',
          items: '> tr',
          disabled: !$editor.find('#fte-editor-topics').hasClass('fte-manual'),
          start: () => {
            dragging = true
            dragged = shownSlug
          },
          stop: () => {
            dragging = false
            // A move loads the topics again itself once it's saved.
            if (waiting && !moves) showTopics(shownSlug)
            waiting = false
          },
          update: (e, ui) => {
            // Another list came in meanwhile, which cancels the drag.
            if (dragged !== shownSlug) return

            const after = ui.item.prev('tr').data('tid')
            const before = ui.item.next('tr').data('tid')

            moveTopic(ui.item.data('tid'), after !== undefined ? {after} : {before})
          },
        })
      })
    }

    // Bootbox doesn't translate, so translate the text ourselves first.
    $editor.find('#fte-editor-list-add').click(() => openDialog(() => translator.translate('[[fte:create-list]]'), title => {
      // Longest name the server accepts (LIST_NAME_MAX in lib/featured.js).
      return bootbox.prompt({title, maxlength: 100, callback: list => {
        // Cancel returns null. The server validates the name and reports any problem.
        if (list === null) return

        list = list.trim()

        socket.emit('plugins.FeaturedTopicsExtended.createList', {theirid, list}, (err, created) => {
          if (err) return alerts.error(err.message)

          const {name, slug} = created

          alerts.success(translator.compile('fte:list-created', name))

          // Don't add the option twice if the list is already there.
          if (!$select.find('option').filter((i, option) => option.value === slug).length) {
            $select.append($('<option>').val(slug).text(name))
          }

          $select.val(slug).change()
        })
      }})
    }))

    $editor.find('#fte-editor-list-delete').click(() => {
      const slug = $select.val()
      // compile escapes the name, so it can't inject HTML or break the translation.
      const list = $select.find('option:selected').text()

      // The global News list and each user's Blog can't be deleted.
      const isDefault = (parseInt(theirid, 10) || 0) ? slug === 'blog' : slug === 'news'
      if (isDefault) return alerts.error(translator.compile('fte:list-cannot-delete', list))

      const question = translator.compile('fte:list-delete-confirm', list)
      openDialog(() => translator.translate(question), message => bootbox.confirm(message, confirm => {
        if (!confirm) return

        socket.emit('plugins.FeaturedTopicsExtended.deleteList', {theirid, slug}, err => {
          if (err) return alerts.error(err.message)

          alerts.success(translator.compile('fte:list-deleted', list))

          // Another list may have been selected while this one was being deleted.
          const wasSelected = $select.val() === slug
          $select.find('option').filter((i, option) => option.value === slug).remove()
          if (wasSelected) $select.val($select.find('option').first().val()).change()
        })
      }))
    })

    const showList = list => {
      shownSlug = list.slug
      showSort(list.sort)
      showDisplay(list.display)
      showTemplate(list.display)
      showAutoFeature(list.slug, list.autoFeature)
      showTags(list.slug, list.autoFeatureTags)
      showExpire(list.expireDays)
      showPrivate(list.slug, list.isPrivate)
      showAccess(list.access)
      showDescription(list.description)
      showView(list.slug)
    }

    // Everything below the list select belongs to the list that's shown. While
    // another one loads it can't be used, or a change meant for the new list
    // would be saved to the old one.
    const setLoading = isLoading => {
      loadingList = isLoading
      $select.closest('.fte-editor-list').nextAll().prop('inert', isLoading)
    }

    let loadingList = false
    const loadList = () => {
      const slug = $select.val()
      // Only show the reply for the most recent selection.
      const loading = ++loads
      setLoading(true)

      socket.emit('plugins.FeaturedTopicsExtended.getFeaturedTopics', {theirid, slug}, (err, data) => {
        if (loading !== loads) return
        if (err) {
          // The editor is still showing the previous list, so switch the select back to it.
          $select.val(shownSlug)
          setLoading(false)
          return alerts.error(err.message)
        }

        showList({...data.list, slug})
        // Any reload of the topics that's still under way is older than this.
        topicLoads++

        app.parseAndTranslate('partials/fte-topic-list', {topics: data.topics, isSelf}, html => {
          if (loading !== loads) return
          if (dragging) $rows.sortable('cancel')
          showRows(html)
          setLoading(false)
        })
      })
    }
    $select.change(loadList)

    // If the connection dropped before the answer came, it never will.
    const retryLoad = () => { if (loadingList) loadList() }
    $(window).on('action:reconnected', retryLoad)
    $(window).one('action:ajaxify.start', () => $(window).off('action:reconnected', retryLoad))

    $editor.find('#fte-editor-list-description').change(function () {
      const slug = shownSlug
      const description = $(this).val()

      socket.emit('plugins.FeaturedTopicsExtended.setListDescription', {theirid, slug, description}, (err, saved) => {
        if (err) return alerts.error(err.message)

        // Leave it alone if more was typed in the meantime.
        if (isShown(slug) && $(this).val() === description) $(this).val(saved)
        alerts.success('[[fte:list-description-saved]]')
      })
    })

    $editor.find('#fte-editor-list-access').change(function () {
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

    $editor.find('#fte-editor-list-private').change(function () {
      const isPrivate = $(this).is(':checked')
      const slug = shownSlug

      socket.emit('plugins.FeaturedTopicsExtended.setListPrivate', {theirid, slug, isPrivate}, (err, saved) => {
        if (err) {
          if (isShown(slug)) $(this).prop('checked', $(this).data('saved'))
          return alerts.error(err.message)
        }

        if (isShown(slug)) $(this).data('saved', !!saved)
        alerts.success(saved ? '[[fte:list-made-private]]' : '[[fte:list-made-public]]')
      })
    })

    // Topics being taken off the list, and when that started. A double click
    // would do it twice. If a reply never comes (the connection dropped), it can
    // be tried again after a while.
    const removing = new Map()
    $editor.on('click', '.fte-remove', function () {
      const slug = shownSlug
      const tid = $(this).closest('tr').data('tid')
      if (removing.get(tid) > Date.now() - 10000) return

      removing.set(tid, Date.now())
      socket.emit('plugins.FeaturedTopicsExtended.unfeatureTopic', {theirid, slug, tid}, err => {
        removing.delete(tid)
        if (err) return alerts.error(err.message)

        alerts.success('[[fte:topic-unfeatured]]')
        showTopics(slug)
      })
    })

    setupExpire()
    setupSort()
    setupDisplay()
    setupReorder()

    // The browser can fill in the list that was selected before.
    $select.val($select.find('[selected]').val())
    showList(lists[0])

    // A tooltip stays on the screen if its button goes away while it's shown,
    // or about to be, as after a tap.
    $editor.find('#fte-editor-list-view').each((i, el) => {
      const tooltip = bootstrap.Tooltip.getOrCreateInstance(el)
      $(window).one('action:ajaxify.start', () => {
        tooltip.disable()
        tooltip.hide()
      })
    })
  }

  return {
    init () {
      // List pages load this module too, but only the lists page has an editor.
      // Trying to set one up without it threw an error, which stopped NodeBB
      // from finishing the page (breaking infinite scroll and the voting
      // buttons in the Category style).
      const $editor = $('#fte-editor')
      if ($editor.length && ajaxify.data.lists && ajaxify.data.lists.length) setupEditor($editor, ajaxify.data)
    },
  }
})
