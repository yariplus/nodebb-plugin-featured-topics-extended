<div id="fte-editor">
  <div class="row">
    <div class="col-sm-12 col-md-12">
      <div class="mb-3 fte-editor-list">
        <label class="form-label" for="fte-editor-list-select">{{tx("fte:featured-topic-list")}}</label>
        <div class="d-flex flex-wrap gap-2">
          <div class="input-group flex-nowrap fte-editor-list-group">
            <select id="fte-editor-list-select" class="form-select fte-editor-list-select" name="slug-select">
              {{{ each lists }}}
              <option value="{./slug}" {{{ if @first }}}selected="selected"{{{ end }}}>{./userTitle}</option>
              {{{ end }}}
            </select>
            <a id="fte-editor-list-view" class="btn btn-primary" href="#" data-bs-toggle="tooltip" title="{{tx("fte:view-list")}}" aria-label="{{tx("fte:view-list")}}"><i class="fa fa-fw fa-eye"></i></a>
          </div>
          {{{ if isSelf }}}
          <div class="d-flex gap-2">
            <button id="fte-editor-list-add" class="btn btn-success" type="button">{{tx("fte:new-list")}}</button>
            <button id="fte-editor-list-delete" class="btn btn-danger" type="button">{{tx("fte:delete-list")}}</button>
          </div>
          {{{ end }}}
        </div>
      </div>

      <!-- IF isSelf -->
      <div class="mb-3">
        <label class="form-label" for="fte-editor-list-description">{{tx("fte:list-description")}}</label>
        <textarea id="fte-editor-list-description" class="form-control" rows="2" maxlength="300"></textarea>
        <div class="form-text">{{tx("fte:list-description-help")}}</div>
      </div>
      <!-- IF theirid -->
      <div class="mb-3 form-check" id="fte-editor-list-private-group">
        <input id="fte-editor-list-private" class="form-check-input" type="checkbox"/>
        <label class="form-check-label" for="fte-editor-list-private">{{tx("fte:list-private")}}</label>
        <div class="form-text">{{tx("fte:list-private-help")}}</div>
      </div>
      <!-- ENDIF theirid -->
      <!-- IF !theirid -->
      <div class="mb-3">
        <label class="form-label" for="fte-editor-list-access">{{tx("fte:list-access")}}</label>
        <select id="fte-editor-list-access" class="form-select">
          <option value="all">{{tx("fte:list-access-all")}}</option>
          <option value="registered">{{tx("fte:list-access-registered")}}</option>
          <option value="staff">{{tx("fte:list-access-staff")}}</option>
        </select>
        <div class="form-text">{{tx("fte:list-access-help")}}</div>
      </div>
      <!-- ENDIF !theirid -->
      <div class="mb-3">
        <span class="form-label d-inline-block" id="fte-editor-list-autofeature-label">{{tx("fte:autofeature-categories")}}</span>
        <!-- Filled in by featured.js with NodeBB's category filter dropdown. -->
        <div id="fte-editor-list-autofeature"></div>
      </div>
      <div class="mb-3">
        <span class="form-label d-inline-block" id="fte-editor-list-autofeature-tags-label">{{tx("fte:autofeature-tags")}}</span>
        <!-- Filled in by featured.js with NodeBB's tag filter dropdown. -->
        <div id="fte-editor-list-autofeature-tags"></div>
      </div>
      <div class="mb-3">
        <label class="form-label" for="fte-editor-list-expire">{{tx("fte:expire-days")}}</label>
        <div id="fte-editor-list-expire-group" class="dropdown">
          <button id="fte-editor-list-expire" class="btn btn-outline-secondary w-100 d-flex align-items-center justify-content-between text-start dropdown-toggle" type="button" data-bs-toggle="dropdown" data-bs-auto-close="outside" aria-expanded="false">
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
              <form class="fte-expire-custom">
                <div class="input-group input-group-sm">
                  <input class="form-control" type="number" min="1" step="1" placeholder="{{tx("fte:expire-custom")}}" aria-label="{{tx("fte:expire-custom")}}"/>
                  <button class="btn btn-primary" type="submit">{{tx("fte:expire-set")}}</button>
                </div>
              </form>
            </li>
          </ul>
        </div>
      </div>

      <fieldset id="fte-editor-display" class="border rounded p-3 mb-3">
        <legend class="form-label fs-6 fw-semibold float-none w-auto px-1 mb-0">{{tx("fte:display")}}</legend>
        <div class="row g-3 mt-0">
          <div class="col-sm-6">
            <label class="form-label" for="fte-display-style">{{tx("fte:display-style")}}</label>
            <select id="fte-display-style" class="form-select" data-field="style">
              <option value="porta">{{tx("fte:style-porta")}}</option>
              <option value="scout">{{tx("fte:style-scout")}}</option>
              <option value="category">{{tx("fte:style-category")}}</option>
              <option value="compact">{{tx("fte:style-compact")}}</option>
              <option value="blocks">{{tx("fte:style-blocks")}}</option>
              <option value="cards">{{tx("fte:style-cards")}}</option>
              {{{ if canUseCustom }}}<option value="custom">{{tx("fte:style-custom")}}</option>{{{ end }}}
            </select>
          </div>
          <div class="col-sm-6">
            <label class="form-label" for="fte-display-paginator">{{tx("fte:display-paginator")}}</label>
            <select id="fte-display-paginator" class="form-select" data-field="paginator">
              <option value="full">{{tx("fte:paginator-full")}}</option>
              <option value="simple">{{tx("fte:paginator-simple")}}</option>
              <option value="infinite">{{tx("fte:paginator-infinite")}}</option>
              <option value="none">{{tx("fte:paginator-none")}}</option>
            </select>
          </div>
          <div class="col-sm-6 fte-display-per-page">
            <label class="form-label" for="fte-display-per-page">{{tx("fte:display-per-page")}}</label>
            <div class="dropdown fte-pick" data-pick="perPage">
              <input type="hidden" data-field="perPage"/>
              <button id="fte-display-per-page" class="btn btn-outline-secondary w-100 d-flex align-items-center justify-content-between text-start dropdown-toggle" type="button" data-bs-toggle="dropdown" data-bs-auto-close="outside" aria-expanded="false">
                <span class="fte-pick-label text-truncate"></span>
                <span class="caret"></span>
              </button>
              <ul class="dropdown-menu p-1 w-100">
              <li><a class="dropdown-item rounded-1" href="#" data-value="3">3</a></li>
              <li><a class="dropdown-item rounded-1" href="#" data-value="5">5</a></li>
              <li><a class="dropdown-item rounded-1" href="#" data-value="10">10</a></li>
              <li><a class="dropdown-item rounded-1" href="#" data-value="20">20</a></li>
              <li><a class="dropdown-item rounded-1" href="#" data-value="50">50</a></li>
              <li><hr class="dropdown-divider"></li>
              <li class="px-2 py-1">
                <form class="fte-pick-custom">
                  <div class="input-group input-group-sm">
                    <input class="form-control" type="number" min="1" max="100" step="1" placeholder="{{tx("fte:display-per-page-custom")}}" aria-label="{{tx("fte:display-per-page-custom")}}"/>
                    <button class="btn btn-primary" type="submit">{{tx("fte:expire-set")}}</button>
                  </div>
                </form>
              </li>
              </ul>
            </div>
          </div>
          <div class="col-sm-6 fte-display-excerpt">
            <label class="form-label" for="fte-display-excerpt">{{tx("fte:display-excerpt")}}</label>
            <div class="dropdown fte-pick" data-pick="excerpt">
              <input type="hidden" data-field="excerpt"/>
              <button id="fte-display-excerpt" class="btn btn-outline-secondary w-100 d-flex align-items-center justify-content-between text-start dropdown-toggle" type="button" data-bs-toggle="dropdown" data-bs-auto-close="outside" aria-expanded="false">
                <span class="fte-pick-label text-truncate"></span>
                <span class="caret"></span>
              </button>
              <ul class="dropdown-menu p-1 w-100">
              <li><a class="dropdown-item rounded-1" href="#" data-value="0">{{tx("fte:display-excerpt-none")}}</a></li>
              <li><hr class="dropdown-divider"></li>
              <li><a class="dropdown-item rounded-1" href="#" data-value="100">100</a></li>
              <li><a class="dropdown-item rounded-1" href="#" data-value="200">200</a></li>
              <li><a class="dropdown-item rounded-1" href="#" data-value="300">300</a></li>
              <li><a class="dropdown-item rounded-1" href="#" data-value="500">500</a></li>
              <li><a class="dropdown-item rounded-1" href="#" data-value="800">800</a></li>
              <li><a class="dropdown-item rounded-1" href="#" data-value="1000">1000</a></li>
              <li><a class="dropdown-item rounded-1" href="#" data-value="2000">2000</a></li>
              <li><hr class="dropdown-divider"></li>
              <li class="px-2 py-1">
                <form class="fte-pick-custom">
                  <div class="input-group input-group-sm">
                    <input class="form-control" type="number" min="1" max="100000" step="1" placeholder="{{tx("fte:display-excerpt-custom")}}" aria-label="{{tx("fte:display-excerpt-custom")}}"/>
                    <button class="btn btn-primary" type="submit">{{tx("fte:expire-set")}}</button>
                  </div>
                </form>
              </li>
              </ul>
            </div>
          </div>
          <div class="col-12 d-flex flex-wrap gap-4">
            <div class="form-check form-switch">
              <input id="fte-display-votes" class="form-check-input" type="checkbox" role="switch" data-field="votes"/>
              <label class="form-check-label" for="fte-display-votes">{{tx("fte:display-votes")}}</label>
            </div>
            <div class="form-check form-switch fte-display-carousel">
              <input id="fte-display-carousel" class="form-check-input" type="checkbox" role="switch" data-field="carousel"/>
              <label class="form-check-label" for="fte-display-carousel">{{tx("fte:display-carousel")}}</label>
            </div>
          </div>
          {{{ if canUseCustom }}}
          <div class="col-12 fte-display-custom">
            <label class="form-label" for="fte-display-template">{{tx("fte:display-custom-template")}}</label>
            <textarea id="fte-display-template" class="form-control font-monospace" rows="10" spellcheck="false"></textarea>
            <div class="form-text">{{tx("fte:display-custom-template-help")}}</div>
            <div class="form-text"><code>{{{ each customFields }}}&#123;{@value}&#125; {{{ end }}}&#123;&#123;topics.post.content&#125;&#125; &#123;&#123;topics.fteVotes&#125;&#125;</code></div>
            <div class="form-text">{{tx("fte:display-custom-template-help-votes")}}</div>
            {{{ if isAdmin }}}
            <div class="form-text">{{tx("fte:display-custom-template-help-between")}}</div>
            {{{ end }}}
            <button id="fte-display-template-save" class="btn btn-primary btn-sm mt-2" type="button">{{tx("fte:display-custom-template-save")}}</button>
          </div>
          {{{ end }}}
        </div>
      </fieldset>
      <!-- ENDIF isSelf -->

      <div class="d-flex align-items-center justify-content-between gap-2 mb-2">
        <span class="form-label mb-0">{{tx("fte:list-topics")}}</span>
        {{{ if isSelf }}}
        <select id="fte-editor-list-sort" class="form-select form-select-sm w-auto" aria-label="{{tx("fte:list-sort")}}" title="{{tx("fte:list-sort")}}">
          <option value="newest">{{tx("fte:sort-newest")}}</option>
          <option value="oldest">{{tx("fte:sort-oldest")}}</option>
          <option value="votes">{{tx("fte:sort-votes")}}</option>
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
