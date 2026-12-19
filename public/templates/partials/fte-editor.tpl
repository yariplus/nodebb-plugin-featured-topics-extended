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
        <div class="input-group">
          <input id="fte-editor-list-autofeature-tags" class="form-control" type="text" value="{list.autoFeatureTags}" placeholder="news, announcements"/>
          <button id="fte-editor-list-autofeature-tags-save" class="btn btn-success" type="button">{{tx("global:save")}}</button>
        </div>
      </div>
      <div class="mb-3">
        <label class="form-label" for="fte-editor-list-expire">{{tx("fte:expire-days")}}</label>
        <div class="input-group">
          <input id="fte-editor-list-expire" class="form-control" type="number" min="0" step="1" value="{list.expireDays}"/>
          <button id="fte-editor-list-expire-save" class="btn btn-success" type="button">{{tx("global:save")}}</button>
        </div>
      </div>
      <!-- ENDIF isSelf -->

      <label class="form-label">{{tx("fte:list-topics")}}</label>
      <table class="table table-bordered table-striped">
        <thead>
          <tr>
            <th>{{tx("fte:topic")}}</th>
            <th class="fte-m16">{{tx("fte:category")}}</th>
            <th class="fte-m16">{{tx("fte:date")}}</th>
            <th class="fte-w1" <!-- IF !isSelf -->style="display:none;"<!-- ENDIF !isSelf -->></th>
          </tr>
        </thead>
        <tbody class="fte-topic-list">
          <!-- IMPORT partials/fte-topic-list.tpl -->
        </tbody>
        <tfoot>
          <tr>
            <td colspan="4">
              <button class="btn btn-light border fte-topics-list-prev" type="button" style="float:left;">&lt;</button>
              <button class="btn btn-light border fte-topics-list-next" type="button" style="float:right;">&gt;</button>
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  </div>
</div>
