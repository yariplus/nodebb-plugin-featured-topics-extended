<div class="acp-page-container">
	<!-- IMPORT admin/partials/settings/header.tpl -->

	<div class="row m-0">
		<div id="spy-container" class="col-12 col-md-8 px-0 mb-4" tabindex="0">
			<form role="form" id="fte-admin-page">
				<div class="mb-4">
					<h5 class="fw-bold tracking-tight settings-header">{{tx("fte:acp.lists")}}</h5>

					<p class="form-text">{{tx("fte:acp.lists-help")}}</p>
					<a href="{config.relative_path}/featured" class="btn btn-light border" target="_blank">{{tx("fte:acp.edit-lists")}}</a>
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

					<div class="mb-3">
						<label class="form-label" for="newsPostCharLimit">{{tx("fte:acp.char-limit")}}</label>
						<input name="newsPostCharLimit" type="number" min="0" id="newsPostCharLimit" class="form-control" placeholder="{{tx("fte:acp.char-limit-placeholder")}}" value="800">
						<p class="form-text">{{tx("fte:acp.char-limit-help")}}</p>
					</div>

					<div class="mb-3">
						<label class="form-label" for="newsTopicsPerPage">{{tx("fte:acp.per-page")}}</label>
						<input name="newsTopicsPerPage" type="number" min="1" max="100" id="newsTopicsPerPage" class="form-control" placeholder="5">
						<p class="form-text">{{tx("fte:acp.per-page-help")}}</p>
					</div>

					<div class="mb-3">
						<label class="form-label" for="newsPaginator">{{tx("fte:acp.paginator")}}</label>
						<select name="newsPaginator" id="newsPaginator" class="form-select">
							<option value="full">{{tx("fte:acp.paginator-full")}}</option>
							<option value="simple">{{tx("fte:acp.paginator-simple")}}</option>
							<option value="infinite">{{tx("fte:acp.paginator-infinite")}}</option>
							<option value="none">{{tx("fte:acp.paginator-none")}}</option>
						</select>
					</div>

					<div class="mb-3">
						<label class="form-label" for="newsTemplate">{{tx("fte:acp.style")}}</label>
						<select name="newsTemplate" id="newsTemplate" class="form-select">
							<option value="porta" selected="selected">Porta</option>
							<option value="Scout">Scout</option>
							<option value="custom">{{tx("fte:acp.style-custom")}}</option>
						</select>
					</div>

					<div class="form-check mb-3">
						<input id="carousel" class="form-check-input" type="checkbox" name="carousel">
						<label for="carousel" class="form-check-label">{{tx("fte:acp.carousel")}} <small>{{tx("fte:acp.carousel-help")}}</small></label>
					</div>
				</div>

				<div class="mb-4">
					<h5 class="fw-bold tracking-tight settings-header">{{tx("fte:acp.votes")}}</h5>

					<p class="form-text">{{tx("fte:acp.votes-help")}} <code>&#123;&#123;topics.fteVotes&#125;&#125;</code></p>
					<div class="form-check mb-2">
						<input id="votesNewsPorta" class="form-check-input" type="checkbox" name="votesNewsPorta">
						<label for="votesNewsPorta" class="form-check-label">{{tx("fte:acp.votes-news-porta")}}</label>
					</div>
					<div class="form-check mb-2">
						<input id="votesNewsScout" class="form-check-input" type="checkbox" name="votesNewsScout">
						<label for="votesNewsScout" class="form-check-label">{{tx("fte:acp.votes-news-scout")}}</label>
					</div>
					<div class="form-check mb-2">
						<input id="votesNewsCustom" class="form-check-input" type="checkbox" name="votesNewsCustom">
						<label for="votesNewsCustom" class="form-check-label">{{tx("fte:acp.votes-news-custom")}}</label>
					</div>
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

				<div class="mb-4">
					<h5 class="fw-bold tracking-tight settings-header">{{tx("fte:acp.custom-template")}}</h5>

					<p class="form-text">{{tx("fte:acp.custom-template-help")}}</p>
					<div id="template-editor" class="fte-ace"></div>
					<textarea name="customTemplate" class="hidden"></textarea>
				</div>
			</form>
		</div>
	</div>
</div>
