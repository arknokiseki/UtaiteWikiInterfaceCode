-- Module:ServiceLink
--
-- A link to one item on another site, such as an album, a product or a video, as a
-- logo, an icon, or an icon with the name. The sites are in Module:ServiceLink/sites.
-- For the accounts of a person, see Module:SNS.
--
--   {{ServiceLink|spotify|ID|note}}               logo, for album cards
--   {{ServiceLink|spotify-track|ID|style=icon}}   small icon, for song lists
--   {{ServiceLink|nn|ID|note|style=text}}         icon and name
--
-- Nothing is required at load time, so that dev-utils/lua-test can load this file.

local p = {}

local SITES = 'Module:ServiceLink/sites'
local CHECK = '[[Category:Service links to check]]'
local GLOBE = 'World.png'
-- All logos are 32px high, except very wide ones, which stop at 160px
local LOGO = '|160x32px|link='
local STYLES = { logo = true, icon = true, text = true }

-- Characters that would end the address inside a link
local ENCODED = { ['"'] = '%22', ['<'] = '%3C', ['>'] = '%3E', ['['] = '%5B', [']'] = '%5D' }

local function trim(s)
	return mw.text.trim(tostring(s or ''))
end

--- The address in a value, or nil for an ID. Also takes "www.example.com",
--- "[http://example.com]" and an address with words after it.
local function address(s)
	local inner = s:match('^%[(.-)%]?$') or s
	if inner:find('^[wW][wW][wW]%.') then inner = 'https://' .. inner end
	if inner:find('^[hH][tT][tT][pP][sS]?://') or inner:find('^//') then return inner:match('^%S+') end
	return nil
end

--- The domain of an address, as a name for readers.
local function domain(url)
	return ((url:match('^%a*:?//([^/?#]+)') or url):gsub('^www%.', ''))
end

--- Look-up tables for a list of sites: code in lower case → site, and the domains of
-- the sites that are gone → true, or the start of the addresses that are gone.
function p._index(list)
	local index, closed = {}, {}
	for _, site in ipairs(list.sites) do
		index[site.key] = site
		for _, name in ipairs(site.names or {}) do index[name] = site end
		if site.closed then closed[domain(site.url)] = site.closed end
	end
	return index, closed
end

--- The address and the name for booth, where the third parameter is the store.
local function booth(site, id, store)
	local name = store ~= '' and store .. "'s Booth" or site.name
	if address(id) then return address(id), name end
	if store == '' then return id ~= '' and 'https://booth.pm/en/items/' .. id or nil, name end
	local front = string.format(site.url, store)
	return id ~= '' and front .. '/items/' .. id or front, name
end

--- Reads the parameters. Nil when there is nothing to show.
-- @return { site?, name?, url?, note?, style, check, closed? }, or { raw } for a finished link
function p._read(args, index, closed)
	local code, id, third, fourth = trim(args[1]), trim(args[2]), trim(args[3]), trim(args[4])
	local style = trim(args.style):lower()
	local check = false

	-- MediaWiki takes "http://example.com/?id=1" for a parameter with the name
	-- "http://example.com/?id". The numbers of the others are then one lower.
	for key, value in pairs(args) do
		local name = trim(key)
		if type(key) == 'string' and name ~= 'style' then
			local whole = name .. '=' .. trim(value)
			if code == '' and name:find('^%[') then
				code = whole
			elseif address(name) or name:find('^[^%s%[]+%?%S*$') then
				id, third, fourth = whole, trim(args[2]), trim(args[3])
			else
				check = true
			end
		end
	end

	if code:find('^%[') then return { raw = code } end
	-- An address without a site
	if address(code) then id, third, fourth, code = code, id, third, '00' end
	if code == '' and address(id) then code = '00' end

	local site = index[code:lower()]
	local link = { site = site, style = STYLES[style] and style or 'logo', check = check }
	local notes = { fourth }

	if site and site.key == 'booth' then
		link.url, link.name = booth(site, id, third)
		if not link.url then link.name = nil end
	elseif id ~= '' and code ~= '' then
		if site and site.key == '00' then
			link.name = third ~= '' and third or domain(address(id) or id)
		else
			link.name = site and site.name or code
			notes = { third, fourth }
		end
		if address(id) then
			link.url = address(id)
		elseif site and site.key ~= '00' then
			link.url = string.format(site.url, id)
		else
			link.check = true
		end
	end

	if not link.name then return check and { check = true } or nil end
	link.url = link.url and link.url:gsub('%s', '%%20'):gsub('["<>%[%]]', ENCODED) or nil
	-- By the address, not the code: {{ServiceLink|other shop|address}} can lead there too
	local gone = link.url and closed and closed[domain(link.url):lower()]
	link.closed = gone and (gone == true or link.url:find(gone, 1, true) ~= nil) or nil
	-- Brackets in a name would end the link around it
	link.name = link.name:gsub('%[', '&#91;'):gsub('%]', '&#93;')
	local shown = {}
	for _, note in ipairs(notes) do
		if note ~= '' then shown[#shown + 1] = note end
	end
	link.note = shown[1] and table.concat(shown, ', ') or nil
	return link
end

local function logoFile(site)
	if not site or site.logo == false then return nil end
	return site.logo or site.key .. ' logo.png'
end

local function iconFile(site)
	if not site or site.icon == false then return GLOBE end
	return site.icon or site.key .. '.png'
end

--- The classes of a logo. service-logo puts space around it (citizen-templates.less).
-- service-japan is for Module:Album, which moves these links to a section of their own.
-- The others keep a logo of one dark or white colour readable in every theme.
-- skin-invert: Citizen applies invert(1) hue-rotate(180deg) in the dark themes only, so
-- a dark wordmark turns light while the accent colour keeps its hue. logo-white is the
-- same in the light theme, and logo-bright keeps the colours but makes them brighter in
-- the dark themes. Both are in citizen-templates.less.
local function logoClass(site)
	return '|class=service-logo' .. (site.invert and ' skin-invert' or site.white and ' logo-white'
		or site.bright and ' logo-bright' or '') .. (site.japan and ' service-japan' or '')
end

local function icon(site, url, hover)
	return string.format('[[File:%s|12px|link=%s|%s]]&nbsp;', iconFile(site), url, hover)
end

--- The wikitext of a link from _read.
function p._draw(link)
	if link.raw then return link.raw .. ' ' end
	if not link.name then return '' end
	local site, name, url = link.site, link.name, link.url or ''
	local hover = link.note and name .. ' (' .. link.note .. ')' or name
	if link.closed then
		-- No link: such an address shows an error, or belongs to somebody else by now
		hover = hover .. ', closed. Old link: ' .. mw.text.nowiki(url)
		url = ''
	end

	local logo = link.style == 'logo' and logoFile(site)
	if logo then
		return '[[File:' .. logo .. LOGO .. url .. logoClass(site) .. '|' .. hover .. ']]'
	end
	if link.style == 'icon' then
		return icon(site, url, hover)
	end
	local text = url ~= '' and '[' .. url .. ' ' .. name .. ']' or name
	if link.closed then
		text = '<abbr title="' .. hover:gsub('"', '&quot;') .. '">' .. name .. '</abbr>'
	end
	return string.format('[[File:%s|16px|link=%s|%s]] %s %s', iconFile(site), url, link.closed and hover or name, text,
		link.note and '<small>(' .. link.note .. ')</small> ' or '')
end

--- Turns the logos that _draw made into small icons. For places where a logo is
-- always too big: a template can't see that it is used inside a track of an album.
function p._logosToIcons(text)
	if not text:find(LOGO, 1, true) then return text end
	-- Some sites share a logo, such as Spotify's albums and tracks: the address tells which
	local function find(file, url)
		local first
		for _, site in ipairs(mw.loadData(SITES).sites) do
			if logoFile(site) == file then
				local front = site.url:match('^(.-)%%s')
				if url:sub(1, #front) == front then return site end
				first = first or site
			end
		end
		return first
	end
	return (text:gsub('%[%[File:([^|%]]+)' .. LOGO .. '([^|%]]*)([^%]]*)%]%]', function(file, url, rest)
		local site = find(file, url)
		if not site then return nil end
		return icon(site, url, (rest:gsub('^|class=[%w%- ]+', ''):gsub('^|', '')))
	end))
end

--- For {{ServiceLink}}.
function p.link(frame)
	local link = p._read(frame:getParent().args, p._index(mw.loadData(SITES)))
	if not link then return '' end
	return p._draw(link) .. (link.check and CHECK or '')
end

--- For the documentation: {{#invoke:ServiceLink|sites|shop}}, a table of the sites of one kind.
function p.sites(frame)
	local kind = trim(frame.args[1])
	local rows = { '{| class="wikitable sortable"\n! Code !! Site !! Address !! class="unsortable" | Logo !! class="unsortable" | Icon' }
	for _, site in ipairs(mw.loadData(SITES).sites) do
		if site.kind == kind then
			local codes = { '<code>' .. site.key .. '</code>' }
			for _, name in ipairs(site.names or {}) do codes[#codes + 1] = '<code>' .. name .. '</code>' end
			local address = site.key == 'booth' and string.format(site.url, 'STORE') .. '/items/ID'
				or site.key == '00' and 'The whole address'
				or string.format(site.url, 'ID')
			local logo = logoFile(site)
			rows[#rows + 1] = string.format('| %s || %s || %s || %s || [[File:%s|16px|link=]]',
				table.concat(codes, ', '), site.name .. (site.closed and ' (closed)' or ''), mw.text.nowiki(address),
				logo and '[[File:' .. logo .. LOGO .. logoClass(site) .. ']]' or '–',
				iconFile(site))
		end
	end
	return table.concat(rows, '\n|-\n') .. '\n|}'
end

return p
