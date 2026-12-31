--------------------------------------------------------------------------------
-- Module:Utaodo Collection
--
-- The rankings of Utaodo Collection (until Spring 2025: Utattemita Collection).
--   {{Utaodo Collection season}}    the page of a season (p.season), from its data in
--                                   Module:Utaodo Collection/2026/Autumn/data.json
--   {{Utaodo Collection seasons}}   all seasons with their winners            (p.seasons)
--   {{Utaodo Collection results}}   the results of one utaite                 (p.results)
--
-- The season pages save every place in Bucket:Utaodo results. Names link to an article
-- by their Nico Nico account (Bucket:Social accounts), never by the name alone: many
-- singers have the same one. Names and titles come from strangers, so all of them go
-- through text().
--------------------------------------------------------------------------------

local p = {}

local SEASONS = 'Module:Utaodo Collection/seasons'
local BUCKET = 'utaodo_results'
local MOST_ROWS = 5000 -- the most Bucket gives at once
local MOST_RESULTS = 8 -- in an article; the others are folded
local MAIN = { 'Top 100', 'Rookie', 'Group' } -- the winners in the overview

local function text(s) return mw.text.nowiki(mw.text.trim(s or '')) end

local function filled(s) return s and s ~= '' and s or nil end

local function sub(s, attributes)
	return '<div class="udc-sub"' .. (attributes or '') .. '>' .. text(s) .. '</div>'
end

local function link(page, label)
	return label and label ~= page and '[[' .. page .. '|' .. label .. ']]' or '[[' .. page .. ']]'
end

--------------------------------------------------------------------------------
-- Whose account is it
--------------------------------------------------------------------------------

--- Account → article, or false if two articles have it.
--- @param rows table rows of Bucket:Social accounts
function p._accounts(rows)
	local out = {}
	for _, row in ipairs(rows) do
		local known = out[row.account_key]
		if known == nil then
			out[row.account_key] = row.page_name
		elseif known ~= row.page_name then
			out[row.account_key] = false
		end
	end
	return out
end

--- The page that somebody typed, under its real name: "glutamine" or a redirect gives
--- Glutamine. Nothing if it doesn't exist, so that there is never a red link.
local pages = {}
function p._page(name)
	if not filled(name) then return nil end
	if pages[name] == nil then
		local title = mw.title.new(name)
		if title and title.isRedirect then title = title.redirectTarget end
		pages[name] = title and title.exists and title.prefixedText or false
	end
	return pages[name] or nil
end

--- The article of a singer; also true if two articles have the account.
function p._article(row, accounts)
	local typed = p._page(row.article)
	if typed then return typed end
	local page = row.user and accounts[row.user]
	if page == false then return nil, true end
	return page
end

--- The accounts of a page that no other article has.
--- @param rows table rows of Bucket:Social accounts for these accounts, of all pages
function p._own(rows, page)
	local out = {}
	for account, owner in pairs(p._accounts(rows)) do
		-- Bucket mixes up LAN and LaN
		if owner == page then out[account] = true end
	end
	return out
end

--------------------------------------------------------------------------------
-- Cells and tables
--------------------------------------------------------------------------------

function p._singer(row, accounts)
	local page = p._article(row, accounts)
	if page then
		return link(page) .. (row.uploader ~= page and sub(row.uploader, ' lang="ja"') or '')
	end
	return text(row.uploader) .. (filled(row.uploader_romaji) and sub(row.uploader_romaji) or '')
end

function p._video(row)
	local title = text(filled(row.title) or row.video)
	if (row.video or ''):find('^[sn][mo]%d+$') then
		title = '[https://www.nicovideo.jp/watch/' .. row.video .. ' ' .. title .. ']'
	end
	return title .. (filled(row.title_romaji) and sub(row.title_romaji) or '')
end

function p._table(ranking, accounts)
	local out = { [==[{| class="wikitable dataTable udc-table" data-order='[[0, "asc"]]'
! class="dt-type-numeric" | No.
! Singer
! Video]==] }
	for _, row in ipairs(ranking.rows) do
		out[#out + 1] = string.format('|-\n| %d\n| %s\n| %s', row.rank, p._singer(row, accounts), p._video(row))
	end
	return table.concat(out, '\n') .. '\n|}'
end

function p._awards(awards, accounts)
	local out = { '{| class="wikitable dataTable udc-table"\n! Award\n! Prize\n! Singer\n! Song' }
	for _, row in ipairs(awards) do
		out[#out + 1] = string.format('|-\n| %s\n| %s\n| %s\n| %s', text(row.award), text(row.tier), p._singer(row, accounts), p._video(row))
	end
	return table.concat(out, '\n') .. '\n|}'
end

--------------------------------------------------------------------------------
-- The page of a season
--------------------------------------------------------------------------------

local MONTHS = { 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December' }

--- "24–28 September 2026". Nothing without both days.
function p._dates(start, finish)
	local y1, m1, d1 = (start or ''):match('^(%d+)-(%d+)-(%d+)$')
	local y2, m2, d2 = (finish or ''):match('^(%d+)-(%d+)-(%d+)$')
	if not (y1 and y2) then return '' end
	local to = string.format('%d %s %s', d2, MONTHS[tonumber(m2)], y2)
	if y1 ~= y2 then return string.format('%d %s %s – %s', d1, MONTHS[tonumber(m1)], y1, to) end
	if m1 ~= m2 then return string.format('%d %s – %s', d1, MONTHS[tonumber(m1)], to) end
	return string.format('%d–%s', d1, to)
end

--- The first place, or in the categories of guest producers those whom they chose.
function p._winners(data, accounts)
	local out = {}
	for _, ranking in ipairs(data.rankings) do
		local first, ranked = {}, {}
		for _, row in ipairs(ranking.rows) do
			ranked[row.video or ''] = row
			if row.rank == 1 then first[#first + 1] = row end
		end
		local winners = ranking.winners or first
		for i, winner in ipairs(winners) do
			-- What editors add to the row in the ranking counts here too
			local row = ranked[winner.video] or winner
			local label = i > 1 and '' or string.format('! scope="row"%s | %s%s\n', #winners > 1 and ' rowspan="' .. #winners .. '"' or '',
				ranking.label, ranking.winners and sub('chosen by the producer') or '')
			out[#out + 1] = string.format('|-\n%s| %s\n| %s', label, p._singer(row, accounts), p._video(row))
		end
	end
	return '{| class="udc-winners"\n|+ Winners\n' .. table.concat(out, '\n') .. '\n|}'
end

--- What the season page saves in Bucket:Utaodo results.
function p._bucketRows(data)
	local out = {}
	local function add(row, more)
		more.season, more.singer, more.title = data.season, row.uploader, row.title
		more.video, more.account, more.article = filled(row.video), filled(row.user), p._page(row.article)
		out[#out + 1] = more
	end
	for _, ranking in ipairs(data.rankings) do
		local chosen, placed = {}, {}
		for _, winner in ipairs(ranking.winners or {}) do chosen[winner.video] = true end
		for _, row in ipairs(ranking.rows) do
			placed[row.video] = true
			add(row, { ranking = ranking.label, place = row.rank, award = chosen[row.video] and 'Winner' or nil })
		end
		for _, winner in ipairs(ranking.winners or {}) do
			if not placed[winner.video] then add(winner, { ranking = ranking.label, award = 'Winner' }) end
		end
	end
	for _, row in ipairs(data.awards or {}) do add(row, { award = row.award, tier = row.tier }) end
	return out
end

--- The seasons before and after one, from the list with the newest first.
function p._around(seasons, slug)
	local newer
	local found = false
	for _, season in ipairs(seasons) do
		if found then return season, newer end
		if season.slug == slug then found = true else newer = season end
	end
	return nil, found and newer or nil
end

--- Bucket doesn't refresh the pages that read it. Asking for the hour makes a page
--- with this rebuild after an hour at most.
local function rebuildHourly() return os.date('!%H') end

local function allAccounts()
	return p._accounts(mw.bucket('social_accounts').select('page_name', 'account_key').where('site', 'niconico').limit(MOST_ROWS).run())
end

--- Articles and their subpages only; documentation and sandboxes don't count.
local function save(rows)
	if mw.title.getCurrentTitle().namespace ~= 0 then return '' end
	-- A Bucket error must not take the page down with it
	local ok = pcall(function()
		for _, row in ipairs(rows) do mw.bucket(BUCKET).put(row) end
	end)
	return ok and '' or '[[Category:Utaite with Bucket errors]]'
end

--- Is there an account on this page that two articles have?
local function hasShared(data, accounts)
	local function any(rows)
		for _, row in ipairs(rows) do
			if select(2, p._article(row, accounts)) then return true end
		end
	end
	for _, ranking in ipairs(data.rankings) do
		if any(ranking.rows) or any(ranking.winners or {}) then return true end
	end
	return any(data.awards or {})
end

--- The link to the official site: |link= of the template, otherwise the one in the data.
--- The newest season is on the main page of the site until the next one begins.
function p._site(link, url)
	local function valid(address)
		address = mw.text.trim(address or '')
		return address:find('^https?://[%w./_-]+$') and address
	end
	local address = valid(link) or valid(url)
	return address and '[' .. address .. ' Official site]' or ''
end

local function header(data, siteLink)
	local parts = {}
	local dates = p._dates(data.start, data['end'])
	if dates ~= '' then parts[1] = dates end
	local site = p._site(siteLink, data.url)
	if site ~= '' then parts[#parts + 1] = site end
	local before, after = p._around(mw.loadData(SEASONS), data.season)
	local near = {}
	if before then near[1] = '← ' .. link(before.page, before.label) end
	if after then near[#near + 1] = link(after.page, after.label) .. ' →' end
	return '<div class="udc-head"><div>' .. table.concat(parts, ' · ') .. '</div><div class="udc-near">' .. table.concat(near, ' ') .. '</div></div>'
end

local function broken(page)
	return '<strong class="error">The data of this season is missing or broken: ' .. link(page) .. '</strong>'
end

local function draw(frame, data, siteLink)
	local accounts = allAccounts()
	local tabs = {}
	for i, ranking in ipairs(data.rankings) do
		tabs[i] = '|-|' .. ranking.label .. '=\n' .. p._table(ranking, accounts) .. '\n'
	end
	if data.awards and #data.awards > 0 then tabs[#tabs + 1] = '|-|Awards=\n' .. p._awards(data.awards, accounts) .. '\n' end

	return table.concat{
		-- No headings: on phones the skin folds every section, and the page would look empty
		header(data, siteLink), '\n', p._winners(data, accounts), '\n', frame:extensionTag('tabber', table.concat(tabs)),
		hasShared(data, accounts) and '[[Category:Utaodo Collection pages with accounts to check]]' or '',
	}
end

function p.season(frame)
	rebuildHourly()
	-- In the Module namespace a page with this ending is JSON by itself
	local page = 'Module:' .. mw.title.getCurrentTitle().prefixedText .. '/data.json'
	local content = mw.title.new(page):getContent()
	local ok, data = pcall(mw.text.jsonDecode, content or '')
	if not content or not ok or type(data) ~= 'table' or type(data.rankings) ~= 'table' then return broken(page) end
	-- Editors may change the data by hand: a row without a rank must not take the page down
	local drawn, text = pcall(draw, frame, data, frame.args.link)
	if not drawn then return broken(page) end
	frame:callParserFunction('DISPLAYTITLE', { (data.name or 'Utaodo Collection') .. ' ' .. (data.label or '') })
	return text .. save(p._bucketRows(data))
end

--------------------------------------------------------------------------------
-- All seasons
--------------------------------------------------------------------------------

--- All rows of a query: Bucket gives at most 5000 at a time.
local function allRows(query)
	local rows = {}
	while true do
		local part = query().limit(MOST_ROWS).offset(#rows).run()
		for _, row in ipairs(part) do rows[#rows + 1] = row end
		if #part < MOST_ROWS then return rows end
	end
end

--- A row of Bucket in the form of a row of the data.
local function fromBucket(row)
	return { uploader = row.singer, user = row.account, article = row.article, video = row.video, title = row.title }
end

function p.seasons()
	rebuildHourly()
	local accounts, first = allAccounts(), {}
	for _, row in ipairs(allRows(function()
		return mw.bucket(BUCKET).select('season', 'ranking', 'singer', 'account', 'article', 'video', 'title').where('place', 1)
	end)) do
		if row.ranking then first[row.season .. '|' .. row.ranking] = fromBucket(row) end
	end

	local out = { '{| class="wikitable udc-seasons"\n! Season !! ' .. table.concat(MAIN, ' !! ') }
	for _, season in ipairs(mw.loadData(SEASONS)) do
		local dates = p._dates(season.start, season.finish)
		local cells = { link(season.page, season.label) .. (dates ~= '' and sub(dates) or '') }
		for _, ranking in ipairs(MAIN) do
			local row = first[season.slug .. '|' .. ranking]
			cells[#cells + 1] = row and p._singer(row, accounts) or ''
		end
		out[#out + 1] = '|-\n| ' .. table.concat(cells, '\n| ')
	end
	return table.concat(out, '\n') .. '\n|}'
end

--------------------------------------------------------------------------------
-- The results of one utaite
--------------------------------------------------------------------------------

--- "2025-autumn" → a number that grows with time.
local function age(slug)
	local year, half = (slug or ''):match('^(%d+)-(%a+)$')
	return (tonumber(year) or 0) * 2 + (half == 'autumn' and 1 or 0)
end

--- Newest season first, then by place, awards last.
function p._sortResults(rows)
	table.sort(rows, function(a, b)
		if a.season ~= b.season then return age(a.season) > age(b.season) end
		local x, y = a.place or math.huge, b.place or math.huge
		if x ~= y then return x < y end
		return (a.ranking or a.award or '') < (b.ranking or b.award or '')
	end)
	return rows
end

--- The rows of a page, each place once: those with one of its accounts, unless they
--- were given to somebody else, and those that were given to it.
--- @param own table account → true
function p._mine(rows, page, own)
	local out, seen = {}, {}
	for _, row in ipairs(rows) do
		local mine
		if filled(row.article) then mine = row.article == page else mine = own and row.account and own[row.account] end
		local key = table.concat({ row.season or '', row.ranking or '', row.award or '', row.tier or '', row.place or '', row.video or '', row.title or '' }, '|')
		if mine and not seen[key] then
			seen[key] = true
			out[#out + 1] = row
		end
	end
	return out
end

function p._results(rows, seasons)
	if #rows == 0 then return '' end
	local bySlug = {}
	for _, season in ipairs(seasons) do bySlug[season.slug] = season end

	local items = {}
	for i, row in ipairs(p._sortResults(rows)) do
		local season = bySlug[row.season]
		items[i] = string.format('<div class="udc-result"><div>%s</div><div>%s</div><div class="udc-place">%s</div><div>%s</div></div>',
			season and link(season.page, season.label) or text(row.season),
			text(row.ranking or row.award) .. (row.ranking and row.award and sub(row.award) or row.tier and sub(row.tier) or ''),
			row.place and string.format('#%d', row.place) or '', p._video(row))
	end
	local rest = #items - MOST_RESULTS
	return '<div class="udc-results"><div class="udc-results-title">[[Utaodo Collection]] results</div>'
		.. table.concat(items, '', 1, math.min(#items, MOST_RESULTS))
		.. (rest > 0 and string.format('<div class="mw-collapsible mw-collapsed" data-expandtext="%d more" data-collapsetext="Show fewer">%s</div>',
			rest, table.concat(items, '', MOST_RESULTS + 1)) or '')
		.. '</div>'
end

local RESULT = { 'season', 'ranking', 'place', 'award', 'tier', 'video', 'title', 'account', 'article' }

function p.results(frame)
	rebuildHourly()
	local wanted = filled(mw.text.trim(frame.args[1] or ''))
	local title = wanted and mw.title.new(wanted) or not wanted and mw.title.getCurrentTitle()
	local page = title and title.prefixedText or ''

	local function accountsWhere(field, value)
		return mw.bucket('social_accounts').select('page_name', 'account_key').where('site', 'niconico').where(field, value).limit(500).run()
	end
	local function resultsWhere(field, value)
		return allRows(function() return mw.bucket(BUCKET).select(unpack(RESULT)).where(field, value) end)
	end
	local rows, own = resultsWhere('article', page), {}
	for _, row in ipairs(accountsWhere('page_name', page)) do
		if row.page_name == page and own[row.account_key] == nil then
			own[row.account_key] = p._own(accountsWhere('account_key', row.account_key), page)[row.account_key] or false
			if own[row.account_key] then
				for _, result in ipairs(resultsWhere('account', row.account_key)) do rows[#rows + 1] = result end
			end
		end
	end

	local out = p._results(p._mine(rows, page, own), mw.loadData(SEASONS))
	if out == '' then
		mw.addWarning('There are no Utaodo Collection results for "' .. text(page) .. '". They are found by the Nico Nico account in the infobox.')
	end
	return out
end

--- For the documentation: articles that have results, but don't show them.
function p.missing()
	rebuildHourly()
	local accounts, count = allAccounts(), {}
	for _, row in ipairs(allRows(function() return mw.bucket(BUCKET).select('account', 'article') end)) do
		local page = p._article(fromBucket(row), accounts)
		if page then count[page] = (count[page] or 0) + 1 end
	end
	local pages = {}
	for page in pairs(count) do
		local title = mw.title.new(page)
		local content = title and title:getContent()
		if content and not content:gsub('<!%-%-.-%-%->', ''):find('{{%s*[Uu]taodo[ _]Collection[ _]results') then pages[#pages + 1] = page end
	end
	if #pages == 0 then return 'None.' end
	table.sort(pages, function(a, b)
		if count[a] ~= count[b] then return count[a] > count[b] end
		return a < b
	end)
	for i, page in ipairs(pages) do pages[i] = '* ' .. link(page) .. ' (' .. count[page] .. ')' end
	return table.concat(pages, '\n')
end

return p
