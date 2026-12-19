<!-- BEGIN topics -->
<tr<!-- IF topics.expired --> class="text-muted"<!-- ENDIF topics.expired -->>
  <td>
    <a href="{config.relative_path}/topic/{topics.slug}<!-- IF topics.bookmark -->/{topics.bookmark}<!-- ENDIF topics.bookmark -->" itemprop="url">{topics.title}</a>
    <!-- IF topics.expired --><span class="badge text-bg-secondary ms-1">{{tx("fte:expired")}}</span><!-- ENDIF topics.expired -->
  </td>
  <td class="fte-m16">{topics.category.name}</td>
  <td class="fte-m16">{topics.date.full}</td>
  <td class="fte-w1" <!-- IF !isSelf -->style="display:none;"<!-- ENDIF !isSelf -->><i class="fa fa-fw fa-close" style="color:red;" data-tid="{topics.tid}"></i></td>
</tr>
<!-- END topics -->
