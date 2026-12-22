<div data-widget="featuredTopicsExList"{{{ if isPage }}} data-fte-list{{{ end }}}>
  <div class="category">
  <!-- IMPORT partials/topics_list.tpl -->
  </div>
  <!-- IF !topics.length --><p class="text-muted small mb-0">{{tx("fte:no-topics")}}</p><!-- ENDIF !topics.length -->
  <!-- The theme's topic list can't hold the voting buttons, so script.js moves each into its topic's row. -->
  <div component="fte/list-votes" class="hidden">
    <!-- BEGIN topics --><!-- IF topics.fteVotes -->{{topics.fteVotes}}<!-- ENDIF topics.fteVotes --><!-- END topics -->
  </div>
</div>
