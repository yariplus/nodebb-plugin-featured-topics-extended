// Posts whose vote is being saved.
const fteVoting = new Set()

// Voting buttons on featured topics. Bound once and used on every page.
$(document).on('click', '[component="fte/vote"]', async function () {
  if (!app.user.uid) return ajaxify.go('login')

  const $box = $(this).closest('[component="fte/votes"]')
  const pid = $box.attr('data-pid')
  // A second click before the first vote is saved would count the vote twice.
  if (fteVoting.has(pid)) return
  const delta = parseInt($(this).attr('data-delta'), 10)
  const upvoted = $box.attr('data-upvoted') === 'true'
  const downvoted = $box.attr('data-downvoted') === 'true'
  const active = delta > 0 ? upvoted : downvoted

  fteVoting.add(pid)
  try {
    const api = await app.require('api')

    if (active) {
      await api.del(`/posts/${encodeURIComponent(pid)}/vote`, {})
    } else {
      await api.put(`/posts/${encodeURIComponent(pid)}/vote`, {delta})
    }
  } catch (err) {
    const alerts = await app.require('alerts')
    return alerts.error(err)
  } finally {
    fteVoting.delete(pid)
  }

  // The API returns an empty response, so we work out the new state ourselves.
  // Clicking an active button removes the vote, and a new vote replaces the
  // opposite one.
  const previous = upvoted ? 1 : (downvoted ? -1 : 0)
  const current = active ? 0 : delta
  const votes = (parseInt($box.find('[component="fte/votes/count"]').text(), 10) || 0) - previous + current

  // The same topic can show up on the page more than once. Compare the pids
  // directly, since an ActivityPub pid is a URL that can't go in a selector as is.
  $('[component="fte/votes"]').filter((i, box) => box.getAttribute('data-pid') === pid).each((i, box) => {
    updateVotes($(box), {votes, upvote: current === 1, downvote: current === -1})
  })
})

function updateVotes ($box, {votes, upvote, downvote}) {
  $box.attr('data-upvoted', String(upvote)).attr('data-downvoted', String(downvote))
  $box.find('[component="fte/votes/count"]').text(votes)
  $box.find('[data-delta="1"]').toggleClass('text-primary', !!upvote).toggleClass('text-muted', !upvote).attr('aria-pressed', String(!!upvote))
  $box.find('[data-delta="-1"]').toggleClass('text-primary', !!downvote).toggleClass('text-muted', !downvote).attr('aria-pressed', String(!!downvote))
}

// The List widget uses the theme's topic list, which has nowhere to put the
// voting buttons, so move each one into its topic's row.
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

// How many slides fit next to each other. Goes by the width of the list, not
// the window, so it's right in a sidebar too. The widths are the same as in
// glide.scss.
function slidesPerView (el) {
  const width = $(el).closest('.fte-scout').get(0).getBoundingClientRect().width
  return width >= 700 ? 3 : width >= 480 ? 2 : 1
}

// Scout's carousel. Stored on its element so more slides can be added later.
async function mountGlide (el, startAt = 0) {
  const Glide = await app.require('glide')
  if (el.fteGlide) el.fteGlide.destroy()

  // A carousel goes round by repeating its slides, so if they all fit at once
  // the same topics would show more than once. Those just stay in place.
  const perView = slidesPerView(el)
  const still = $(el).find('.glide__slide').length <= perView
  $(el).toggleClass('fte-carousel-still', still)
  el.ftePerView = perView
  el.fteGlide = still ? null : new Glide(el, {type: 'carousel', gap: 0, perView, startAt}).mount()
}

// Porta and the theme's topic list need a different layout in a narrow place
// such as a sidebar. See fte-narrow in style.scss.
function markNarrow ($root) {
  const mark = (selector, below) => $root.find(selector).each((i, el) => {
    const {width} = el.getBoundingClientRect()
    $(el).toggleClass('fte-narrow', width > 0 && width < below)
  })
  mark('.fte-theme-porta', 480)
  mark('[data-widget="featuredTopicsExList"]', 600)
}

// Starts Masonry and the carousel in the Blocks and Scout lists inside $root
// that don't have them yet.
async function setupLayouts ($root) {
  markNarrow($root)

  const Masonry = await app.require('masonry')

  $root.find('[data-widget="featuredTopicsExBlocks"] .grid').each((i, el) => {
    if (!Masonry.data(el)) new Masonry(el)
  })
  $root.find('.fte-theme-scout > .glide').each((i, el) => {
    if (el.fteCarousel) return
    el.fteCarousel = true
    mountGlide(el)
  })
}

// Start a carousel again when a different number of slides fits.
let fteResized
$(window).on('resize', () => {
  clearTimeout(fteResized)
  fteResized = setTimeout(() => {
    markNarrow($(document))
    $('.fte-theme-scout > .glide').each((i, el) => {
      if (el.ftePerView && el.ftePerView !== slidesPerView(el)) mountGlide(el, el.fteGlide ? el.fteGlide.index : 0)
    })
  }, 200)
})

// Adds the next page's items to a style's container and lets any JS layout
// know about them.
async function appendItems ($items, $newItems) {
  // Scout's carousel: add the slides to the existing carousel instead of
  // creating a second one. Glide only reads its slides on mount, so remount
  // it at the same position. If it isn't mounted yet, it'll pick them up
  // when it is. Only look at the list's own carousel, since a widget between
  // the topics can have one too.
  const $carousel = $items.filter('.fte-theme-scout').children('.glide')
  const $newCarousel = $newItems.filter('.fte-theme-scout').children('.glide')
  if ($carousel.length && $newCarousel.length) {
    const el = $carousel.get(0)
    const index = el.fteGlide ? el.fteGlide.index : 0
    if (el.fteGlide) {
      el.fteGlide.destroy()
      el.fteGlide = null
    }
    $carousel.find('.glide__slides').append($newCarousel.find('.glide__slides').children())
    if (el.ftePerView) await mountGlide(el, index)
    return
  }

  const $added = $newItems.children()
  $items.append($added)

  // Blocks: Masonry positions items absolutely, so it has to lay out the new
  // ones or they'll sit on top of the first page. If the grid isn't set up
  // yet, it'll lay out everything when it is.
  if ($items.is('.grid')) {
    const Masonry = await app.require('masonry')
    const msnry = Masonry.data($items[0])
    if (msnry) msnry.appended($added.toArray())
  }
}

// Infinite scroll on the news and blog pages. Loads the next page of topics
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

    // If any of that page's topics have already been added, loading it again
    // would add duplicates.
    let inserted = false
    let nextpage
    try {
      const res = await fetch(`${config.relative_path}/api${marker.dataset.route}${marker.dataset.next}`, {credentials: 'same-origin'})
      if (!res.ok) throw new Error(res.statusText)
      const data = await res.json()
      if (typeof data.featuredTemplate !== 'string') throw new Error('No featuredTemplate in the response.')
      nextpage = data.nextpage

      // Add the new topics to the page, whatever the style. Styles mark
      // where topics go with data-fte-items, and Category uses the theme's
      // topic list. Anything else goes before the marker.
      const items = '[data-fte-items], [component="category"]'
      const $new = $('<div>').html(data.featuredTemplate)
      const $newItems = $new.find(items).first()
      const $items = $(marker).parent().find(items).first()
      inserted = true
      if ($newItems.length && $items.length) {
        await appendItems($items, $newItems)
        // Category's voting buttons sit outside the list until placeListVotes moves them.
        $(marker).parent().find('[component="fte/list-votes"]').first().append($new.find('[component="fte/list-votes"]').children())
      } else {
        $(marker).before($new.children())
      }
      $(marker).parent().find('.timeago').timeago()
      placeListVotes()
      // Widgets between the new topics can have layouts of their own.
      await setupLayouts($(marker).parent())
    } catch (err) {
      console.error('[fte] Could not load the next page.', err)
      return loadFailed(!inserted)
    }

    marker.innerHTML = ''
    loading = false

    // The retry worked, so clear the earlier error.
    if (failed) {
      failed = false
      app.require('alerts').then(alerts => alerts.remove('fte-infinite-error'))
    }

    // That was the last page, so stop watching.
    marker.dataset.next = nextpage || ''
    if (!marker.dataset.next) return observer.disconnect()

    // Observing again re-checks the marker, since it might still be in view.
    observer.unobserve(marker)
    observer.observe(marker)
  }

  // Try the same page again next time. We don't re-observe the marker here,
  // because the observer only fires when the marker leaves and comes back
  // into view, which keeps us from hammering a failing server. The Retry
  // button tries again right away. If a page was only partly added it can't
  // be retried, so loading stops.
  async function loadFailed (canRetry) {
    // The user navigated away while this was loading.
    if (!marker.isConnected) return observer.disconnect()

    failed = true
    if (!canRetry) {
      marker.dataset.next = ''
      observer.disconnect()
    }

    try {
      const [alerts, translator] = await Promise.all([app.require('alerts'), app.require('translator')])

      // Reuse one alert for every failure instead of stacking them up.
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
      // Stay in the loading state until the button is in place, so scrolling
      // in the meantime can't start a load that the button then covers up.
      loading = false
    }
  }

  const observer = new IntersectionObserver((entries) => {
    if (entries.some(entry => entry.isIntersecting)) loadNext()
  }, {rootMargin: '400px'})

  observer.observe(marker)
}

// Core leaves dialogs open when the user goes back to another page.
$(window).on('action:ajaxify.start', () => {
  $('#featured-topics-ex-modal').modal('hide')
})

$(window).on('action:ajaxify.end', async () => {
  placeListVotes()
  setupInfiniteScroll()

  setupLayouts($(document))

  const Bootbox = await require('bootbox')
  const alerts = await require('alerts')

  // Topic Tools has 'Feature on a Global List' (staff only) and 'Feature on
  // My Lists'. The first post's menu has 'Feature on My Lists' too.
  $('.topic').on('click', '.thread-tools .mark-featured', () => openTopicsListModal())
  $('.topic').on('click', '.thread-tools .mark-featured-mine', () => openTopicsListModal(app.user.uid))
  $('[component="topic"]').on('click', '[component="mark-featured"]', () => openTopicsListModal(app.user.uid))

  // Set from the click until the modal shows. The modal only exists after a
  // socket call and some translation, so without this a quick double click
  // could get past the check below and open two modals.
  // It holds a timer that clears it after 10 seconds, in case a callback
  // never fires and the button would otherwise stay stuck until a reload.
  let openingModal = null

  function doneOpening () {
    clearTimeout(openingModal)
    openingModal = null
  }

  function openTopicsListModal (theirid) {
    if ($('#featured-topics-ex-modal').length) return alerts.error('[[fte:already-editing]]')
    if (openingModal) return

    // Remember which topic this is for, in case the user moves on to another
    // page before the dialog shows.
    const {tid, title} = ajaxify.data
    if (!tid) return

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

      // The user already left the topic.
      if (ajaxify.data.tid !== tid) return doneOpening()

      openModal({theirid, lists, tid, title})
    })
  }

  function openModal ({theirid, lists, tid, title}) {
    app.loadJQueryUI(async () => {
      try {
        const translator = await app.require('translator')
        // Bootbox doesn't translate, so translate the text ourselves first.
        const [dialogTitle, cancelLabel, addLabel] = await Promise.all([
          translator.compile('fte:featuring-topic', title),
          '[[global:cancel]]',
          '[[fte:add-topic]]',
        ].map(text => translator.translate(text)))

        Bootbox.dialog({
          // The open check looks for this id. Bootbox removes the element when
          // the modal closes, so the id disappears with it.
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
