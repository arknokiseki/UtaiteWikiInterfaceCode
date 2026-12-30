-- The social sites of the infobox, for Module:SNS. Data only.
--
-- The icons show in the order of this list. To add a site, add an entry:
--   key       short name for the code and for Bucket. Don't change it later
--   name      name for readers
--   group     the heading it goes under: sns, mylist or community
--   fields    names of the field in the infobox, in any case. The oldest name first.
--             Numbers (x2), notes (x2i) and deleted marks (x2d) work by themselves
--   template  the template that draws the icon: {{template|ID|hover text}}
--   url       address of an account, with %s for the ID
--   hosts     how to find the ID in a pasted address: site → pattern(s) for the rest
--   id        pattern of a normal ID; others show too, but get a warning
-- And if needed:
--   args        more parameters for the template
--   deletedArg  its parameter for deleted accounts, if that isn't deleted=yes
--   prefix      goes before the ID in the template
--   at          the hover text shows the ID with an @
--   code        the ID means nothing to readers, so the hover text shows only the note
--   case        upper and lower case are different accounts
--   keepAt      the @ is part of the ID
--   firstWord   only the first word is the ID, the rest is the note
--   closed      the site is gone: no links
--   idAsHover   the template shows its first parameter as the hover text
--   family      a pasted address of another site in the family is fine too
--   noteFields  old names that exist only with "info"
--   subdomain   the ID is in front of this: ID.booth.pm
return {
	groups = {
		{ key = 'sns', header = 'SNS', collapse = 'open' },
		{ key = 'mylist', header = 'NND Mylist', collapse = 'open' },
		{ key = 'community', header = 'NND Community & Channel', collapse = 'closed' },
	},
	sites = {
		-- Videos
		{ key = 'youtube-channel', name = 'YouTube channel', group = 'sns', fields = { 'YTchannel', 'ytc' },
			template = 'YtC', deletedArg = { [4] = 'true' }, url = 'https://www.youtube.com/channel/%s',
			hosts = { ['youtube.com'] = '^/channel/([%w_-]+)' }, id = '^UC[%w_-]+$',
			family = 'youtube', firstWord = true, code = true, case = true },
		{ key = 'youtube-user', name = 'YouTube user', group = 'sns', fields = { 'YTusername', 'ytu' }, noteFields = { 'YT' },
			template = 'YtC', args = { [3] = 'username' }, deletedArg = { [4] = 'true' }, url = 'https://www.youtube.com/user/%s',
			hosts = { ['youtube.com'] = '^/user/([^/?#]+)' }, id = '^[%w_.-]+$', family = 'youtube' },
		{ key = 'youtube-handle', name = 'YouTube', group = 'sns', fields = { 'YThandle', 'yth' },
			template = 'YtC', prefix = '@', deletedArg = { [4] = 'true' }, url = 'https://www.youtube.com/@%s',
			hosts = { ['youtube.com'] = '^/@([^/?#]+)' }, id = '^[^%s/@]+$', family = 'youtube', at = true },
		{ key = 'niconico', name = 'Niconico', group = 'sns', fields = { 'NNDuserpage', 'nnd' },
			template = 'Nicovideo', args = { [3] = 'user' }, url = 'https://www.nicovideo.jp/user/%s',
			hosts = { ['nicovideo.jp'] = '^/user/(%d+)' }, id = '^%d+$', code = true },
		{ key = 'bilibili', name = 'Bilibili', group = 'sns', fields = { 'BBuserspace', 'bili' },
			template = 'BBSpace', url = 'https://space.bilibili.com/%s',
			hosts = { ['space.bilibili.com'] = '^/(%d+)' }, id = '^%d+$', code = true },
		-- Social
		{ key = 'twitter', name = 'Twitter', group = 'sns', fields = { 'Twitter', 'x' },
			template = 'Twitter', url = 'https://x.com/%s',
			hosts = { ['x.com'] = '^/@?([%w_]+)', ['twitter.com'] = '^/@?([%w_]+)' }, id = '^[%w_]+$', at = true },
		{ key = 'instagram', name = 'Instagram', group = 'sns', fields = { 'Instagram', 'ig' },
			template = 'Instagram', url = 'https://www.instagram.com/%s',
			hosts = { ['instagram.com'] = '^/([%w_.]+)' }, id = '^[%w_.]+$', at = true },
		{ key = 'tiktok', name = 'TikTok', group = 'sns', fields = { 'Tiktok', 'tt' },
			template = 'Tiktok', args = { size = '16px' }, url = 'https://www.tiktok.com/@%s',
			hosts = { ['tiktok.com'] = '^/@([%w_.-]+)' }, id = '^[%w_.-]+$', at = true },
		{ key = 'line', name = 'LINE', group = 'sns', fields = { 'Line' },
			template = 'Line', url = 'https://lin.ee/%s',
			hosts = { ['lin.ee'] = '^/([%w_-]+)' }, id = '^[%w_-]+$', family = 'line', code = true, case = true },
		{ key = 'line-page', name = 'LINE page', group = 'sns', fields = { 'LinePage' },
			template = 'Line', args = { [3] = 'LinePage' }, url = 'https://page.line.me/%s',
			hosts = { ['page.line.me'] = '^/([^/?#]+)' }, id = '^[%w_.-]+$', family = 'line', code = true, case = true },
		{ key = 'line-qr', name = 'LINE QR', group = 'sns', fields = { 'Lineqrpage', 'lineqr' },
			template = 'Line', args = { [3] = 'LineQR' }, url = 'https://line.me/R/ti/p/%s',
			hosts = { ['line.me'] = '^/R/ti/p/([^/?#]+)' }, id = '^[%w_.@%%~-]+$', family = 'line', code = true, case = true, keepAt = true },
		{ key = 'threads', name = 'Threads', group = 'sns', fields = { 'Threads' },
			template = 'Threads', url = 'https://www.threads.net/@%s',
			hosts = { ['threads.net'] = '^/@([%w_.]+)', ['threads.com'] = '^/@([%w_.]+)' }, id = '^[%w_.]+$', at = true },
		{ key = 'weibo', name = 'Weibo', group = 'sns', fields = { 'Weibo' },
			template = 'Weibo', url = 'https://weibo.com/u/%s',
			hosts = { ['weibo.com'] = { '^/u/(%d+)', '^/(%d+)' } }, id = '^%d+$', code = true },
		{ key = 'bluesky', name = 'Bluesky', group = 'sns', fields = { 'Bluesky', 'bsky' },
			template = 'Bluesky', url = 'https://bsky.app/profile/%s',
			hosts = { ['bsky.app'] = '^/profile/([^/?#]+)' }, id = '^[%w.:-]+$', at = true },
		{ key = 'ameba', name = 'Ameba', group = 'sns', fields = { 'ameba' },
			template = 'Ameba', url = 'https://ameblo.jp/%s',
			hosts = { ['ameblo.jp'] = '^/([%w_-]+)', ['ameba.jp'] = '^/profile/general/([%w_-]+)', ['profile.ameba.jp'] = { '^/ameba/([%w_-]+)', '^/([%w_-]+)' } }, id = '^[%w_-]+$' },
		{ key = 'pixiv', name = 'Pixiv', group = 'sns', fields = { 'pixiv', 'pxv' },
			template = 'Pixiv/2', url = 'https://www.pixiv.net/users/%s',
			hosts = { ['pixiv.net'] = { '^/users/(%d+)', '^/%a+/users/(%d+)', '^/member%.php%?id=(%d+)' } }, id = '^%d+$', code = true },
		-- Live
		{ key = 'twitcast', name = 'Twitcast', group = 'sns', fields = { 'Twitcast', 'Twitcasting' },
			template = 'Twitcast', url = 'https://twitcasting.tv/%s',
			hosts = { ['twitcasting.tv'] = '^/([%w_:]+)' }, id = '^[%w_:]+$' },
		{ key = 'twitch', name = 'Twitch', group = 'sns', fields = { 'Twitch' },
			template = 'Twitch', url = 'https://www.twitch.tv/%s',
			hosts = { ['twitch.tv'] = '^/([%w_]+)' }, id = '^[%w_]+$' },
		{ key = 'chzzk', name = 'CHZZK', group = 'sns', fields = { 'chzzk' },
			template = 'Chzzk', url = 'https://chzzk.naver.com/%s',
			hosts = { ['chzzk.naver.com'] = { '^/live/(%x+)', '^/(%x+)' } }, id = '^%x+$', code = true },
		-- Music and audio
		{ key = 'spotify', name = 'Spotify', group = 'sns', fields = { 'Spotify' },
			template = 'Spotify', url = 'https://open.spotify.com/artist/%s',
			hosts = { ['open.spotify.com'] = { '^/artist/(%w+)', '^/intl%-%a+/artist/(%w+)' } }, id = '^%w+$', code = true, case = true },
		{ key = 'soundcloud', name = 'SoundCloud', group = 'sns', fields = { 'Soundcloud', 'sc' },
			template = 'Soundcloud', url = 'https://soundcloud.com/%s',
			hosts = { ['soundcloud.com'] = '^/([%w_-]+)' }, id = '^[%w_-]+$' },
		{ key = 'nana', name = 'nana', group = 'sns', fields = { 'Nana' },
			template = 'Nana', url = 'https://nana-music.com/users/%s',
			hosts = { ['nana-music.com'] = '^/users/([%w_-]+)' }, id = '^[%w_-]+$', code = true },
		{ key = 'applemusic', name = 'Apple Music', group = 'sns', fields = { 'applemusic' },
			template = 'Apple Music', url = 'https://music.apple.com/jp/artist/%s',
			hosts = {
				['music.apple.com'] = { '^/%a+/artist/[^/]+/(%d+)', '^/%a+/artist/(%d+)' },
				['itunes.apple.com'] = { '^/%a+/artist/[^/]+/i?d?(%d+)', '^/%a+/artist/i?d?(%d+)' },
			}, id = '^%d+$', code = true },
		{ key = 'tunecore', name = 'TuneCore', group = 'sns', fields = { 'tunecore' },
			template = 'TuneCore', url = 'https://www.tunecore.co.jp/artists/%s',
			hosts = { ['tunecore.co.jp'] = '^/artists?/([^/?#]+)' }, id = '^[^%s/]+$' },
		{ key = 'piapro', name = 'Piapro', group = 'sns', fields = { 'piapro' },
			template = 'Piapro', url = 'https://piapro.jp/%s',
			hosts = { ['piapro.jp'] = '^/([%w_-]+)' }, id = '^[%w_-]+$' },
		-- Shop and questions
		{ key = 'booth', name = 'Booth', group = 'sns', fields = { 'Booth' },
			template = 'Booth', url = 'https://%s.booth.pm/', subdomain = 'booth.pm', id = '^[%w-]+$' },
		{ key = 'marshmallow', name = 'Marshmallow', group = 'sns', fields = { 'Marshmallow' },
			template = 'Marshmallow', url = 'https://marshmallow-qa.com/%s',
			hosts = { ['marshmallow-qa.com'] = '^/([%w_-]+)' }, id = '^[%w_-]+$' },
		{ key = 'fanbox', name = 'Fanbox', group = 'sns', fields = { 'fanbox' },
			template = 'Fanbox', url = 'https://%s.fanbox.cc', subdomain = 'fanbox.cc',
			hosts = { ['fanbox.cc'] = '^/@([%w_-]+)' }, id = '^[%w_-]+$' },
		-- Other
		{ key = 'litlink', name = 'lit.link', group = 'sns', fields = { 'litlink' },
			template = 'Litlink', url = 'https://lit.link/%s',
			hosts = { ['lit.link'] = { '^/%l%l/([^/?#]+)', '^/([^/?#]+)' } }, id = '^[^%s/]+$' },
		-- (websites and blogs: an icon made by hand, or only an address)
		{ key = 'other', name = 'Other', group = 'sns', fields = { 'othersns' } },
		-- Closed: only the logo
		{ key = 'voiceblog', name = 'Voiceblog', group = 'sns', fields = { 'Voiceblog' },
			template = 'Voiceblog', id = '^%S+$', closed = true, idAsHover = true },
		-- {{TmBox}}, not {{Tmbox}}: that one is a message box for talk pages
		{ key = 'tmbox', name = 'TmBox', group = 'sns', fields = { 'Tmbox' },
			template = 'TmBox', id = '^%S+$', closed = true, idAsHover = true },

		{ key = 'mylist', name = 'Niconico mylist', group = 'mylist', fields = { 'mylist' },
			template = 'Nicovideo', args = { [3] = 'mylist' }, url = 'https://www.nicovideo.jp/mylist/%s',
			hosts = { ['nicovideo.jp'] = { '^/mylist/(%d+)', '^/user/%d+/mylist/(%d+)' } }, id = '^%d+$', code = true },

		{ key = 'nicommu', name = 'Niconico community', group = 'community', fields = { 'nicommu' },
			template = 'Nicovideo', args = { [3] = 'community' },
			hosts = { ['com.nicovideo.jp'] = '^/community/(co%d+)' }, id = '^c?o?%d+$', code = true, closed = true },
		{ key = 'niconico-channel', name = 'Niconico channel', group = 'community', fields = { 'NNDchannel', 'nndch' },
			template = 'Nicovideo', args = { [3] = 'channel' }, url = 'https://ch.nicovideo.jp/%s',
			hosts = { ['ch.nicovideo.jp'] = '^/([%w_-]+)' }, id = '^[%w_-]+$' },
	},
}
