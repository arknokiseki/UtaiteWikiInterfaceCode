-- Module:Navbox
--
-- {{Navbox}}: links between pages that belong together, at the end of a page.
-- {{Navbar}}: previous, up, next, for pages in a row that have no navbox.
--
--   {{Navbox|name=STPR|title=STPR groups|icon=crown|view=faces
--   |group1=[[Strawberry Prince]]
--   |list1=
--   * Stpri Riinu.png; [[Rinu]]; #d52426
--   }}
--
-- One entry per line: * picture; [[link]]; small text; #color; face 2.5 40 20. Only the link is
-- needed. face: how much to zoom, and where the middle of the face is, in percent.
-- The look is in Template:Navbox/styles.css. On phones, the gadget Navbox moves a box out
-- of the last section, which is folded there. Nothing is required at load time, so that
-- dev-utils/lua-test can load this file.

local p = {}

local STYLES = '<templatestyles src="Template:Navbox/styles.css" />'
local VIEWS = { chips = true, faces = true, covers = true, plain = true }

local function trim(s)
	return mw.text.trim(tostring(s or ''))
end

local function flag(v)
	v = trim(v):lower()
	return v ~= '' and v ~= 'no' and v ~= 'false' and v ~= '0'
end

local function icon(name, default)
	name = trim(name)
	return require('Module:Box')._icon(name ~= '' and name or default)
end

local function file(name)
	return (trim(name):gsub('^[Ff]ile:', ''):gsub('^[Ii]mage:', ''))
end

--- Only names and #codes, so that nothing else gets into the style attribute.
local function color(c)
	c = trim(c)
	return (c:find('^#%x+$') or c:find('^%a+$')) and c or nil
end

local function style(name, value)
	return value and ' style="--unav-' .. name .. ':' .. value .. '"' or ''
end

local function div(class, content)
	return content ~= '' and '<div class="' .. class .. '">' .. content .. '</div>' or ''
end

--- Lists only work at the start of a line.
local function block(s)
	return s:find('^[*#:;{]') and '\n' .. s .. '\n' or s
end

local function note(text)
	return text and text ~= '' and '<span class="unav__note">' .. text .. '</span>' or ''
end

--- The words of a wikitext without its links and tags.
local function plain(s)
	return trim(s:gsub('%[%[[^%]|]*|([^%]]*)%]%]', '%1'):gsub('%[%[:?([^%]]*)%]%]', '%1'):gsub('<[^>]*>', ''))
end

--- The page of the first link in a text, and what it is called there. Nothing for a link to a
--- section: that is a part of a page, such as an album on a discography page.
local function target(text)
	local page, label = text:match('%[%[:?([^%]|]+)|?([^%]]*)%]%]')
	if not page then return end
	page = trim((page:gsub('_', ' ')))
	if page == '' or page:find('#', 1, true) then return end
	return page, label ~= '' and label or page
end

--- The DisplayTitle extension swaps a label like "Spring" for the full title of the page when
--- it is the name of the subpage. An invisible word joiner keeps what the editor wrote.
local function links(text)
	return (text:gsub('%[%[([^%]|]+)|([^%]]+)%]%]', function(page, label)
		if page:match('/([^/]+)$') == label then label = label .. '&#8288;' end
		return '[[' .. page .. '|' .. label .. ']]'
	end))
end

--- The name of a page as the wiki writes it, with a capital first letter.
local function proper(page)
	return page and mw.ustring.upper(mw.ustring.sub(page, 1, 1)) .. mw.ustring.sub(page, 2)
end

--- Which page to mark: the current one, or on a subpage that isn't in the box the closest
--- page above it.
local function marked(groups, current)
	local best = ''
	local function try(page)
		page = proper(page)
		if page and #page > #best and (page == current or current:sub(1, #page + 1) == page .. '/') then best = page end
	end
	for _, group in ipairs(groups) do
		try((target(group.name)))
		for _, item in ipairs(group.items) do try(item.page) end
	end
	return best
end

--- One line of a list: picture; text with the link; small text; #color; face zoom x y
local function entry(line)
	local item = {}
	local image, rest = line:match('^([^%[%]{}<>;|]+%.%a%a%a%a?)%s*;%s*(.*)$')
	if image then item.image, line = file(image), rest end
	-- Only what comes after the last link can be a small text or a color
	local head, tail = line:match('^(.*%]%])%s*;(.*)$')
	if head and not tail:find('%]%]') then
		line = head
		tail = trim((tail:gsub(';?%s*face%s+(%d+%.?%d*)%s+(%d+)%s+(%d+)%s*', function(zoom, x, y)
			-- Moves that point into the middle
			item.face = ('transform:scale(%s) translate(%d%%,%d%%)'):format(zoom, 50 - x, 50 - y)
			return ''
		end, 1):gsub('^;', '')))
		local before, code = tail:match('^(.-);?%s*(#%x%x%x%x?%x?%x?)$')
		if code then item.color, tail = code, trim(before) end
		if tail ~= '' then item.note = tail end
	end
	item.text = trim(line)
	item.page, item.label = target(item.text)
	return item
end

local function entries(list)
	list = trim(list)
	-- [[A]] ・ [[B]] on one line works too
	if not list:find('\n') then list = list:gsub('%s*・%s*', '\n'):gsub('%s+·%s+', '\n'):gsub('%s+•%s+', '\n') end
	local out = {}
	for line in (list .. '\n'):gmatch('(.-)\n') do
		line = trim((line:gsub('^%s*%*+', '')))
		if line ~= '' then out[#out + 1] = entry(line) end
	end
	return out
end

-- The link of the name covers the whole entry, so the picture needs none
local function picture(image, width, face)
	if not image or image == '' then return '' end
	local html = '[[File:' .. image .. '|' .. width .. 'px|link=|alt=]]'
	if face then html = '<span class="unav__face"' .. (face ~= '' and ' style="' .. face .. '"' or '') .. '>' .. html .. '</span>' end
	return '<span class="unav__pic">' .. html .. '</span>'
end

local function listOf(items, view, mark)
	local out = {}
	for _, item in ipairs(items) do
		out[#out + 1] = '<li class="unav__item' .. (item.page and proper(item.page) == mark and ' unav__item--here' or '') .. '"' .. style('ring', item.color) .. '>'
			.. picture(item.image, view == 'covers' and 220 or view == 'faces' and 160 or 64, view == 'faces' and (item.face or '') or nil) .. '<span class="unav__name">' .. links(item.text) .. '</span>' .. note(item.note) .. '</li>'
	end
	return '<ul class="unav__list unav__list--' .. view .. '">' .. table.concat(out) .. '</ul>'
end

local function step(item, way)
	local open = '<span class="unav__step unav__step--' .. way .. '">'
	if not item then return open .. '</span>' end
	local words = '<span class="unav__steptext">' .. note(way == 'prev' and 'Previous' or 'Next')
		.. (item.page and links('[[:' .. item.page .. '|' .. item.label .. ']]') or item.text) .. '</span>'
	local pic = picture(item.image, 64)
	if way == 'prev' then return open .. icon('chevron-left') .. pic .. words .. '</span>' end
	return open .. words .. pic .. icon('chevron-right') .. '</span>'
end

--- The neighbors of this page in the lists. Labels that appear more than once ("Spring")
--- get the name of their group in front.
local function pager(groups, current)
	local all, count = {}, {}
	for _, group in ipairs(groups) do
		for _, item in ipairs(group.items) do
			if item.page then
				all[#all + 1] = { item = item, group = group.name }
				count[item.label] = (count[item.label] or 0) + 1
			end
		end
	end
	local function named(entryOf)
		if not entryOf then return end
		local item, name = entryOf.item, plain(entryOf.group)
		local label = count[item.label] > 1 and name ~= '' and name .. ' ' .. item.label or item.label
		return { page = item.page, label = label, image = item.image }
	end
	for i, one in ipairs(all) do
		if proper(one.item.page) == current and #all > 1 then
			return '<div class="unav__pager">' .. step(named(all[i - 1]), 'prev') .. step(named(all[i + 1]), 'next') .. '</div>'
		end
	end
	return ''
end

local function groupsOf(args)
	local numbers, out = {}, {}
	for name, value in pairs(args) do
		local n = tostring(name):match('^list(%d+)$')
		if n and trim(value) ~= '' then numbers[#numbers + 1] = tonumber(n) end
	end
	table.sort(numbers)
	for _, n in ipairs(numbers) do
		local view = trim(args['view' .. n]) ~= '' and trim(args['view' .. n]) or trim(args.view)
		out[#out + 1] = { name = trim(args['group' .. n]), note = trim(args['note' .. n]), image = file(args['image' .. n]), color = color(args['color' .. n]),
			view = VIEWS[view:lower()] and view:lower() or 'chips', items = entries(args['list' .. n]) }
	end
	return out
end

local function row(group, mark)
	local label = ''
	if group.name ~= '' then
		local here = proper((target(group.name))) == mark
		label = '<div class="unav__label' .. (here and ' unav__label--here' or '') .. '">' .. picture(group.image, 64)
			.. '<span>' .. links(group.name) .. note(group.note) .. '</span></div>'
	end
	return '<div class="unav__row' .. (label == '' and ' unav__row--wide' or '') .. '"' .. style('tone', group.color) .. '>'
		.. label .. listOf(group.items, group.view, mark) .. '</div>'
end

--- The small pencil: opens the template of the box.
local function pencil(name)
	name = trim(name)
	if name == '' then return '' end
	local title = mw.title.new(name, 'Template')
	return title and '<span class="unav__edit plainlinks">[' .. title:fullUrl('action=edit') .. ' ' .. icon('pen')
		.. '<span class="unav__hidden">Edit this box</span>]</span>' or ''
end

--- The HTML of a navbox, without its styles. The class navigation-not-searchable keeps the
--- entries out of the search: otherwise a name would be found on every page with the box.
--- Empty when it has no lists.
function p._render(args, current)
	local groups = groupsOf(args)
	if #groups == 0 then return '' end
	local rows, here = {}, marked(groups, current)
	for i, group in ipairs(groups) do rows[i] = row(group, here) end

	local look, title, image = trim(args.style):lower(), trim(args.title), file(args.image)
	local compact = look == 'compact'
	local class = 'unav' .. ((look == 'header' or compact) and ' unav--' .. look or '')
		.. (not compact and trim(args.layout):lower() == 'columns' and ' unav--columns' or '')
		.. (compact and '' or ' mw-collapsible' .. (trim(args.state):lower() == 'collapsed' and ' mw-collapsed' or ''))
	local mark = ''
	if image ~= '' then mark = '<span class="unav__mark unav__mark--image">[[File:' .. image .. '|80px|link=|alt=]]</span>'
	elseif trim(args.icon) ~= 'none' then mark = '<span class="unav__mark">' .. icon(args.icon, 'layer-group') .. '</span>' end
	-- "# songs" counts the entries by itself
	local total = 0
	for _, group in ipairs(groups) do total = total + #group.items end
	local tag = trim(args.tag):gsub('^#%f[%s]', tostring(total))
	tag = tag ~= '' and '<span class="unav__tag">' .. tag .. '</span>' or ''

	local name = plain(title)
	local open = '<div class="' .. class .. ' noprint navigation-not-searchable" role="navigation" aria-label="' .. mw.text.encode(name ~= '' and name or 'Related pages') .. '"' .. style('tone', color(args.color)) .. '>'
	local head = mark .. '<span class="unav__title">' .. title .. '</span>'
	if compact then
		return open .. '<div class="unav__head">' .. head .. '</div>' .. table.concat(rows) .. pencil(args.name) .. '</div>'
	end
	-- MediaWiki's own collapsing: the toggle and the content have to be children of the box
	return open .. '<div class="unav__head">' .. head .. tag .. pencil(args.name) .. '</div>'
		.. '<div class="mw-collapsible-toggle unav__toggle" role="button" title="Show or hide">' .. icon('chevron-down') .. '</div>'
		.. (flag(args.pager) and pager(groups, current) or '')
		.. '<div class="mw-collapsible-content unav__body">' .. div('unav__text', block(trim(args.above)))
		.. '<div class="unav__rows">' .. table.concat(rows) .. '</div>' .. div('unav__text', block(trim(args.below))) .. '</div></div>'
end

--- The HTML of a navbar, without its styles.
function p._bar(args)
	local function one(v) return trim(v) ~= '' and entries(v)[1] or nil end
	local prev, up, next = one(args.prev), trim(args.up), one(args.next)
	if not prev and up == '' and not next then return '' end
	local middle = up ~= '' and '<span class="unav__up">' .. icon(args.icon, 'layer-group') .. '<span>' .. links(up) .. note(trim(args.note)) .. '</span></span>' or ''
	return '<div class="unav unav--bar noprint navigation-not-searchable" role="navigation" aria-label="Previous and next"' .. style('tone', color(args.color)) .. '><div class="unav__pager">'
		.. step(prev, 'prev') .. middle .. step(next, 'next') .. '</div></div>'
end

local function out(frame, html)
	return html ~= '' and frame:preprocess(STYLES) .. html or ''
end

function p.navbox(frame)
	local args = frame:getParent().args
	-- here= is for examples in the documentation
	local here = trim(args.here)
	return out(frame, p._render(args, here ~= '' and here or mw.title.getCurrentTitle().prefixedText))
end

function p.navbar(frame)
	return out(frame, p._bar(frame:getParent().args))
end

return p
