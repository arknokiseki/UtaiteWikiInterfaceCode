-- Module:Gallery
--
-- Pictures with captions in a box that scrolls. Any number of them.
--
--   {{Gallery|One.png|Caption|Two.png|Caption}}                      without names
--   {{Gallery|image1=One.png|caption1=Caption|image2=Two.png}}       with names
--   {{Gallery/nolink|...}}         the pictures don't open
--   {{Gallery/CustomFormat|...}}   ready wikitext instead of file names
--
-- The look is in Template:Gallery/styles.css. Nothing is required at load time, so that
-- dev-utils/lua-test can load this file.

local p = {}

local STYLES = '<templatestyles src="Template:Gallery/styles.css" />'
local CHECK = '[[Category:Galleries to check]]'
-- The gallery stands beside an infobox, what comes after it doesn't
local CLEAR = '<div style="clear:both;"></div>'
local SETTINGS = { noscroll = true, height = true, ['height-unit'] = true }
local UNITS = { px = true, vh = true, em = true, rem = true }

local function trim(s)
	return mw.text.trim(tostring(s or ''))
end

--- Lists and paragraphs only work at the start of a line, so they get lines of their own.
--- Other line breaks stay as they are: a new line would make a paragraph with space around it.
local function block(raw)
	local s = trim(raw):gsub('\n[ \t]+', '\n') -- a space there would make a code block
	if tostring(raw or ''):find('\n%s*[*#:;{]') or s:find('\n\n') then return '\n' .. s .. '\n' end
	return s
end

--- The values of a set of numbered parameters, in order: { { n = 1, image =, caption = }, ... }
local function sorted(set)
	local list = {}
	for n, item in pairs(set) do
		item.n = n
		list[#list + 1] = item
	end
	table.sort(list, function(a, b) return a.n < b.n end)
	return list
end

--- The pictures: first those without names, then image1, image2... Gaps don't matter.
--- @return table pictures { image =, caption = }
--- @return boolean lost whether something in the call is not shown
function p._pictures(args)
	local unnamed, named, lost = {}, {}, false
	local function put(set, n, field, value)
		if trim(value) == '' then return end
		set[n] = set[n] or {}
		set[n][field] = value
	end
	for key, value in pairs(args) do
		local index = tonumber(key)
		local field, n = tostring(key):match('^(%l+)(%d*)$')
		if index then
			if index >= 1 and index % 1 == 0 then
				put(unnamed, math.floor((index + 1) / 2), index % 2 == 1 and 'image' or 'caption', value)
			end
		elseif field == 'image' or field == 'caption' then
			put(named, tonumber(n) or 1, field, value)
		elseif not SETTINGS[key] then
			lost = true
		end
	end
	-- {{Gallery|One.png|caption1=...}}
	for n, item in pairs(named) do
		if not item.image and unnamed[n] and unnamed[n].image and not unnamed[n].caption then
			unnamed[n].caption = item.caption
			named[n] = nil
		end
	end
	local pictures = {}
	for _, set in ipairs({ unnamed, named }) do
		for _, item in ipairs(sorted(set)) do
			if item.image then pictures[#pictures + 1] = item else lost = true end
		end
	end
	return pictures, lost
end

--- The style that makes the box scroll. A height that isn't a number means no limit.
function p._limit(args)
	if trim(args.noscroll):lower() == 'true' or trim(args.noscroll):lower() == 'yes' then return '' end
	local height = args.height == nil and '230' or trim(args.height)
	local unit = trim(args['height-unit'])
	if not height:find('^%d+%.?%d*$') then return '' end
	return ' style="max-height:' .. height .. (UNITS[unit] and unit or 'px') .. '"'
end

--- The HTML of a gallery, without its styles.
--- @param options table|nil nolink: the pictures don't open; raw: ready wikitext instead of file names
--- @return string html
--- @return boolean lost see p._pictures
function p._render(args, options)
	options = options or {}
	local pictures, lost = p._pictures(args)
	if #pictures == 0 then return '<div>Currently none or to be added.</div>' .. CLEAR, lost end
	local out = {}
	for i, picture in ipairs(pictures) do
		local image = options.raw and block(picture.image)
			or '[[File:' .. trim(picture.image):gsub('^[Ff]ile:%s*', ''):gsub('^[Ii]mage:%s*', '') .. '|120x140px' .. (options.nolink and '|link=' or '') .. ']]'
		local caption = trim(picture.caption) ~= '' and '<div class="ugallery__caption">' .. block(picture.caption) .. '</div>' or ''
		out[i] = '<div class="ugallery__item"><div class="ugallery__frame"><div>' .. image .. '</div></div>' .. caption .. '</div>'
	end
	return '<div class="ugallery"' .. p._limit(args) .. '><div class="ugallery__items">' .. table.concat(out) .. '</div></div>' .. CLEAR, lost
end

--- For {{Gallery}}, {{Gallery/nolink}} and {{Gallery/CustomFormat}}.
function p.main(frame)
	local options = { nolink = trim(frame.args.nolink) ~= '', raw = trim(frame.args.raw) ~= '' }
	local html, lost = p._render(frame:getParent().args, options)
	-- Nobody else should have to tidy up a user page
	local check = lost and mw.title.getCurrentTitle().namespace ~= 2 and CHECK or ''
	return frame:preprocess(STYLES) .. html .. check
end

return p
