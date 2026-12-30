/**
 * Keep code in MediaWiki:Common.js to a minimum as it is unconditionally
 * loaded for all users on every wiki page. If possible create a gadget that is
 * enabled by default instead of adding it here (since gadgets are fully
 * optimized ResourceLoader modules with possibility to add dependencies etc.)
 *
 * Since Common.js isn't a gadget, there is no place to declare its
 * dependencies, so we have to lazy load them with mw.loader.using on demand and
 * then execute the rest in the callback. In most cases these dependencies will
 * be loaded (or loading) already and the callback will not be delayed. In case a
 * dependency hasn't arrived yet it'll make sure those are loaded before this.
 */

/* global mw, $ */
/* jshint strict:false, browser:true */
// Pinned to a commit: a branch URL would run whatever is pushed there next, for everyone.
// To update, read the new file first, then change the commit.
mw.loader.load("https://cdn.jsdelivr.net/gh/lihaohong6/MirahezeDevScripts@ad01223a4bde6986385be9d5f67bcc0488c51501/dist/FilterTable/gadget-impl.js");
mw.loader.using( ['mediawiki.util'] ).done( function () {
/* Begin of mw.loader.using callback */

/**
 * Redirect User:Name/skin.js and skin.css to the current skin's pages
 * (unless the 'skin' page really exists)
 * @source: http://www.mediawiki.org/wiki/Snippets/Redirect_skin.js
 * @rev: 2
 */
if ( mw.config.get( 'wgArticleId' ) === 0 && mw.config.get( 'wgNamespaceNumber' ) === 2 ) {
	var titleParts = mw.config.get( 'wgPageName' ).split( '/' );
	/* Make sure there was a part before and after the slash
	   and that the latter is 'skin.js' or 'skin.css' */
	if ( titleParts.length == 2 ) {
		var userSkinPage = titleParts.shift() + '/' + mw.config.get( 'skin' );
		if ( ( titleParts.slice( -1 ) as any ) == 'skin.js' ) {
			window.location.href = mw.util.getUrl( userSkinPage + '.js' );
		} else if ( ( titleParts.slice( -1 ) as any ) == 'skin.css' ) {
			window.location.href = mw.util.getUrl( userSkinPage + '.css' );
		}
	}
}

/**
 * Map addPortletLink to mw.util
 * @deprecated: Use mw.util.addPortletLink instead.
 */
mw.log.deprecate( window, ('addPortletLink' as any), (mw.util.addPortletLink as any), 'Use mw.util.addPortletLink instead' );

/**
 * Extract a URL parameter from the current URL
 * @deprecated: Use mw.util.getParamValue with proper escaping
 */
mw.log.deprecate( window, ('getURLParamValue' as any), (mw.util.getParamValue as any), 'Use mw.util.getParamValue instead' );

/**
 * Test if an element has a certain class
 * @deprecated:  Use $(element).hasClass() instead.
 */
( mw.log.deprecate as any )( window, 'hasClass', function ( element: any, className: any ) {
	return $( element ).hasClass( className );
}, 'Use jQuery.hasClass() instead' );

/**
 * @source www.mediawiki.org/wiki/Snippets/Load_JS_and_CSS_by_URL
 * @rev 6
 */
var extraCSS = mw.util.getParamValue( 'withCSS' ),
	extraJS = mw.util.getParamValue( 'withJS' );

if ( extraCSS ) {
	if ( extraCSS.match( /^MediaWiki:[^&<>=%#]*\.css$/ ) ) {
		mw.loader.load( '/w/index.php?title=' + extraCSS + '&action=raw&ctype=text/css', 'text/css' );
	} else {
		mw.notify( 'Only pages from the MediaWiki namespace are allowed.', { title: 'Invalid withCSS value' } );
	}
}

if ( extraJS ) {
	if ( extraJS.match( /^MediaWiki:[^&<>=%#]*\.js$/ ) ) {
		mw.loader.load( '/w/index.php?title=' + extraJS + '&action=raw&ctype=text/javascript' );
	} else {
		mw.notify( 'Only pages from the MediaWiki namespace are allowed.', { title: 'Invalid withJS value' } );
	}
}

/* Actions specific to the edit page */
if ( mw.config.get( 'wgAction' ) === 'edit' || mw.config.get( 'wgAction' ) === 'submit' ) {
	/**
	 * Fix edit summary prompt for undo
	 *
	 *  Fixes the fact that the undo function combined with the "no edit summary prompter"
	 *  complains about missing editsummary, if leaving the edit summary unchanged.
	 *  Added by [[User:Deskana]], code by [[User:Tra]].
	 *  See also [[phab:T10912]].
	 */
	$(function () {
		if (document.location.search.indexOf('undo=') !== -1 && document.getElementsByName('wpAutoSummary')[0]) {
			(document.getElementsByName('wpAutoSummary')[0] as any).value = '1';
		}
	});
}

/* ----------------------------------------------------- */
/* Custom ProfilePage Schema Injector                    */
/* Bypasses WikiSEO schema limitations safely            */
/* ----------------------------------------------------- */
if ( mw.config.get( 'wgNamespaceNumber' ) === 0 ) {
    $(function () {
        var $d = $('#utaite-schema-data');
        if (!$d.length) return;
        // Read data-* as raw strings: jQuery's .data() would coerce numeric-looking handles
        var attr = function (k: string): string { return ($d.attr('data-' + k) || '').trim(); };

        var person: any = { "@type": attr('type') || "Person", "name": attr('name') };
        if (attr('altname')) person.alternateName = attr('altname');
        if (attr('memberof')) person.memberOf = { "@type": "MusicGroup", "name": attr('memberof') };

        // Module:Utaite lists the addresses of all accounts. The attributes per site are
        // for pages still cached with the old template
        var sameAs: string[] = attr('sameas').split(/\s+/).filter(Boolean);
        if (!sameAs.length) [['https://www.youtube.com/@', 'ythandle'], ['https://x.com/', 'twitter'],
         ['https://www.instagram.com/', 'instagram'], ['https://bsky.app/profile/', 'bluesky'],
         ['https://www.tiktok.com/@', 'tiktok'], ['https://www.twitch.tv/', 'twitch'],
         ['https://soundcloud.com/', 'soundcloud']].forEach(function (s) {
            if (attr(s[1])) sameAs.push(s[0] + attr(s[1]));
        });
        if (sameAs.length) person.sameAs = sameAs;

        // Add to WikiSEO's ProfilePage if it exists; otherwise create one
        var merged = false;
        $('script[type="application/ld+json"]').each(function () {
            try {
                var data = JSON.parse(this.textContent as string);
                var items = data["@graph"] || [data];
                for (var i = 0; i < items.length; i++) {
                    if (items[i]["@type"] === "ProfilePage") {
                        items[i].mainEntity = person;
                        this.textContent = JSON.stringify(data);
                        merged = true;
                        return false;
                    }
                }
            } catch (_e) {}
        });
        if (!merged) {
            var s = document.createElement('script');
            s.type = 'application/ld+json';
            s.text = JSON.stringify({ "@context": "https://schema.org", "@type": "ProfilePage", "mainEntity": person });
            document.head.appendChild(s);
        }
    });
}

/* End of mw.loader.using callback */
} );
/* DO NOT ADD CODE BELOW THIS LINE */

export {};
