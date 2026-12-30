-- The container of Special:Backstage; the Backstage gadgets fill it in.
-- Until then it shows one of three states: loading, no access (also without JavaScript),
-- or failed. The OnDemand gadget picks one, the BackstageStates gadget has the styles.
-- SpeciallyCursed prints this as raw HTML: never add anything from the request,
-- a page or an argument here, and keep this page protected.
local p = {}

function p.main()
	return [[<div id="backstage-root">
<div class="bs-state bs-state--loading" role="status">
<div class="bs-meter" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
<p>Setting the stage…</p>
</div>
<div class="bs-state bs-state--denied">
<div class="bs-pass" aria-hidden="true"><b></b>BACKSTAGE</div>
<h2>You need a backstage pass</h2>
<p>Log in with an account that has access. Every editor can use <a href="/wiki/Special:BatchUpload">Upload files</a>; the other tools are for content moderators and sysops.</p>
<p class="bs-nojs">This page also needs JavaScript. Please turn it on in your browser settings.</p>
<a class="bs-button" href="/wiki/Special:UserLogin?returnto=Special:Backstage">Log in</a>
</div>
<div class="bs-state bs-state--failed">
<div class="bs-meter bs-meter--off" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
<h2>We lost the sound</h2>
<p>The tools could not be loaded. Check your connection and try again.</p>
<a class="bs-button" href="">Reload the page</a>
</div>
</div>]]
end

return p
