<!-- The lists, as slugs separated by commas. acp.js fills in a checkbox for each Global List. -->
<input type="hidden" name="slugs" value="news">

<div class="mb-3">
  <label class="form-label">{{tx("fte:acp.widget.lists")}}</label>
  <div class="fte-list-group"></div>
  <p class="form-text">{{tx("fte:acp.widget.lists-help")}}</p>
</div>

<div class="mb-3">
  <label class="form-label">{{tx("fte:display-style")}}</label>
  <select class="form-select" name="style">
    <option value="list">{{tx("fte:acp.widget.style-list")}}</option>
    <option value="porta">{{tx("fte:style-porta")}}</option>
    <option value="scout">{{tx("fte:style-scout")}}</option>
    <option value="category">{{tx("fte:style-category")}}</option>
    <option value="compact">{{tx("fte:style-compact")}}</option>
    <option value="blocks">{{tx("fte:style-blocks")}}</option>
    <option value="cards">{{tx("fte:style-cards")}}</option>
    <option value="custom">{{tx("fte:style-custom")}}</option>
  </select>
  <p class="form-text">{{tx("fte:acp.widget.style-help")}}</p>
</div>

<!-- IMPORT admin/widgets/fte-widget-sort.tpl -->

<div class="mb-3">
  <label class="form-label">{{tx("fte:acp.widget.max-topics")}}</label>
  <input class="form-control" type="number" min="1" max="50" name="max" placeholder="5"/>
</div>

<div class="fte-widget-own-style">
  <div class="mb-3">
    <label class="form-label">{{tx("fte:display-excerpt")}}</label>
    <input class="form-control" type="number" min="0" name="excerpt" placeholder="{{tx("fte:display-excerpt-none")}}"/>
    <p class="form-text">{{tx("fte:display-excerpt-help")}}</p>
  </div>

  <div class="form-check mb-2">
    <input class="form-check-input" type="checkbox" name="votes">
    <label class="form-check-label">{{tx("fte:display-votes")}}</label>
  </div>

  <div class="form-check mb-3 fte-widget-carousel">
    <input class="form-check-input" type="checkbox" name="carousel">
    <label class="form-check-label">{{tx("fte:display-carousel")}}</label>
  </div>

  <div class="fte-widget-background">
    <div class="mb-3">
      <label class="form-label">{{tx("fte:acp.widget.background-opacity")}}</label>
      <input class="form-control" name="backgroundOpacity" placeholder="1.0" type="text">
    </div>

    <div class="mb-3">
      <label class="form-label">{{tx("fte:acp.widget.background-position")}}</label>
      <select class="form-select" name="backgroundPosition">
        <option value="center">center</option>
        <option value="top">top</option>
        <option value="left">left</option>
        <option value="bottom">bottom</option>
        <option value="right">right</option>
      </select>
    </div>

    <div class="mb-3">
      <label class="form-label">{{tx("fte:acp.widget.text-shadow")}}</label>
      <input class="form-control" name="textShadow" placeholder="none" type="text">
    </div>
  </div>
</div>

<div class="mb-3 fte-widget-columns">
  <label class="form-label">{{tx("fte:acp.widget.columns")}}</label>
  <input class="form-control" type="number" min="1" max="4" name="columns" placeholder="{{tx("fte:acp.widget.columns-placeholder")}}"/>
  <p class="form-text">{{tx("fte:acp.widget.columns-help")}}</p>
</div>
