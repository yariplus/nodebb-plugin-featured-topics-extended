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
						<input id="newsHideAnon" class="form-check-input" type="checkbox" name="newsHideAnon">
						<label for="newsHideAnon" class="form-check-label">Hide news from guests.</label>
					</div>

					<div class="form-check mb-3">
						<input id="newsCountViews" class="form-check-input" type="checkbox" name="newsCountViews">
						<label for="newsCountViews" class="form-check-label">Count a visit to the news or a blog page as a view of each topic on it.</label>
					</div>

					<div class="mb-3">
						<label class="form-label" for="newsPageTitle">Page Title</label>
						<input name="newsPageTitle" type="text" id="newsPageTitle" class="form-control" placeholder="News">
					</div>

					<div class="mb-3">
						<label class="form-label" for="newsPostCharLimit">Post Character Display Limit</label>
						<input name="newsPostCharLimit" type="number" min="0" id="newsPostCharLimit" class="form-control" placeholder="unlimited" value="800">
						<p class="form-text">Leave blank or set to 0 to show the whole post.</p>
					</div>

					<div class="mb-3">
						<label class="form-label" for="newsTopicsPerPage">Topics Per Page</label>
						<input name="newsTopicsPerPage" type="number" min="1" max="100" id="newsTopicsPerPage" class="form-control" placeholder="5">
						<p class="form-text">Also used by blog pages.</p>
					</div>

					<div class="mb-3">
						<label class="form-label" for="newsPaginator">Paginator</label>
						<select name="newsPaginator" id="newsPaginator" class="form-select">
							<option value="full">Page numbers with previous and next</option>
							<option value="simple">Previous and next only</option>
							<option value="infinite">Infinite scroll</option>
							<option value="none">Hidden</option>
						</select>
					</div>

					<div class="mb-3">
						<label class="form-label" for="newsTemplate">Style</label>
						<select name="newsTemplate" id="newsTemplate" class="form-select">
							<option value="porta" selected="selected">Porta</option>
							<option value="Scout">Scout</option>
							<option value="custom">Custom</option>
						</select>
					</div>

					<div class="form-check mb-3">
						<input id="carousel" class="form-check-input" type="checkbox" name="carousel">
						<label for="carousel" class="form-check-label">Carousel Mode <small>(Not supported by all styles.)</small></label>
					</div>
				</div>

				<div class="mb-4">
					<h5 class="fw-bold tracking-tight settings-header">Voting Buttons</h5>

					<p class="form-text">Show upvote and downvote buttons for each topic's first post. News page settings also apply to blog pages and the News widget. Custom templates show the buttons with <code>&#123;&#123;topics.fteVotes&#125;&#125;</code>.</p>
					<div class="form-check mb-2">
						<input id="votesNewsPorta" class="form-check-input" type="checkbox" name="votesNewsPorta">
						<label for="votesNewsPorta" class="form-check-label">News page, Porta style</label>
					</div>
					<div class="form-check mb-2">
						<input id="votesNewsScout" class="form-check-input" type="checkbox" name="votesNewsScout">
						<label for="votesNewsScout" class="form-check-label">News page, Scout style</label>
					</div>
					<div class="form-check mb-2">
						<input id="votesNewsCustom" class="form-check-input" type="checkbox" name="votesNewsCustom">
						<label for="votesNewsCustom" class="form-check-label">News page, Custom style</label>
					</div>
					<div class="form-check mb-2">
						<input id="votesBlocks" class="form-check-input" type="checkbox" name="votesBlocks">
						<label for="votesBlocks" class="form-check-label">Blocks widget</label>
					</div>
					<div class="form-check mb-2">
						<input id="votesCards" class="form-check-input" type="checkbox" name="votesCards">
						<label for="votesCards" class="form-check-label">Cards widget</label>
					</div>
					<div class="form-check mb-2">
						<input id="votesList" class="form-check-input" type="checkbox" name="votesList">
						<label for="votesList" class="form-check-label">List widget</label>
					</div>
					<div class="form-check mb-2">
						<input id="votesSidebar" class="form-check-input" type="checkbox" name="votesSidebar">
						<label for="votesSidebar" class="form-check-label">Sidebar widget</label>
					</div>
					<div class="form-check mb-2">
						<input id="votesColumns" class="form-check-input" type="checkbox" name="votesColumns">
						<label for="votesColumns" class="form-check-label">Columns widget</label>
					</div>
				</div>

				<div class="mb-4">
					<h5 class="fw-bold tracking-tight settings-header">Custom Template</h5>

					<p class="form-text">Used when the style above is set to Custom.</p>
					<div id="template-editor" class="fte-ace"></div>
					<textarea name="customTemplate" class="hidden"></textarea>
				</div>
			</form>
		</div>
	</div>
</div>
