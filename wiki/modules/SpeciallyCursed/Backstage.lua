-- The container of Special:Backstage; the Backstage gadgets fill it in.
-- SpeciallyCursed prints this as raw HTML: never add anything from the request,
-- a page or an argument here, and keep this page protected.
local p = {}

function p.main()
	return '<div id="backstage-root"><p>These tools are for content moderators and sysops.</p></div>'
end

return p
