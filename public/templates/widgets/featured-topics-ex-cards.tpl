<div data-widget="featuredTopicsExCards" class="featuredTopicsExCards">
  <div class="row"{{{ if isPage }}} data-fte-items{{{ end }}} itemscope itemtype="http://www.schema.org/ItemList">
  <!-- BEGIN topics -->
    <li class="fte-card-item category-item" data-tid="{topics.tid}" data-cid="{topics.category.cid}" style="text-shadow:{textShadow};">
      <meta itemprop="name" content="{topics.category.name}">

      <a style="color: {topics.category.color};" href="{config.relative_path}/topic/{topics.slug}" itemprop="url">
        <div class="recent-card">
          <div class="bg" style="opacity:{backgroundOpacity};background-size:{backgroundSize};background-position:{backgroundPosition};<!-- IF topics.imageurl -->background-image: url('{topics.imageurl}');<!-- ELSE --><!-- IF topics.category.backgroundImage -->background-image: url({topics.category.backgroundImage});<!-- ENDIF topics.category.backgroundImage --><!-- ENDIF topics.imageurl --><!-- IF topics.category.bgColor -->background-color: {topics.category.bgColor};<!-- ENDIF topics.category.bgColor -->"></div>
          <div class="topic-info" style="color: {topics.category.color};">
            <span class="h4" itemprop="description">{topics.title}</span>
            <br>
            <span class="description"><strong>{topics.category.name}</strong> <span class="timeago" title="<!-- IF topics.teaser.timestampISO -->{topics.teaser.timestampISO}<!-- ELSE -->{topics.timestampISO}<!-- ENDIF topics.teaser.timestampISO -->"></span></span>
          </div>

          <div class="post-count" style="color: {topics.category.color};">
            <span>{topics.postcount}</span>
          </div>

          <!-- IF topics.category.icon -->
          <div class="icon">
            <i class="fa {topics.category.icon}"></i>
          </div>
          <!-- ENDIF topics.category.icon -->
        </div>
      </a>
      <!-- IF topics.fteVotes --><div class="fte-card-votes text-center py-1">{{topics.fteVotes}}</div><!-- ENDIF topics.fteVotes -->
    </li>
  <!-- END topics -->
  </div>
  <!-- IF !topics.length --><p class="text-muted small mb-0">{{tx("fte:no-topics")}}</p><!-- ENDIF !topics.length -->
</div>
