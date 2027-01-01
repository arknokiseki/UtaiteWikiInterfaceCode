-- Module:Album — unified album renderer.
-- Accepts three input dialects (t1*, legacy track1*, legacy {{Track}} records),
-- normalises them into one model, and renders card + tracklist + tabs.

local p = {}

--- Trims a value and treats editor placeholders as absent.
-- {{Track}} renders "N/A" for an empty credit, and editors have typed it
-- literally; left alone, a column of nothing but "N/A" would look populated.
function p._clean(v)
  v = mw.text.trim(v or '')
  if v == 'N/A' or v == '-' then return '' end
  return v
end

-- Short names of the album-level parameters. albumtitle and datereleased are
-- also read by Template:Album itself (for Bucket): keep their short names there
-- in step.
local ALBUM_SHORT = {
  xfdy  = 'crossfadeyt',
  xfdyt = 'crossfadeyt',
  xfdn  = 'crossfadennd',
  xfdnnd = 'crossfadennd',
  xfdsc = 'crossfadesc',
  at    = 'albumtitle',
  ojt   = 'officialjaptitle',
  ort   = 'officialromtitle',
  oet   = 'officialengtitle',
  date  = 'datereleased',
  art   = 'albumartist',
  catno = 'catalognumber',
  spid  = 'spotifyalbumid',
  plyt  = 'playlistyt',
}

-- Album-level misspellings observed in live ns-0 wikitext.
local ALBUM_TYPOS = {
  crossfadeytid    = 'crossfadeyt',
  crossfadenndid   = 'crossfadennd',
  cossradenndid    = 'crossfadennd',
  crossdafenndid   = 'crossfadennd',
  crossfadend      = 'crossfadennd',
  crossfadesoundcloud = 'crossfadesc',
  daterealeased    = 'datereleased',
  releasedate      = 'datereleased',
  albumartist      = 'albumartist',
  jpshops          = 'jpshops',
  spotifyalbumid   = 'spotifyalbumid',
  officialjapptitle = 'officialjaptitle',
}

-- Stems of the per-track parameters, misspelled ones ("trac9arranger") included.
local TRACK_STEMS = {
  trac = 'track', trakk = 'track', tracl = 'track', trach = 'track', track = 'track',
  t = 't',
}
-- Short names of the per-track fields: t1t is t1title. A track suffix letter may
-- come before one (t14bt is the title of 14b), so no short name may be a letter
-- followed by another short name. "n" is taken (the displayed number); bonus and
-- hidden have none, since t14b would look like track 14b.
local FIELD_SHORT = {
  t = 'title', i = 'info', u = 'utaite', s = 'utaite', l = 'lyricist',
  c = 'composer', a = 'arranger', g = 'group', len = 'length', op = 'otherprod',
}
local FIELD_TYPOS = {
  lyrcist = 'lyricist', lyricst = 'lyricist', yricist = 'lyricist',
  arrange = 'arranger', arrangement = 'arranger', compsoser = 'composer',
  notes = 'info', note = 'info', singer = 'utaite', singers = 'utaite',
}
-- Every per-track field, after typo repair.
local KNOWN_FIELDS = {
  title = true, info = true, utaite = true, lyricist = true, composer = true,
  arranger = true, group = true, length = true, otherprod = true, n = true,
  bonus = true, hidden = true,
}

--- Repairs the field part of a per-track key, which may start with a track
-- suffix letter ("btitle" in trac14btitle). The whole of it is read as a field
-- first, so "arranger" is never suffix "a" plus "rranger"; no field is a letter
-- followed by another field, so the two readings never compete.
local function repairField(rest)
  local field = FIELD_TYPOS[rest] or FIELD_SHORT[rest] or rest
  if KNOWN_FIELDS[field] then return field end
  local suffix, tail = string.match(rest, '^(%l)(%l+)$')
  if suffix then
    local f = FIELD_TYPOS[tail] or FIELD_SHORT[tail] or tail
    if KNOWN_FIELDS[f] then return suffix .. f end
  end
  return field
end

--- Maps a short name or known misspelling to its canonical parameter name.
function p._canonical(key)
  local lower = string.lower(key or '')
  local album = ALBUM_TYPOS[lower] or ALBUM_SHORT[lower]
  if album then return album end

  local stem, num, field = string.match(lower, '^(%a+)(%d+)(%a+)$')
  if stem and TRACK_STEMS[stem] then
    return TRACK_STEMS[stem] .. num .. repairField(field)
  end

  return key
end

-- U+241E SYMBOL FOR RECORD SEPARATOR and U+241F SYMBOL FOR UNIT SEPARATOR,
-- as UTF-8 bytes. Real C0 control characters cannot be used here: MediaWiki
-- replaces U+001E/U+001F with U+FFFD during parsing, and the numeric entities
-- &#30;/&#31; survive expansion only as literal five-character text. These
-- printable symbols pass through template expansion unchanged, and are
-- conspicuous if a record ever escapes unparsed.
local RS = '\226\144\158'
local FS = '\226\144\159'

local RECORD_FIELDS = {
  'n', 'title', 'info', 'utaite', 'lyricist', 'composer', 'arranger', 'group',
}

--- True when |track= still holds pre-migration {{Track}} markup.
-- Template edits purge dependent pages lazily, so a cached page can deliver
-- old <tr> output to the new module. Detecting it lets us pass it through
-- rather than requiring the two template edits to be ordered.
function p._isLegacyHtml(blob)
  blob = blob or ''
  if string.find(blob, RS, 1, true) then return false end
  return string.find(blob, '<tr', 1, true) ~= nil
end

--- Splits `s` on the multi-byte literal `sep`.
-- Lua patterns cannot express a negated multi-byte character class, so the
-- separators are matched with plain finds rather than `[^sep]`.
local function splitPlain(s, sep)
  local parts, pos = {}, 1
  while true do
    local a, b = string.find(s, sep, pos, true)
    if not a then
      parts[#parts + 1] = string.sub(s, pos)
      return parts
    end
    parts[#parts + 1] = string.sub(s, pos, a - 1)
    pos = b + 1
  end
end

--- Links to other sites are logos in an album card, but small icons beside a track.
local function withIcons(info)
  if not info:find('px|link=', 1, true) then return info end
  return require('Module:ServiceLink')._logosToIcons(info)
end

--- Takes the links to shops that only open from Japan out of a shop list: the sites
-- with `japan = true` in Module:ServiceLink/sites, whose logos have that class.
-- A list with headings or a table stays whole, because its links belong under them.
-- @return the other links, and the links that were taken out
function p._splitJapan(list)
  if list:find('<[hHtT][%drRdD]') or ('\n' .. list):find('\n%s*=') then return list, '' end
  local japan = {}
  local rest = list:gsub('%[%[File:[^%[%]]*service%-japan[^%[%]]*%]%]', function(link)
    japan[#japan + 1] = link
    return ''
  end)
  if #japan > 0 and rest:gsub('<br%s*/?>', ''):gsub('&nbsp;', ''):match('^%s*$') then rest = '' end
  return rest, table.concat(japan)
end

--- Splits a |track= blob of {{Track}} records into track tables.
function p._parseRecords(blob)
  local tracks = {}
  local records = splitPlain(blob or '', RS)
  -- Element 1 is whatever preceded the first separator, which is not a record.
  for i = 2, #records do
    local fields = splitPlain(records[i], FS)
    local track = {}
    for j, key in ipairs(RECORD_FIELDS) do
      local value = fields[j] or ''
      track[key] = (key == 'n') and mw.text.trim(value) or p._clean(value)
    end
    track.info = withIcons(track.info or '')
    if track.title and track.title ~= '' then
      tracks[#tracks + 1] = track
    end
  end
  return tracks
end

local TRACK_FIELDS = {
  'title', 'info', 'utaite', 'lyricist', 'composer', 'arranger', 'group',
  'length', 'otherprod',
}

--- True for a yes-ish flag value (|t3bonus=true, yes, y, 1).
local function flag(v)
  v = string.lower(mw.text.trim(v or ''))
  return v ~= '' and v ~= 'false' and v ~= 'no' and v ~= 'n' and v ~= '0'
end

--- Reads one track's fields for index `idx` (a string: "14", or "14b" for a
-- suffixed track) under a given prefix.
local function readTrack(norm, prefix, idx)
  -- |t<N>n= overrides the displayed number (e.g. "B", "18-A"); the index still
  -- decides the order. It does not count towards `any`, nor do the flags.
  local label = mw.text.trim(norm[prefix .. idx .. 'n'] or '')
  local track = { n = (label ~= '') and label or tostring(idx) }
  local any = false
  for _, field in ipairs(TRACK_FIELDS) do
    local v = p._clean(norm[prefix .. idx .. field])
    track[field] = v
    if v ~= '' then any = true end
  end
  track.info = withIcons(track.info)
  track.bonus = flag(norm[prefix .. idx .. 'bonus'])
  track.hidden = flag(norm[prefix .. idx .. 'hidden'])
  return track, any
end

--- Rewrites every argument key to its canonical name. When a parameter is given
-- under several names, the canonical one wins if it is filled, then the longest.
local function normaliseArgs(args)
  local norm, others = {}, {}
  for k, v in pairs(args) do
    if type(k) == 'string' and p._canonical(k) ~= k then
      others[#others + 1] = k
    else
      norm[k] = v
    end
  end
  table.sort(others, function(a, b)
    if #a ~= #b then return #a > #b end
    return a < b
  end)
  for _, k in ipairs(others) do
    local name = p._canonical(k)
    if p._clean(norm[name]) == '' then norm[name] = args[k] end
  end
  return norm
end

--- Builds the ordered track list from whichever dialect `args` uses.
function p._collectTracks(args)
  local norm = normaliseArgs(args)

  local blob = norm.track
  if blob and blob ~= '' then
    if p._isLegacyHtml(blob) then return {} end
    return p._parseRecords(blob)
  end

  -- Scan for the highest populated index rather than stopping at the first
  -- gap; Template:Album's stop-at-gap behaviour silently drops later tracks.
  -- A letter after the number (t14btitle) places a track after 14 and before
  -- 15 without renumbering the rest; unsuffixed comes first, then a, b, ...
  local indices, seen = {}, {}
  for key in pairs(norm) do
    if type(key) == 'string' then
      local prefix, idx, sub = string.match(key, '^(t)(%d+)(%l?)title$')
      if not prefix then prefix, idx, sub = string.match(key, '^(track)(%d+)(%l?)title$') end
      if prefix and not seen[prefix .. idx .. sub] then
        seen[prefix .. idx .. sub] = true
        local num = tonumber(idx)
        indices[#indices + 1] = { prefix = prefix, idx = num, sub = sub, key = tostring(num) .. sub }
      end
    end
  end

  table.sort(indices, function(a, b)
    if a.idx ~= b.idx then return a.idx < b.idx end
    return a.sub < b.sub
  end)

  local tracks = {}
  for _, entry in ipairs(indices) do
    local track, any = readTrack(norm, entry.prefix, entry.key)
    if any then tracks[#tracks + 1] = track end
  end
  return tracks
end

-- Always rendered. Utaite is pinned because {{Track}} falls back to the page's
-- own singer when the field is blank, so the column is never actually empty.
local SPINE = { '#', 'Title', 'Utaite', 'Lyricist', 'Composer' }

--- Returns the column names this album has earned.
function p._columns(tracks)
  local cols = {}
  for _, name in ipairs(SPINE) do cols[#cols + 1] = name end

  local hasArranger, hasGroup, hasLength = false, false, false
  for _, t in ipairs(tracks or {}) do
    if p._clean(t.arranger) ~= '' then hasArranger = true end
    if p._clean(t.group) ~= '' then hasGroup = true end
    if p._clean(t.length) ~= '' then hasLength = true end
  end

  if hasArranger then cols[#cols + 1] = 'Arranger' end
  -- Last of the data columns: the mobile layout keys on the positions of the
  -- first three, and shows the length in the credit line instead.
  if hasLength then cols[#cols + 1] = 'Length' end
  if hasGroup then cols[#cols + 1] = 'Group' end
  return cols
end

local ROLES = {
  { label = 'lyrics',  field = 'lyricist' },
  { label = 'music',   field = 'composer' },
  { label = 'arrange', field = 'arranger' },
}

--- Builds a credit line, merging roles performed by the same person.
-- Restores behaviour Template:Album has and AlbumType2 lost: when the
-- lyricist and composer are the same person, name them once.
function p._credit(track)
  local order, byName = {}, {}
  for _, role in ipairs(ROLES) do
    local who = p._clean(track[role.field])
    if who ~= '' then
      if not byName[who] then
        byName[who] = {}
        order[#order + 1] = who
      end
      local roles = byName[who]
      roles[#roles + 1] = role.label
    end
  end

  local parts = {}
  -- The Length column is hidden on phones, where this line is shown instead.
  local length = p._clean(track.length)
  if length ~= '' then parts[1] = length end
  for _, who in ipairs(order) do
    parts[#parts + 1] = table.concat(byName[who], ', ') .. ': ' .. who
  end
  return table.concat(parts, ' \194\183 ')
end

--- Splits tracks into runs of equal group value, in source order.
function p._sections(tracks)
  local sections, current = {}, nil
  for _, t in ipairs(tracks or {}) do
    local label = p._clean(t.group)
    if not current or current.label ~= label then
      current = { label = label, tracks = {} }
      sections[#sections + 1] = current
    end
    current.tracks[#current.tracks + 1] = t
  end
  return sections
end

--- Decides how `group` should be rendered for this album.
-- `group` carries two meanings in live data: a disc/edition partition whose
-- values form contiguous runs (19 of 26 albums), and a per-track tag whose
-- values interleave (7 of 26). Sectioning the latter shatters the list.
function p._groupMode(tracks, override)
  local any = false
  for _, t in ipairs(tracks or {}) do
    if p._clean(t.group) ~= '' then any = true break end
  end
  if not any then return 'none' end

  override = p._clean(override)
  if override == 'section' or override == 'badge' or override == 'column' then
    return override
  end

  local runs = {}
  for _, section in ipairs(p._sections(tracks)) do
    runs[section.label] = (runs[section.label] or 0) + 1
    if runs[section.label] > 1 then return 'badge' end
  end
  return 'section'
end

-- Below this many rows a table is plain markup with no DataTables instance.
-- Measured: 67% of live tracklists have 10 rows or fewer, yet all 783 boot
-- DataTables with pagination and search panes today.
local FILTER_THRESHOLD = 15

local COLUMN_FIELD = {
  ['#'] = 'n', Title = 'title', Utaite = 'utaite', Lyricist = 'lyricist',
  Composer = 'composer', Arranger = 'arranger', Length = 'length', Group = 'group',
}

local function attr(name, value)
  return ' ' .. name .. '="' .. value .. '"'
end

local function renderRow(track, columns, opts, mode)
  local cells = {}
  for _, col in ipairs(columns) do
    local field = COLUMN_FIELD[col]
    local value = (field == 'n') and mw.text.trim(track.n or '') or p._clean(track[field])

    if field == 'utaite' and value == '' then
      value = opts.root or ''
    end
    if field == 'title' then
      local info = p._clean(track.info)
      if info ~= '' then
        value = value .. ' <span class="album-track-info">' .. info .. '</span>'
      end
      if mode == 'badge' and p._clean(track.group) ~= '' then
        value = value .. ' <span class="album-track-badge">' .. p._clean(track.group) .. '</span>'
      end
      if track.bonus then
        value = value .. ' <span class="album-track-badge album-track-flag">Bonus</span>'
      end
      if track.hidden then
        value = value .. ' <span class="album-track-badge album-track-flag">Hidden</span>'
      end
      -- Extra production credits (bass, mix, ...), shown on every screen.
      local extra = p._clean(track.otherprod)
      if extra ~= '' then
        value = value .. '<span class="album-track-extra">' .. extra .. '</span>'
      end
      -- The merged credit line rides inside the title cell rather than in a
      -- column of its own, so the column count stays stable for DataTables.
      -- CSS hides it on desktop and reveals it on mobile, where the separate
      -- credit columns are hidden instead.
      local credit = p._credit(track)
      if credit ~= '' then
        value = value .. '<span class="album-track-credit">' .. credit .. '</span>'
      end
    end
    if value == '' and field ~= 'n' and field ~= 'title' then
      value = '&mdash;'
    end

    local class = (field == 'n') and ' class="album-track-n"' or ''
    cells[#cells + 1] = '<td' .. class .. '>' .. value .. '</td>'
  end
  return '<tr>' .. table.concat(cells) .. '</tr>'
end

local function renderTable(rows, columns, opts, mode, useFilter)
  local classes = 'wikitable album-track-table'
  local extra = ''
  if useFilter then
    classes = classes .. ' dataTable'
    extra = attr('data-page-length', '25') .. attr('data-order', '[[0, "asc"]]')
  end

  local heads = {}
  for _, col in ipairs(columns) do
    heads[#heads + 1] = '<th scope="col">' .. col .. '</th>'
  end

  local body = {}
  for _, track in ipairs(rows) do
    body[#body + 1] = renderRow(track, columns, opts, mode)
  end

  -- No <thead>/<tbody>: MediaWiki does not whitelist them, so it escapes the
  -- tags into visible page text and then inserts its own <tbody> anyway. The
  -- header row therefore lands among the data rows and needs its own class as
  -- a hook for the mobile stylesheet and the filter gadget.
  return '<table' .. attr('class', classes) .. extra .. '>'
    .. '<tr class="album-track-head">' .. table.concat(heads) .. '</tr>'
    .. table.concat(body) .. '</table>'
end

--- Renders the tracklist: one table per section, headers between tables.
function p._renderTracklist(tracks, opts)
  opts = opts or {}
  tracks = tracks or {}
  if #tracks == 0 then
    return '<div class="album-track-empty">No tracks available yet</div>'
  end

  local mode = p._groupMode(tracks, opts.groupstyle)
  local columns = p._columns(tracks)

  -- Group is shown as a section header or an in-row badge, not a column,
  -- unless explicitly overridden.
  if mode ~= 'column' then
    for i = #columns, 1, -1 do
      if columns[i] == 'Group' then table.remove(columns, i) end
    end
  end

  local sectioned = (mode == 'section')
  local useFilter
  if opts.tablefilter == 'never' then
    useFilter = false
  elseif opts.tablefilter == 'always' then
    useFilter = true
  else
    useFilter = (not sectioned) and #tracks > FILTER_THRESHOLD
  end

  if not sectioned then
    return '<div class="album-tracklist">'
      .. renderTable(tracks, columns, opts, mode, useFilter)
      .. '</div>'
  end

  local parts = { '<div class="album-tracklist" data-sectioned="true">' }
  for i, section in ipairs(p._sections(tracks)) do
    -- Tracks without a group still need a name: the filter buttons are built
    -- from these headers, and a blank one shows as an empty button.
    local label = section.label
    if label == '' then label = i == 1 and 'Main tracks' or 'Other tracks' end
    parts[#parts + 1] = '<div class="album-track-section">'
      .. '<span class="album-track-section-label">' .. label .. '</span>'
      .. '<span class="album-track-section-count">' .. #section.tracks .. ' tracks</span>'
      .. '</div>'
    parts[#parts + 1] = renderTable(section.tracks, columns, opts, mode, false)
  end
  parts[#parts + 1] = '</div>'
  return table.concat(parts)
end

--- Reduces an image value to a bare filename. Editors write "File:X.png" and
-- "[[File:X.png|thumb|left]]" as well as "X.png"; the old template's infobox
-- accepted every form, and [[File:File:X.png]] renders nothing.
local function fileName(v)
  v = p._clean(v)
  v = string.match(v, '^%[%[%s*(.-)%s*%]%]$') or v
  v = mw.text.trim(string.match(v, '^([^|]*)'))
  v = v:gsub('^[Ff][Ii][Ll][Ee]%s*:%s*', ''):gsub('^[Ii][Mm][Aa][Gg][Ee]%s*:%s*', '')
  return v
end

--- The bare video id in a crossfade value, or '' when there is none.
-- Editors paste ids with URL leftovers ("abc&feature=youtu.be", "v=abc", whole
-- URLs) or a trailing invisible direction mark; the old template only linked
-- the value, which tolerated them, but an embed shows nothing unless given the
-- id alone. Values with no id in them (a playlist URL, "???") give no tab.
local function youtubeId(v)
  v = p._clean(v)
  local id = string.match(v, '[?&=]v=([%w_-]+)') or string.match(v, 'youtu%.be/([%w_-]+)')
    or string.match(v, '^v=([%w_-]+)') or string.match(v, '^([%w_-]+)')
  return (id and #id == 11) and id or ''
end

--- The playlist id in a playlistyt value: the id alone or a whole address.
-- Playlist ids are longer than the 11 characters of a video id, so a video put
-- in the wrong field shows no broken player.
local function youtubePlaylistId(v)
  v = p._clean(v)
  local id = string.match(v, '[?&]list=([%w_-]+)') or string.match(v, '^list=([%w_-]+)')
    or string.match(v, '^([%w_-]+)$') or string.match(v, '^([%w_-]+)&')
  return (id and #id > 11) and id or ''
end

local function niconicoId(v)
  v = p._clean(v)
  return string.match(v, '(%l%l%d+)') or string.match(v, '^(%d+)') or ''
end

--- The full address of a SoundCloud track or set, or '' when there is none.
-- The player only takes "https://soundcloud.com/user/track", so other ways to
-- write it (m., www., http, no address at all: "user/track") are brought to
-- that. A profile has nothing to play, and an on.soundcloud.com short link
-- cannot be followed from here.
local function soundcloudUrl(v)
  v = p._clean(v):gsub('[?#].*$', '')
  local path = string.match(v, '^https?://(.+)$') or v
  path = path:gsub('^www%.', ''):gsub('^m%.', ''):gsub('^soundcloud%.com/', ''):gsub('/+$', '')
  local parts = mw.text.split(path, '/', true)
  if #parts < 2 or #parts > 5 then return '' end
  for i, part in ipairs(parts) do
    -- A dot in the first part is another site's domain
    if not string.match(part, i == 1 and '^[%w_-]+$' or '^[%w_.-]+$') then return '' end
  end
  return 'https://soundcloud.com/' .. path
end

-- Covers are effectively always 1:1. An explicit pixel width is used instead
-- of |thumb| because thumb size follows each reader's own preference, which
-- is why the current desktop cover can be cropped by overflow:hidden.
local COVER_WIDTH = '220px'

local META_ROWS = {
  { label = 'Released',  key = 'datereleased' },
  { label = 'Label',     key = 'label' },
  { label = 'Featuring', key = 'singers' },
  { label = 'Catalog',   key = 'catalognumber' },
  { label = 'Artwork',   key = 'albumartist' },
}

local function displayTitle(args)
  local title = p._clean(args.albumtitle)
  if title ~= '' then return title end
  for _, key in ipairs({ 'officialjaptitle', 'officialromtitle', 'officialengtitle' }) do
    local v = p._clean(args[key])
    if v ~= '' then return v end
  end
  return '<span class="album-error">albumtitle field must be filled</span>'
end

--- Reduces a wikitext title to plain text for the table of contents: drops
-- ruby readings, keeps link labels, removes tags and bold/italic quotes.
function p._plainTitle(s)
  s = s or ''
  if mw.text.killMarkers then s = mw.text.killMarkers(s) end
  s = s:gsub('<rt[^>]*>.-</rt>', ''):gsub('<rp[^>]*>.-</rp>', '')
  s = s:gsub('%[%[[^%]|]*|([^%]]*)%]%]', '%1'):gsub('%[%[([^%]]*)%]%]', '%1')
  s = s:gsub('%[https?://[^%s%]]+%s+([^%]]*)%]', '%1'):gsub('%[https?://[^%s%]]+%]', '')
  s = s:gsub('<[^>]*>', ''):gsub("'''?", '')
  return mw.text.trim((s:gsub('%s+', ' ')))
end

--- A heading per album so the table of contents lists it. It is kept out of
-- sight (the card shows the styled title) and nested inside the album's div,
-- so skins that fold top-level headings into mobile sections leave it alone.
local function headingText(args)
  local text = p._clean(args.toctitle)
  if text == '' then
    for _, key in ipairs({ 'albumtitle', 'officialjaptitle', 'officialromtitle', 'officialengtitle' }) do
      text = p._clean(args[key])
      if text ~= '' then break end
    end
    text = p._plainTitle(text)
  end
  return text
end

function p._anchor(args)
  args = args or {}
  if flag(args.notoc) then return '' end
  local text = headingText(args)
  if text == '' then return '' end
  local level = tonumber(p._clean(args.headinglevel)) or 3
  if level < 2 or level > 6 or level % 1 ~= 0 then level = 3 end
  return '<h' .. level .. ' class="album-anchor">' .. text .. '</h' .. level .. '>'
end

local function encodeId(text)
  return mw.uri and mw.uri.anchorEncode and mw.uri.anchorEncode(text) or text
end

--- The legacy design's link anchors, as empty spans: the raw title up to '~',
-- up to '(', and whole. Links written against it (#Title for "Title (Limited)")
-- keep landing. An id the heading already carries is skipped; with notoc there
-- is no heading, so the whole title is kept as well.
function p._aliasAnchors(args)
  args = args or {}
  local raw = p._clean(args.albumtitle)
  if raw == '' then return '' end
  local taken = {}
  if p._anchor(args) ~= '' then taken[encodeId(headingText(args))] = true end
  local out = {}
  for _, ch in ipairs({ '~', '(', '' }) do
    local text = raw
    local at = (ch ~= '') and mw.ustring.find(raw, ch, 1, true)
    if at and at > 1 then text = mw.ustring.sub(raw, 1, at - 1) end
    local id = encodeId(text)
    if id ~= '' and not taken[id] then
      taken[id] = true
      out[#out + 1] = '<span id="' .. id:gsub('"', '&quot;') .. '"></span>'
    end
  end
  return table.concat(out)
end

--- Renders the cover box and the metadata grid.
function p._renderCard(args)
  args = args or {}

  local image = fileName(args.image)
  if image == '' then image = 'Template doc.png' end
  local link = p._clean(args.imagelink)
  local linkPart = (link ~= '') and ('|link=' .. link) or ''
  local cover = '[[File:' .. image .. '|' .. COVER_WIDTH .. '|alt=' .. displayTitle(args) .. linkPart .. ']]'

  local rows = {}
  for _, row in ipairs(META_ROWS) do
    local value = p._clean(args[row.key])
    if value ~= '' then
      rows[#rows + 1] = '<dt>' .. row.label .. '</dt><dd>' .. value .. '</dd>'
    end
  end

  local sub = {}
  for _, key in ipairs({ 'officialromtitle', 'officialengtitle' }) do
    local v = p._clean(args[key])
    if v ~= '' and v ~= displayTitle(args) then sub[#sub + 1] = v end
  end
  -- A short tagline from the old Template:Album ("with CircusP").
  local descr = p._clean(args.albumdescr)
  if descr ~= '' then sub[#sub + 1] = descr end

  return '<div class="album-row">'
    .. '<div class="album-cover">' .. cover .. '</div>'
    .. '<div class="album-details">'
    .. '<div class="album-title">' .. displayTitle(args) .. '</div>'
    .. (#sub > 0 and ('<div class="album-subtitle">' .. table.concat(sub, ' \194\183 ') .. '</div>') or '')
    .. '<dl class="album-meta">' .. table.concat(rows) .. '</dl>'
    .. '</div></div>'
end

local LEGACY_COLUMNS = 7

--- Wraps pre-migration {{Track}} markup in a fixed-column table, unchanged.
local function renderLegacy(blob)
  return '<div class="album-tracklist album-track-legacy">'
    .. '<table class="wikitable album-track-table"><tbody>' .. blob .. '</tbody></table>'
    .. '</div>'
end

--- Builds every renderable piece of the album. Frame-free so it stays testable.
-- `expand` turns generated wikitext into html. #invoke output is NOT
-- re-expanded for parser functions, so any {{#ev:}} this module composes must
-- be passed through frame:preprocess or it renders as literal text — which is
-- how the crossfade tabs came to show a bare video id.
function p._build(args, root, expand)
  args = normaliseArgs(args or {})
  expand = expand or function(s) return s end

  local tracks = p._collectTracks(args)
  local tracklist
  local blob = args.track
  if blob and blob ~= '' and p._isLegacyHtml(blob) then
    tracklist = renderLegacy(blob)
  else
    tracklist = p._renderTracklist(tracks, {
      groupstyle = args.groupstyle,
      tablefilter = args.tablefilter,
      root = root,
    })
  end

  -- Text before/after the tracklist, as the pre-module AlbumType2 placed it.
  -- Pages use it for disc headings, notices and bonus-disc tables (Track/o).
  local prefix = p._clean(args.tracksectionprefix)
  if prefix == '' then prefix = p._clean(args.tsp) end
  local suffix = p._clean(args.tracksectionsuffix)
  if suffix == '' then suffix = p._clean(args.tss) end
  if prefix ~= '' then
    tracklist = '<div class="album-track-prefix">\n' .. prefix .. '\n</div>' .. tracklist
  end
  if suffix ~= '' then
    tracklist = tracklist .. '<div class="album-track-suffix">\n' .. suffix .. '\n</div>'
  end

  local tabs = {
    { label = 'Tracklist', content = tracklist },
  }

  -- Alternate covers. The old template rotated them into the card at random
  -- by parse time; listing them beside the main cover keeps every one visible.
  local covers = {}
  local seen = {}
  local function addCover(file, caption)
    file = fileName(file)
    if file ~= '' and not seen[file] then
      seen[file] = true
      -- Numbered positions, so a filename holding "=" stays a value.
      local n = #covers * 2
      covers[#covers + 1] = '|' .. (n + 1) .. '=' .. file .. '|' .. (n + 2) .. '=' .. caption
    end
  end
  -- The old Template:Album's alternates (image3, image4, image5) included,
  -- in its order.
  local alts = {}
  for _, key in ipairs({ 'imagealt', 'imagealt1', 'imagealt2', 'image3', 'imagealt3', 'image4', 'imagealt4', 'image5' }) do
    if p._clean(args[key]) ~= '' then alts[#alts + 1] = args[key] end
  end
  if #alts > 0 then
    addCover(args.image, 'Main cover')
    for i, file in ipairs(alts) do addCover(file, 'Alternate cover ' .. i) end
  end

  -- |gallery= is always a {{Gallery|file|caption|...}} call; drawing the covers
  -- with the same template gives the tab one look instead of two.
  local gallery = p._clean(args.gallery)
  if (gallery ~= '' or #covers > 0) and p._clean(args.suppressacg) ~= 'true' then
    local art = gallery
    if #covers > 0 then
      art = art .. expand('{{Gallery' .. table.concat(covers) .. '}}')
    end
    tabs[#tabs + 1] = { label = 'Cover Art', content = '<div class="album-art">' .. art .. '</div>' }
  end

  -- The old Template:Album's download links share the shops tab.
  local download = p._clean(args.download)
  if download == '' then download = p._clean(args.downloads) end
  local download2 = p._clean(args.download2)
  if download2 ~= '' then
    download = (download ~= '' and (download .. ' ') or '') .. download2
  end

  local jpshops, fromJapan = p._splitJapan(p._clean(args.jpshops))
  local shops, fromShops = p._splitJapan(p._clean(args.shops))
  -- Some albums have the same link in both lists
  if not fromJapan:find(fromShops, 1, true) then fromJapan = fromJapan .. fromShops end
  if jpshops ~= '' or fromJapan ~= '' or shops ~= '' or download ~= '' then
    local parts = { '<div class="album-shops">' }
    if jpshops ~= '' then
      parts[#parts + 1] = '<h4>Japan Only</h4><div class="shop-links">' .. jpshops .. '</div>'
    end
    if fromJapan ~= '' then
      parts[#parts + 1] = '<h4>Only accessible from Japan</h4><div class="shop-links">' .. fromJapan .. '</div>'
    end
    if shops ~= '' then
      parts[#parts + 1] = '<h4>International</h4><div class="shop-links">' .. shops .. '</div>'
    end
    if download ~= '' then
      parts[#parts + 1] = '<h4>Downloads</h4><div class="shop-links">' .. download .. '</div>'
    end
    parts[#parts + 1] = '</div>'
    tabs[#tabs + 1] = { label = 'Shops & Downloads', content = table.concat(parts) }
  end

  local streams, spotify = p._clean(args.streams), p._clean(args.spotifyalbumid)
  local playlist = youtubePlaylistId(args.playlistyt)
  if streams ~= '' or spotify ~= '' or playlist ~= '' then
    local parts = { '<div class="album-streams"><h4>Stream on:</h4><div>', streams, '</div>' }
    if spotify ~= '' then
      parts[#parts + 1] = expand('{{#ev:spotifyalbum|' .. spotify .. '}}')
    end
    if playlist ~= '' then
      parts[#parts + 1] = expand('{{#ev:youtubeplaylist|' .. playlist .. '}}')
    end
    parts[#parts + 1] = '</div>'
    tabs[#tabs + 1] = { label = 'Streaming', content = table.concat(parts) }
  end

  -- One tab for every crossfade player the album has.
  local players = {}
  local function crossfade(label, service, id, description, size)
    if id == '' then return end
    players[#players + 1] = {
      label = label,
      embed = expand('{{#ev:' .. service .. '|' .. id .. '|' .. (size or '') .. '|inline|' .. p._clean(description) .. '}}'),
    }
  end
  crossfade('YouTube', 'youtube', youtubeId(args.crossfadeyt), args.ytxfddesc)
  crossfade('Niconico', 'niconico', niconicoId(args.crossfadennd), args.nndxfddesc)
  -- EmbedVideo's own height for SoundCloud (496) is far too tall for one track
  crossfade('SoundCloud', 'soundcloud', soundcloudUrl(args.crossfadesc), args.scxfddesc, '640x300')

  if #players > 0 then
    local parts = {
      '<div class="album-crossfade"><h4>Crossfade Preview</h4>',
      '<p>Listen to a preview of the entire album below:</p>',
    }
    for _, player in ipairs(players) do
      -- A single player says by itself where it is from
      if #players > 1 then parts[#parts + 1] = '<h5>' .. player.label .. '</h5>' end
      parts[#parts + 1] = player.embed
    end
    parts[#parts + 1] = '</div>'
    tabs[#tabs + 1] = { label = 'Crossfade', content = table.concat(parts) }
  end

  -- Free text above and below the tabs. The newline after the opening tag
  -- lets wikitext lists and headings at the start of the value parse.
  local function block(class, value)
    value = p._clean(value)
    if value == '' then return '' end
    return '<div class="' .. class .. '">\n' .. value .. '\n</div>'
  end

  return {
    anchor = p._anchor(args) .. p._aliasAnchors(args),
    card = p._renderCard(args),
    tracklist = tracklist,
    tabs = tabs,
    intro = block('album-intro', args.intro),
    notes = block('album-notes', args.notes),
  }
end

-- ---------------------------------------------------------------------------
-- Legacy variant (|variant=legacy): the look of the old Template:Album, two
-- floated PortableInfoboxes (album details, tracklist), drawn from the same
-- normalised data as the main design. Only the design is kept; the old
-- template's logic (30-track cap, raw {{{trackN...}}} lookups) is not.
-- ---------------------------------------------------------------------------

local NBSP = '&nbsp;'

--- The old credit line: "(lyrics, music: X, arrange: Y)", naming a person
-- once for every role they share with the role(s) before it.
function p._legacyCredit(track)
  local L, C, A = p._clean(track.lyricist), p._clean(track.composer), p._clean(track.arranger)
  local s
  if L ~= '' then
    s = '(lyrics' .. (L == C and (',' .. NBSP .. 'music') or '') .. (L == A and (',' .. NBSP .. 'arrange') or '')
      .. ': ' .. L
    if C ~= '' and C ~= L then
      s = s .. ',' .. NBSP .. 'music' .. (C == A and (',' .. NBSP .. 'arrange') or '') .. ': ' .. C
    end
    if A ~= '' and A ~= L and A ~= C then
      s = s .. ',' .. NBSP .. 'arrange: ' .. A
    end
    s = s .. ')'
  elseif C ~= '' then
    s = '(music' .. (C == A and (',' .. NBSP .. 'arrange') or '') .. ': ' .. C
    if A ~= '' and A ~= C then s = s .. ',' .. NBSP .. 'arrange: ' .. A end
    s = s .. ')'
  elseif A ~= '' then
    s = '(arrange: ' .. A .. ')'
  else
    return ''
  end
  return '<br>' .. string.rep(NBSP, 4) .. s
end

--- One tracklist line, as the old template wrote it.
function p._legacyTrackLine(track)
  local small = p._clean(track.info)
  local utaite = p._clean(track.utaite)
  if utaite ~= '' then small = small .. NBSP .. '<strong>(' .. utaite .. ')</strong>' end
  -- Extras the old template had no place for, kept small and after the info.
  local length = p._clean(track.length)
  if length ~= '' then small = small .. ' [' .. length .. ']' end
  if track.bonus then small = small .. ' (Bonus)' end
  if track.hidden then small = small .. ' (Hidden)' end
  local credit = p._legacyCredit(track)
  local extra = p._clean(track.otherprod)
  if extra ~= '' then credit = credit .. '<br>' .. string.rep(NBSP, 4) .. extra end
  return mw.text.trim(track.n or '') .. '. "' .. track.title .. '" <small>' .. small .. '</small><small>' .. credit .. '</small>'
end

--- Template:Anchor's output, built here: passing a title through
-- {{anchor|...}} breaks when it holds "=", as in an external link's URL.
local function anchorDiv(text)
  local id = mw.uri and mw.uri.anchorEncode and mw.uri.anchorEncode(text) or text
  return '<div id="' .. id .. '" class="hide"></div>'
end

--- Builds the legacy design as the old template did it: infobox markup that
-- only refers to its values ({{{name}}}, source="name"), plus the values as
-- arguments of the frame that parses it. PortableInfobox parses its markup as
-- XML, so values written into it inline break on "&" and the like (an image
-- named "Stain & Rain.png" fails in every escaped form); as arguments they
-- reach it untouched. Frame-free: returns the pieces, p.main assembles them.
function p._legacyParts(args)
  args = normaliseArgs(args or {})
  local values = {}
  local function put(name, value)
    value = value or ''
    if value ~= '' then values[name] = value end
    return value ~= ''
  end

  local title = p._clean(args.albumtitle)
  if title == '' then title = displayTitle(args) end
  put('albumtitle', title)

  -- The old template's three link anchors: the title up to '~', up to '(',
  -- and whole. Like its {{#sub:}}, an empty prefix means the whole title.
  local anchors = ''
  local raw = p._clean(args.albumtitle)
  if raw ~= '' then
    local function upTo(ch)
      local at = mw.ustring.find(raw, ch, 1, true)
      return (at and at > 1) and mw.ustring.sub(raw, 1, at - 1) or raw
    end
    anchors = anchorDiv(upTo('~')) .. anchorDiv(upTo('(')) .. anchorDiv(raw) .. '\n'
  end

  local image = put('image', p._clean(args.image)) and '<image source="image"/>\n' or ''
  local alts = {}
  for _, key in ipairs({ 'imagealt', 'imagealt1', 'imagealt2', 'image3', 'imagealt3', 'image4', 'imagealt4', 'image5' }) do
    if put(key, p._clean(args[key])) then alts[#alts + 1] = '<image source="' .. key .. '"/>\n' end
  end

  local yt, nnd = p._clean(args.crossfadeyt), p._clean(args.crossfadennd)
  -- wikitext: p.main expands it before handing it over
  values.crossfade = '<center>Crossfade: '
    .. (yt ~= '' and ('[[File:yt.png|link=http://www.youtube.com/watch?v=' .. yt .. ']]') or '[[File:NoYt.png|link=]]')
    -- 1= so an "=" in the value (editors paste full URLs) stays the argument
    .. (nnd ~= '' and ('{{nnd|1=' .. nnd .. '}}') or '[[File:NoNv.png|link=]]')
    .. '</center>'

  local descr = p._clean(args.albumdescr)
  if descr == '' then descr = p._clean(args.intro) end
  local artist, released = p._clean(args.albumartist), p._clean(args.datereleased)
  put('albumdescr', descr ~= '' and ('<center>' .. descr .. '</center>') or '')
  put('albumartist', artist ~= '' and ('<center>Illust. by ' .. artist .. '</center>') or '')
  put('datereleased', released ~= '' and ('<center>Released on ' .. released .. '</center>') or '')

  local function listOr(name, value)
    value = p._clean(value)
    put(name, value ~= '' and (value .. NBSP) or '')
  end
  listOr('streams', args.streams)
  listOr('shops', p._clean(args.jpshops) .. p._clean(args.shops))
  listOr('download', args.download or args.downloads)

  local album = '<infobox theme="album">\n<group>\n<header>{{{albumtitle}}}</header>\n' .. image .. '</group>\n'
    .. (#alts > 0 and ('<group collapse="closed">\n<header>Alternative CD covers</header>\n' .. table.concat(alts) .. '</group>\n') or '')
    .. '<group row-items="1">\n'
    .. '<data source="albumdescr"/>\n<data source="albumartist"/>\n<data source="datereleased"/>\n<data source="crossfade"/>\n'
    .. '</group>\n<group>\n'
    .. '<header>Streaming Services</header>\n<data source="streams"><default>No streaming media available yet</default></data>\n'
    .. '<header>Shops</header>\n<data source="shops"><default>No shops available yet</default></data>\n'
    .. '<header>Downloads</header>\n<data source="download"><default>No downloads available yet</default></data>\n'
    .. '</group>\n</infobox>'

  local tracks = p._collectTracks(args)
  local rows = {}
  local sectioned = p._groupMode(tracks, args.groupstyle) == 'section'
  local current, groups = nil, 0
  for i, t in ipairs(tracks) do
    -- Disc/edition groups become headers inside the tracklist box.
    if sectioned and p._clean(t.group) ~= current then
      current = p._clean(t.group)
      if current ~= '' then
        groups = groups + 1
        put('group' .. groups, current)
        rows[#rows + 1] = '<header>{{{group' .. groups .. '}}}</header>\n'
      end
    end
    put('track' .. i .. 'title', p._legacyTrackLine(t))
    rows[#rows + 1] = '<data source="track' .. i .. 'title"/>\n'
  end
  local tracklist = '<infobox theme="tracklist">\n<group collapse="open">\n<header>Tracklist</header>\n'
    .. table.concat(rows) .. '</group>\n</infobox>'

  local prefix = p._clean(args.tracksectionprefix)
  if prefix == '' then prefix = p._clean(args.tsp) end
  local suffix = p._clean(args.tracksectionsuffix)
  if suffix == '' then suffix = p._clean(args.tss) end
  local notes = p._clean(args.notes)

  return {
    anchor = p._anchor(args),
    before = anchors .. (prefix ~= '' and (prefix .. '\n') or ''),
    boxes = '<div style="float:left; clear:left; margin:auto">' .. album .. '</div>'
      .. '<div style="float:left; clear:right; margin:auto;" class="tracklist-wrapper">' .. tracklist .. '</div>',
    after = '{{clr}}' .. (suffix ~= '' and ('\n' .. suffix) or '') .. (notes ~= '' and ('\n' .. notes) or ''),
    values = values,
  }
end

--- Assembles the legacy design: the infobox markup is parsed in a child frame
-- whose arguments are the values, exactly like a template's own parameters.
local function renderLegacyDesign(frame, args)
  local parts = p._legacyParts(args)
  parts.values.crossfade = frame:preprocess(parts.values.crossfade)
  local child = frame:newChild{ title = frame:getTitle(), args = parts.values }
  return '<div class="album album-legacy">' .. parts.anchor
    .. frame:preprocess(parts.before)
    .. child:preprocess(parts.boxes)
    .. frame:preprocess(parts.after)
    .. '</div>'
end

--- The first year in a release date. It is written for readers, so there can be an event or a
--- second date behind it: "December 31, 2015 (Comiket 89) / January 07, 2016". Empty without one.
-- Also returns the text before and after that year.
function p._year(date)
	date = tostring(date or ''):gsub('%[?%a+://%S*', '')
	for before, year, after in date:gmatch('()%f[%d](%d%d%d%d)%f[%D]()') do
		if tonumber(year) >= 1950 and tonumber(year) < 2100 then
			return year, date:sub(1, before - 1), date:sub(after)
		end
	end
	return ''
end

local MONTHS = {
	'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september',
	'october', 'november', 'december',
}
local MONTH_DAYS = { 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31 }

--- The number of a month by its name, which may be cut short ("Dec", "Sept").
local function monthNumber(name)
	name = (name or ''):lower()
	if #name < 3 then return nil end
	for i, month in ipairs(MONTHS) do
		if month:sub(1, #name) == name then return i end
	end
end

--- The first release date as "2019-08-02", for the list of collab albums: that form sorts
-- as text. Several dates and events are fine, the ones behind the first are left out.
-- Only "2019-08" or "2019" when there is no more to read, and empty without a year.
-- Numbers with the year last are day/month/year (19/01/2019), unless that is no date.
function p._isoDate(date)
	date = tostring(date or ''):gsub('<[^>]*>', ' '):gsub('&nbsp;', ' '):gsub('\194\160', ' ')
	local year, before, after = p._year(date)
	if year == '' then return '' end

	local function iso(month, day)
		month, day = tonumber(month), tonumber(day)
		if not month or month < 1 or month > 12 then return nil end
		if not day then return string.format('%s-%02d', year, month) end
		-- Every fourth year is a leap year in the years _year accepts, 2000 included
		local last = (month == 2 and tonumber(year) % 4 == 0) and 29 or MONTH_DAYS[month]
		if day < 1 or day > last then return nil end
		return string.format('%s-%02d-%02d', year, month, day)
	end

	-- 2016.08.05, 2016-8-5, 2016/08/05, 2016年8月5日
	local month, day = after:match('^%s*[-./]%s*(%d%d?)%s*[-./]%s*(%d%d?)%f[%D]')
	if not month then month, day = after:match('^%s*年%s*(%d%d?)%s*月%s*(%d%d?)%s*日') end
	if month and iso(month, day) then return iso(month, day) end
	-- 19/01/2019
	day, month = before:match('%f[%d](%d%d?)%s*[-./]%s*(%d%d?)%s*[-./]%s*$')
	if day then return iso(month, day) or iso(day, month) or year end
	-- August 2, 2019 and August 2nd 2019
	month, day = before:match('(%a+)%.?%s*(%d%d?)%a*%s*,?%s*$')
	if monthNumber(month) then return iso(monthNumber(month), day) or iso(monthNumber(month)) end
	-- 2 August 2019
	day, month = before:match('%f[%d](%d%d?)%a*%s+(%a+)%.?%s*,?%s*$')
	if monthNumber(month) then return iso(monthNumber(month), day) or iso(monthNumber(month)) end
	-- August 2019, 2019年8月
	month = monthNumber(before:match('(%a+)%.?%s*,?%s*$')) or after:match('^%s*年%s*(%d%d?)%s*月')
	return iso(month) or year
end

--- {{#invoke:Album|year|date=...}}, for the Bucket table in Template:Album
function p.year(frame)
	return (p._year(frame.args.date))
end

--- {{#invoke:Album|isodate|date=...}}, for the Bucket table in Template:Album
function p.isodate(frame)
	return p._isoDate(frame.args.date)
end

--- The date in a row of the collab albums list (Template:CA-row): "2019.08.02", or the text
-- of the page when there is no date to read in it.
function p._listDate(date, release)
	local iso = p._isoDate(date)
	if iso == '' then iso = p._isoDate(release) end
	if iso == '' then return p._clean(release) ~= '' and p._clean(release) or p._clean(date) end
	return (iso:gsub('-', '.'))
end

--- {{#invoke:Album|listdate|date=...|release=...}}
function p.listdate(frame)
	return p._listDate(frame.args.date, frame.args.release)
end

--- The date is shown as it was written. Without a year in it, the album is saved without one, so
--- the page goes into a category: readers see nothing wrong, and editors can find it.
function p._dateCheck(args)
	local date = p._clean(normaliseArgs(args or {}).datereleased)
	return date ~= '' and p._year(date) == '' and '[[Category:Albums with unreadable dates]]' or ''
end

--- A SoundCloud crossfade that cannot be played gives no tab, so the page goes into a category.
function p._soundcloudCheck(args)
	local v = p._clean(normaliseArgs(args or {}).crossfadesc)
	return v ~= '' and soundcloudUrl(v) == '' and '[[Category:Albums with unreadable SoundCloud links]]' or ''
end

--- Entry point.
function p.main(frame)
  local args = require('Module:Arguments').getArgs(frame)
  local title = mw.title.getCurrentTitle()
  local check = title.namespace == 0 and (p._dateCheck(args) .. p._soundcloudCheck(args)) or ''
  if string.lower(p._clean(args.variant)) == 'legacy' then
    return renderLegacyDesign(frame, args) .. check
  end
  local root = title.rootText
  local built = p._build(args, root, function(wikitext)
    return frame:preprocess(wikitext)
  end)

  local tabber = ''
  for _, tab in ipairs(built.tabs) do
    tabber = tabber .. '|-|' .. tab.label .. '=\n' .. tab.content .. '\n'
  end

  -- One wrapper per album. Without it the card and the tabber are siblings
  -- with nothing marking where an album ends, so consecutive albums run
  -- together and there is no element to hang spacing on — a margin on the
  -- card would separate it from its own tabs instead.
  return '<div class="album">'
    .. built.anchor
    .. built.card
    .. built.intro
    .. frame:extensionTag('tabber', tabber, { class = 'wds-tabber dev-tabber album-tabs' })
    .. built.notes
    .. '</div>' .. check
end

return p
