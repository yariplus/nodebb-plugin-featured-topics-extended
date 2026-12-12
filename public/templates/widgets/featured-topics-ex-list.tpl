<div data-widget="featuredTopicsExList">
  <div class="category">
  <!-- IMPORT partials/topics_list.tpl -->
  </div>
  <!-- The theme's topic list can't hold the voting buttons, so script.js moves each into its topic's row. -->
  <div component="fte/list-votes" class="hidden">
    <!-- BEGIN topics --><!-- IF topics.fteVotes -->{{topics.fteVotes}}<!-- ENDIF topics.fteVotes --><!-- END topics -->
  </div>
</div>
