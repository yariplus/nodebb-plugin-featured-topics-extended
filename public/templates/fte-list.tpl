<!-- IMPORT partials/breadcrumbs.tpl -->
<div class="row">
  <div data-widget-area="header" class="col-sm-12 col-lg-12">{{{ each widgets.header }}}{{widgets.header.html}}{{{ end }}}</div>
  <div class="{{{ if widgets.sidebar.length }}}col-lg-9 col-sm-12{{{ else }}}col-lg-12 col-sm-12{{{ end }}}">
    <div class="row">
      <div data-widget-area="leftsidebar" class="col-lg-3 col-sm-12 {{{ if !widgets.leftsidebar.length }}}hidden{{{ end }}}">{{{ each widgets.leftsidebar }}}{{widgets.leftsidebar.html}}{{{ end }}}</div>
      <div class="{{{ if widgets.leftsidebar.length }}}col-lg-9 col-sm-12{{{ else }}}col-lg-12 col-sm-12{{{ end }}}">
        <div data-widget-area="contenttop">{{{ each widgets.contenttop }}}{{widgets.contenttop.html}}{{{ end }}}</div>
        <div class="fte-news fte-style-{featuredStyle}">{{featuredTemplate}}<!-- IMPORT partials/fte-paginator.tpl --></div>
        <div data-widget-area="contentbottom">{{{ each widgets.contentbottom }}}{{widgets.contentbottom.html}}{{{ end }}}</div>
      </div>
    </div>
  </div>
  <div data-widget-area="sidebar" class="col-lg-3 col-sm-12 {{{ if !widgets.sidebar.length }}}hidden{{{ end }}}">{{{ each widgets.sidebar }}}{{widgets.sidebar.html}}{{{ end }}}</div>
  <div data-widget-area="footer" class="col-sm-12 col-lg-12">{{{ each widgets.footer }}}{{widgets.footer.html}}{{{ end }}}</div>
</div>
