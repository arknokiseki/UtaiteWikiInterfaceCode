-- Module:SNS
--
-- The social accounts of an infobox: reads the fields, cleans the values, sorts
-- the accounts and draws their icons. The sites are in Module:SNS/sites.
--
-- A field is a name, a number if needed, and an ending if needed:
--   x = example      an account        x1 = example_staff    another account
--   xi = main        the note for x    x1i = staff           the note for x1
--   xd = yes         x is deleted
-- Accepted in any case, but not with zeros in front (x002), spaces or typos.
--
-- Nothing is required at load time, so that dev-utils/lua-test can load this file.

local p = {}

local ENDINGS = { { 'info', 'info' }, { 'deleted', 'deleted' }, { 'i', 'info' }, { 'd', 'deleted' } }

local function trim(s)
	return mw.text.trim(s or '')
end

--- Without strip markers and comments: safe to use as an ID. The text inside
--- <nowiki> stays, because names like *Nano need it.
local function bare(s)
	s = mw.text.killMarkers(mw.text.unstripNoWiki(tostring(s or ''))):gsub('<!%-%-.-%-%->', '')
	-- Wide spaces, and characters nobody can see, come along when copying
	s = s:gsub('\227\128\128', ' '):gsub('\194\160', ' '):gsub('\226\128[\139\142\143]', ''):gsub('\239\187\191', '')
	return trim(s)
end

--- Wikitext as plain text, for hover texts and Bucket.
function p._plain(text)
	local s = bare(text)
	s = s:gsub('<[rR][eE][fF][^>]*/>', ''):gsub('<[rR][eE][fF][^>]*>.-</[rR][eE][fF]%s*>', '')
	s = s:gsub('<[bB][rR]%s*/?>', ' '):gsub('</?[dD][iI][vV][^>]*>', ' '):gsub('</?[lL][iI][^>]*>', ' '):gsub('<[^>]+>', '')
	s = s:gsub('%[%[[^%[%]|]*|([^%[%]]*)%]%]', '%1'):gsub('%[%[([^%[%]]*)%]%]', '%1')
	s = s:gsub('%[https?://[^%s%]]+%s+([^%]]+)%]', '%1'):gsub('%[https?://[^%s%]]+%]', '')
	s = s:gsub("''+", '')
	return trim((s:gsub('%s+', ' ')))
end

--- A deleted mark: yes or no, and whether it was unclear.
function p._isDeleted(raw)
	local v = bare(raw):lower()
	if v == 'true' or v == 'yes' or v == '1' then return true, false end
	return false, not (v == '' or v == 'false' or v == 'no' or v == '0')
end

--------------------------------------------------------------------------------
-- Field names
--------------------------------------------------------------------------------

--- Look-up tables for a site list.
function p._index(list)
	local index = { list = list, bySite = {}, order = {}, names = {}, noteNames = {} }
	for i, site in ipairs(list.sites) do
		index.bySite[site.key] = site
		index.order[site.key] = i
		for rank, field in ipairs(site.fields) do
			index.names[field:lower()] = { site = site.key, rank = rank }
		end
		for _, field in ipairs(site.noteFields or {}) do
			index.noteNames[field:lower()] = { site = site.key, rank = 1 }
		end
	end
	return index
end

--- Base and number of a name, or nil if the number has zeros in front.
local function splitNumber(name)
	local base, number = name:match('^(.-)(%d*)$')
	if number ~= '' and number ~= '0' and not number:match('^[1-9]') then return nil end
	return base, number
end

--- What a field name means: { site, number, part, base, rank }, or nil.
--- The number stays text, so that a very long one isn't rounded.
function p._parseField(name, index)
	name = tostring(name):lower()
	local function look(text, part, names)
		local base, number = splitNumber(text)
		local hit = base and names[base]
		if hit then return { site = hit.site, rank = hit.rank, base = base, number = number, part = part } end
	end
	local found = look(name, 'account', index.names)
	if found then return found end
	for _, ending in ipairs(ENDINGS) do
		local text, part = ending[1], ending[2]
		if #name > #text and name:sub(-#text) == text then
			local rest = name:sub(1, -#text - 1)
			found = look(rest, part, index.names) or (text == 'info' and look(rest, part, index.noteNames)) or nil
			if found then return found end
		end
	end
	return nil
end

--- Order of two numbers kept as text; no number comes first.
function p._numberLess(a, b)
	if #a ~= #b then return #a < #b end
	return a < b
end

--- The warning for a field nobody knows, with the right name if it is near one.
--- @param known function|nil name → is it another field of the infobox?
function p.unknownMessage(name, index, known)
	name = tostring(name):gsub('%s+', ' ')
	local tries = {
		(name:gsub('%s+', '')),
		name:lower(),
		(name:gsub('^(%D+)0+(%d)', '%1%2')),
		(name:gsub('^(%a+)([iI][nN][fF][oO])(%d+)$', '%1%3%2')),
		(name:gsub('^(%a+)([dD][eE][lL][eE][tT][eE][dD])(%d+)$', '%1%3%2')),
	}
	for _, try in ipairs(tries) do
		if try ~= name and (p._parseField(try, index) or (known and known(try))) then
			return string.format('"%s" isn\'t a field of this infobox. Write it as "%s".', name, try)
		end
	end
	return string.format('"%s" isn\'t a field of this infobox, so it doesn\'t show.', name)
end

--------------------------------------------------------------------------------
-- Values
--------------------------------------------------------------------------------

--- Host and the rest of an address, or nil if the text isn't one.
local function splitAddress(text, index)
	local rest = text:match('^[hH][tT][tT][pP][sS]?://(%S+)$')
	local host, path = (rest or text):match('^([%w.-]+%.%a+)(.*)$')
	if not host then return nil end
	if path ~= '' and not path:match('^[/?#]') then return nil end
	host = host:lower():gsub('^www%.', ''):gsub('^m%.', '')
	if not rest then
		-- Without https:// it is only an address if we know the site: IDs have dots too
		if path == '' or not path:match('^/.') then return nil end
		local known = false
		for _, site in ipairs(index.list.sites) do
			if site.hosts and site.hosts[host] then known = true end
		end
		if not known then return nil end
	end
	return host, path
end

--- The ID in an address of this site. The second value is false if the address
--- goes on after the ID: a post or a work, not the account itself.
local function idFromAddress(site, host, path)
	if site.subdomain and #host > #site.subdomain + 1 and host:sub(-#site.subdomain - 1) == '.' .. site.subdomain then
		return host:sub(1, -#site.subdomain - 2), path:match('^/?$') ~= nil or path:match('^/?[?#]') ~= nil
	end
	local patterns = site.hosts and site.hosts[host]
	if not patterns then return nil end
	if type(patterns) == 'string' then patterns = { patterns } end
	for _, pattern in ipairs(patterns) do
		local _, last, id = path:find(pattern)
		if id then
			local after = path:sub(last + 1)
			return id, after:match('^/?$') ~= nil or after:match('^/?[?#&]') ~= nil
		end
	end
	return nil
end

--- The site of an address: the given one first, then the ones that `allowed` accepts.
local function findSite(host, path, first, index, allowed)
	if first then
		local id, exact = idFromAddress(first, host, path)
		if id then return first, id, exact end
	end
	for _, site in ipairs(index.list.sites) do
		if site ~= first and allowed(site) then
			local id, exact = idFromAddress(site, host, path)
			if id then return site, id, exact end
		end
	end
	return nil
end

--- Cleans the value of an account field: { site, id, note, url, problem }, or nil
--- if it is empty. The site can change: a handle in the field for channel IDs, or
--- a plain address in othersns.
function p._clean(siteKey, raw, index)
	local site = index.bySite[siteKey]

	if siteKey == 'other' then
		local text = trim(raw)
		if bare(text) == '' then return nil end
		local host, path = splitAddress(text, index)
		if not host or not text:match('^[hH][tT][tT][pP]') then return { site = 'other', id = text } end
		local found, id, exact = findSite(host, path, nil, index, function() return true end)
		if found and exact then return { site = found.key, id = id } end
		return { site = 'other', id = text, url = text }
	end

	local text = bare(raw)
	if text == '' then return nil end

	local host, path = splitAddress(text, index)
	if host then
		local found, id = findSite(host, path, site, index, function(other)
			return site.family ~= nil and other.family == site.family
		end)
		if not found then return { site = siteKey, problem = 'othersite' } end
		return { site = found.key, id = id }
	end

	local note
	if site.firstWord then
		local word, rest = text:match('^(%S+)%s+(.+)$')
		if word then text, note = word, rest end
	end
	if site.family == 'youtube' and text:match('^@') then
		site = index.bySite['youtube-handle']
	end
	-- lin.ee has only codes: an ID with @ goes to the other kind of LINE link
	if siteKey == 'line' and text:match('^@') then
		site = index.bySite['line-qr']
	end
	if not site.keepAt then text = text:gsub('^@+', '') end
	-- "15383688/video", "boost_solt/"
	local head = text:match('^([^/]*)/')
	if head and (head == '' or head:match(site.id)) then text = head end
	if text == '' then return nil end

	local result = { site = site.key, id = text, note = note }
	if not text:match(site.id) then result.problem = 'strange' end
	return result
end

--------------------------------------------------------------------------------
-- The list of accounts
--------------------------------------------------------------------------------

--- The text on hover. Deleted accounts get only the note: their templates write
--- "Deleted: name" themselves.
local function hoverText(site, id, note, deleted)
	if site.key == 'other' then return nil end
	if deleted or site.closed then return note end
	if site.code then return note or id end
	local name = (site.at and '@' or '') .. id
	return note and (name .. ', ' .. note) or name
end

--- Reads all account fields of an infobox.
--- @param args table field → value
--- @param list table Module:SNS/sites
--- @return table { accounts, warnings, unknown, check, rest }: `rest` has the names
--- of filled fields that aren't account fields, for the caller to judge.
function p._collect(args, list)
	local index = p._index(list)
	local result = { accounts = {}, warnings = {}, unknown = false, check = false, rest = {} }
	local function warn(...)
		result.warnings[#result.warnings + 1] = string.format(...)
	end

	-- 1. Read the names. pairs() has no fixed order, so sort them first
	local names = {}
	for name, value in pairs(args) do
		if trim(tostring(value)) ~= '' then names[#names + 1] = tostring(name) end
	end
	table.sort(names)
	local entries, extras = {}, {}
	for _, name in ipairs(names) do
		local field = p._parseField(name, index)
		if not field then
			result.rest[#result.rest + 1] = name
		else
			field.name = name
			field.raw = args[name]
			if field.part == 'account' then entries[#entries + 1] = field else extras[#extras + 1] = field end
		end
	end

	-- 2. Give notes and deleted marks to their account: the one with the same start,
	-- or else the one with the same site and number (YTHinfo belongs to YThandle)
	table.sort(entries, function(a, b)
		if a.site ~= b.site then return index.order[a.site] < index.order[b.site] end
		if a.number ~= b.number then return p._numberLess(a.number, b.number) end
		if a.rank ~= b.rank then return a.rank < b.rank end
		return a.name < b.name
	end)
	for _, extra in ipairs(extras) do
		local target
		for _, entry in ipairs(entries) do
			if entry.site == extra.site and entry.number == extra.number then
				if entry.base == extra.base then target = entry break end
				target = target or entry
			end
		end
		if target then
			target[extra.part] = target[extra.part] or extra.raw
			target[extra.part .. 'Name'] = extra.name
		elseif extra.part == 'info' or p._isDeleted(extra.raw) then
			result.unknown = true
			warn('"%s" has no account to go with. The field for the account is missing.', extra.name)
		end
	end

	-- 3. Clean the values
	local found, takenField = {}, {}
	for position, entry in ipairs(entries) do
		local value = p._clean(entry.site, entry.raw, index)
		if value and value.problem == 'othersite' then
			result.check = true
			warn('"%s" has an address of another site, so it doesn\'t show.', entry.name)
		elseif value then
			local site = index.bySite[value.site]
			if value.problem == 'strange' then
				result.check = true
				warn('"%s" doesn\'t look like an account of %s: %s', entry.name, site.name, value.id)
			end
			local deleted, unclear = p._isDeleted(entry.deleted)
			if unclear then
				result.check = true
				warn('"%s" can only be yes or no.', entry.deletedName)
			end
			local note = p._plain(entry.info)
			if note == '' then note = value.note end
			local field = index.bySite[entry.site].fields[1] .. entry.number
			if takenField[field] then field = entry.name end
			takenField[field] = true
			found[#found + 1] = {
				site = site.key, name = site.name, group = site.group, field = field, number = entry.number,
				id = value.id, key = site.case and value.id or value.id:lower(), note = note,
				deleted = deleted, closed = site.closed == true, address = value.url,
				-- YouTube accounts stay where they were written, othersns goes to its site
				order = index.order[entry.site == 'other' and site.key or entry.site],
				late = entry.site == 'other' and site.key ~= 'other', position = position,
				slot = entry.site .. ' ' .. entry.number, written = entry.name,
			}
		end
	end
	table.sort(found, function(a, b)
		if a.order ~= b.order then return a.order < b.order end
		if a.late ~= b.late then return b.late end
		return a.position < b.position
	end)

	-- 4. Show each account once
	local seen, slots = {}, {}
	for _, account in ipairs(found) do
		local same = account.site .. ' ' .. account.key
		if seen[same] then
			result.check = true
			warn('"%s" and "%s" are the same account. It shows once.', seen[same].written, account.written)
			seen[same].note = seen[same].note or account.note
		else
			seen[same] = account
			if slots[account.slot] then
				result.check = true
				warn('"%s" and "%s" are two names for the same field. Give one of them another number.',
					slots[account.slot], account.written)
			end
			slots[account.slot] = account.written
			result.accounts[#result.accounts + 1] = account
		end
	end
	for _, account in ipairs(result.accounts) do
		local site = index.bySite[account.site]
		account.hover = hoverText(site, account.id, account.note, account.deleted)
		if not account.deleted and not account.closed then
			account.url = account.address or (site.url and (string.format(site.url, (account.id:gsub('%s', '%%20')))))
		end
		account.address, account.order, account.late, account.position, account.slot, account.written = nil, nil, nil, nil, nil, nil
	end
	return result
end

--- Fields written twice in a template call. MediaWiki only hands over the last
--- one, so this reads the text of the page. Empty ones don't count.
function p._repeated(text, templates)
	text = tostring(text or ''):gsub('<!%-%-.-%-%->', ''):gsub('<nowiki>.-</nowiki>', '')
	local wanted = {}
	for _, name in ipairs(templates) do wanted[name:lower()] = true end

	local from = 1
	while true do
		local start, last, name = text:find('{{%s*([^{}|]-)%s*[|}]', from)
		if not start then return {} end
		if wanted[name:lower()] then
			-- Walk to the end of the call, and split it at the pipes of the top level
			local parts, depth, at, piece = {}, 0, last, nil
			while true do
				local pos = text:find('[{%[%]}|]', at)
				if not pos then return {} end
				local two = text:sub(pos, pos + 1)
				if two == '{{' or two == '[[' then
					depth, at = depth + 1, pos + 2
				elseif (two == '}}' or two == ']]') and depth > 0 then
					depth, at = depth - 1, pos + 2
				elseif two == '}}' then
					if piece then parts[#parts + 1] = text:sub(piece, pos - 1) end
					break
				else
					if text:sub(pos, pos) == '|' and depth == 0 then
						if piece then parts[#parts + 1] = text:sub(piece, pos - 1) end
						piece = pos + 1
					end
					at = pos + 1
				end
			end
			local count, out = {}, {}
			for _, part in ipairs(parts) do
				local field, value = part:match('^%s*([^=]-)%s*=(.*)$')
				if field and trim(value) ~= '' then
					count[field] = (count[field] or 0) + 1
					if count[field] == 2 then out[#out + 1] = field end
				end
			end
			return out
		end
		from = start + 2
	end
end

--- Shows warnings above the preview. Readers never see them.
function p.warn(messages)
	for _, message in ipairs(messages) do mw.addWarning(mw.text.encode(message)) end
end

--------------------------------------------------------------------------------
-- Icons
--------------------------------------------------------------------------------

--- The icon of an account, drawn by the template of its site.
function p.icon(frame, account, index)
	local site = index.bySite[account.site]
	if not site.template then
		if account.url then
			return string.format('<abbr class="no-external" title="%s">[%s <i class="fa-solid fa-globe"></i>]</abbr>',
				mw.text.encode(account.note or account.url), account.url)
		end
		return account.id
	end
	local args = {}
	for k, v in pairs(site.args or {}) do args[k] = v end
	args[1] = (site.prefix or '') .. account.id
	args[2] = account.hover
	if site.idAsHover and account.note then args[1] = account.id .. ', ' .. account.note end
	if account.deleted and not site.closed then
		for k, v in pairs(site.deletedArg or { deleted = 'yes' }) do args[k] = v end
	end
	return frame:expandTemplate{ title = site.template, args = args }
end

--- One heading of the infobox with its icons, for PortableInfobox.
--- @param draw function account → wikitext
--- @return table, string values for the frame, and the markup that shows them
function p.box(accounts, group, draw)
	local values, cells = {}, {}
	for _, account in ipairs(accounts) do
		if account.group == group.key then
			values[account.field] = '<center>' .. draw(account) .. '</center>'
			cells[#cells + 1] = '<data source="' .. account.field .. '"/>'
		end
	end
	if #cells == 0 then return values, '' end
	return values, string.format('<group collapse="%s" row-items="7"><header>%s</header>%s</group>',
		group.collapse, group.header, table.concat(cells))
end

return p
