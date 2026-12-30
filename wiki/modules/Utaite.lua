-- Module:Utaite
--
-- The infobox of utaite articles, {{Utaite}}: names, picture, birthday, social
-- accounts, samples, signature. It also adds the categories, the texts for search
-- engines and the rows in Bucket.
--
-- The box is drawn by the PortableInfobox extension. The social accounts come from
-- Module:SNS, and the list of sites from Module:SNS/sites.
--
-- Nothing is required at load time, so that dev-utils/lua-test can load this file.

local p = {}

local MONTHS = { 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September',
	'October', 'November', 'December' }

-- References get their numbers in the order in which the fields are read: these
-- first, then the others as the article has them
local READ_FIRST = { 'affiliation', 'officialjapname', 'gender', 'country', 'years', 'image' }

-- Field names → their entry in Module:Utaite/fields; the ones in any case also in lower case
local known
local function knownFields()
	if not known then
		known = { exact = {}, anyCase = {} }
		for _, entry in ipairs(mw.loadData('Module:Utaite/fields')) do
			known.exact[entry.field] = true
			if entry.anyCase then known.anyCase[entry.field] = true end
		end
	end
	return known
end

local function sns() return require('Module:SNS') end

local function has(v)
	return v ~= nil and v:match('%S') ~= nil
end

--- The value, or '' if the field is empty or missing.
local function get(args, name)
	local v = args[name]
	return has(v) and mw.text.trim(v) or ''
end

--- Is this a field of the infobox, apart from the accounts? The value is only for
--- text without a name: many articles have |thumb after the picture.
function p._known(name, value)
	local fields = knownFields()
	return fields.exact[name] == true or fields.anyCase[name:lower()] == true
		or (name:match('^%d+$') ~= nil and value ~= nil and mw.text.trim(value) == 'thumb')
end

--- The names of fields that nobody knows.
local function unknownFields(args, result)
	local out = {}
	for _, name in ipairs(result.rest) do
		if not p._known(name, args[tonumber(name)] or args[name]) then out[#out + 1] = name end
	end
	return out
end

--------------------------------------------------------------------------------
-- Texts
--------------------------------------------------------------------------------

--- Gender without its reference, for categories and Bucket.
function p._gender(raw)
	return sns()._plain(raw)
end

--- The line under the picture.
function p._caption(args, page)
	local out = has(args.pagename) and get(args, 'pagename') or page
	if has(args.imagedescr) then
		out = out .. '&nbsp;' .. get(args, 'imagedescr')
	elseif has(args.imagesong) then
		local whose = ({ male = 'his', female = 'her' })[p._gender(args.gender):lower()] or 'their'
		out = out .. '&nbsp;as seen in ' .. whose .. ' ' .. (has(args.songfeat) and get(args, 'songfeat') .. ' ' or '')
			.. 'cover of ' .. get(args, 'imagesong')
	elseif has(args.imagegroup) then
		out = out .. '&nbsp;as seen in ' .. get(args, 'imagegroup')
	elseif has(args.otherillustrator) then
		out = out .. '&nbsp;as depicted by ' .. get(args, 'otherillustrator')
	end
	if has(args.officialillustrator) then out = out .. ', illust. by ' .. get(args, 'officialillustrator') end
	return out
end

--- The age on a day in the year somebody turns `age`: "30", or "29 or 30" when the
--- month or day isn't known and it makes a difference.
local function agedAt(birthmonth, birthday, age, month, day)
	local before = month and (month < birthmonth or (month == birthmonth and day and day < birthday))
	local after = month and (month > birthmonth or (month == birthmonth and day and day >= birthday))
	if before then return string.format('%d', age - 1) end
	if after then return string.format('%d', age) end
	return string.format('%d or %d', age - 1, age)
end

--- Birthday with the age, and its source.
--- @param today table { year, month, day } in Japan
--- @param cite string what to show if there is no source
function p._birth(args, today, cite)
	if not has(args.birthmonth) then return '' end
	local month, day, year = get(args, 'birthmonth'), get(args, 'birthday'), get(args, 'birthyear')
	local out = MONTHS[tonumber(month)] or ''
	if day ~= '' then out = out .. '&nbsp;' .. day end
	if year ~= '' then
		out = out .. ', ' .. year
		local m, d, y = tonumber(month), tonumber(day), tonumber(year)
		if m and d and y then
			local died = get(args, 'status'):lower():find('deceased', 1, true) and tonumber(get(args, 'deathyear'))
			local text
			if died then
				text = 'aged ' .. agedAt(m, d, died - y, tonumber(get(args, 'deathmonth')), tonumber(get(args, 'deathday')))
			else
				text = 'age ' .. agedAt(m, d, today.year - y, today.month, today.day)
			end
			out = out .. '&nbsp;(' .. text .. ')'
		end
	end
	return out .. (has(args.birthref) and get(args, 'birthref') or cite)
end

--------------------------------------------------------------------------------
-- For search engines
--------------------------------------------------------------------------------

--- The first of several names or groups, as plain text.
local function firstName(raw, how)
	if not has(raw) then return '' end
	return require('Module:TextCleaner')[how]({ args = { mw.text.killMarkers(mw.text.unstripNoWiki(raw)) } })
end

--- Parameters of {{#seo:}}. The empty first one has to be there.
function p._seo(args, page)
	local plain = sns()._plain
	local japanese = firstName(args.officialjapname, 'cleanName')
	local group = firstName(args.affiliation, 'getFirst')
	local what = ({ Male = 'a male', Female = 'a female', Androgynous = 'an androgynous' })[p._gender(args.gender)] or 'an'
	return {
		'',
		title_mode = 'replace',
		title = (japanese ~= '' and japanese or page) .. ' (' .. page .. ') — Utaite Wiki',
		description = page .. (japanese ~= '' and ' (' .. japanese .. ')' or '') .. ' is ' .. what .. ' utaite'
			.. (has(args.country) and ' from ' .. plain(args.country) or '')
			.. (has(args.years) and ', active ' .. plain((args.years:gsub('%s*<[bB][rR]%s*/?>%s*', ', '))) or '') .. '. '
			.. (group ~= '' and 'Affiliated with ' .. group .. '.&nbsp;' or '')
			.. 'See profile, covers and discography on Utaite Wiki.',
		keywords = 'utaite, ' .. page .. (japanese ~= '' and ', ' .. japanese or '') .. ', utattemita, Japanese cover singer',
		image = plain(args.image),
		image_alt = page .. ' profile image — Utaite Wiki',
		type = 'ProfilePage',
		site_name = 'Utaite Wiki',
		locale = 'en_US',
		twitter_card = 'summary_large_image',
	}
end

--- Hidden data that MediaWiki:Common.js turns into structured data for Google.
--- `sameas` has all accounts; the ones after it are for a Common.js still cached.
function p._schema(args, accounts, page)
	local urls, first = {}, {}
	for _, account in ipairs(accounts) do
		if account.url then
			urls[#urls + 1] = account.url
			first[account.site] = first[account.site] or account.id
		end
	end
	local out = { '<div id="utaite-schema-data" style="display:none;"' }
	local function add(name, value)
		out[#out + 1] = string.format(' data-%s="%s"', name, (mw.text.encode(value or '')))
	end
	add('name', mw.text.decode(page))
	add('type', 'Person')
	add('memberof', firstName(args.affiliation, 'getFirst'))
	add('altname', firstName(args.officialjapname, 'cleanName'))
	add('sameas', table.concat(urls, ' '))
	add('ythandle', first['youtube-handle'])
	for _, site in ipairs{ 'twitter', 'instagram', 'bluesky', 'tiktok', 'twitch', 'soundcloud' } do
		add(site, first[site])
	end
	return table.concat(out) .. '></div>'
end

--------------------------------------------------------------------------------
-- Categories and Bucket
--------------------------------------------------------------------------------

--- The categories of an article.
--- @param result table from Module:SNS _collect
--- @param repeated table names of fields written twice
function p._categories(args, today, result, repeated)
	local out = {}
	local function add(name, when)
		if when ~= false then out[#out + 1] = name end
	end
	local gender = p._gender(args.gender)
	add(gender .. ' Utaite', gender == 'Male' or gender == 'Female' or gender == 'Androgynous')

	local month, day = get(args, 'birthmonth'), get(args, 'birthday')
	local m, d = tonumber(month), tonumber(day)
	if not has(args.birthref) then
		add('Utaite with Missing Birth Reference')
	elseif m and d then
		add(string.format('Birthday/%02d/%02d', m, d))
	end
	-- Read by the birthday gadget
	add("Today's Birthdays", m == today.month and d == today.day)

	-- {{Active}} and {{Inactive}} bring their own categories
	add('Inactive Singers', get(args, 'status') == 'Inactive')
	local niconico = false
	for _, account in ipairs(result.accounts) do niconico = niconico or account.site == 'niconico' end
	add('Has NND', niconico)
	add('Has Age Parameter', has(args.age))
	add('Page with imagedescr parameter', has(args.imagedescr))
	add('Page with songfeat parameter', has(args.songfeat))

	add('Utaite with unknown fields', result.unknown or #unknownFields(args, result) > 0)
	add('Utaite with accounts to check', result.check)
	add('Utaite with a field filled in twice', #repeated > 0)

	add('Page with Utaite Template')
	add('Utaite')
	return out
end

--- A whole number between two others, or nil.
local function whole(raw, from, to)
	local n = tonumber(sns()._plain(raw))
	return n and n % 1 == 0 and n >= from and n <= to and n or nil
end

--- Row for Bucket:Utaite or Bucket:Youtaite.
function p._row(args, page, kind)
	local plain = sns()._plain
	return {
		name = has(args.pagename) and plain(args.pagename) or page,
		image = has(args.image) and plain(args.image) or nil,
		category = mw.text.trim(p._gender(args.gender) .. ' ' .. kind),
		has_profile = true,
		birthyear = whole(args.birthyear, 1900, 2100),
		birthmonth = whole(args.birthmonth, 1, 12),
		birthday = whole(args.birthday, 1, 31),
	}
end

--- Rows for Bucket:Utaite and Bucket:Social accounts.
function p._rows(args, accounts, page)
	local rows = { utaite = p._row(args, page, 'Utaite'), accounts = {} }
	local name = rows.utaite.name
	for _, account in ipairs(accounts) do
		-- An icon made by hand in othersns isn't an account we can read
		if account.site ~= 'other' then
			rows.accounts[#rows.accounts + 1] = {
				name = name, profile = 'utaite', site = account.site, account = account.id, account_key = account.key,
				url = account.url, info = account.note, deleted = account.deleted, position = #rows.accounts + 1,
			}
		end
	end
	return rows
end

local function save(bucket, rows)
	-- A Bucket error must not take the article down with it
	return (pcall(function()
		for _, row in ipairs(rows) do mw.bucket(bucket).put(row) end
	end))
end

--- {{Youtaite}} saves its row with this. Its infobox isn't made here.
function p.saveYoutaite(frame)
	save('youtaite', { p._row(frame:getParent().args, frame:preprocess('{{PAGENAME}}'), 'Youtaite') })
	return ''
end

--------------------------------------------------------------------------------
-- Birthdays
--------------------------------------------------------------------------------

--- Parameters of {{BirthdayEntry}} from a row; "Unknown" for what is missing.
function p._birthdayCard(page, row)
	row = row or {}
	local function number(n) return n and string.format('%02d', n) or 'Unknown' end
	return {
		name = page, image = row.image or 'Unknown', birthyear = number(row.birthyear),
		birthmonth = number(row.birthmonth), birthday = number(row.birthday),
	}
end

--- {{ProcessSingerPage/Birthday|PAGE}}: the birthday card of an utaite or youtaite.
function p.birthday(frame)
	local page = mw.text.trim(frame.args[1] or '')
	if page == '' then return "'''not exist'''" end
	local row
	for _, bucket in ipairs{ 'utaite', 'youtaite' } do
		-- Bucket mixes up LAN and LaN, so take only the row with exactly this name
		row = row or sns()._exact(mw.bucket(bucket).select('page_name', 'image', 'birthyear', 'birthmonth', 'birthday')
			.where('page_name', page).run(), page)[1]
	end
	return frame:expandTemplate{ title = 'BirthdayEntry', args = p._birthdayCard(page, row) }
end

--------------------------------------------------------------------------------
-- The box
--------------------------------------------------------------------------------

--- Today in Japan. Reading only the date and hour lets pages stay cached longer
--- than os.time() would.
local function today()
	local utc = os.date('!*t')
	local stamp = os.time{ year = utc.year, month = utc.month, day = utc.day, hour = utc.hour + 9 }
	local japan = os.date('*t', stamp)
	return { year = japan.year, month = japan.month, day = japan.day }
end

--- Builds the markup for PortableInfobox. Values never go into the markup itself,
--- where an & or a <ref> could break it: they are parameters of the frame.
local function builder()
	local self = { values = {}, markup = {} }
	function self.add(text) self.markup[#self.markup + 1] = text end
	--- A value for {{{…}}} in the markup
	function self.value(text)
		local name = 'uw-value-' .. #self.markup
		self.values[name] = text
		return '{{{' .. name .. '}}}'
	end
	--- A row that shows only if it has a value
	function self.row(source, label, text)
		if not has(text) then return end
		self.values[source] = text
		self.add(string.format('<data source="%s">%s</data>', source, label and '<label>' .. label .. '</label>' or ''))
	end
	--- A heading with one thing under it
	function self.section(header, source, text)
		if not has(text) then return end
		self.values[source] = text
		self.add(string.format('<group collapse="open" row-items="1"><header>%s</header><data source="%s"/></group>', header, source))
	end
	return self
end

--- A YouTube or Niconico sample.
local function sample(frame, args, prefix, template)
	if not has(args[prefix]) then return '' end
	local function part(name) return has(args[prefix .. name]) and get(args, prefix .. name) or nil end
	return '<center>' .. frame:expandTemplate{ title = template, args = {
		id = get(args, prefix), song = part('song') or 'A sample of a song',
		singer = part('singer') or frame:preprocess('{{BASEPAGENAME}}'), producer = part('producer'),
	} } .. '</center>'
end

local function box(frame, args, accounts, index, page, cite)
	local b = builder()
	for _, name in ipairs{ 'uaca', 'utca', 'image' } do b.values[name] = args[name] end

	b.add('<group row-items="1"><header><center>' .. b.value(has(args.pagename) and get(args, 'pagename') or page)
		.. '</center></header><image source="image"/>')
	b.add('<data source="image"><format>' .. b.value(p._caption(args, page)) .. '</format></data></group>')

	local info = has(args.officialnameinfo) and get(args, 'officialnameinfo') or nil
	local japanese, romaji = get(args, 'officialjapname'), get(args, 'officialromajiname')
	if japanese ~= '' and romaji ~= '' then
		japanese = japanese .. " (''" .. romaji .. "'')&nbsp;" .. (info and '(' .. info .. ')' or '')
	end
	b.row('officialjapname', 'Japanese', japanese)
	local chinese = get(args, 'officialchinname')
	local pinyin = get(args, 'officialpinyinname')
	if chinese ~= '' and (pinyin ~= '' or info) then
		chinese = chinese .. ' (' .. (pinyin ~= '' and "''" .. pinyin .. "''" or '') .. (info or '') .. ')'
	end
	b.row('officialchinname', 'Chinese', chinese)
	local english = get(args, 'officialengname')
	if english ~= '' and info then english = english .. ' (' .. info .. ')' end
	b.row('officialengname', 'English', english)
	if has(args.aka) then
		b.row('aka', 'Also known as', '<div style="height:5vh; overflow-y:scroll;" class="custom-scroll">' .. args.aka .. '</div>')
	end
	b.row('fanmark', 'Fan Mark', args.fanmark)
	b.row('fanname', 'Fan Name', args.fanname)
	b.row('gender', 'Gender', has(args.gender) and args.gender or 'Unknown')
	b.row('birth', 'Born', p._birth(args, today(), cite))
	b.row('status', 'Status', has(args.status) and args.status or 'Active')
	b.row('years', 'Years active', args.years)
	b.row('affiliation', 'Affiliation', args.affiliation)

	for _, group in ipairs(index.list.groups) do
		local values, markup = sns().box(accounts, group, function(account) return sns().icon(frame, account, index) end)
		for k, v in pairs(values) do b.values[k] = v end
		b.add(markup)
	end

	b.row('country', 'Origin', args.country)
	b.row('partner', 'Collab partners', args.partner)
	b.row('otheractivity', 'Other activities', args.otheractivity)
	b.section('Sample', 'ytsample', sample(frame, args, 'ytsample', 'YTsample'))
	b.section('Sample', 'nndsample', sample(frame, args, 'nndsample', 'NNDsample'))
	if has(args.signature) then
		local invert = has(args['sign-invert']) and get(args, 'sign-invert') or 'off'
		b.section('Signature', 'signature', string.format(
			'<center><div class="utaite-signature utaite-signature-img si-%s" data-sign-invert="%s">[[File:%s|%s]]</div></center>',
			invert, invert, get(args, 'signature'), has(args.signsize) and get(args, 'signsize') or '60px'))
	end

	return frame:newChild{ title = 'Template:Utaite', args = b.values }:extensionTag('infobox', table.concat(b.markup), {
		theme = 'utaite-infobox',
		['accent-color-source'] = 'uaca',
		['accent-color-text-source'] = 'utca',
	})
end

--------------------------------------------------------------------------------
-- Documentation
--------------------------------------------------------------------------------

--- TemplateData, for VisualEditor.
function p._templateData()
	local params, order = {}, {}
	local function add(name, entry)
		params[name] = entry
		order[#order + 1] = name
	end
	for _, entry in ipairs(mw.loadData('Module:Utaite/fields')) do
		if not entry.hidden then
			add(entry.field, { label = entry.label, description = entry.description, type = entry.type, default = entry.default })
		end
	end
	for _, field in ipairs(sns()._fields(mw.loadData('Module:SNS/sites'))) do
		add(field.name, { label = field.label, type = 'string', aliases = #field.others > 0 and field.others or nil,
			description = field.help .. ' ' .. field.more })
	end
	return {
		description = 'The infobox of utaite articles: profile, birthday, social accounts and samples.',
		format = 'block', params = params, paramOrder = order,
	}
end

--- The tables of fields for Template:Utaite/doc. {{#invoke:Utaite|docs|accounts}} has
--- the social accounts, {{#invoke:Utaite|docs}} the other fields and the TemplateData.
function p.docs(frame)
	local nowiki = mw.text.nowiki
	local out = { '{| class="wikitable"' }
	if mw.text.trim(frame.args[1] or '') == 'accounts' then
		out[#out + 1] = '! Field !! Also works !! Site !! What to write'
		for _, field in ipairs(sns()._fields(mw.loadData('Module:SNS/sites'))) do
			local others = {}
			for i, other in ipairs(field.others) do others[i] = '<code>' .. other .. '</code>' end
			out[#out + 1] = '|-\n| <code>' .. field.name .. '</code> || ' .. table.concat(others, ', ') .. ' || ' .. field.label
				.. ' || ' .. nowiki(field.help)
		end
		return table.concat(out, '\n') .. '\n|}'
	end
	out[#out + 1] = '! Field !! Name !! What to write !! Without it'
	for _, entry in ipairs(mw.loadData('Module:Utaite/fields')) do
		if not entry.hidden then
			out[#out + 1] = '|-\n| <code>' .. entry.field .. '</code> || ' .. entry.label .. ' || ' .. nowiki(entry.description)
				.. ' || ' .. nowiki(entry.default or '')
		end
	end
	return table.concat(out, '\n') .. '\n|}\n<div style="display:none">'
		.. frame:extensionTag('templatedata', mw.text.jsonEncode(p._templateData())) .. '</div>'
end

--- {{Utaite}}
function p.main(frame)
	local args, given = {}, frame:getParent().args
	for _, name in ipairs(READ_FIRST) do args[name] = given[name] end
	for name, value in pairs(given) do
		if type(name) == 'string' and knownFields().anyCase[name:lower()] then name = name:lower() end
		if has(value) or args[name] == nil then args[name] = value end
	end

	local SNS = sns()
	local list = mw.loadData('Module:SNS/sites')
	local index = SNS._index(list)
	local result = SNS._collect(args, list)
	local title = mw.title.getCurrentTitle()
	local article = title.namespace == 0
	local page = frame:preprocess('{{PAGENAME}}')

	-- Only for the category: MediaWiki itself warns about these in the preview
	local repeated = SNS._repeated(title:getContent(), { 'Utaite', 'Template:Utaite' })
	SNS.warn(result.warnings)
	for _, name in ipairs(unknownFields(args, result)) do
		SNS.warn{ name:match('^%d+$')
			and 'There is text without a field name: ' .. mw.ustring.sub(SNS._plain(args[tonumber(name)] or args[name]), 1, 60)
			or SNS.unknownMessage(name, index, p._known) }
	end

	local out = { p._schema(args, result.accounts, page) }
	if article then out[#out + 1] = frame:callParserFunction('#seo', p._seo(args, page)) end
	local cite = article and '&#32;' .. frame:expandTemplate{ title = 'cite' } or ''
	-- (link previews leave out what is in blacklist-pPreview)
	out[#out + 1] = '<div class="blacklist-pPreview">' .. box(frame, args, result.accounts, index, page, cite) .. '</div>'
	if article then
		for _, name in ipairs(p._categories(args, today(), result, repeated)) do
			out[#out + 1] = '[[Category:' .. name .. ']]'
		end
		local rows = p._rows(args, result.accounts, page)
		if not (save('utaite', { rows.utaite }) and save('social_accounts', rows.accounts)) then
			out[#out + 1] = '[[Category:Utaite with Bucket errors]]'
		end
	end
	return table.concat(out)
end

return p
