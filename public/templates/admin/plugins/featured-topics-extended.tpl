<div class="acp-page-container">
	<!-- IMPORT admin/partials/settings/header.tpl -->

	<div class="row m-0">
		<div id="spy-container" class="col-12 col-md-8 px-0 mb-4" tabindex="0">
			<form role="form" id="fte-admin-page">
				<div class="mb-4">
					<h5 class="fw-bold tracking-tight settings-header">{{tx("fte:acp.lists")}}</h5>

					<p class="form-text">{{tx("fte:acp.lists-help")}}</p>
					<a href="{config.relative_path}/featured" class="btn btn-light border mb-3" target="_blank">{{tx("fte:acp.edit-lists")}}</a>

					<div class="form-check">
						<input id="userCustomTemplates" class="form-check-input" type="checkbox" name="userCustomTemplates">
						<label for="userCustomTemplates" class="form-check-label">{{tx("fte:acp.user-custom-templates")}}</label>
						<p class="form-text">{{tx("fte:acp.user-custom-templates-help")}}</p>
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

				<div class="mb-4">
					<h5 class="fw-bold tracking-tight settings-header">{{tx("fte:acp.votes")}}</h5>

					<p class="form-text">{{tx("fte:acp.votes-help")}}</p>
					<div class="form-check mb-2">
						<input id="votesBlocks" class="form-check-input" type="checkbox" name="votesBlocks">
						<label for="votesBlocks" class="form-check-label">{{tx("fte:acp.votes-blocks")}}</label>
					</div>
					<div class="form-check mb-2">
						<input id="votesCards" class="form-check-input" type="checkbox" name="votesCards">
						<label for="votesCards" class="form-check-label">{{tx("fte:acp.votes-cards")}}</label>
					</div>
					<div class="form-check mb-2">
						<input id="votesList" class="form-check-input" type="checkbox" name="votesList">
						<label for="votesList" class="form-check-label">{{tx("fte:acp.votes-list")}}</label>
					</div>
					<div class="form-check mb-2">
						<input id="votesSidebar" class="form-check-input" type="checkbox" name="votesSidebar">
						<label for="votesSidebar" class="form-check-label">{{tx("fte:acp.votes-sidebar")}}</label>
					</div>
					<div class="form-check mb-2">
						<input id="votesColumns" class="form-check-input" type="checkbox" name="votesColumns">
						<label for="votesColumns" class="form-check-label">{{tx("fte:acp.votes-columns")}}</label>
					</div>
				</div>

			</form>
		</div>
	</div>
</div>
