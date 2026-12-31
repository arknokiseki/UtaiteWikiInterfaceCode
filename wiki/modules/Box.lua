-- Module:Box
--
-- The boxes of the wiki: licenses, notices, notes. Used by {{Box}}, and by the templates
-- made from it ({{Notice}}, {{Note}}, {{WIP}}, Module:License...).
--
--   {{Box|type=warning|title=Outdated|text=...}}   card
--   {{Box|style=header|title=...|text=...}}        with a strip on top, for the one thing
--                                                  nobody may miss
--   {{Box|style=note|text=...}}                    one or two sentences inside a text
--
-- The look is in Template:Box/styles.css. Nothing is required at load time, so that
-- dev-utils/lua-test can load this file.

local p = {}

local STYLES = '<templatestyles src="Template:Box/styles.css" />'

-- Default icon of each type
local TYPES = { info = 'circle-info', success = 'circle-check', tip = 'lightbulb', warning = 'triangle-exclamation',
	danger = 'circle-exclamation', neutral = 'circle-info', ai = 'robot' }

-- Names from the older templates
local ALIASES = {
	notice = 'info', blue = 'info', upcoming = 'info',
	green = 'success', reminder = 'tip',
	warn = 'warning', orange = 'warning', yellow = 'warning', content = 'warning', style = 'warning',
	red = 'danger', important = 'danger', moderate = 'warning', minor = 'info', error = 'danger', gotcha = 'danger', delete = 'danger', speedy = 'danger',
	gray = 'neutral', grey = 'neutral', note = 'neutral', protection = 'neutral', purple = 'ai',
}

local BRANDS = { youtube = true, wikipedia = true, discord = true, github = true }

-- Effects that can follow the name of an icon: gear spin, music flip-horizontal
local EFFECTS = {}
for _, name in ipairs({ 'spin', 'spin-pulse', 'spin-reverse', 'pulse', 'beat', 'fade', 'beat-fade', 'bounce', 'shake',
	'flip', 'flip-horizontal', 'flip-vertical', 'flip-both', 'rotate-90', 'rotate-180', 'rotate-270' }) do EFFECTS[name] = true end

local FACTS = { yes = 'check', no = 'xmark', must = 'circle' }

local function trim(s)
	return mw.text.trim(tostring(s or ''))
end

--- The first parameter that has a value.
local function pick(args, ...)
	for _, name in ipairs({ ... }) do
		local v = trim(args[name])
		if v ~= '' then return v end
	end
	return ''
end

local function flag(v)
	v = trim(v):lower()
	return v ~= '' and v ~= 'no' and v ~= 'false' and v ~= '0'
end

--- An icon: a name of Font Awesome or uw:name for the wiki's own icons, with effects
--- behind it if needed (gear spin), or ready wikitext.
function p._icon(icon)
	icon = trim(icon)
	if icon == '' or icon == 'none' then return '' end
	if not icon:find('^[%w%s:-]+$') then return icon end
	local name, rest = icon:match('^(%S+)%s*(.*)$')
	local own = name:match('^uw:([%w-]+)$')
	if not own and name:find(':') then return icon end
	name = own or name:gsub('^fa%-', '')
	local prefix = own and 'uw-' or 'fa-'
	local set = own and 'uw-icon' or (BRANDS[name] or name:find('^creative%-commons')) and 'fa-brands' or 'fa-solid'
	local effects = ''
	for word in rest:gmatch('%S+') do
		word = word:gsub('^fa%-', '')
		if EFFECTS[word] then effects = effects .. ' ' .. prefix .. word end
	end
	return '<i class="' .. set .. ' ' .. prefix .. name .. effects .. '" aria-hidden="true"></i>'
end

local function kind(v)
	v = trim(v):lower()
	v = ALIASES[v] or v
	return TYPES[v] and v or 'info'
end

--- Lists and paragraphs only work at the start of a line, and there a space would
--- make a line into a code block.
local function block(s)
	if s:find('\n') or s:find('^[*#:;{]') then return '\n' .. s:gsub('\n[ \t]+', '\n') .. '\n' end
	return s
end

local function div(class, content)
	return content ~= '' and '<div class="' .. class .. '">' .. content .. '</div>' or ''
end

--- yes1, no1, must1...: what is allowed, forbidden or required, in this order.
local function facts(args)
	local out = {}
	for _, name in ipairs({ 'yes', 'no', 'must' }) do
		for i = 1, 9 do
			local v = pick(args, name .. i, i == 1 and name or nil)
			if v ~= '' then
				local icon = pick(args, name .. 'icon' .. i)
				out[#out + 1] = '<span class="ubox__fact ubox__fact--' .. name .. '">' .. p._icon(icon ~= '' and icon or FACTS[name]) .. v .. '</span>'
			end
		end
	end
	return table.concat(out)
end

--- A link that looks like a button: an address or a page.
local function button(args)
	local label, link = pick(args, 'button'), pick(args, 'link')
	if label == '' or link == '' then return '' end
	local target = (link:find('^%a+://') or link:find('^//')) and '[' .. link .. ' ' .. label .. ']' or '[[:' .. link .. '|' .. label .. ']]'
	return '<span class="ubox__button plainlinks">' .. target .. '</span>'
end

--- The HTML of a box, without its styles. Empty when there is nothing to show.
function p._render(args)
	local look = trim(args.style):lower()
	local class = kind(pick(args, 'type', 'tone'))
	local icon = p._icon(pick(args, 'icon') ~= '' and pick(args, 'icon') or TYPES[class])
	local title, text = pick(args, 'title', 'header'), pick(args, 'text', 'info', 'content', 1, '1')
	local quote, image = pick(args, 'quote'), pick(args, 'image'):gsub('^[Ff]ile:', ''):gsub('^[Ii]mage:', '')
	local extra = pick(args, 'class')
	extra = extra ~= '' and ' ' .. mw.text.encode(extra) or ''

	if look == 'note' then
		if title == '' and text == '' then return '' end
		-- A <div> would end the paragraph around a note in the line
		local inline = flag(args.inline)
		local tag = inline and 'span' or 'div'
		return '<' .. tag .. ' class="ubox-note ubox--' .. class .. (inline and ' ubox-note--inline' or '') .. extra .. '" role="note">'
			.. icon .. '<' .. tag .. ' class="ubox-note__text">' .. (title ~= '' and '<b>' .. title .. '</b> ' or '')
			.. (inline and text or block(text)) .. '</' .. tag .. '></' .. tag .. '>'
	end

	local tag = pick(args, 'tag')
	tag = tag ~= '' and '<span class="ubox__tag">' .. p._icon(args.tagicon) .. tag .. '</span>' or ''
	local head = (title ~= '' and '<span class="ubox__title">' .. title .. '</span>' or '') .. tag
	local content = (quote ~= '' and div('ubox__quote', '“' .. quote .. '”') or '')
	local rest = div('ubox__text', block(text)) .. div('ubox__facts', facts(args)) .. div('ubox__foot', block(pick(args, 'foot', 'comment')))
	local action = button(args)
	if head == '' and content == '' and rest == '' then return '' end

	local strip = look == 'header' and title ~= ''
	if strip then
		return '<div class="ubox ubox--' .. class .. ' ubox--header' .. extra .. '" role="note"><div class="ubox__strip">' .. icon .. head .. '</div>'
			.. div('ubox__body', content .. rest .. div('ubox__foot', action)) .. '</div>'
	end
	local side = image ~= '' and div('ubox__image', '[[File:' .. image .. '|144px|link=|alt=]]') or div('ubox__icon', icon)
	return '<div class="ubox ubox--' .. class .. (image ~= '' and ' ubox--image' or '') .. (action ~= '' and ' ubox--action' or '')
		.. (side == '' and ' ubox--plain' or '') .. extra .. '" role="note">' .. side
		.. div('ubox__body', content .. div('ubox__head', head) .. rest) .. div('ubox__action', action) .. '</div>'
end

--- For other modules: a box with its styles.
function p.box(frame, args)
	local html = p._render(args)
	return html ~= '' and frame:preprocess(STYLES) .. html or ''
end

--- For {{Box}}. Parameters of #invoke win over those of the template.
function p.main(frame)
	local args = {}
	for k, v in pairs(frame:getParent().args) do args[k] = v end
	for k, v in pairs(frame.args) do
		if trim(v) ~= '' then args[k] = v end
	end
	return p.box(frame, args)
end

return p
