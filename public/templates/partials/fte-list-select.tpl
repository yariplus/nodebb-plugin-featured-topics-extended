<div class="mb-3">
  <label class="form-label" for="fte-editor-list-select">{{tx("fte:featured-topic-list")}}</label>
  <select class="form-select fte-editor-list-select" name="slug-select">
    <!-- BEGIN lists -->
    <option value="{lists.slug}" <!-- IF @first -->selected="selected"<!-- ENDIF @first -->>{lists.userTitle}</option>
    <!-- END lists -->
  </select>
</div>
