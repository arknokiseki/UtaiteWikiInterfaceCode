--------------------------------------------------------------------------------
-- Module:GroupGallery
--
-- The galleries of utaite groups, duets and collaborations, and what they are made of:
--   {{UtaiteUnit}}         saves the group in Bucket:Utaite groups    (p.saveGroup)
--   {{UtaiteUnitMember}}   saves its members in Bucket:Group members  (p.saveMembers)
--   {{UtaiteGroupGallery}} shows every page in a category             (p.gallery)
--   {{UtaiteGroupCard|X}}  shows one group                             (p.card)
--
-- The search, the filters and the faces/names switch come from the gadget
-- GroupGallery. It reads data-status and data-search of the cards.
--------------------------------------------------------------------------------

local p = {}

local WORDS = { ['Duet Units'] = 'duet' } -- what to call them; otherwise "group"
local MOST_MEMBERS = 8 -- on a card; a link says how many more there are
local MOST_ROWS = 5000 -- the most Bucket gives at once
-- Statuses by the word to look for. "inactive" has to come before "active".
local STATUSES = { { 'disbanded', 'Disbanded' }, { 'inactive', 'Inactive' }, { 'hiatus', 'Hiatus' }, { 'active', 'Active' } }

local function plain(text) return require('Module:SNS')._plain(text or '') end

local function orNil(text) if text ~= '' then return text end end

--------------------------------------------------------------------------------
-- Saving
--------------------------------------------------------------------------------

--- A file name, also from "File:x.png|thumb]]".
function p._file(raw)
	return plain(((raw or ''):gsub('[|%]].*$', ''):gsub('^%s*%[*[Ff]ile:', '')))
end

--- "2016 - 2019</br>2021" gives "2016–2019, 2021".
function p._years(raw)
	local s = plain(((raw or ''):gsub('%s*</?[bB][rR]%s*/?>%s*', ', ')))
	s = s:gsub('%s*%-+%s*', '–'):gsub('%s*–%s*', '–'):gsub('Present', 'present')
	return s == '–' and '' or s
end

function p._status(raw)
	local s = plain(raw):lower()
	for _, status in ipairs(STATUSES) do
		if s:find(status[1], 1, true) then return status[2] end
	end
	return ''
end

--- Name and page of the agency. {{UtaiteUnit}} makes a link of what is in the field,
--- so "Page|Name" works there.
function p._agency(raw)
	local page, label = (raw or ''):match('^%s*:?([^%[%]|<>{}\n]+)|([^%[%]|]+)$')
	if page then return plain(label), mw.text.trim(page) end
	local name = plain(raw)
	return name, (raw or ''):find('[%[%]<>|{}]') and '' or name
end

--- The row of a group, from the parameters of {{UtaiteUnit}}.
function p._groupRow(args, name)
	local agency, agencyPage = p._agency(args.Agency)
	return {
		name = name, kanji = orNil(plain(args.Kanji)), image = orNil(p._file(args.Image)),
		type = orNil(plain(args.Type):lower()), years = orNil(p._years(args.Years)), status = orNil(p._status(args.Status)),
		agency = orNil(agency), agency_page = orNil(agencyPage),
	}
end

--- The row of a member, from a member of Module:UtaiteUnitMember.
function p._memberRow(member)
	return {
		member = plain(member.name), image = member.image, color = member.color,
		status = member.statusKey, leader = member.leader or false,
	}
end

--- Articles and categories have groups; documentation and sandboxes don't count.
local function save(bucket, rows)
	local namespace = mw.title.getCurrentTitle().namespace
	if namespace ~= 0 and namespace ~= 14 then return '' end
	-- A Bucket error must not take the page down with it
	local ok = pcall(function()
		for _, row in ipairs(rows) do mw.bucket(bucket).put(row) end
	end)
	return ok and '' or '[[Category:Utaite with Bucket errors]]'
end

function p.saveGroup(frame)
	return save('utaite_groups', { p._groupRow(frame:getParent().args, frame:preprocess('{{PAGENAME}}')) })
end

function p.saveMembers(members)
	local rows = {}
	for i, member in ipairs(members) do rows[i] = p._memberRow(member) end
	return save('group_members', rows)
end

--------------------------------------------------------------------------------
-- Cards
--------------------------------------------------------------------------------

--- Safe inside an attribute.
local function attribute(text) return mw.text.encode(mw.text.decode(text, true)) end

--- A page as the target of a link; categories and files need the colon.
local function target(page) return page:find(':', 1, true) and ':' .. page or page end

local function memberItem(row)
	-- Only the name is a link; the styles stretch it over the face
	local face = row.image and string.format('[[File:%s|92px|link=|alt=]]', row.image)
		or '<span class="ugg-letter">' .. mw.ustring.sub(row.member, 1, 1) .. '</span>'
	local color = row.color and row.color:match('^#?%w+$')
	return string.format('<li class="ugg-member%s"><span class="ugg-face"%s>%s</span><span class="ugg-name">[[%s]]</span></li>',
		(row.status == 'graduated' or row.status == 'inactive') and ' ugg-former' or '',
		color and string.format(' style="border-color:%s;background-color:%s"', color, color) or '', face, row.member)
end

--- One card.
--- @param group table a row of Bucket:Utaite groups
--- @param members table rows of Bucket:Group members
function p._card(group, members)
	local page = group.page_name
	local link = target(page)
	-- [[Page]] without a label shows the title with its own upper and lower case
	local heading = link == page and '[[' .. page .. ']]' or string.format('[[%s|%s]]', link, group.name)

	local items, words = {}, { group.name, group.kanji or '', group.agency or '' }
	local shown, count = {}, 0
	for _, row in ipairs(members) do
		if row.status ~= 'terminated' then
			count = count + 1
			if count <= MOST_MEMBERS then shown[count] = memberItem(row) end
			words[#words + 1] = row.member
		end
	end
	if count > MOST_MEMBERS then
		shown[#shown + 1] = string.format('<li class="ugg-member ugg-more"><span class="ugg-name">[[%s|+%d<span class="ugg-word"> more</span>]]</span></li>',
			link, count - MOST_MEMBERS)
	end

	local function add(text) items[#items + 1] = text end
	add(string.format('<div class="ugg-card" data-status="%s" data-search="%s">', group.status or '',
		attribute(mw.ustring.lower(table.concat(words, ' ')))))
	add('<div class="ugg-picture">')
	if group.image then
		add(string.format('[[File:%s|120x120px|link=|alt=|class=ugg-back]]', group.image))
		add(string.format('[[File:%s|480x270px|link=%s|alt=%s|class=ugg-front]]', group.image, link, group.name))
	else
		add('<span class="ugg-empty">No picture yet</span>')
	end
	if group.status then add(string.format('<span class="ugg-status ugg-%s">%s</span>', group.status:lower(), group.status)) end
	add('</div><div class="ugg-info"><div class="ugg-title">' .. heading .. '</div>')
	if group.kanji and not group.name:find(group.kanji, 1, true) then add('<div class="ugg-kanji">' .. group.kanji .. '</div>') end
	local agency = group.agency
	if agency and group.agency_page then
		agency = group.agency_page == agency and '[[' .. agency .. ']]' or string.format('[[%s|%s]]', target(group.agency_page), agency)
	end
	if group.years or agency then
		add('<div class="ugg-meta">' .. (group.years or '') .. (group.years and agency and ' · ' or '') .. (agency or '') .. '</div>')
	end
	if #shown > 0 then add('<ul class="ugg-members">' .. table.concat(shown) .. '</ul>') end
	add('</div></div>')
	return table.concat(items)
end

--- A to Z by name, whatever the namespace.
function p._sort(groups)
	local keys = {}
	for _, group in ipairs(groups) do keys[group] = mw.ustring.lower(group.name) .. '\0' .. group.page_name end
	table.sort(groups, function(a, b) return keys[a] < keys[b] end)
	return groups
end

--- Cards for the rows of both buckets. Bucket gives rows in the order of the page they
--- are from. They are matched by exact name here, as Bucket mixes up LAN and LaN.
function p._cards(groups, members)
	local of, seen, first = {}, {}, {}
	for _, row in ipairs(members) do
		of[row.page_name] = of[row.page_name] or {}
		table.insert(of[row.page_name], row)
	end
	for _, group in ipairs(groups) do
		if not seen[group.page_name] then
			seen[group.page_name] = true
			first[#first + 1] = group
		end
	end
	local out = {}
	for i, group in ipairs(p._sort(first)) do out[i] = p._card(group, of[group.page_name] or {}) end
	return out
end

--- A group whose page has no {{UtaiteUnit}}: what its text tells.
function p._fromText(page, name, text)
	local function field(pattern) return text:match('|%s*' .. pattern .. '%s*=%s*([^\n]*)') end
	return {
		page_name = page, name = name,
		image = orNil(p._file(field('[Ii]mage') or text:match('<gallery[^>]*>%s*([^\n<]+)'))),
		years = orNil(p._years(((field('[Yy]ears') or ''):gsub('|.*$', '')))),
		status = orNil(p._status(field('[Ss]tatus'))),
	}
end

--- The groups to show: those on the list, with their row if they have one.
--- @param list string page names with ¤ between them, from DynamicPageList
function p._listed(rows, list, readPage)
	local byPage, out = {}, {}
	for _, row in ipairs(rows) do byPage[row.page_name] = byPage[row.page_name] or row end
	for name in mw.text.gsplit(mw.text.decode(list), '¤', true) do
		local page = mw.text.trim(name):gsub('^:', '') -- DynamicPageList writes :Category:X
		if page ~= '' then out[#out + 1] = byPage[page] or readPage(page) end
	end
	return out
end

local function readPage(page)
	local title = mw.title.new(page)
	local text = title and title:getContent()
	return text and p._fromText(title.prefixedText, title.text, text)
end

local function query(where)
	local function rows(bucket, ...)
		local q = mw.bucket(bucket).select('page_name', ...)
		return where(q).limit(MOST_ROWS).run()
	end
	return rows('utaite_groups', 'name', 'kanji', 'image', 'years', 'status', 'agency', 'agency_page'),
		rows('group_members', 'member', 'image', 'color', 'status')
end

--- {{#invoke:GroupGallery|gallery|name of the category|its pages with ¤ between them}}
function p.gallery(frame)
	-- Bucket doesn't refresh the pages that read it. Asking for the hour makes this page
	-- rebuild after an hour at most.
	os.date('!%H')
	local category = mw.text.trim(frame.args[1] or '')
	local rows, members = query(function(q) return q.where('Category:' .. category) end)
	local cards = p._cards(p._listed(rows, frame.args[2] or '', readPage), members)
	if #cards == 0 then return '<strong class="error">There are no groups in [[:Category:' .. mw.text.nowiki(category) .. ']]</strong>' end
	return '<div class="ugg js-group-gallery" data-word="' .. (WORDS[category] or 'group') .. '"><div class="ugg-bar"></div><div class="ugg-grid">' .. table.concat(cards) .. '</div></div>'
end

function p.card(frame)
	os.date('!%H')
	local title = mw.title.new(mw.text.trim(frame.args[1] or ''))
	local page = title and title.prefixedText or ''
	local groups, members = query(function(q) return q.where('page_name', page) end)
	for _, group in ipairs(groups) do
		if group.page_name == page then return p._cards({ group }, members)[1] end
	end
	return '<strong class="error">There is no group on the page "' .. mw.text.nowiki(page) .. '"</strong>'
end

return p
