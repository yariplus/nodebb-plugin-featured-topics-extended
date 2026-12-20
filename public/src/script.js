// Voting buttons on featured topics. Bound once, for every page.
$(document).on('click', '[component="fte/vote"]', async function () {
  const alerts = await app.require('alerts')

  if (!app.user.uid) return ajaxify.go('login')

  const $box = $(this).closest('[component="fte/votes"]')
  const pid = $box.attr('data-pid')
  const delta = parseInt($(this).attr('data-delta'), 10)
  const upvoted = $box.attr('data-upvoted') === 'true'
  const downvoted = $box.attr('data-downvoted') === 'true'
  const active = delta > 0 ? upvoted : downvoted

  try {
    const api = await app.require('api')

    if (active) {
      await api.del(`/posts/${encodeURIComponent(pid)}/vote`, {})
    } else {
      await api.put(`/posts/${encodeURIComponent(pid)}/vote`, {delta})
    }
  } catch (err) {
    return alerts.error(err)
  }

  // The API answers with no body, so work out the new state: clicking an
  // active button removes the vote, and a new vote replaces the opposite one.
  const previous = upvoted ? 1 : (downvoted ? -1 : 0)
  const current = active ? 0 : delta
  const votes = (parseInt($box.find('[component="fte/votes/count"]').text(), 10) || 0) - previous + current

  // The same topic can be on the page more than once.
  $(`[component="fte/votes"][data-pid="${pid}"]`).each((i, box) => {
    updateVotes($(box), {votes, upvote: current === 1, downvote: current === -1})
  })
})

function updateVotes ($box, {votes, upvote, downvote}) {
  $box.attr('data-upvoted', String(upvote)).attr('data-downvoted', String(downvote))
  $box.find('[component="fte/votes/count"]').text(votes)
  $box.find('[data-delta="1"]').toggleClass('text-primary', !!upvote).toggleClass('text-muted', !upvote).attr('aria-pressed', String(!!upvote))
  $box.find('[data-delta="-1"]').toggleClass('text-primary', !!downvote).toggleClass('text-muted', !downvote).attr('aria-pressed', String(!!downvote))
}

// The List widget uses the theme's topic list, which has no place for the
// voting buttons: move each into its topic's row.
function placeListVotes () {
  $('[data-widget="featuredTopicsExList"]').each((i, widget) => {
    $(widget).find('[component="fte/list-votes"] [component="fte/votes"]').each((j, box) => {
      const $row = $(widget).find(`[component="category/topic"][data-tid="${$(box).attr('data-tid')}"]`).first()
      if (!$row.length) return

      const $labels = $row.find('[component="topic/labels"]').first()
      $(box).addClass('me-2').prependTo($labels.length ? $labels : $row)
    })
  })
}

// Scout's carousel, kept on its element so more slides can be added later.
async function mountGlide (el, startAt = 1) {
  const Glide = await app.require('glide')
  el.fteGlide = new Glide(el, {
    type: 'carousel',
    gap: 0,
    perView: 3,
    startAt,
    focusAt: 'center',
    breakpoints: {
      768: {
        perView: 2,
        focusAt: 1
      },
      576: {
        perView: 1,
        focusAt: 1
      }
    }
  }).mount()
}

// Add the next page's items to a style's item container, and tell any JS
// layout about them.
async function appendItems ($items, $newItems) {
  // Scout's carousel: the slides go into the carousel already on the page, not
  // a second one. Glide only reads its slides when mounted, so mount it again
  // where it was. One not mounted yet will pick them up when it is.
  const $slides = $items.find('.glide__slides').first()
  const $newSlides = $newItems.find('.glide__slides').first()
  if ($slides.length && $newSlides.length) {
    const el = $slides.closest('.glide')[0]
    const glide = el.fteGlide
    if (glide) glide.destroy()
    $slides.append($newSlides.children())
    if (glide) await mountGlide(el, glide.index)
    return
  }

  const $added = $newItems.children()
  $items.append($added)

  // Blocks: Masonry positions its items absolutely, so new ones must be laid
  // out by it or they sit on top of the first page's. A grid not set up yet
  // will lay out every item when it is.
  if ($items.is('.grid')) {
    const Masonry = await app.require('masonry')
    const msnry = Masonry.data($items[0])
    if (msnry) msnry.appended($added.toArray())
  }
}

// Infinite scroll on the news and blog pages: load the next page's topics
// when the marker after the last topic scrolls into view.
function setupInfiniteScroll () {
  const marker = document.querySelector('[component="fte/infinite"]')
  if (!marker || !marker.dataset.next || !window.IntersectionObserver) return

  let loading = false
  let failed = false

  async function loadNext () {
    if (loading) return
    if (!marker.isConnected || !marker.dataset.next) return observer.disconnect()

    loading = true
    marker.innerHTML = '<i class="fa fa-spinner fa-spin"></i>'

    // Once any of the page's topics are on the page, loading it again would
    // add them twice.
    let inserted = false
    let nextpage
    try {
      const res = await fetch(`${config.relative_path}/api${marker.dataset.route}${marker.dataset.next}`, {credentials: 'same-origin'})
      if (!res.ok) throw new Error(res.statusText)
      const data = await res.json()
      if (typeof data.featuredTemplate !== 'string') throw new Error('No featuredTemplate in the response.')
      nextpage = data.nextpage

      // Add the new page's topics to this page's, in whichever style. A style
      // marks where its topics go with data-fte-items; Category uses the
      // theme's topic list. Anything else goes before the marker.
      const items = '[data-fte-items], [component="category"]'
      const $new = $('<div>').html(data.featuredTemplate)
      const $newItems = $new.find(items).first()
      const $items = $(marker).parent().find(items).first()
      inserted = true
      if ($newItems.length && $items.length) {
        await appendItems($items, $newItems)
        // Category's voting buttons wait outside its list for placeListVotes.
        $(marker).parent().find('[component="fte/list-votes"]').first().append($new.find('[component="fte/list-votes"]').children())
      } else {
        $(marker).before($new.children())
      }
      $(marker).parent().find('.timeago').timeago()
      placeListVotes()
    } catch (err) {
      console.error('[fte] Could not load the next page.', err)
      return loadFailed(!inserted)
    }

    marker.innerHTML = ''
    loading = false

    // A retry worked, so the earlier error no longer applies.
    if (failed) {
      failed = false
      app.require('alerts').then(alerts => alerts.remove('fte-infinite-error'))
    }

    // The last page has no next page, so stop watching for good.
    marker.dataset.next = nextpage || ''
    if (!marker.dataset.next) return observer.disconnect()

    // Observing again re-checks the marker, which may still be in view.
    observer.unobserve(marker)
    observer.observe(marker)
  }

  // Keep the same page to load next. The marker is not observed again here:
  // the observer only fires when the marker leaves and re-enters the view,
  // so a failing server isn't asked again and again. Retry asks right away.
  // A page that was partly added can't be retried, so that stops for good.
  async function loadFailed (canRetry) {
    // The user went to another page while this one was loading.
    if (!marker.isConnected) return observer.disconnect()

    failed = true
    if (!canRetry) {
      marker.dataset.next = ''
      observer.disconnect()
    }

    try {
      const [alerts, translator] = await Promise.all([app.require('alerts'), app.require('translator')])

      // One alert, updated on each failure, instead of a stack of them.
      alerts.alert({
        alert_id: 'fte-infinite-error',
        type: 'danger',
        title: '[[global:alert.error]]',
        message: canRetry ? '[[fte:infinite-load-failed]]' : '[[fte:infinite-load-stopped]]',
        timeout: 10000,
      })

      marker.innerHTML = ''
      if (canRetry) {
        const label = await translator.translate('[[fte:infinite-retry]]')
        $('<button type="button" class="btn btn-sm btn-outline-secondary">').text(label).on('click', loadNext).appendTo(marker)
      }
    } catch (err) {
      console.error('[fte] Could not show the load error.', err)
      marker.innerHTML = ''
    } finally {
      // Still loading until the button is in place, so a scroll meanwhile
      // can't start a load that the button would then cover up.
      loading = false
    }
  }

  const observer = new IntersectionObserver((entries) => {
    if (entries.some(entry => entry.isIntersecting)) loadNext()
  }, {rootMargin: '400px'})

  observer.observe(marker)
}

$(window).on('action:ajaxify.end', async () => {
  placeListVotes()
  setupInfiniteScroll()

  const Bootbox = await require('bootbox')
  const Masonry = await app.require('masonry')
  const alerts = await require('alerts')

  $('.grid').each(async (i, el) => {
    new Masonry(el)
  })

  $('.topic').on('click', '.thread-tools .mark-featured', () => openTopicsListModal())
  $('[component="topic"]').on('click', '[component="mark-featured"]', () => openTopicsListModal(app.user.uid))

  $('.glide').each((i, el) => {
    mountGlide(el)
  })

  // True from the click until the modal is shown. The modal only exists after
  // a socket call and some translating, so a fast double click would
  // otherwise get past the check below and open two modals.
  // It holds a timer that clears it after 10 seconds, in case a callback
  // never comes and the button would stay dead until the next page.
  let openingModal = null

  function doneOpening () {
    clearTimeout(openingModal)
    openingModal = null
  }

  function openTopicsListModal (theirid) {
    if ($('#featured-topics-ex-modal').length) return alerts.error('[[fte:already-editing]]')
    if (openingModal) return

    openingModal = setTimeout(doneOpening, 10000)

    socket.emit('plugins.FeaturedTopicsExtended.getFeaturedTopicsLists', {theirid}, (err, lists) => {
      if (err) {
        doneOpening()
        return alerts.error(err.message)
      }
      if (!lists || !lists.length) {
        doneOpening()
        return alerts.error('[[fte:no-lists]]')
      }

      openModal(theirid, lists)
    })
  }

  function openModal (theirid, lists) {
    app.loadJQueryUI(async () => {
      try {
        const {tid, title} = ajaxify.data
        const translator = await app.require('translator')
        // Bootbox doesn't translate, so its text is translated first.
        const [dialogTitle, cancelLabel, addLabel] = await Promise.all([
          translator.compile('fte:featuring-topic', title),
          '[[global:cancel]]',
          '[[fte:add-topic]]',
        ].map(text => translator.translate(text)))

        if (!tid) return console.log('No tid for featured topic modal.')

        Bootbox.dialog({
          // The id is what the open check looks for. Bootbox removes the
          // element when the modal is hidden, so the id goes with it.
          id: 'featured-topics-ex-modal',
          size: 'large',
          title: dialogTitle,
          message: await app.parseAndTranslate('modals/fte-listselect', { lists, title }),
          show: true,
          onEscape: true,
          buttons: {
            'cancel': {
              label: cancelLabel,
              className: 'btn-link',
              callback: () => {}
            },
            'accept': {
              label: addLabel,
              className: 'btn-primary',
              callback: () => {
                socket.emit('plugins.FeaturedTopicsExtended.featureTopic', {
                  tid,
                  theirid,
                  slug: $('#fte-topic-list-select').val()
                }, err => {
                  if (err) return alerts.error(err.message)

                  alerts.success('[[fte:topic-featured]]')
                })
              }
            }
          }
        })
      } finally {
        doneOpening()
      }
    })
  }
})
