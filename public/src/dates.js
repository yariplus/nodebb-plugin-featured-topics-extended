'use strict'

// Shows topics' dates in the reader's own time zone and language. The server
// can't know the time zone, so it writes them in its own, in English, and this
// changes that text. An element says which topic time it shows in `data-time`,
// and how in `data-fte-date`: `start`, `full`, `month` or `day`.
define('fte-dates', () => {
  const WEEK = 7 * 24 * 60 * 60 * 1000

  // Not every language NodeBB has is one the browser takes.
  const format = (date, options) => {
    try {
      return date.toLocaleString(config.userLang, options)
    } catch (err) {
      return date.toLocaleString(undefined, options)
    }
  }

  const full = date => format(date, {year: 'numeric', month: 'short', day: 'numeric'})
  const FORMATS = {
    full,
    start: date => Date.now() - date < WEEK ? format(date, {weekday: 'long', hour: 'numeric', minute: '2-digit'}) : full(date),
    month: date => format(date, {month: 'short'}),
    day: date => String(date.getDate()),
  }

  const localize = ($root) => {
    $root.find('[data-fte-date]').addBack('[data-fte-date]').each((i, el) => {
      const date = new Date(el.dataset.time || NaN)
      const show = FORMATS[el.dataset.fteDate]
      if (show && !isNaN(date)) el.textContent = show(date)
    })
  }

  return {localize}
})
