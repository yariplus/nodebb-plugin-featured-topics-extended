<!-- IF paginator -->
<div class="section sectionMain">
  <div class="PageNav">
    <nav>
      <!-- IF prevpage -->
      <a href="{config.relative_path}{featuredRoute}{prevpage}" class="btn btn-light border">&lt; Previous Page</a>
      <!-- ENDIF prevpage -->

      <!-- BEGIN pages -->
      <a href="{config.relative_path}{featuredRoute}{pages.number}" class="btn <!-- IF pages.currentPage -->btn-primary<!-- ELSE -->btn-light border<!-- ENDIF pages.currentPage -->">{pages.number}</a>
      <!-- END pages -->

      <!-- IF nextpage -->
      <a href="{config.relative_path}{featuredRoute}{nextpage}" class="btn btn-light border">Next Page &gt;</a>
      <!-- ENDIF nextpage -->
    </nav>
  </div>
</div>
<!-- ENDIF paginator -->
