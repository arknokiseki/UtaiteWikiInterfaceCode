-- The container of Special:BatchUpload; the BackstageUpload gadget fills it in.
-- SpeciallyCursed prints this as raw HTML: never add anything from the request,
-- a page or an argument here, and keep this page protected.
local p = {}

function p.main()
	return '<div id="backstage-root" data-tool="upload"><p>Log in to upload files. This page also needs JavaScript.</p></div>'
end

return p
