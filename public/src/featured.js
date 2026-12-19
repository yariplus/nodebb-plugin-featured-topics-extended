define('forum/fte-featured', ['alerts', 'bootbox', 'translator', 'api', 'categoryFilter'], function (alerts, bootbox, translator, api, categoryFilter) {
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
      const page = 1

      socket.emit('plugins.FeaturedTopicsExtended.getFeaturedTopics', {theirid, slug, page}, (err, data) => {
        if (err) return alerts.error(err.message)

        app.parseAndTranslate('partials/fte-topic-list', {topics: data.topics, isSelf: ajaxify.data.isSelf}, html => {
          $('.fte-topic-list').html(html)
          $('.fte-topic-list').data('page', 1)
        })

        showAutoFeature(theirid, data.list.autoFeature)
        $('#fte-editor-list-autofeature-tags').val(data.list.autoFeatureTags.join(', '))
        $('#fte-editor-list-expire').val(data.list.expireDays)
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

    $('#fte-editor-list-autofeature-tags-save').click(function () {
      const tags = $('#fte-editor-list-autofeature-tags').val()
      const slug = $('.fte-editor-list-select').val()

      socket.emit('plugins.FeaturedTopicsExtended.setAutoFeatureTags', {theirid, slug, tags}, (err, saved) => {
        if (err) return alerts.error(err.message)

        $('#fte-editor-list-autofeature-tags').val(saved.join(', '))
        alerts.success('[[fte:autofeature-tags-saved]]')
      })
    })

    $('#fte-editor-list-expire-save').click(function () {
      const days = $('#fte-editor-list-expire').val()
      const slug = $('.fte-editor-list-select').val()

      socket.emit('plugins.FeaturedTopicsExtended.setExpireDays', {theirid, slug, days}, (err, saved) => {
        if (err) return alerts.error(err.message)

        $('#fte-editor-list-expire').val(saved)
        alerts.success(saved ? translator.compile('fte:expire-saved', saved) : '[[fte:expire-none]]')

        // Reload the topics so the expired ones are marked.
        socket.emit('plugins.FeaturedTopicsExtended.getFeaturedTopics', {theirid, slug, page: $('.fte-topic-list').data('page')}, (err, data) => {
          if (err || !data || !data.topics) return

          app.parseAndTranslate('partials/fte-topic-list', {topics: data.topics, isSelf: ajaxify.data.isSelf}, html => {
            $('.fte-topic-list').html(html)
          })
        })
      })
    })

    $('#fte-editor').on('click', '.fa-close', function () {
      const slug = $('.fte-editor-list-select').val()
      const tid = $(this).data('tid')
      const row = $(this).closest('tr')

      socket.emit('plugins.FeaturedTopicsExtended.unfeatureTopic', {theirid, slug, tid}, (err, data) => {
        if (err) return alerts.error(err.message)

        alerts.success('[[fte:topic-unfeatured]]')

        const page = $('.fte-topic-list').data('page')

        socket.emit('plugins.FeaturedTopicsExtended.getFeaturedTopics', {theirid, slug, page}, (err, data) => {
          if (err) return alerts.error(err.message)
          if (!data || !data.topics) return

          app.parseAndTranslate('partials/fte-topic-list', {topics: data.topics, isSelf: ajaxify.data.isSelf}, html => {
            $('.fte-topic-list').html(html)
          })
        })
      })
    })

    $('#fte-editor').on('click', '.fte-topics-list-prev', function () {
      let page = $('.fte-topic-list').data('page')
      if (page === 1) return

      page--
      const slug = $('.fte-editor-list-select').val()

      socket.emit('plugins.FeaturedTopicsExtended.getFeaturedTopics', {theirid, slug, page}, (err, data) => {
        if (err) return alerts.error(err.message)
        if (!data || !data.topics || !data.topics.length) return

        app.parseAndTranslate('partials/fte-topic-list', {topics: data.topics, isSelf: ajaxify.data.isSelf}, html => {
          $('.fte-topic-list').html(html)
          $('.fte-topic-list').data('page', page)
        })
      })
    })

    $('#fte-editor').on('click', '.fte-topics-list-next', function () {
      let page = $('.fte-topic-list').data('page')

      page++
      const slug = $('.fte-editor-list-select').val()

      socket.emit('plugins.FeaturedTopicsExtended.getFeaturedTopics', {theirid, slug, page}, (err, data) => {
        if (err) return alerts.error(err.message)
        if (!data || !data.topics || !data.topics.length) return

        app.parseAndTranslate('partials/fte-topic-list', {topics: data.topics, isSelf: ajaxify.data.isSelf}, html => {
          $('.fte-topic-list').html(html)
          $('.fte-topic-list').data('page', page)
        })
      })
    })

    $('.fte-editor-list-select').val($('.fte-editor-list-select [selected]').val())
    showAutoFeature(theirid, ajaxify.data.lists[0].autoFeature)
    $('#fte-editor-list-autofeature-tags').val(ajaxify.data.lists[0].autoFeatureTags.join(', '))
    $('#fte-editor-list-expire').val(ajaxify.data.lists[0].expireDays)
    showPrivate(ajaxify.data.lists[0].slug, ajaxify.data.lists[0].isPrivate)
    $('.fte-topic-list').data('page', 1)
  }

	fte.init = function () {
    console.debug.apply(console, ['featured.js loaded!'])

    console.debug.apply(console, ['Loaded featured list:', ajaxify.data.theirid ? ajaxify.data.theirid : "Admin Lists"])

    fte.setupEditor(ajaxify.data.theirid)
	}

	return fte
})
