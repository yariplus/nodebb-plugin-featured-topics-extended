<div class="fte-theme-porta"{{{ if isPage }}} data-fte-items{{{ end }}}>
  <!-- BEGIN topics -->
  <div class="topic section sectionMain recentNews" tid="{topics.tid}">
    <div class="posts">
      <div class="primaryContent leftDate">

        <div class="subHeading">
          <div class="newsPosted">
            <a href="{config.relative_path}/topic/{topics.slug}" data-fte-date="start" data-time="{topics.timestampISO}">{topics.date.start}</a>
          </div>
          <a href="{config.relative_path}/topic/{topics.slug}" class="newsTitle">{topics.title}</a>
        </div>

        <div class="newsDate">
          <div class="newsMonth" data-fte-date="month" data-time="{topics.timestampISO}">{topics.date.month}</div>
          <div class="newsDay" data-fte-date="day" data-time="{topics.timestampISO}">{topics.date.date}</div>
        </div>

        <div class="user-img-container">
          <!-- IF topics.imageurl -->
          <img src="{topics.imageurl}" align="left" itemprop="image" />
          <!-- ELSE -->
            <a href="<!-- IF topics.user.userslug -->{config.relative_path}/user/{topics.user.userslug}<!-- ELSE -->#<!-- ENDIF topics.user.userslug -->">
            <!-- IF topics.user.picture -->
            <img component="user/picture" data-uid="{topics.user.uid}" src="{topics.user.picture}" align="left" itemprop="image" />
            <!-- ELSE -->
            <div component="user/picture" data-uid="{topics.user.uid}" class="user-icon" style="background-color: {topics.user.icon:bgColor};">{topics.user.icon:text}</div>
            <!-- ENDIF topics.user.picture -->
            <span component="user/status" class="border border-white border-2 rounded-circle status {topics.user.status}" title="{{tx(concat("global:", topics.user.status))}}" aria-label="{{tx(concat("global:", topics.user.status))}}"></span>
            </a>
          <!-- ENDIF topics.imageurl -->
        </div>

        <div class="messageContent">
          <div class="postedBy">
            <strong>
              <a href="<!-- IF topics.user.userslug -->{config.relative_path}/user/{topics.user.userslug}<!-- ELSE -->#<!-- ENDIF topics.user.userslug -->" itemprop="author" data-username="{topics.user.username}" data-uid="{topics.user.uid}">{topics.user.displayname}</a>
            </strong>

            <span class="views">({{{ if (topics.viewcount == "1") }}}{{tx("fte:one-view")}}{{{ else }}}{topics.viewcount} {{tx("global:views")}}{{{ end }}}{{{ if !reputation:disabled }}} / {{{ if (topics.post.upvotes == "1") }}}{{tx("fte:one-upvote")}}{{{ else }}}{topics.post.upvotes} {{tx("fte:upvotes")}}{{{ end }}}{{{ end }}})</span>
            <!-- IF topics.fteVotes --><span class="ms-2">{{topics.fteVotes}}</span><!-- ENDIF topics.fteVotes -->
            <span class="comments">
              <div class="new"></div>
              <a href="{config.relative_path}/topic/{topics.slug}">{{{ if (topics.replies == "1") }}}{{tx("fte:one-reply")}}{{{ else }}}{{tx("fte:replies", topics.replies)}}{{{ end }}} <i class="fa fa-comment"></i></a>
            </span>
          </div>
          <div class="content newsText">{{topics.post.content}}</div>
          <div class="clearFix"></div>
        </div>

        <div class="sectionFooter">
          <a class="btn btn-light border" href="{config.relative_path}/topic/{topics.slug}">
            <i class="fa fa-reply fa-rotate-180"></i> {{tx("fte:continue-reading")}}
          </a>
        </div>

      </div>
    </div>
  </div>

  {{{ if (@last && !moreTopics) }}}{{{ else }}}
  <div data-widget-area="contentbetween">
    {{{each widgets.contentbetween}}}
    {{widgets.contentbetween.html}}
    {{{end}}}</div>
  {{{ end }}}

  <!-- END topics -->
  <!-- IF !topics.length --><p class="text-muted small mb-0">{{tx("fte:no-topics")}}</p><!-- ENDIF !topics.length -->

</div>
