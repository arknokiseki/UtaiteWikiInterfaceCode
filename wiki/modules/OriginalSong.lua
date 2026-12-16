-- Module:OriginalSong — the hero header of a utaite original-song page
-- ({{OriginalSong}}). See Template:OriginalSong/doc and, in the interface code
-- repository, docs/superpowers/specs/2026-12-14-original-song-template-design.md.
--
-- The helpers prefixed _ use plain Lua and mw.text.trim only, so the repository's
-- Jest harness (dev-utils/lua-test) can run them. main() wires the frame,
-- Module:ColorCodedLyrics, SEO, DISPLAYTITLE, Bucket and categories around them.
-- Nothing is required at load time, for the same reason.

local p = {}

local function trim(v)
	return mw.text.trim(v or '')
end

-- Credit roles in display order; bucket names the Bucket field a role feeds.
p.CREDIT_ROLES = {
	{ key = 'lyrics', label = 'Lyrics', bucket = 'lyricists' },
	{ key = 'music', label = 'Music', bucket = 'composers' },
	{ key = 'arrangement', label = 'Arrangement', bucket = 'arrangers' },
	{ key = 'mix', label = 'Mix' },
	{ key = 'mastering', label = 'Mastering' },
	{ key = 'illustration', label = 'Illustration' },
	{ key = 'thumbnail', label = 'Video Thumbnail' },
	{ key = 'video', label = 'Video' },
}
local MAX_EXTRA_CREDITS = 30

--- Title and romanization from a page name: the last path segment, split at a
--- trailing "(…)". "SIXFONIA/Songs/廻 (Meguri)" gives "廻", "Meguri".
function p._titlesFromPage(fullTitle)
	local last = fullTitle:match('([^/]+)$') or fullTitle
	local title, romaji = last:match('^(.-)%s*%(([^()]*)%)$')
	if title and trim(title) ~= '' and trim(romaji) ~= '' then
		return trim(title), trim(romaji)
	end
	return trim(last), nil
end

--- The credits as cells { label, value } in role order, then creditN extras.
--- Roles with the same (trimmed) value share one cell: "Music · Arrangement".
function p._mergeCredits(args)
	local cells, byValue = {}, {}
	local function add(label, value)
		value = trim(value)
		label = trim(label)
		if value == '' or label == '' then return end
		local cell = byValue[value]
		if cell then
			cell.label = cell.label .. ' · ' .. label
		else
			cell = { label = label, value = value }
			byValue[value] = cell
			cells[#cells + 1] = cell
		end
	end
	for _, role in ipairs(p.CREDIT_ROLES) do
		add(role.label, args[role.key])
	end
	for n = 1, MAX_EXTRA_CREDITS do
		add(args['credit' .. n .. 'label'], args['credit' .. n])
	end
	return cells
end

local MONTHS = {
	'January', 'February', 'March', 'April', 'May', 'June',
	'July', 'August', 'September', 'October', 'November', 'December',
}

--- "2026-02-21" → "February 21, 2026"; "2026-02" → "February 2026"; "2026" stays.
--- Returns the text and whether it was understood (else the input, trimmed).
function p._formatDate(s)
	s = trim(s)
	local y, m, d = s:match('^(%d%d%d%d)%-(%d%d)%-(%d%d)$')
	if y then
		local month, day = MONTHS[tonumber(m)], tonumber(d)
		if month and day >= 1 and day <= 31 then
			return month .. ' ' .. day .. ', ' .. y, true
		end
		return s, false
	end
	y, m = s:match('^(%d%d%d%d)%-(%d%d)$')
	if y then
		if MONTHS[tonumber(m)] then return MONTHS[tonumber(m)] .. ' ' .. y, true end
		return s, false
	end
	if s:match('^%d%d%d%d$') then return s, true end
	return s, false
end

--- "5000000" → "5,000,000+" and 5000000; commas, spaces and "+" in the input
--- are ignored. Anything else comes back as typed, with no number.
function p._formatViews(s)
	s = trim(s)
	local digits = (s:gsub('[,%s%+]', ''))
	if not digits:match('^%d+$') then return s, nil end
	local grouped = (digits:reverse():gsub('(%d%d%d)', '%1,')):reverse()
	grouped = (grouped:gsub('^,', ''))
	return grouped .. '+', tonumber(digits)
end

--- The members named in |singers= (keys or aliases, comma-separated, any case),
--- in group order; the whole group when nothing is named. Also returns the
--- names that matched no member.
function p._selectSingers(data, list)
	list = trim(list)
	local found = {}
	if list == '' then
		for _, member in ipairs(data.members) do found[#found + 1] = member end
		return found, {}
	end
	local wanted, order = {}, {}
	for name in (list .. ','):gmatch('([^,]*),') do
		name = trim(name):lower()
		if name ~= '' and not wanted[name] then
			wanted[name] = true
			order[#order + 1] = name
		end
	end
	local matched = {}
	for _, member in ipairs(data.members) do
		local hit = false
		if wanted[member.key] then hit = true; matched[member.key] = true end
		for _, alias in ipairs(member.aliases) do
			if wanted[alias] then hit = true; matched[alias] = true end
		end
		if hit then found[#found + 1] = member end
	end
	local unknown = {}
	for _, name in ipairs(order) do
		if not matched[name] then unknown[#unknown + 1] = name end
	end
	return found, unknown
end

-- Listen links in display order: name, URL from the argument, and the icon.
-- Niconico has no Font Awesome icon, so it gets a short text badge instead.
local LINKS = {
	{ key = 'youtube', name = 'YouTube', url = 'https://www.youtube.com/watch?v=%s', icon = 'fa-brands fa-youtube' },
	{ key = 'niconico', name = 'Niconico', url = 'https://www.nicovideo.jp/watch/%s', badge = 'nico' },
	{ key = 'bilibili', name = 'Bilibili', url = 'https://www.bilibili.com/video/%s', icon = 'fa-brands fa-bilibili' },
	{ key = 'spotify', name = 'Spotify', url = 'https://open.spotify.com/track/%s', icon = 'fa-brands fa-spotify' },
	{ key = 'applemusic', name = 'Apple Music', icon = 'fa-brands fa-apple' },
}

--- The listen links that have a value: { name, url, icon, badge }.
--- |youtube= defaults to |videoid=; |applemusic= must be a full https URL.
function p._links(args)
	local out = {}
	for _, link in ipairs(LINKS) do
		local value = trim(args[link.key])
		if link.key == 'youtube' and value == '' then value = trim(args.videoid) end
		local url
		if value ~= '' then
			if link.url then
				url = link.url:format(value)
			elseif value:match('^https://%S+$') then
				url = value
			end
		end
		if url then
			out[#out + 1] = { name = link.name, url = url, icon = link.icon, badge = link.badge }
		end
	end
	return out
end

-- The lyrics' copyright notice, as on Vocaloid Lyrics Wiki's song pages: fair use
-- unless |license= says otherwise. The fair use text follows Template:Fairuse.
local FAIR_USE = 'The copyright of this song, its lyrics and its video is owned by their creators,'
	.. ' who are not affiliated with Utaite Wiki. Utaite Wiki believes that quoting the lyrics'
	.. ' here to illustrate the song falls under the [[Wikipedia:fair use|fair use]] clause of'
	.. ' [[Wikipedia:United States copyright law|United States copyright law]]. Any other use'
	.. ' may be [[Wikipedia:Copyright infringement|copyright infringement]]. For more information,'
	.. ' see [[Wikipedia:Non-free content|Non-free content]]. If you hold the copyright and believe'
	.. ' this use is not fair use, please contact one of the'
	.. ' [[Utaite Wiki:Administrators|administrators]].'
local LICENSES = {
	permission = 'The lyrics on this page are presented with explicit permission from the copyright holder.',
	self = 'The lyrics on this page were added by the copyright holder.',
}

--- The copyright notice: |customlicense= as written, else the |license= text,
--- else fair use. Also returns false for a |license= value it doesn't know.
function p._license(args)
	local custom = trim(args.customlicense)
	if custom ~= '' then return custom, true end
	local key = trim(args.license):lower()
	if key == '' or key == 'fairuse' or key == 'fair use' then return FAIR_USE, true end
	if LICENSES[key] then return LICENSES[key], true end
	return FAIR_USE, false
end

--- Credits for this page's lyrics (not the song's staff), for {{LyricsCredits}}
--- under the lyrics: who romanized them, and who translated them to English. |translationofficial=yes marks an official
--- translation, e.g. the artist's own subtitles, whose translator may be unknown.
function p._lyricsCredits(args)
	local cells = {}
	local romanization = trim(args.romanization)
	if romanization ~= '' then cells[#cells + 1] = { label = 'Romanization', value = romanization } end
	local translation = trim(args.translation)
	local official = trim(args.translationofficial):lower() == 'yes'
	if official then
		translation = translation ~= '' and (translation .. ' (official)') or 'Official'
	end
	if translation ~= '' then cells[#cells + 1] = { label = 'English translation', value = translation } end
	return cells
end

local STYLES = 'Template:OriginalSong/styles.css'
-- Bucket:Original songs. In Lua a bucket is named in lowercase with underscores;
-- the page title itself ("Original songs") is rejected as an invalid name.
local BUCKET = 'original_songs'
local VIEW_PLATFORMS = {
	{ key = 'views_youtube', name = 'YouTube', bucket = 'views_youtube' },
	{ key = 'views_niconico', name = 'Niconico', bucket = 'views_niconico' },
	{ key = 'views_bilibili', name = 'Bilibili' },
}

local function inMain()
	return mw.title.getCurrentTitle().namespace == 0
end

local function category(name)
	return inMain() and ('[[Category:' .. name .. ']]') or ''
end

-- Splits a credit value into names for Bucket ("A, B" → { "A", "B" }).
local function names(value)
	local out = {}
	for name in (trim(value) .. ','):gmatch('([^,]*),') do
		name = trim(name)
		if name ~= '' then out[#out + 1] = name end
	end
	return out
end

local function label(parent, text)
	parent:tag('div'):addClass('os-k'):wikitext(text)
end

-- The PV through EmbedVideo, else the cover image, else nothing.
local function media(frame, args, title)
	local videoid = trim(args.videoid)
	if videoid ~= '' then
		return frame:callParserFunction('#ev', { 'youtube', videoid, '640' })
	end
	local image = trim(args.image):gsub('^[Ff]ile:', '')
	if image ~= '' then
		return '[[File:' .. image .. '|640px|alt=' .. title .. ']]'
	end
	return nil
end

--- The header block. ctx.state collects tracking categories and Bucket values.
function p._render(frame, args, ctx)
	local ccl, data, state = ctx.ccl, ctx.data, ctx.state
	local root = mw.html.create('div'):addClass('os')
	if data then root:addClass('ccl-' .. data.part) end

	-- top bar: the singers' colors blended, as in the lyrics
	local bar = root:tag('div'):addClass('os-bar')
	if data and #ctx.singers > 0 then
		local stops = {}
		for _, member in ipairs(ctx.singers) do
			stops[#stops + 1] = 'var(--' .. data.part .. '-' .. member.key .. ')'
		end
		if #stops == 1 then stops[2] = stops[1] end
		bar:css('background-image', 'linear-gradient(90deg, ' .. table.concat(stops, ', ') .. ')')
	end

	-- titles
	local head = root:tag('div'):addClass('os-head')
	head:tag('div'):addClass('os-title'):wikitext(ctx.title)
	local sub = {}
	if ctx.romaji then sub[#sub + 1] = ctx.romaji end
	if trim(args.english) ~= '' then
		local official = (trim(args.englishofficial):lower() == 'yes')
		sub[#sub + 1] = (official and 'Official English: ' or '') .. trim(args.english)
	end
	sub[#sub + 1] = 'Original song by [[' .. ctx.group .. ']]'
	head:tag('div'):addClass('os-sub'):wikitext(table.concat(sub, ' · '))

	-- media + singers/credits
	local body = root:tag('div'):addClass('os-body')
	local mediaHtml = media(frame, args, ctx.title)
	if mediaHtml then
		body:tag('div'):addClass('os-media'):wikitext(mediaHtml)
	else
		body:addClass('os-body--single')
	end
	local info = body:tag('div'):addClass('os-info')

	local guests = trim(args.guests)
	if #ctx.singers > 0 or #ctx.unknown > 0 or guests ~= '' or not data then
		label(info, 'Singers')
		local singers = info:tag('div'):addClass('os-singers')
		if data then
			for _, member in ipairs(ctx.singers) do
				ccl._addMember(singers, data, member, args, true)
			end
		else
			singers:tag('span'):addClass('os-v'):wikitext('[[' .. ctx.group .. ']]')
		end
		for _, name in ipairs(ctx.unknown) do
			singers:tag('span'):addClass('os-v'):wikitext(name)
		end
		if guests ~= '' then
			singers:tag('span'):addClass('os-v os-guests'):wikitext('feat. ' .. guests)
		end
	end

	local credits = p._mergeCredits(args)
	if #credits > 0 then
		local grid = info:tag('div'):addClass('os-credits')
		for _, cell in ipairs(credits) do
			local c = grid:tag('div')
			label(c, cell.label)
			c:tag('div'):addClass('os-v'):wikitext(cell.value)
		end
	end

	-- The lyrics' copyright (who romanized and translated them is {{LyricsCredits}},
	-- under the lyrics)
	local notice, known = p._license(args)
	info:tag('div'):addClass('os-license'):tag('div'):addClass('os-license__text'):wikitext(notice)
	if not known then state.categories[#state.categories + 1] = 'Original songs with unknown licenses' end

	-- bottom strip: released, listen, views
	local foot = mw.html.create('div'):addClass('os-foot')
	local hasFoot = false

	local date, dateOk = p._formatDate(args.date)
	local album = trim(args.album)
	if date ~= '' or album ~= '' then
		hasFoot = true
		local cell = foot:tag('div')
		label(cell, 'Released')
		if date ~= '' then cell:tag('div'):addClass('os-v'):wikitext(date) end
		if album ~= '' then cell:tag('div'):addClass('os-v os-album'):wikitext('on [[' .. album .. ']]') end
		if date ~= '' and not dateOk then state.categories[#state.categories + 1] = 'Original songs with unreadable dates' end
	end

	local links = p._links(args)
	if #links > 0 then
		hasFoot = true
		local cell = foot:tag('div')
		label(cell, 'Listen')
		local row = cell:tag('div'):addClass('os-links')
		for _, link in ipairs(links) do
			local mark = link.icon and ('<i class="' .. link.icon .. '" aria-hidden="true"></i>')
				or ('<span class="os-badge" aria-hidden="true">' .. link.badge .. '</span>')
			row:wikitext('[' .. link.url .. ' ' .. mark .. '<span class="os-sr">' .. link.name .. '</span>]')
		end
	end

	local views = {}
	for _, platform in ipairs(VIEW_PLATFORMS) do
		local text, number = p._formatViews(args[platform.key])
		if text ~= '' then
			views[#views + 1] = { text = text, name = platform.name }
			if platform.bucket and number then state.bucket[platform.bucket] = number end
		end
	end
	if #views > 0 then
		hasFoot = true
		local cell = foot:tag('div')
		label(cell, 'Views')
		for _, v in ipairs(views) do
			cell:tag('div'):addClass('os-v'):wikitext(v.text .. ' <small>' .. v.name .. '</small>')
		end
		local asOf, asOfOk = p._formatDate(args.viewsdate)
		if asOf ~= '' then
			cell:tag('div'):addClass('os-note'):wikitext('as of ' .. asOf)
			if not asOfOk then state.categories[#state.categories + 1] = 'Original songs with unreadable dates' end
		end
	end

	if hasFoot then root:node(foot) end
	return root
end

--- DISPLAYTITLE value for a subpage: the path hidden, then the title in
--- span.os-dt-main (a hook for page-specific styling, e.g. MediaWiki:Gadget-citizen-lyrics.css),
--- then the "(romanization)" as written. nil for a root page.
function p._displayTitleHtml(fullTitle)
	local prefix = fullTitle:match('^(.*/)[^/]+$')
	if not prefix then return nil end
	local leaf = fullTitle:sub(#prefix + 1)
	local main, rest = leaf:match('^(.-)(%s*%([^()]*%))$')
	if not main or trim(main) == '' then main, rest = leaf, '' end
	return '<span style="display:none">' .. prefix .. '</span>'
		.. '<span class="os-dt-main">' .. main .. '</span>' .. rest
end

local function displayTitle(frame, current)
	local html = p._displayTitleHtml(current.text)
	if not html then return '' end
	return frame:callParserFunction('DISPLAYTITLE', { html })
end

local function seo(frame, ctx, args)
	local credit = trim(args.music) ~= '' and (', music by ' .. trim(args.music)) or ''
	local date = p._formatDate(args.date)
	-- callParserFunction needs an unnamed argument: {{#seo:|title=…}} has an empty one
	return frame:callParserFunction('#seo', {
		'',
		title_mode = 'replace',
		title = ctx.title .. (ctx.romaji and (' (' .. ctx.romaji .. ')') or '')
			.. ' — ' .. ctx.group .. ' original song — Utaite Wiki',
		description = ctx.title .. (ctx.romaji and (' (' .. ctx.romaji .. ')') or '')
			.. ' is an original song by ' .. ctx.group .. credit
			.. (date ~= '' and (', released ' .. date) or '') .. '. Credits, lyrics and links on Utaite Wiki.',
		image = trim(args.image):gsub('^[Ff]ile:', ''),
		type = 'music.song',
		site_name = 'Utaite Wiki',
		locale = 'en_US',
		twitter_card = 'summary_large_image',
	})
end

local function save(ctx, args, state)
	if not inMain() or not mw.bucket then return end
	local year = trim(args.date):match('^(%d%d%d%d)')
	local keys = {}
	for _, member in ipairs(ctx.singers) do keys[#keys + 1] = member.key end
	local row = {
		title = ctx.title,
		romaji = ctx.romaji,
		english = trim(args.english) ~= '' and trim(args.english) or nil,
		group = ctx.group,
		album = trim(args.album) ~= '' and trim(args.album) or nil,
		singers = keys,
		date = trim(args.date) ~= '' and trim(args.date) or nil,
		year = year and tonumber(year) or nil,
		videoid = trim(args.videoid) ~= '' and trim(args.videoid) or nil,
		youtube = trim(args.youtube) ~= '' and trim(args.youtube) or (trim(args.videoid) ~= '' and trim(args.videoid) or nil),
		niconico = trim(args.niconico) ~= '' and trim(args.niconico) or nil,
	}
	for _, role in ipairs(p.CREDIT_ROLES) do
		if role.bucket then row[role.bucket] = names(args[role.key]) end
	end
	for k, v in pairs(state.bucket) do row[k] = v end
	-- A Bucket error must not take the page down with it, but it shouldn't go
	-- unnoticed either
	local ok = pcall(function() mw.bucket(BUCKET).put(row) end)
	if not ok then state.categories[#state.categories + 1] = 'Original songs with Bucket errors' end
end

--- {{LyricsCredits}}: who romanized and translated the lyrics, shown under them
function p.lyricsCredits(frame)
	local args = require('Module:Arguments').getArgs(frame)
	local cells = p._lyricsCredits(args)
	if #cells == 0 then return '' end
	local box = mw.html.create('div'):addClass('os-lyrics-credits')
	for _, cell in ipairs(cells) do
		local c = box:tag('div')
		label(c, cell.label)
		c:tag('div'):addClass('os-v'):wikitext(cell.value)
	end
	return frame:extensionTag('templatestyles', '', { src = STYLES }) .. tostring(box)
end

function p.main(frame)
	local args = require('Module:Arguments').getArgs(frame)
	local ccl = require('Module:ColorCodedLyrics')
	local current = mw.title.getCurrentTitle()

	local pageTitle, pageRomaji = p._titlesFromPage(current.text)
	local title = trim(args.title) ~= '' and trim(args.title) or pageTitle
	local romaji = trim(args.romaji) ~= '' and trim(args.romaji) or pageRomaji
	local group = ccl._groupName({ args.group })
	local state = { categories = {}, bucket = {} }
	local singers, unknown = {}, {}
	local data
	-- (ccl._isSolo is checked first, so this module still works next to an older
	-- Module:ColorCodedLyrics without solo support)
	if ccl._isSolo and ccl._isSolo(args) then
		-- |solo=yes: a song by one utaite (the page's, see Module:ColorCodedLyrics).
		-- Listed in the Solo data, they get their photo and color; |singers= can
		-- name more listed utaite for a duet. Unlisted, the header links their
		-- page instead, and the page isn't tracked as an unknown group.
		data = ccl._loadGroup(ccl.SOLO_GROUP)
		if data then
			if trim(args.singers) ~= '' then
				singers, unknown = p._selectSingers(data, args.singers)
				if #unknown > 0 then state.categories[#state.categories + 1] = 'Original songs with unknown singers' end
			else
				singers = { ccl._soloMember(data, group) }
			end
			if #singers == 0 and #unknown == 0 then data = nil end
		end
	else
		data = ccl._loadGroup(group)
		if data then
			singers, unknown = p._selectSingers(data, args.singers)
			if #unknown > 0 then state.categories[#state.categories + 1] = 'Original songs with unknown singers' end
		else
			state.categories[#state.categories + 1] = 'Original songs with unknown group'
		end
	end

	local ctx = {
		ccl = ccl, data = data, state = state,
		title = title, romaji = romaji, group = group,
		singers = singers, unknown = unknown,
	}
	local out = {}
	out[#out + 1] = frame:extensionTag('templatestyles', '', { src = STYLES })
	if data then out[#out + 1] = ccl._styles(frame, data) end
	out[#out + 1] = tostring(p._render(frame, args, ctx))
	if trim(args.displaytitle):lower() ~= 'no' then out[#out + 1] = displayTitle(frame, current) end
	out[#out + 1] = seo(frame, ctx, args)
	save(ctx, args, state)
	out[#out + 1] = category('Original songs')
	out[#out + 1] = category(group .. ' original songs')
	for _, name in ipairs(state.categories) do out[#out + 1] = category(name) end
	return table.concat(out)
end

return p
