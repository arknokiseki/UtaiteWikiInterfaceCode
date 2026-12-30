-- The container of Special:BatchUpload; the BackstageUpload gadget fills it in.
-- Until then it shows one of three states: loading, no access (also without JavaScript),
-- or failed. The OnDemand gadget picks one, the BackstageStates gadget has the styles.
-- SpeciallyCursed prints this as raw HTML: never add anything from the request,
-- a page or an argument here, and keep this page protected.
local p = {}

function p.main()
	return [[<div id="backstage-root" data-tool="upload">
<div class="bs-state bs-state--loading" role="status">
<div class="bs-meter" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
<p>Setting up the upload…</p>
</div>
<div class="bs-state bs-state--denied">
<div class="bs-pass" aria-hidden="true"><b></b>UPLOAD</div>
<h2>You need to log in first</h2>
<p>Log in with an account that may upload, and add up to 50 files at a time, each with its own name, source and license.</p>
<p class="bs-nojs">This page also needs JavaScript, which is off in your browser.</p>
<a class="bs-button" href="/wiki/Special:UserLogin?returnto=Special:BatchUpload">Log in</a>
</div>
<div class="bs-state bs-state--failed">
<div class="bs-meter bs-meter--off" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
<h2>We lost the sound</h2>
<p>The upload tool could not be loaded. Check your connection and try again.</p>
<a class="bs-button" href="">Reload the page</a>
</div>
</div>]]
end

return p
