<div data-sort="{sort}">
  <div class="mb-3">
    <label class="form-label">{{tx("fte:acp.widget.sort")}}</label>
    <select class="form-select" name="sort">
      <option value="reverse">{{tx("fte:acp.widget.sort-reverse")}}</option>
      <option value="chronological">{{tx("fte:acp.widget.sort-chronological")}}</option>
      <option value="votes">{{tx("global:votes")}}</option>
      <option value="custom">{{tx("fte:acp.widget.sort-custom")}}</option>
    </select>
  </div>

  <div class="mb-3 sort-custom">
    <button type="button" class="btn btn-primary fte-topics-sort">{{tx("fte:acp.widget.select-topics")}}</button>
  </div>

  <input type="hidden" name="sorted" />
</div>
