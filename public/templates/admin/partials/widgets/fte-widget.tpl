<!-- The lists, as slugs separated by commas. acp.js fills in a dropdown of the
     Global Lists next to the buttons. Menu items are buttons: NodeBB's widget
     page takes over clicks on links in dropdowns. -->
<input type="hidden" name="slugs" value="news">
<!-- on: several lists, side by side as columns. -->
<input type="hidden" name="multiple">

<div class="mb-3">
  <label class="form-label">{{tx("fte:acp.widget.lists")}}</label>
  <div class="d-flex gap-1 fte-list-row">
    <div class="fte-list-group flex-grow-1" style="min-width:0" data-missing="{{tx("fte:acp.widget.list-missing")}}"></div>
    <button type="button" class="btn btn-outline-secondary fte-list-columns" data-bs-toggle="tooltip" title="{{tx("fte:acp.widget.columns-toggle")}}" aria-label="{{tx("fte:acp.widget.columns-toggle")}}" aria-pressed="false"><i class="fa fa-fw fa-table-columns"></i></button>
    <a class="btn btn-outline-secondary" href="{config.relative_path}/featured?edit" target="_blank" data-bs-toggle="tooltip" title="{{tx("fte:acp.edit-lists")}}" aria-label="{{tx("fte:acp.edit-lists")}}"><i class="fa fa-fw fa-pen-to-square"></i></a>
  </div>
</div>

<div class="mb-3 fte-widget-columns">
  <label class="form-label">{{tx("fte:acp.widget.columns")}}</label>
  <input class="form-control" type="number" min="1" max="4" name="columns" placeholder="{{tx("fte:acp.widget.columns-placeholder")}}"/>
  <p class="form-text">{{tx("fte:acp.widget.columns-help")}}</p>
</div>

<!-- The display settings, as the list editor has them. Each left at Default is the list's own. -->
<div class="mb-3">
  <label class="form-label">{{tx("fte:display-style")}}</label>
  <div class="d-flex gap-1">
    <select class="form-select" name="style">
      <option value="list">{{tx("fte:acp.widget.default")}}</option>
      <option value="porta">{{tx("fte:style-porta")}}</option>
      <option value="scout">{{tx("fte:style-scout")}}</option>
      <option value="category">{{tx("fte:style-category")}}</option>
      <option value="compact">{{tx("fte:style-compact")}}</option>
      <option value="blocks">{{tx("fte:style-blocks")}}</option>
      <option value="cards">{{tx("fte:style-cards")}}</option>
    </select>
    <button type="button" class="btn btn-outline-secondary fte-list-preview" data-bs-toggle="tooltip" title="{{tx("fte:acp.widget.preview")}}" aria-label="{{tx("fte:acp.widget.preview")}}"><i class="fa fa-fw fa-eye"></i></button>
  </div>
</div>

<div class="mb-3">
  <label class="form-label">{{tx("fte:display-excerpt")}}</label>
  <div class="dropdown fte-pick">
    <input type="hidden" name="excerpt"/>
    <button class="btn btn-outline-secondary w-100 d-flex align-items-center justify-content-between text-start dropdown-toggle" type="button" data-bs-toggle="dropdown" data-bs-auto-close="outside" aria-expanded="false">
      <span class="fte-pick-label text-truncate"></span>
      <span class="caret"></span>
    </button>
    <ul class="dropdown-menu p-1 w-100">
      <li><button type="button" class="dropdown-item rounded-1" data-value="">{{tx("fte:acp.widget.default")}}</button></li>
      <li><hr class="dropdown-divider"></li>
      <li><button type="button" class="dropdown-item rounded-1" data-value="0">{{tx("fte:display-excerpt-none")}}</button></li>
      <li><button type="button" class="dropdown-item rounded-1" data-value="100">100</button></li>
      <li><button type="button" class="dropdown-item rounded-1" data-value="200">200</button></li>
      <li><button type="button" class="dropdown-item rounded-1" data-value="300">300</button></li>
      <li><button type="button" class="dropdown-item rounded-1" data-value="500">500</button></li>
      <li><button type="button" class="dropdown-item rounded-1" data-value="800">800</button></li>
      <li><button type="button" class="dropdown-item rounded-1" data-value="1000">1000</button></li>
      <li><button type="button" class="dropdown-item rounded-1" data-value="2000">2000</button></li>
      <li><hr class="dropdown-divider"></li>
      <li class="px-2 py-1">
        <div class="fte-pick-custom input-group input-group-sm">
          <input class="form-control" type="number" min="1" step="1" placeholder="{{tx("fte:display-excerpt-custom")}}" aria-label="{{tx("fte:display-excerpt-custom")}}"/>
          <button class="btn btn-primary" type="button">{{tx("fte:expire-set")}}</button>
        </div>
      </li>
    </ul>
  </div>
</div>

<div class="mb-3">
  <label class="form-label">{{tx("fte:display-votes")}}</label>
  <select class="form-select" name="votes">
    <option value="">{{tx("fte:acp.widget.default")}}</option>
    <option value="on">{{tx("fte:acp.widget.on")}}</option>
    <option value="off">{{tx("fte:acp.widget.off")}}</option>
  </select>
</div>

<div class="mb-3 fte-widget-carousel">
  <label class="form-label">{{tx("fte:display-carousel")}}</label>
  <select class="form-select" name="carousel">
    <option value="">{{tx("fte:acp.widget.default")}}</option>
    <option value="on">{{tx("fte:acp.widget.on")}}</option>
    <option value="off">{{tx("fte:acp.widget.off")}}</option>
  </select>
</div>

<!-- The widget's own settings. -->
<!-- IMPORT admin/partials/widgets/fte-widget-sort.tpl -->

<div class="mb-3 fte-widget-max">
  <label class="form-label">{{tx("fte:acp.widget.max-topics")}}</label>
  <input class="form-control" type="number" min="1" max="50" name="max" placeholder="5"/>
</div>

<div class="fte-widget-background">
  <div class="mb-3">
    <label class="form-label">{{tx("fte:acp.widget.background-opacity")}}</label>
    <input class="form-control" name="backgroundOpacity" placeholder="1.0" type="text">
  </div>

  <div class="mb-3">
    <label class="form-label">{{tx("fte:acp.widget.background-position")}}</label>
    <select class="form-select" name="backgroundPosition">
      <option value="center">{{tx("fte:acp.widget.position-center")}}</option>
      <option value="top">{{tx("fte:acp.widget.position-top")}}</option>
      <option value="left">{{tx("fte:acp.widget.position-left")}}</option>
      <option value="bottom">{{tx("fte:acp.widget.position-bottom")}}</option>
      <option value="right">{{tx("fte:acp.widget.position-right")}}</option>
    </select>
  </div>

  <div class="mb-3">
    <label class="form-label">{{tx("fte:acp.widget.text-shadow")}}</label>
    <input class="form-control" name="textShadow" placeholder="none" type="text">
  </div>
</div>
