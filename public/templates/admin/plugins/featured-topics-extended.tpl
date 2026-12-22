<div class="acp-page-container">
	<!-- IMPORT admin/partials/settings/header.tpl -->

	<div class="row m-0">
		<div id="spy-container" class="col-12 col-md-8 px-0 mb-4" tabindex="0">
			<form role="form" id="fte-admin-page" autocomplete="off">
				<div class="mb-4">
					<h5 class="fw-bold tracking-tight settings-header">{{tx("fte:acp.lists")}}</h5>

					<p class="form-text">{{tx("fte:acp.lists-help")}}</p>
					<a href="{config.relative_path}/featured?edit" class="btn btn-light border mb-3" target="_blank">{{tx("fte:acp.edit-lists")}}</a>

					<div class="form-check">
						<input id="userCustomTemplates" class="form-check-input" type="checkbox" name="userCustomTemplates">
						<label for="userCustomTemplates" class="form-check-label">{{tx("fte:acp.user-custom-templates")}}</label>
						<p class="form-text">{{tx("fte:acp.user-custom-templates-help")}}</p>
					</div>

					<div class="form-check">
						<input id="featuredStaffOnly" class="form-check-input" type="checkbox" name="featuredStaffOnly">
						<label for="featuredStaffOnly" class="form-check-label">{{tx("fte:acp.featured-staff-only")}}</label>
						<p class="form-text">{{tx("fte:acp.featured-staff-only-help")}}</p>
					</div>

					<div class="mt-3">
						<label class="form-label" for="userListTopicsMax">{{tx("fte:acp.user-list-topics-max")}}</label>
						<input id="userListTopicsMax" name="userListTopicsMax" type="number" min="1" max="10000" step="1" class="form-control" placeholder="500">
						<p class="form-text">{{tx("fte:acp.user-list-topics-max-help")}}</p>
					</div>
				</div>

				<div class="mb-4">
					<h5 class="fw-bold tracking-tight settings-header">{{tx("fte:acp.news-settings")}}</h5>

					<div class="form-check mb-3">
						<input id="newsHideAnon" class="form-check-input" type="checkbox" name="newsHideAnon">
						<label for="newsHideAnon" class="form-check-label">{{tx("fte:acp.hide-anon")}}</label>
					</div>

					<div class="form-check mb-3">
						<input id="newsCountViews" class="form-check-input" type="checkbox" name="newsCountViews">
						<label for="newsCountViews" class="form-check-label">{{tx("fte:acp.count-views")}}</label>
					</div>

					<div class="mb-3">
						<label class="form-label" for="newsPageTitle">{{tx("fte:acp.page-title")}}</label>
						<input name="newsPageTitle" type="text" id="newsPageTitle" class="form-control" placeholder="{{tx("fte:news")}}">
					</div>

				</div>

			</form>
		</div>
	</div>
</div>
