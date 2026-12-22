<!-- IF paginator -->
<div class="section sectionMain">
  <div class="PageNav">
    <nav>
      <!-- IF prevpage -->
      <a href="{config.relative_path}{featuredRoute}{prevpage}{pageQuery}" class="btn btn-light border">&lt; {{tx("global:pagination.previouspage")}}</a>
      <!-- ENDIF prevpage -->

      <!-- BEGIN pages -->
      <!-- IF pages.separator --><span class="px-1">&hellip;</span><!-- ELSE --><a href="{config.relative_path}{featuredRoute}{pages.number}{pageQuery}" class="btn <!-- IF pages.currentPage -->btn-primary<!-- ELSE -->btn-light border<!-- ENDIF pages.currentPage -->">{pages.number}</a><!-- ENDIF pages.separator -->
      <!-- END pages -->

      <!-- IF nextpage -->
      <a href="{config.relative_path}{featuredRoute}{nextpage}{pageQuery}" class="btn btn-light border">{{tx("global:pagination.nextpage")}} &gt;</a>
      <!-- ENDIF nextpage -->
    </nav>
  </div>
</div>
<!-- ENDIF paginator -->
<!-- IF infiniteScroll -->
<!-- The next page is loaded when this scrolls into view, by script.js. -->
<div component="fte/infinite" class="w-100 text-center text-muted py-3" data-route="{featuredRoute}" data-query="{pageQuery}" data-next="<!-- IF nextpage -->{nextpage}<!-- ENDIF nextpage -->"></div>
<!-- ENDIF infiniteScroll -->
