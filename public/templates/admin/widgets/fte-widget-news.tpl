<!-- IMPORT admin/widgets/fte-widget.tpl -->

<div class="mb-3">
  <label class="form-label">{{tx("fte:acp.widget.template")}}</label>
  <select class="form-select" name="template">
    <option value="porta">Porta</option>
    <option value="Scout">Scout</option>
    <option value="custom">{{tx("fte:acp.style-custom")}}</option>
  </select>
</div>

<div class="form-check">
  <input class="form-check-input" type="checkbox" name="carousel">
  <label class="form-check-label">
    {{tx("fte:acp.widget.carousel")}} <small>{{tx("fte:acp.widget.carousel-help")}}</small>
  </label>
</div>
