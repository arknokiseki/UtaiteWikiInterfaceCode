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

return p
