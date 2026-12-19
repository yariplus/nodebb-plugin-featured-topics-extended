<div id="fte-editor">
  <div class="row">
    <div class="col-sm-12 col-md-12">
      <div class="mb-3">
        <label class="form-label" for="fte-editor-list-select">{{tx("fte:featured-topic-list")}}</label>
        <div class="input-group">
          <select id="fte-editor-list-select" class="form-select fte-editor-list-select" name="slug-select">
            {{{ each lists }}}
            <option value="{./slug}" {{{ if @first }}}selected="selected"{{{ end }}}>{./userTitle}</option>
            {{{ end }}}
          </select>
          {{{ if isSelf }}}
          <button id="fte-editor-list-add" class="btn btn-primary" type="button">{{tx("fte:new-list")}}</button>
          <button id="fte-editor-list-delete" class="btn btn-danger" type="button">{{tx("fte:delete-list")}}</button>
          {{{ end }}}
        </div>
      </div>

      <!-- IF isSelf -->
      <!-- IF theirid -->
      <div class="mb-3 form-check" id="fte-editor-list-private-group">
        <input id="fte-editor-list-private" class="form-check-input" type="checkbox"/>
        <label class="form-check-label" for="fte-editor-list-private">{{tx("fte:list-private")}}</label>
        <div class="form-text">{{tx("fte:list-private-help")}}</div>
      </div>
      <!-- ENDIF theirid -->
      <div class="mb-3">
        <label class="form-label" for="fte-editor-list-autofeature">{{tx("fte:autofeature-categories")}}</label>
        <!-- Filled in by featured.js with NodeBB's category filter dropdown. -->
        <div id="fte-editor-list-autofeature"></div>
      </div>
      <div class="mb-3">
        <label class="form-label" for="fte-editor-list-autofeature-tags">{{tx("fte:autofeature-tags")}}</label>
        <!-- Made a tag input by featured.js. Each change is saved. -->
        <div class="form-control p-1">
          <input id="fte-editor-list-autofeature-tags" type="text" placeholder="{{tx("fte:autofeature-tags-placeholder")}}"/>
        </div>
      </div>
      <div class="mb-3">
        <label class="form-label" for="fte-editor-list-expire">{{tx("fte:expire-days")}}</label>
        <div id="fte-editor-list-expire-group" class="dropdown">
          <button id="fte-editor-list-expire" class="btn btn-outline-secondary w-100 d-flex align-items-center justify-content-between text-start dropdown-toggle" type="button" data-bs-toggle="dropdown" aria-expanded="false">
            <span class="fte-expire-label text-truncate"></span>
            <span class="caret"></span>
          </button>
          <ul class="dropdown-menu p-1">
            <li><a class="dropdown-item rounded-1" href="#" data-days="0">{{tx("fte:expire-never")}}</a></li>
            <li><hr class="dropdown-divider"></li>
            <li><a class="dropdown-item rounded-1" href="#" data-days="1">{{tx("fte:expire-one-day")}}</a></li>
            <li><a class="dropdown-item rounded-1" href="#" data-days="3">{{tx("fte:expire-n-days", "3")}}</a></li>
            <li><a class="dropdown-item rounded-1" href="#" data-days="7">{{tx("fte:expire-n-days", "7")}}</a></li>
            <li><a class="dropdown-item rounded-1" href="#" data-days="14">{{tx("fte:expire-n-days", "14")}}</a></li>
            <li><a class="dropdown-item rounded-1" href="#" data-days="30">{{tx("fte:expire-n-days", "30")}}</a></li>
            <li><a class="dropdown-item rounded-1" href="#" data-days="90">{{tx("fte:expire-n-days", "90")}}</a></li>
            <li><a class="dropdown-item rounded-1" href="#" data-days="365">{{tx("fte:expire-n-days", "365")}}</a></li>
            <li><hr class="dropdown-divider"></li>
            <li class="px-2 py-1">
              <form class="fte-expire-custom input-group input-group-sm">
                <input class="form-control" type="number" min="1" step="1" placeholder="{{tx("fte:expire-custom")}}" aria-label="{{tx("fte:expire-custom")}}"/>
                <button class="btn btn-primary" type="submit">{{tx("fte:expire-set")}}</button>
              </form>
            </li>
          </ul>
        </div>
      </div>
      <!-- ENDIF isSelf -->

      <div class="d-flex align-items-center justify-content-between gap-2 mb-2">
        <span class="form-label mb-0">{{tx("fte:list-topics")}}</span>
        {{{ if isSelf }}}
        <select id="fte-editor-list-sort" class="form-select form-select-sm w-auto" aria-label="{{tx("fte:list-sort")}}" title="{{tx("fte:list-sort")}}">
          <option value="newest">{{tx("fte:sort-newest")}}</option>
          <option value="oldest">{{tx("fte:sort-oldest")}}</option>
          <option value="manual">{{tx("fte:sort-manual")}}</option>
        </select>
        {{{ end }}}
      </div>
      <div class="table-responsive">
      <table id="fte-editor-topics" class="table table-bordered table-striped">
        <thead>
          <tr>
            {{{ if isSelf }}}<th class="fte-w1 fte-order-col"><span class="visually-hidden">{{tx("fte:order")}}</span></th>{{{ end }}}
            <th>{{tx("fte:topic")}}</th>
            <th class="fte-m16">{{tx("fte:category")}}</th>
            <th class="fte-m16">{{tx("fte:date")}}</th>
            <th class="fte-w1" <!-- IF !isSelf -->style="display:none;"<!-- ENDIF !isSelf -->></th>
          </tr>
        </thead>
        <tbody class="fte-topic-list">
          <!-- IMPORT partials/fte-topic-list.tpl -->
        </tbody>
      </table>
      </div>
    </div>
  </div>
</div>
