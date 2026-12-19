<div data-widget="featuredTopicsExColumns" class="row g-3 fte-columns">
  <!-- BEGIN lists -->
  <div class="{columnClass}">
    <div class="card h-100">
      <h5 class="card-header fs-6 fw-semibold">
        <!-- IF lists.url --><a href="{config.relative_path}{lists.url}" class="text-reset">{lists.title}</a><!-- ELSE -->{lists.title}<!-- ENDIF lists.url -->
      </h5>
      <ul class="list-group list-group-flush">
        <!-- BEGIN lists.topics -->
        <li class="list-group-item d-flex gap-2 align-items-start" data-tid="{lists.topics.tid}">
          <!-- IF lists.topics.thumb -->
          <a href="{config.relative_path}/topic/{lists.topics.slug}" class="flex-shrink-0"><img class="avatar avatar-sm rounded-1 not-responsive" src="{lists.topics.thumb}" alt=""></a>
          <!-- ELSE -->
          <a href="<!-- IF lists.topics.user.userslug -->{config.relative_path}/user/{lists.topics.user.userslug}<!-- ELSE -->#<!-- ENDIF lists.topics.user.userslug -->" class="flex-shrink-0 text-decoration-none">{{buildAvatar(lists.topics.user, "24px", true)}}</a>
          <!-- ENDIF lists.topics.thumb -->
          <div class="flex-grow-1 text-break">
            <a href="{config.relative_path}/topic/{lists.topics.slug}" class="fw-semibold">{lists.topics.title}</a>
            <div class="small text-muted">
              {lists.topics.user.username} &middot; <span class="timeago" title="{lists.topics.timestampISO}"></span>
              <!-- IF lists.topics.fteVotes --><span class="ms-2">{{lists.topics.fteVotes}}</span><!-- ENDIF lists.topics.fteVotes -->
            </div>
          </div>
        </li>
        <!-- END lists.topics -->
        <!-- IF !lists.topics.length -->
        <li class="list-group-item text-muted small">{{tx("fte:no-topics")}}</li>
        <!-- ENDIF !lists.topics.length -->
      </ul>
    </div>
  </div>
  <!-- END lists -->
</div>
