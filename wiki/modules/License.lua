-- Module:License
--
-- The boxes on file pages, made with Module:Box. The texts are in Module:License/data,
-- the categories in the templates.
--
--   {{#invoke:License|main|cc-by-4.0}}            a license
--   {{#invoke:License|main|fairuse|media=cover}}  with a tag for the kind of media
--   {{#invoke:License|media|photo}}               only the kind of media

local p = {}

local NAMES = { by = 'Attribution', nc = 'NonCommercial', sa = 'ShareAlike' }
local MUST = { by = 'Give credit and say what you changed', nc = 'Not for commercial use', sa = 'Pass it on under the same license' }

local function trim(s)
	return mw.text.trim(tostring(s or ''))
end

local function data()
	return mw.loadData('Module:License/data')
end

--- The parameters for a Creative Commons license.
local function creativeCommons(version, conditions, author)
	local names, codes = {}, {}
	local args = { type = 'success', icon = 'creative-commons' }
	for i, c in ipairs(conditions) do
		names[i], codes[i] = NAMES[c], c
		args['must' .. i], args['musticon' .. i] = MUST[c], 'creative-commons-' .. c
		if c == 'nc' then args.nc = true end
	end
	local code = table.concat(codes, '-')
	args.title = table.concat(names, '-') .. ' ' .. version
	args.tag = 'CC ' .. code:upper() .. ' ' .. version
	args.yes1 = args.nc and 'Share and adapt' or 'Share and adapt, even commercially'
	args.nc = nil
	args.text = author ~= '' and "By '''" .. author .. "'''" or ''
	args.foot = '[https://creativecommons.org/licenses/' .. code .. '/' .. version .. '/ Full license]'
	return args
end

--- The parameters of Module:Box for a license.
function p._args(id, given)
	local license = data().licenses[trim(id):lower()]
	if not license then return { type = 'danger', title = 'Unknown license: ' .. trim(id) } end
	local args = {}
	if license.cc then
		local conditions = {}
		for i, v in ipairs(license.cc) do
			if i > 1 then conditions[#conditions + 1] = v end
		end
		args = creativeCommons(license.cc[1], conditions, trim(given.author))
		if license.foot then args.foot = args.foot .. '<br />' .. license.foot end
	else
		for k, v in pairs(license) do args[k] = v end
	end
	local media = data().media[trim(given.media)]
	if media then args.tag, args.tagicon = media.label, media.icon end
	return args
end

function p._license(id, given)
	return require('Module:Box')._render(p._args(id, given))
end

local function mediaArgs(id)
	local media = data().media[trim(id)]
	if not media then return { type = 'danger', title = 'Unknown kind of media: ' .. trim(id) } end
	return { type = 'info', icon = media.icon, title = media.label, text = media.text }
end

function p._media(id)
	return require('Module:Box')._render(mediaArgs(id))
end

function p.main(frame)
	local args = p._args(frame.args[1], frame.args)
	if args.button then args.link = tostring(mw.title.getCurrentTitle():fullUrl('action=edit')) end
	return require('Module:Box').box(frame, args)
end

function p.media(frame)
	return require('Module:Box').box(frame, mediaArgs(frame.args[1]))
end

return p
