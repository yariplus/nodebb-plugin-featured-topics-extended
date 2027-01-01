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

// Some styles write dates on the server, see dates.js.
async function localizeDates ($root) {
  if (!$root.find('[data-fte-date]').length) return
  const {localize} = await app.require('fte-dates')
  localize($root)
}

// The List widget uses the theme's topic list, which has nowhere to put the
// voting buttons, so move each one into its topic's row. In a widget, the
// components have fte/ in front of their name (see renameComponents in styles.js).
function placeListVotes () {
  $('[data-widget="featuredTopicsExList"]').each((i, widget) => {
    $(widget).find('[component="fte/list-votes"] [component="fte/votes"]').each((j, box) => {
      const $row = $(widget).find(`[component$="category/topic"][data-tid="${$(box).attr('data-tid')}"]`).first()
      if (!$row.length) return

      const $labels = $row.find('[component$="topic/labels"]').first()
      $(box).addClass('me-2').prependTo($labels.length ? $labels : $row)
    })
  })
}

// Scout's carousels and Blocks' grids. A custom template can have its own.
const CAROUSELS = '.fte-theme-scout > .glide, .fte-custom .glide'
const GRIDS = '[data-widget="featuredTopicsExBlocks"] .grid, .fte-custom .grid'

// How many slides fit next to each other. Goes by the width of the list, not
// the window, so it's right in a sidebar too. A custom template can make the
// slides narrower than its carousel, so there it goes by the slides. The widths
// are the same as in glide.scss.
function slidesPerView (el) {
  const {width} = ($(el).closest('.fte-scout').get(0) || $(el).find('.glide__slides').get(0) || el).getBoundingClientRect()
  return width >= 700 ? 3 : width >= 480 ? 2 : 1
}

const isRtl = () => document.documentElement.getAttribute('data-dir') === 'rtl'

// A carousel's own slides, without the copies Glide adds to go round.
const slidesOf = el => $(el).find('.glide__slide').not('.glide__slide--clone')

// Starts a carousel. It's stored on its element so more slides can be added
// later. The element gets an fte:slide event whenever other slides show.
async function mountGlide (el, startAt = 0) {
  const Glide = await app.require('glide')
  if (el.fteGlide) el.fteGlide.destroy()

  // A carousel goes round by repeating its slides, so if they all fit at once
  // the same topics would show more than once. Those just stay in place.
  const perView = slidesPerView(el)
  const still = slidesOf(el).length <= perView
  $(el).toggleClass('fte-carousel-still', still)
  el.ftePerView = perView
  el.fteGlide = null
  el.fteFocused = null

  if (!still) {
    const rtl = isRtl()
    // In a right-to-left language NodeBB's stylesheet puts the arrow for the
    // previous topic on the right, but Glide always takes < as the left one.
    $(el).find('.glide__arrow--prev').attr('data-glide-dir', rtl ? '>' : '<')
    $(el).find('.glide__arrow--next').attr('data-glide-dir', rtl ? '<' : '>')

    // Glide's own arrow keys work wherever the user is typing, so they're off.
    const glide = new Glide(el, {type: 'carousel', gap: 0, perView, startAt, direction: rtl ? 'rtl' : 'ltr', keyboard: false})
    glide.on('run.after', () => {
      $(el).trigger('fte:slide')
      // Glide can only slide again after this event.
      setTimeout(() => showFocusedSlide(el))
    })
    el.fteGlide = glide.mount()
    // Glide makes new copies when it's updated. This comes after its own
    // handler for that, since it's added later.
    glide.on('update', () => skipCopies(el))
    skipCopies(el)
  }
  $(el).trigger('fte:slide')
}

// Keeps the keyboard and screen readers off the copies of slides, which are
// the same topics again. They can still be clicked.
function skipCopies (el) {
  $(el).find('.glide__slide--clone').attr('aria-hidden', 'true').find('a, button').attr('tabindex', '-1')
}

// Goes to the slide that just got the focus, if it isn't showing. Glide ignores
// this while it's still sliding, so it's done again after every slide until
// that one shows. After that it can be dragged away, even though a click or tap
// on it gave it the focus.
function showFocusedSlide (el) {
  if (!el.fteGlide || !el.fteFocused) return
  const index = el.fteFocused.contains(document.activeElement) ? slidesOf(el).index(el.fteFocused) : -1
  const {index: first} = el.fteGlide
  if (index === -1 || (index >= first && index < first + el.ftePerView)) el.fteFocused = null
  else el.fteGlide.go(`=${index}`)
}

// The browser scrolls to a link that gets the focus, or to text it finds in the
// page, which moves the slides away from where Glide thinks they are. Undo
// that, and let Glide go there.
function keepInPlace (el) {
  const track = el.querySelector('[data-glide-el="track"]')

  el.addEventListener('focusin', e => {
    el.fteFocused = $(e.target).closest('.glide__slide').get(0)
    showFocusedSlide(el)
  })
  track.addEventListener('scroll', () => {
    if (!track.scrollLeft) return
    const scrolled = Math.abs(track.scrollLeft)
    track.scrollLeft = 0
    if (!el.fteGlide || el.fteFocused) return

    const $slides = slidesOf(el)
    const by = Math.round(scrolled / $slides.outerWidth())
    if (by) el.fteGlide.go(`=${(el.fteGlide.index + by) % $slides.length}`)
  })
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

  $root.find(GRIDS).each((i, el) => {
    if (!Masonry.data(el)) new Masonry(el, {originLeft: !isRtl()})
  })
  $root.find(CAROUSELS).each((i, el) => {
    // A template can have an unfinished carousel, which Glide can't start.
    if (el.fteCarousel || !$(el).find('[data-glide-el="track"] > .glide__slides').length) return
    el.fteCarousel = true
    keepInPlace(el)
    mountGlide(el)
  })

  watchSizes($root)
}

// Fits the lists to their new size. Their width changes with the window, and
// when the theme's sidebar opens or closes. A Blocks topic gets taller once
// its pictures load, and would cover the one below it.
let fteResized
const fteSizes = new ResizeObserver(() => {
  clearTimeout(fteResized)
  fteResized = setTimeout(async () => {
    markNarrow($(document))
    $(CAROUSELS).each((i, el) => {
      if (!el.ftePerView || !el.offsetWidth) return
      if (el.ftePerView !== slidesPerView(el)) mountGlide(el, el.fteGlide ? el.fteGlide.index : 0)
      // Glide only fits its slides again itself when the window is resized.
      else if (el.fteGlide) el.fteGlide.update()
    })

    const Masonry = await app.require('masonry')
    $(GRIDS).each((i, el) => {
      const masonry = Masonry.data(el)
      if (masonry) masonry.layout()
    })
  }, 100)
})

function watchSizes ($root) {
  $root.find('.fte-theme-porta, [data-widget="featuredTopicsExList"]').add($root.find(CAROUSELS))
    .add($root.find(GRIDS)).add($root.find(GRIDS).children())
    .each((i, el) => fteSizes.observe(el))
}

// Which topic an item in a list is for.
const tidOf = el => el.getAttribute('data-tid') || el.getAttribute('tid')

// Leaves out the items of topics that are in $existing already. A topic added
// to the list in the meantime moves the others on, so the last topics of one
// page can be the first ones of the next. The widgets between topics aren't for
// any topic, and go with the one before them.
function withoutRepeats ($added, $existing) {
  const tids = new Set($existing.toArray().map(tidOf).filter(Boolean))
  let repeated = false
  return $added.filter((i, el) => {
    const tid = tidOf(el)
    if (tid) repeated = tids.has(tid)
    return !repeated
  })
}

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
    const $slides = withoutRepeats($newCarousel.find('.glide__slides').children(), slidesOf(el))
    const index = el.fteGlide ? el.fteGlide.index : 0
    if (el.fteGlide) {
      el.fteGlide.destroy()
      el.fteGlide = null
    }
    $carousel.find('.glide__slides').append($slides)
    if (el.ftePerView) await mountGlide(el, index)
    return
  }

  const $added = withoutRepeats($newItems.children(), $items.children())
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

  const $page = $(marker).parent()
  // The topics on the page so far.
  const shown = new Set((ajaxify.data.topics || []).map(topic => String(topic.tid)))
  let loading = false
  let failed = false
  let visible = false

  // More slides don't move the marker, so a carousel would load every page as
  // soon as it's in view. It only needs the next one when it's near its end.
  function needsMore () {
    const el = $page.find('.fte-theme-scout[data-fte-items] > .glide').get(0)
    if (!el) return true
    // It isn't ready yet, and sends an fte:slide event when it is.
    if (!el.ftePerView) return false
    return !el.fteGlide || el.fteGlide.index + el.ftePerView * 2 >= slidesOf(el).length
  }

  // Gets the next page, without the topics in `skip`.
  async function getNext (skip = []) {
    const {route, next, query} = marker.dataset
    const params = new URLSearchParams(query)
    if (skip.length) params.set('skip', skip.join(','))
    const res = await fetch(`${config.relative_path}/api${route}${next}?${params}`, {credentials: 'same-origin'})
    if (!res.ok) throw new Error(res.statusText)
    const data = await res.json()
    if (typeof data.featuredTemplate !== 'string' || !Array.isArray(data.topics)) throw new Error('No topics in the response.')
    return data
  }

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
      const data = await getNext()
      // The list got shorter in the meantime and no longer has that page, so
      // the server sent its last page instead, which is here already.
      const gone = String(data.page) !== marker.dataset.next
      nextpage = gone ? '' : data.nextpage

      if (!gone) {
        // Add the new topics to the page, whatever the style. Styles mark
        // where topics go with data-fte-items, and Category uses the theme's
        // topic list. Anything else goes before the marker.
        const items = '[data-fte-items], [data-fte-list] [component="category"]'
        const $new = $('<div>').html(data.featuredTemplate)
        const $newItems = $new.find(items).first()
        const $items = $page.find(items).first()
        const tids = data.topics.map(topic => String(topic.tid))
        if ($newItems.length && $items.length) {
          inserted = true
          // Category's voting buttons sit outside the list until placeListVotes
          // moves them. Topics that are here already have theirs.
          const $votes = withoutRepeats($new.find('[data-fte-list] [component="fte/list-votes"]').children(), $items.children())
          await appendItems($items, $newItems)
          $page.find('[data-fte-list] [component="fte/list-votes"]').first().append($votes)
        } else {
          // There's no telling which part of a custom template is which topic,
          // so ask for the page again without the topics that are here already.
          const repeats = tids.filter(tid => shown.has(tid))
          const html = repeats.length ? (await getNext(repeats)).featuredTemplate : data.featuredTemplate
          inserted = true
          if (repeats.length < tids.length) $(marker).before($('<div>').html(html).children())
        }
        tids.forEach(tid => shown.add(tid))
        $page.find('.timeago').timeago()
        placeListVotes()
        localizeDates($page)
        // Widgets between the new topics can have layouts of their own.
        await setupLayouts($page)
      }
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
    visible = entries[entries.length - 1].isIntersecting
    if (visible && needsMore()) loadNext()
  }, {rootMargin: '400px'})
  $page.on('fte:slide', () => { if (visible && needsMore()) loadNext() })

  observer.observe(marker)
}

// Counts the pages the user has been to, to notice when they left one while
// something for it was still loading.
let ftePage = 0
$(window).on('action:ajaxify.start', () => { ftePage++ })

$(window).on('action:ajaxify.end', async () => {
  fteSizes.disconnect()
  placeListVotes()
  localizeDates($(document))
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
  // It holds a timer that clears it after 10 seconds, in case the reply never
  // comes and the button would otherwise stay stuck until a reload. A reply
  // after that is ignored, since the user may have clicked again.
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
    const page = ftePage
    if (!tid) return

    const opening = openingModal = setTimeout(doneOpening, 10000)

    socket.emit('plugins.FeaturedTopicsExtended.getFeaturedTopicsLists', {theirid}, (err, lists) => {
      if (openingModal !== opening) return
      if (err) {
        doneOpening()
        return alerts.error(err.message)
      }
      if (!lists || !lists.length) {
        doneOpening()
        return alerts.error('[[fte:no-lists]]')
      }

      openModal({theirid, lists, tid, title, page})
    })
  }

  function openModal ({theirid, lists, tid, title, page}) {
    app.loadJQueryUI(async () => {
      try {
        const [translator, dialogs] = await Promise.all([app.require('translator'), app.require('fte-dialogs')])
        // Bootbox doesn't translate, so translate the text ourselves first.
        const [dialogTitle, cancelLabel, addLabel] = await Promise.all([
          translator.compile('fte:featuring-topic', title),
          '[[global:cancel]]',
          '[[fte:add-topic]]',
        ].map(text => translator.translate(text)))
        const message = await app.parseAndTranslate('modals/fte-listselect', { lists, title })

        // The user already left the topic.
        if (ftePage !== page) return

        dialogs.closeOnLeave(Bootbox.dialog({
          // The open check looks for this id. Bootbox removes the element when
          // the modal closes, so the id disappears with it.
          id: 'featured-topics-ex-modal',
          size: 'large',
          title: dialogTitle,
          message,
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
        }))
      } finally {
        doneOpening()
      }
    })
  }
})
