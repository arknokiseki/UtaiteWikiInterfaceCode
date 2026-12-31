-- The licenses and kinds of media for Module:License. Data only.
--
-- licenses: title, tag, icon, type (color) and text, as in Module:Box.
--           button: a button that opens the editor
--           cc = { version, conditions } makes the text of a Creative Commons license
-- media:    icon and label. text: what the box says when it shows alone
return {
	licenses = {
		['cc-by-4.0'] = { cc = { '4.0', 'by' } },
		['cc-by-sa-4.0'] = { cc = { '4.0', 'by', 'sa' } },
		['cc-by-nc-4.0'] = { cc = { '4.0', 'by', 'nc' } },
		['cc-by-nc-sa-4.0'] = { cc = { '4.0', 'by', 'nc', 'sa' } },
		['cc-by-sa-3.0'] = { cc = { '3.0', 'by', 'sa' }, foot = 'This is an older version. For your own work, use [https://creativecommons.org/licenses/by-sa/4.0/ version 4.0] instead.' },
		fairuse = { type = 'info', icon = 'copyright', title = 'Fair use', text = 'The copyright of this file is owned by the creator of this image who is not affiliated with Utaite Wiki. It is believed by Utaite wiki that this image is used to illustrate the subject of the image, and thus falls under the [[Wikipedia:fair use|fair use]] clause of [[Wikipedia:United States copyright law|United States copyright law]]. Any other uses of this image may be [[Wikipedia:copyright_infringement|Copyright Infringement]]. For more information, please see [[Wikipedia:Non-free content|Non-free content]]. If you are the copyright holder of this image and believe the use of this image here does not fall under fair use, please contact one of the [[Utaite Wiki:Administrators|Administrators]].' },
		pd = { type = 'success', icon = 'creative-commons-zero', title = 'Public domain', text = 'This file is in the [[wikipedia:public domain|public domain]]: its [[wikipedia:copyright|copyright]] holder has released it, its copyright has expired, or it is ineligible for copyright. This applies worldwide.' },
		self = { type = 'success', icon = 'user-pen', title = 'Uploaded by its author', text = 'The photographer or author uploaded this file.' },
		permission = { type = 'success', icon = 'handshake', title = 'Used with permission', text = 'This file is copyrighted. The copyright holder has given permission for its use.' },
		free = { type = 'success', icon = 'circle-check', title = 'Free license', text = 'This file is licensed under a free license.' },
		wikimedia = { type = 'info', icon = 'globe', title = 'From Wikimedia', text = 'This file was originally uploaded on Wikipedia or another Wikimedia project.' },
		none = { type = 'danger', icon = 'circle-question', title = 'No license', text = 'This file does not have information on its copyright status.', button = 'Add a license' },
	},
	media = {
		avatar = { icon = 'circle-user', label = 'Official avatar' },
		photo = { icon = 'camera', label = 'Real life photo', text = 'From a concert, social media, a live stream or similar.' },
		song = { icon = 'music', label = 'Song avatar' },
		anikora = { icon = 'users', label = 'Anikora thumbnail', text = 'A thumbnail of an anikora on Niconico.' },
		cover = { icon = 'compact-disc', label = 'Single or album cover' },
		video = { icon = 'film', label = 'Music video thumbnail' },
		famous = { icon = 'star', label = 'Famous utattemita song' },
		event = { icon = 'calendar-days', label = 'Event thumbnail' },
		fanart = { icon = 'palette', label = 'Fan depiction' },
		logo = { icon = 'icons', label = 'Icon or logo' },
		illustrator = { icon = 'paintbrush', label = 'Avatar illustrator', text = 'Used for [[Avatar Illustrators]].' },
		guide = { icon = 'book-open', label = 'Guide or tutorial', text = 'Used in tutorials, guides or explanations of rules.' },
		profile = { icon = 'id-badge', label = 'User profile', text = 'Used on a user page.' },
		free = { icon = 'circle-check', label = 'Copyright free material', text = 'Free to use.' },
	},
}
