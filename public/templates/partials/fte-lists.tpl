<!-- The lists, each a row linking to the list's page. -->
<div class="fte-lists">
  <div class="d-flex align-items-center justify-content-between gap-3 mb-3">
    <h1 class="fs-4 fw-semibold mb-0">{{tx("fte:featuredtopics")}}</h1>
    {{{ if canEdit }}}
    <a class="btn btn-light border btn-sm text-nowrap" href="{config.relative_path}{editUrl}"><i class="fa fa-fw fa-pen-to-square"></i> {{tx("fte:manage-lists")}}</a>
    {{{ end }}}
  </div>

  <div class="card">
    <div class="card-header d-none d-md-flex row g-0 small text-muted">
      <div class="col-md-6">{{tx("fte:lists-list")}}</div>
      <div class="col-md-6 fte-lists-recent-head">{{tx("fte:lists-newest")}}</div>
    </div>
    <ul class="list-group list-group-flush">
      {{{ if !lists.length }}}<li class="list-group-item text-muted">{{tx("fte:lists-none")}}</li>{{{ end }}}
      {{{ each lists }}}
      <li class="list-group-item fte-lists-row position-relative py-3">
        <div class="row g-3">
          <div class="col-md-6 d-flex gap-3">
            <div class="fte-lists-icon flex-shrink-0"><i class="fa fa-fw {./icon}"></i></div>
            <div style="min-width:0">
              <a href="{config.relative_path}{./url}" class="fw-semibold text-reset stretched-link">{./title}</a>
              {{{ if ./restricted }}}<i class="fa fa-lock text-muted small ms-1" title="{{tx(./restrictedLabel)}}" aria-label="{{tx(./restrictedLabel)}}"></i>{{{ end }}}
              {{{ if ./description }}}<p class="text-muted small mb-0">{./description}</p>{{{ end }}}
              <div class="d-flex flex-wrap gap-2 mt-2 small">
                <span class="fte-lists-stat"><i class="fa fa-fw fa-file-lines"></i> {{tx("fte:lists-topics")}} <span class="human-readable-number fw-semibold" title="{./topicCount}">{./topicCount}</span></span>
                <span class="fte-lists-stat"><i class="fa fa-fw fa-comment"></i> {{tx("fte:lists-replies")}} <span class="human-readable-number fw-semibold" title="{./replyCount}">{./replyCount}</span></span>
                <span class="fte-lists-stat"><i class="fa fa-fw fa-eye"></i> {{tx("fte:lists-views")}} <span class="human-readable-number fw-semibold" title="{./viewCount}">{./viewCount}</span></span>
              </div>
            </div>
          </div>
          <div class="col-md-6 fte-lists-recent small">
            {{{ each ./recent }}}
            <div class="d-flex gap-2">
              <a class="text-reset text-truncate flex-grow-1 position-relative fte-lists-topic" href="{config.relative_path}/topic/{./slug}">{./title}</a>
              <span class="timeago text-muted text-nowrap" title="{./timestampISO}"></span>
            </div>
            {{{ end }}}
            {{{ if !./recent.length }}}<span class="text-muted">{{tx("fte:lists-empty")}}</span>{{{ end }}}
          </div>
        </div>
      </li>
      {{{ end }}}
    </ul>
  </div>
</div>
