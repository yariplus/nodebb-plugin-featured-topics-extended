<ul data-widget="featuredTopicsExSidebar" class="list-group list-group-flush fte-compact"{{{ if isPage }}} data-fte-items{{{ end }}}>
  <!-- BEGIN topics -->
  <li class="list-group-item d-flex gap-2 align-items-start bg-transparent px-0" data-tid="{topics.tid}">
    <!-- IF topics.imageurl -->
    <a href="{config.relative_path}/topic/{topics.slug}" class="flex-shrink-0"><img class="avatar avatar-sm rounded-1 not-responsive object-fit-cover" style="--avatar-size: 24px;" src="{topics.imageurl}" alt=""></a>
    <!-- ELSE -->
    <a href="<!-- IF topics.user.userslug -->{config.relative_path}/user/{topics.user.userslug}<!-- ELSE -->#<!-- ENDIF topics.user.userslug -->" class="flex-shrink-0 text-decoration-none">{{buildAvatar(topics.user, "24px", true)}}</a>
    <!-- ENDIF topics.imageurl -->
    <div class="flex-grow-1 text-break">
      <a href="{config.relative_path}/topic/{topics.slug}" class="fw-semibold">{topics.title}</a>
      <div class="small text-muted">
        {topics.user.displayname} &middot; <span class="timeago" title="{topics.timestampISO}"></span>
        <!-- IF topics.fteVotes --><span class="ms-2">{{topics.fteVotes}}</span><!-- ENDIF topics.fteVotes -->
      </div>
    </div>
  </li>
  <!-- END topics -->
  <!-- IF !topics.length -->
  <li class="list-group-item text-muted small bg-transparent px-0">{{tx("fte:no-topics")}}</li>
  <!-- ENDIF !topics.length -->
</ul>
