<div class="acp-page-container">
	<!-- IMPORT admin/partials/settings/header.tpl -->

	<div class="row m-0">
		<div id="spy-container" class="col-12 col-md-8 px-0 mb-4" tabindex="0">
			<form role="form" id="fte-admin-page">
				<div class="mb-4">
					<h5 class="fw-bold tracking-tight settings-header">Featured Topic Lists</h5>

					<p class="form-text">Topics are added to a list from the topic tools menu of a topic. Lists are created, emptied and deleted on the lists page.</p>
					<a href="{config.relative_path}/featured" class="btn btn-light border" target="_blank">Edit Featured Topic Lists</a>
				</div>

				<div class="mb-4">
					<h5 class="fw-bold tracking-tight settings-header">News Page Settings</h5>

					<div class="form-check mb-3">
						<input id="newsHideAnon" class="form-check-input" type="checkbox" data-key="newsHideAnon">
						<label for="newsHideAnon" class="form-check-label">Hide news from guests.</label>
					</div>

					<div class="mb-3">
						<label class="form-label" for="newsPageTitle">Page Title</label>
						<input data-key="newsPageTitle" type="text" id="newsPageTitle" class="form-control" placeholder="News">
					</div>

					<div class="mb-3">
						<label class="form-label" for="newsPostCharLimit">Post Character Display Limit</label>
						<input data-key="newsPostCharLimit" type="number" id="newsPostCharLimit" class="form-control" placeholder="unlimited">
					</div>

					<div class="mb-3">
						<label class="form-label" for="newsTemplate">Style</label>
						<select data-key="newsTemplate" id="newsTemplate" class="form-select">
							<option value="porta" selected="selected">Porta</option>
							<option value="Scout">Scout</option>
							<option value="custom">Custom</option>
						</select>
					</div>

					<div class="form-check mb-3">
						<input id="carousel" class="form-check-input" type="checkbox" data-key="carousel">
						<label for="carousel" class="form-check-label">Carousel Mode <small>(Not supported by all styles.)</small></label>
					</div>
				</div>

				<div class="mb-4">
					<h5 class="fw-bold tracking-tight settings-header">Custom Template</h5>

					<p class="form-text">Used when the style above is set to Custom.</p>
					<div id="template-editor" class="fte-ace"></div>
					<textarea data-key="customTemplate" class="hidden"></textarea>
				</div>
			</form>
		</div>
	</div>
</div>
