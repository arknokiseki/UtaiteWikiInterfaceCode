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

return p
