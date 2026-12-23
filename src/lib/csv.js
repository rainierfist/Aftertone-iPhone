// Reads the playlist files that export tools make (Exportify, TuneMyMusic, Soundiiz and alike).

function rows(text) {
  text = text.replace(/^\uFEFF/, '')
  const head = text.slice(0, text.search(/\r?\n|$/))
  const sep = [',', ';', '\t'].reduce((a, b) => (head.split(b).length > head.split(a).length ? b : a))
  const out = [[]]
  let cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c !== '"') cell += c
      else if (text[i + 1] === '"') cell += text[++i]
      else quoted = false
    } else if (c === '"') quoted = true
    else if (c === sep) { out.at(-1).push(cell); cell = '' }
    else if (c === '\n') { out.at(-1).push(cell); cell = ''; out.push([]) }
    else if (c !== '\r') cell += c
  }
  out.at(-1).push(cell)
  return out.filter((r) => r.some((c) => c.trim()))
}

/** The playlists in a file: [{ title, tracks }]. `name` is the file's own name, used when the rows name no playlist. */
export function playlistsIn(text, name) {
  const [head, ...body] = rows(text)
  const col = (...names) => names.map((n) => head?.findIndex((h) => n.test(h.trim())) ?? -1).find((i) => i >= 0) ?? -1
  const at = {
    title: col(/^(track|song) ?(name|title)$/i, /^(title|name|track|song)$/i), artist: col(/^artist/i), album: col(/^album( name| title)?$/i),
    list: col(/^playlist( name| title)?$/i), art: col(/^album (image|cover|art).*ur[li]/i), isrc: col(/^isrc$/i),
    long: col(/duration/i), id: col(/^track ur[il]$/i, /^spotify.*(id|ur[il])$/i),
  }
  if (at.title < 0 || at.artist < 0) throw new Error('That file has no song and artist columns')
  const lists = new Map()
  for (const r of body) {
    const get = (k) => r[at[k]]?.trim() ?? ''
    const [title, artist] = [get('title'), get('artist').replace(/;\s*/g, ', ')]
    if (!title) continue
    const spotify = get('id').match(/([A-Za-z0-9]{22})(\?|$)/)?.[1]
    const long = get('long')
    const list = get('list') || name.replace(/\.csv$/i, '').replace(/_+/g, ' ').trim()
    if (!lists.has(list)) lists.set(list, [])
    lists.get(list).push({
      id: spotify ? `sp:${spotify}` : `csv:${title}|${artist}`, title, artist, artistId: null, album: get('album'), albumId: null, art: get('art'),
      duration: long.includes(':') ? long.split(':').reduce((a, p) => a * 60 + +p, 0) : /ms|milli/i.test(head[at.long]) || +long > 5000 ? +long / 1000 : +long || 0,
      isrc: get('isrc') || null, explicit: false, pin: null,
    })
  }
  if (!lists.size) throw new Error('There are no songs in that file')
  return [...lists].map(([title, tracks]) => ({ title, tracks }))
}
