<div data-sort="{sort}">
  <div class="mb-3">
    <label class="form-label">{{tx("fte:acp.widget.sort")}}</label>
    <select class="form-select" name="sort">
      <option value="reverse">{{tx("fte:acp.widget.default")}}</option>
      <option value="newest">{{tx("fte:sort-newest")}}</option>
      <option value="chronological">{{tx("fte:sort-oldest")}}</option>
      <option value="votes">{{tx("fte:sort-votes")}}</option>
      <option value="custom">{{tx("fte:acp.widget.sort-custom")}}</option>
    </select>
  </div>

  <div class="mb-3 sort-custom">
    <button type="button" class="btn btn-primary fte-topics-sort">{{tx("fte:acp.widget.select-topics")}}</button>
  </div>

  <!-- The picked topics, and the list they were picked from. -->
  <input type="hidden" name="sorted" />
  <input type="hidden" name="sortedList" />
</div>
