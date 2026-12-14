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

return p
