<!-- BEGIN topics -->
<tr data-tid="{topics.tid}"<!-- IF topics.expired --> class="text-muted"<!-- ENDIF topics.expired -->>
  {{{ if isSelf }}}
  <td class="fte-w1 fte-order-col align-middle px-1">
    <div class="d-flex align-items-center">
      <span class="fte-drag text-secondary px-1" style="cursor: grab;" title="{{tx("fte:drag-to-reorder")}}" aria-hidden="true"><i class="fa fa-fw fa-grip-vertical"></i></span>
      <div class="d-flex flex-column">
        <button class="fte-move-up btn btn-link btn-sm p-0 lh-1" type="button" title="{{tx("fte:move-up")}}" aria-label="{{tx("fte:move-up")}}"><i class="fa fa-fw fa-chevron-up"></i></button>
        <button class="fte-move-down btn btn-link btn-sm p-0 lh-1" type="button" title="{{tx("fte:move-down")}}" aria-label="{{tx("fte:move-down")}}"><i class="fa fa-fw fa-chevron-down"></i></button>
      </div>
    </div>
  </td>
  {{{ end }}}
  <td>
    {{{ if topics.stub }}}
    <span class="fst-italic text-muted">{{tx("fte:deleted-topic")}}</span>
    {{{ else }}}
    <a href="{config.relative_path}/topic/{topics.slug}<!-- IF topics.bookmark -->/{topics.bookmark}<!-- ENDIF topics.bookmark -->" itemprop="url"{{{ if topics.deleted }}} class="text-muted text-decoration-line-through"{{{ end }}}>{topics.title}</a>
    {{{ end }}}
    {{{ if topics.deleted }}}<span class="badge text-bg-danger ms-1">{{tx("fte:deleted")}}</span>{{{ end }}}
    {{{ if topics.scheduled }}}<span class="badge text-bg-info ms-1">{{tx("topic:scheduled")}}</span>{{{ end }}}
    <!-- IF topics.expired --><span class="badge text-bg-secondary ms-1">{{tx("fte:expired")}}</span><!-- ENDIF topics.expired -->
  </td>
  <td class="fte-m16">{topics.category.name}</td>
  <td class="fte-m16" data-fte-date="full" data-time="{topics.timestampISO}">{topics.date.full}</td>
  <td class="fte-w1" <!-- IF !isSelf -->style="display:none;"<!-- ENDIF !isSelf -->><button type="button" class="fte-remove btn btn-link btn-sm p-0 lh-1 text-danger" title="{{tx("fte:remove-topic")}}" aria-label="{{tx("fte:remove-topic")}}"><i class="fa fa-fw fa-close"></i></button></td>
</tr>
<!-- END topics -->
