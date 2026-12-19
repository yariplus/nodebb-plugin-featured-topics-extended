<div id="fte-editor">
  <!-- IF isSelf -->
  <div class="clearfix">
    <button id="fte-editor-list-add" class="btn btn-primary float-end ms-1">New List</button>
    <button id="fte-editor-list-delete" class="btn btn-danger float-end">Delete List</button>
  </div>
  <!-- ENDIF isSelf -->

  <div class="row">
    <div class="col-sm-12 col-md-12">
      <!-- IMPORT partials/fte-list-select.tpl -->

      <!-- IF isSelf -->
      <!-- IF theirid -->
      <div class="mb-3 form-check" id="fte-editor-list-private-group">
        <input id="fte-editor-list-private" class="form-check-input" type="checkbox"/>
        <label class="form-check-label" for="fte-editor-list-private">{{tx("fte:list-private")}}</label>
        <div class="form-text">{{tx("fte:list-private-help")}}</div>
      </div>
      <!-- ENDIF theirid -->
      <div class="mb-3">
        <label class="form-label" for="fte-editor-list-autofeature">Automatically feature new topics in these categories.</label>
        <div class="input-group">
          <input id="fte-editor-list-autofeature" class="form-control" type="text" value="{list.autoFeature}"/>
          <button id="fte-editor-list-autofeature-save" class="btn btn-success" type="button">Save</button>
        </div>
      </div>
      <div class="mb-3">
        <label class="form-label" for="fte-editor-list-autofeature-tags">Automatically feature topics with these tags.</label>
        <div class="input-group">
          <input id="fte-editor-list-autofeature-tags" class="form-control" type="text" value="{list.autoFeatureTags}" placeholder="news, announcements"/>
          <button id="fte-editor-list-autofeature-tags-save" class="btn btn-success" type="button">Save</button>
        </div>
      </div>
      <div class="mb-3">
        <label class="form-label" for="fte-editor-list-expire">Hide topics older than this many days. 0 shows every topic.</label>
        <div class="input-group">
          <input id="fte-editor-list-expire" class="form-control" type="number" min="0" step="1" value="{list.expireDays}"/>
          <button id="fte-editor-list-expire-save" class="btn btn-success" type="button">Save</button>
        </div>
      </div>
      <!-- ENDIF isSelf -->

      <label class="form-label">List Topics</label>
      <table class="table table-bordered table-striped">
        <thead>
          <tr>
            <th>Topic</th>
            <th class="fte-m16">Category</th>
            <th class="fte-m16">Date</th>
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
