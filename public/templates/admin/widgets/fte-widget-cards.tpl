<!-- IMPORT admin/widgets/fte-widget.tpl -->

<div class="mb-3">
  <label class="form-label">{{tx("fte:acp.widget.background-opacity")}}</label>
  <input class="form-control" name="backgroundOpacity" placeholder="1.0" type="text">
</div>

<div class="mb-3">
  <label class="form-label">{{tx("fte:acp.widget.background-size")}}</label>
  <select class="form-select" name="backgroundSize">
    <option value="cover">cover</option>
  </select>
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
