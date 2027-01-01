-- The sites of {{ServiceLink}}, for Module:ServiceLink. Data only.
--
-- To add a site, add an entry and upload its two pictures:
--   key     the code editors write, in lower case. Don't change it later
--   name    name for readers
--   kind    the table it goes under in the documentation: shop, music or video.
--           It doesn't change the look of the link
--   url     address of an item, with %s for the ID
-- And if needed:
--   logo    file of the wide logo. Without it: "<key> logo.png". false: there is none,
--           so the link shows the icon and the name
--   icon    file of the small icon. Without it: "<key>.png". false: there is none,
--           so the link shows a globe
--   invert  the logo is dark: turn it light in the dark themes
--   white   the logo is white: turn it dark in the light theme
--   bright  the logo has dark colors: make them brighter in the dark themes
--   closed  the site is gone: the logo stays, without a link, and the old address shows
--           on hover. Works for every link to its domain, whatever the code. If only a
--           part of the domain is gone: the start of the addresses, without https://
--   japan   the site only opens from Japan: albums show its links in a section of their own
--   names   other codes for the same site, in lower case
return {
	kinds = {
		{ key = 'shop', header = 'Shops' },
		{ key = 'music', header = 'Music' },
		{ key = 'video', header = 'Videos and other links' },
	},
	sites = {
		-- Shops
		{ key = 'amazon', name = 'Amazon', kind = 'shop', url = 'http://www.amazon.co.jp/dp/%s', invert = true },
		{ key = 'amiami', name = 'amiami', kind = 'shop', url = 'https://www.amiami.jp/top/detail/detail?gcode=%s', icon = false },
		{ key = 'sony', name = 'Sony Music Shop', kind = 'shop', url = 'https://www.sonymusicshop.jp/m/item/itemShw.php?cd=%s' },
		{ key = 'amatsuki', name = 'Amatsuki Official Goods Shop', kind = 'shop', url = 'https://amatsuki-officialgoods.com/products/%s', icon = false, white = true },
		{ key = 'cielkocka', name = 'Cielkocka Webshop', kind = 'shop', url = 'https://www.cielkocka-webshop.jp/products/%s', icon = false, white = true },
		{ key = 'stapola', name = 'Starlight PolaRis Official Store', kind = 'shop', url = 'https://shop.starpola.com/products/%s', white = true },
		{ key = 'sixfonia', name = 'Sixfonia Official Store', kind = 'shop', url = 'https://shop.sixfonia.com/products/%s' },
		{ key = 'voising-store', name = 'Voising Official Store', kind = 'shop', url = 'https://store.voising-official.com/s/ve/item/detail/%s', icon = false },
		{ key = 'chrono store', name = 'Chrono▷◀Reverse Official Store', kind = 'shop', url = 'https://shop.chronoreverse.com/products/%s', icon = false },
		{ key = 'booth', name = 'Booth', kind = 'shop', url = 'https://%s.booth.pm' },
		{ key = 'sofmap', name = 'sofmap', kind = 'shop', url = 'https://www.sofmap.com/product_detail.aspx?sku=%s', icon = false },
		{ key = 'animate', name = 'Animate', kind = 'shop', url = 'http://www.animate-onlineshop.jp/pd/%s/', bright = true, japan = true },
		{ key = 'animate-intl', name = 'Animate International', kind = 'shop', url = 'https://www.animate.shop/products/%s' },
		{ key = 'cdjapan', name = 'CDJapan', kind = 'shop', url = 'http://www.cdjapan.co.jp/product/%s', invert = true },
		{ key = 'neowing', name = 'Neowing', kind = 'shop', url = 'https://www.neowing.co.jp/product/%s', icon = false, invert = true },
		{ key = 'nicochokuhan', name = 'Nicochokuhan', kind = 'shop', url = 'http://chokuhan.nicovideo.jp/products/detail/%s', logo = false, closed = true },
		{ key = 'd-stage', name = 'D-stage', kind = 'shop', url = 'http://d-stage.com/shop/detail.php?seq=%s', closed = true },
		{ key = 'fasic', name = 'Fasic', kind = 'shop', url = 'http://shop.fasic.jp/?pid=%s' },
		{ key = 'hmv', name = 'HMV', kind = 'shop', url = 'http://www.hmv.co.jp/product/detail/%s' },
		{ key = 'melonbooks', name = 'Melonbooks', kind = 'shop', url = 'http://www.melonbooks.co.jp/detail/detail.php?product_id=%s' },
		{ key = 'victor', name = 'Victor Online Store', kind = 'shop', url = 'https://victor-store.jp/item/%s' },
		{ key = 'three', name = 'THREE!', kind = 'shop', url = 'http://www.lagoa.jp/shopdetail/%s', closed = true },
		{ key = 'toranoana2', name = 'Toranoana', kind = 'shop', url = 'http://www.toranoana.jp/mailorder/article/%s.html', logo = 'toranoana logo.png', icon = 'toranoana.png' },
		{ key = 'toranoana', name = 'Toranoana', kind = 'shop', url = 'https://ec.toranoana.jp/tora_r/ec/item/%s' },
		{ key = 'universal', name = 'Universal', kind = 'shop', url = 'https://store.universal-music.co.jp/product/%s', white = true },
		{ key = 'tower', name = 'TOWER RECORDS', kind = 'shop', url = 'http://tower.jp/item/%s' },
		{ key = 'tsutaya', name = 'Tsutaya', kind = 'shop', url = 'http://shop.tsutaya.co.jp/cd/product.html?janCd=%s', closed = true, invert = true },
		{ key = 'gamers', name = 'Gamers', kind = 'shop', url = 'https://www.gamers.co.jp/pd/%s' },
		{ key = 'gamers2', name = 'Gamers', kind = 'shop', url = 'http://www.gamers-onlineshop.jp/pd/%s', logo = 'gamers logo.png', icon = 'gamers.png' },
		{ key = 'rakuten', name = 'Rakuten', kind = 'shop', url = 'http://books.rakuten.co.jp/rb/%s', bright = true },
		{ key = 'actfamily', name = 'act family', kind = 'shop', url = 'http://actfamily.shop-pro.jp/?pid=%s', closed = true },
		{ key = 'joysound', name = 'JOYSOUND SHOPPING MALL', kind = 'shop', url = 'http://mstore.utasuki.jp/utasuki/%s/goods/goods_detail.html', closed = true },
		{ key = '7net2', name = '7 net shopping', kind = 'shop', url = 'http://www.7netshopping.jp/cd/detail/-/accd/%s', logo = '7net logo.png', icon = '7net.png', bright = true },
		{ key = '7net', name = '7 net shopping', kind = 'shop', url = 'https://7net.omni7.jp/detail/%s', bright = true },
		{ key = 'akibaoo', name = 'Akibaoo', kind = 'shop', url = 'http://www.akibaoo.com/c/item/%s' },
		{ key = 'due', name = 'd-ue', kind = 'shop', url = 'http://d-ue.jp/item/%s' },
		{ key = 'vvstore', name = 'Village Vanguard Online Store', kind = 'shop', url = 'https://vvstore.jp/products/detail/%s' },
		{ key = 'bunkyodo', name = 'Bunkyoudou Hobby & Animega', kind = 'shop', url = 'http://www.bunkyodojoy.com/shop/g/%s', closed = true },
		{ key = 'gekirock', name = 'GEKIROCK CLOTHING', kind = 'shop', url = 'https://shop.gekirock.com/products/detail.php?product_id=%s', icon = false },
		{ key = 'umaa', name = 'U/M/A/A Store', kind = 'shop', url = 'https://store.umaa.net/items/%s', icon = false, bright = true },
		{ key = 'umaa-intl', name = 'U/M/A/A Store International', kind = 'shop', url = 'https://umaastore.com/items/%s', logo = 'umaa logo.png', icon = false, bright = true },
		{ key = 'ponycanyon', name = 'PONYCANYON SHOP', kind = 'shop', url = 'https://shop.ponycan.com/products/detail/%s', logo = 'ponycanyon logo.svg', icon = false, bright = true, closed = true },

		-- Music
		{ key = 'amazonmusic', name = 'Amazon Music', kind = 'music', url = 'https://music.amazon.com/albums/%s', invert = true },
		{ key = 'amazonmusicjp', name = 'Amazon Music JP', kind = 'music', url = 'https://music.amazon.co.jp/albums/%s', invert = true },
		{ key = 'awa', name = 'AWA', kind = 'music', url = 'https://s.awa.fm/album/%s', logo = 'awa logo.svg', invert = true },
		{ key = 'awa-track', name = 'AWA', kind = 'music', url = 'https://s.awa.fm/track/%s', logo = 'awa logo.svg', icon = 'awa.png', invert = true },
		{ key = 'youtubemusic', name = 'YouTube Music', kind = 'music', url = 'https://music.youtube.com/playlist?list=%s', invert = true },
		{ key = 'linemusic', name = 'Line Music', kind = 'music', url = 'https://music.line.me/webapp/album/%s', icon = false, logo = 'line music logo.svg' },
		{ key = 'rakutenmusic', name = 'Rakuten Music', kind = 'music', url = 'https://music.rakuten.co.jp/link/album/%s', icon = false },
		{ key = 'itunes', name = 'iTunes', kind = 'music', url = 'https://itunes.apple.com/jp/album/%s', logo = 'itunes badge.png' },
		{ key = 'itunesjp', name = 'iTunes', kind = 'music', url = 'https://music.apple.com/jp/album/%s', logo = 'itunes badge.png' },
		{ key = 'spotify', name = 'Spotify', kind = 'music', url = 'https://open.spotify.com/intl-ja/album/%s' },
		{ key = 'spotify-track', name = 'Spotify', kind = 'music', url = 'https://open.spotify.com/intl-ja/track/%s', logo = 'spotify logo.png', names = { 'sp' } },
		{ key = 'mora', name = 'mora', kind = 'music', url = 'https://mora.jp/package/%s', invert = true },
		{ key = 'ototoy', name = 'Ototoy', kind = 'music', url = 'https://ototoy.jp/_/default/p/%s' },
		{ key = 'recochoku', name = 'Recochoku', kind = 'music', url = 'http://recochoku.jp/album/%s' },
		{ key = 'dwango', name = 'Dwango', kind = 'music', url = 'https://pc.dwango.jp/portals/album/%s', icon = false },
		{ key = 'googleplaymusic', name = 'Google Play Music', kind = 'music', url = 'https://play.google.com/store/music/album?id=%s', logo = 'googleplaymusic logo.svg', icon = false, bright = true, closed = 'play.google.com/store/music' },
		{ key = 'loudr', name = 'Loudr', kind = 'music', url = 'https://loudr.fm/release/%s', icon = false, closed = true },
		{ key = 'pp', name = 'piapro', kind = 'music', url = 'https://piapro.jp/t/%s', logo = false, icon = 'Piapro.png' },
		{ key = 'sc', name = 'SoundCloud', kind = 'music', url = 'https://soundcloud.com/%s', logo = false },
		{ key = 'tm', name = 'TmBox', kind = 'music', url = 'http://tmbox.net/pl/%s', logo = false, closed = true },

		-- Videos and other links
		{ key = 'yt', name = 'YouTube', kind = 'video', url = 'https://www.youtube.com/watch?v=%s', names = { 'youtube' } },
		{ key = 'nn', name = 'Niconico', kind = 'video', url = 'https://www.nicovideo.jp/watch/%s', logo = false, icon = 'Nnd32.png' },
		{ key = 'bb', name = 'bilibili', kind = 'video', url = 'https://www.bilibili.com/video/%s', logo = false, icon = 'Bilibili2.png' },
		-- Any address: the third parameter is the name
		{ key = '00', name = 'Any address', kind = 'video', url = '%s', logo = false, icon = 'World.png',
			names = { 'external', 'other', 'other shop', 'other shops' } },
	},
}
