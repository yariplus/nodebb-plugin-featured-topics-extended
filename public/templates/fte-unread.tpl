<div data-widget-area="header">
  {{{ each widgets.header }}}{{widgets.header.html}}{{{ end }}}
</div>

<div class="row flex-fill">
  <div class="{{{ if widgets.sidebar.length }}}col-lg-9 col-sm-12{{{ else }}}col-lg-12{{{ end }}}">
    <h2 class="fs-5 fw-semibold tracking-tight mb-3">{title}</h2>

    {{{ if !topics.length }}}
    <div class="alert alert-info" id="category-no-topics">There are no unread topics in {listTitle}.</div>
    {{{ end }}}

    <div class="category">
      <!-- IMPORT partials/topics_list.tpl -->
    </div>

    <!-- IMPORT partials/paginator.tpl -->
  </div>

  <div data-widget-area="sidebar" class="col-lg-3 col-sm-12 {{{ if !widgets.sidebar.length }}}hidden{{{ end }}}">
    {{{ each widgets.sidebar }}}{{widgets.sidebar.html}}{{{ end }}}
  </div>
</div>

<div data-widget-area="footer">
  {{{ each widgets.footer }}}{{widgets.footer.html}}{{{ end }}}
</div>
