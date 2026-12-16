-- Color-coded lyrics: loads a group's part colors and member data, and draws the
-- singer legend. Used by {{ColorCodedLyrics}} (main) and {{ColorCodedLyrics/legend}}
-- (legend); see Template:ColorCodedLyrics/doc.
--
-- Each group has Module:ColorCodedLyrics/data/<GROUP> (members, icons, classes) and
-- Template:UtaiteUnit/group/<GROUP>/styles.css (colors). Both are generated from one
-- config by dev-utils/lyric-colors in the interface code repository.
--
-- Both entry points also emit member markup (.ccl-member with data-member,
-- data-aliases and data-name) that the ColorCodedLyrics gadget reads to build the
-- tooltip shown when a lyric part is hovered: main as a hidden block, legend as the
-- visible legend. The gadget prefers the legend, so its icon overrides win.

local getArgs = require('Module:Arguments').getArgs

local p = {}

local SHARED_STYLES = 'Template:ColorCodedLyrics/styles.css'
local CATEGORY = 'Pages with color-coded lyrics' -- also what loads the tooltip gadget
local MISSING_CATEGORY = 'Pages with missing lyric colors'
-- Solo utaite share one data module and one sheet, made like a group's from
-- dev-utils/lyric-colors/solo.json: each utaite is a "member" of it.
local SOLO_GROUP = 'Solo'
local ICON_WIDTH = '96px' -- the thumbnail requested; shown as a much smaller circle

local function category(name)
	if mw.title.getCurrentTitle().namespace == 0 then
		return '[[Category:' .. name .. ']]'
	end
	return ''
end

-- The group named in the first argument, or the root of the page title
-- (SIXFONIA/Songs/... gives SIXFONIA).
local function groupName(args)
	local name = mw.text.trim(args[1] or '')
	if name == '' then
		name = mw.title.getCurrentTitle().rootText
	end
	return name
end

local function loadGroup(name)
	local ok, data = pcall(mw.loadData, 'Module:ColorCodedLyrics/data/' .. name)
	if ok and type(data) == 'table' then
		return data
	end
	return nil
end

local function missing(name)
	return '<strong class="error">ColorCodedLyrics: there is no member data for "'
		.. mw.text.nowiki(name) .. '" ([[Module:ColorCodedLyrics/data/' .. name .. ']]).</strong>'
		.. category(MISSING_CATEGORY)
end

-- TemplateStyles drops a sheet that is already on the page, so both entry points
-- can load both sheets.
local function styles(frame, data)
	return frame:extensionTag('templatestyles', '', { src = data.sheet })
		.. frame:extensionTag('templatestyles', '', { src = SHARED_STYLES })
end

-- The icon for a member: this page's override (|lan=File.png, or under an alias),
-- else the group default. A leading File: is optional.
local function iconFor(member, args)
	local file = args[member.key]
	for _, alias in ipairs(member.aliases) do
		file = file or args[alias]
	end
	file = mw.text.trim(file or member.icon or '')
	file = file:gsub('^[Ff]ile:', ''):gsub('^[Ii]mage:', '')
	return file
end

-- The members to show: all of them, or the ones listed in |members= (keys or
-- aliases, comma-separated), in the group's order.
local function membersToShow(data, args)
	if not args.members then
		return data.members
	end
	local wanted = {}
	for key in mw.text.gsplit(args.members, ',') do
		wanted[mw.ustring.lower(mw.text.trim(key))] = true
	end
	local out = {}
	for _, member in ipairs(data.members) do
		local hit = wanted[member.key]
		for _, alias in ipairs(member.aliases) do
			hit = hit or wanted[alias]
		end
		if hit then
			table.insert(out, member)
		end
	end
	return out
end

-- mw.loadData tables don't work with the table library, so join by hand
local function aliasList(member)
	local out = {}
	for _, alias in ipairs(member.aliases) do
		out[#out + 1] = alias
	end
	return table.concat(out, ' ')
end

local function addMember(parent, data, member, args, withName)
	local node = parent:tag('span')
		:addClass('ccl-member')
		:attr('data-member', member.key)
		:attr('data-aliases', aliasList(member))
		:attr('data-name', member.name)
		:css('--ccl-color', 'var(--' .. data.part .. '-' .. member.key .. ')')

	local crop = member.iconCrop or data.iconCrop or {}
	local icon = node:tag('span'):addClass('ccl-member__icon')
	if crop.position then icon:css('--ccl-icon-position', crop.position) end
	if crop.origin then icon:css('--ccl-icon-origin', crop.origin) end
	if crop.zoom then icon:css('--ccl-icon-zoom', tostring(crop.zoom)) end

	local file = iconFor(member, args)
	if file ~= '' then
		icon:wikitext('[[File:' .. file .. '|' .. ICON_WIDTH .. '|link=|alt=]]')
	else
		icon:addClass('ccl-member__icon--none'):wikitext(mw.ustring.sub(member.name, 1, 1))
	end

	if withName then
		local name = node:tag('span'):addClass('ccl-member__name')
		if member.link then
			name:wikitext('[[' .. member.link .. '|' .. member.name .. ']]')
		else
			name:wikitext(member.name)
		end
	end
end

local function container(class, data)
	return mw.html.create('div')
		:addClass(class)
		:addClass('ccl-' .. data.part)
		:attr('data-part', data.part)
		:attr('data-group', data.group)
end

local YES = { yes = true, y = true, ['true'] = true, ['1'] = true, on = true }

local function isSolo(args)
	return YES[mw.ustring.lower(args.solo or '')] == true
end

-- The utaite a solo page is about, in the Solo data: the name in |1=, or the
-- page's root (Mafumafu/Songs/... gives Mafumafu), matched against each entry's
-- page, name, class and aliases, ignoring case. nil if they aren't listed.
local function soloMember(data, name)
	local wanted = mw.ustring.lower(mw.text.trim(name or ''))
	for _, member in ipairs(data.members) do
		if member.key == wanted
			or mw.ustring.lower(member.name) == wanted
			or (type(member.link) == 'string' and mw.ustring.lower(member.link) == wanted) then
			return member
		end
		for _, alias in ipairs(member.aliases) do
			if alias == wanted then return member end
		end
	end
	return nil
end

-- {{ColorCodedLyrics|solo=yes}}: a song by one utaite. No group to look up: the
-- page gets the Solo sheet (the lyric size and layout, and this utaite's color
-- when they're listed) and the category that loads the gadget (column buttons,
-- size slider, timing with the video). A listed utaite also gets the hidden
-- member block, so hovering a part shows them. An unlisted one is no error.
local function soloMain(frame, args)
	local data = loadGroup(SOLO_GROUP)
	if not data then
		return frame:extensionTag('templatestyles', '', { src = SHARED_STYLES }) .. category(CATEGORY)
	end
	local out = styles(frame, data)
	local member = soloMember(data, groupName(args))
	if member then
		local block = container('ccl-data', data):css('display', 'none')
		if YES[mw.ustring.lower(args.names or '')] then
			block:attr('data-tooltip-names', 'yes')
		end
		addMember(block, data, member, args, false)
		out = out .. tostring(block)
	end
	return out .. category(CATEGORY)
end

-- {{ColorCodedLyrics}}: the group's sheets, plus hidden member data for the tooltip.
-- |names=yes adds the singers' names under the icons in the tooltip.
function p.main(frame)
	local args = getArgs(frame)
	if isSolo(args) then
		return soloMain(frame, args)
	end
	local name = groupName(args)
	local data = loadGroup(name)
	if not data then
		return missing(name)
	end
	local block = container('ccl-data', data):css('display', 'none')
	if YES[mw.ustring.lower(args.names or '')] then
		block:attr('data-tooltip-names', 'yes')
	end
	for _, member in ipairs(data.members) do
		addMember(block, data, member, args, false)
	end
	return styles(frame, data) .. tostring(block) .. category(CATEGORY)
end

-- {{ColorCodedLyrics/legend}}: who sings in which color.
function p.legend(frame)
	local args = getArgs(frame)
	local name = groupName(args)
	local data = loadGroup(name)
	if not data then
		return missing(name)
	end
	local root = container('ccl-legend', data)
	for _, member in ipairs(membersToShow(data, args)) do
		addMember(root, data, member, args, true)
	end
	return styles(frame, data) .. tostring(root) .. category(CATEGORY)
end

-- Shared with Module:OriginalSong, so the song header's singer chips use the same
-- group data, colors and per-page photo overrides as the legend and the tooltip.
p._groupName = groupName
p._loadGroup = loadGroup
p._iconFor = iconFor
p._addMember = addMember
p._styles = styles
p._isSolo = isSolo
p._soloMember = soloMember
p.SOLO_GROUP = SOLO_GROUP

return p
