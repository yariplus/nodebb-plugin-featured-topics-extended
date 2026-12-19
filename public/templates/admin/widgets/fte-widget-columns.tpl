<div class="mb-3">
  <label class="form-label">{{tx("fte:acp.widget.lists")}}</label>
  <input class="form-control" type="text" name="slugs" placeholder="news, announcements"/>
  <p class="form-text">{{tx("fte:acp.widget.lists-help")}} <span class="fte-list-slugs"></span></p>
</div>

<div class="mb-3">
  <label class="form-label">{{tx("fte:acp.widget.topics-per-list")}}</label>
  <input class="form-control" type="number" min="1" max="50" name="max" placeholder="5"/>
</div>

<div class="mb-3">
  <label class="form-label">{{tx("fte:acp.widget.columns")}}</label>
  <input class="form-control" type="number" min="1" max="4" name="columns" placeholder="{{tx("fte:acp.widget.columns-placeholder")}}"/>
  <p class="form-text">{{tx("fte:acp.widget.columns-help")}}</p>
</div>
