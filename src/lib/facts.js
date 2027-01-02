// What there is to tell about a song while its video runs: where it comes from, who is on it and why, its album, and the
// people who sing it. Only what is written somewhere is told; what nobody wrote down is left out.
import { invoke, page } from './api.svelte.js'
import { headline, short } from './format.js'
import { idIn, leadOf, load, toView } from './spotify.js'
import { albumOf, artistOf } from './player.svelte.js'

const plain = (t) => t.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const DRY = /chart|track ?list|personnel|credit|certif|release history|reference|external|see also|notes|sales|award|accolade|cover version|other version|remix|live perf|sampl|usage|media|tangga|daftar|penghargaan|referensi|pranala/i
const MAKING = [/background|inspiration|writing|conception|recording|development|origin|history|latar|penulisan|inspirasi/i, /composition|lyric|meaning|makna/i]
// "… featuring Canadian rapper Drake, with additional vocals from Swae Lee and the late Big Hawk"
const ROLE = /^.*\b(?:rappers?|singers?|songwriters?|producers?|musicians?|vocalists?|guitarists?|band|group|duo|DJ|artists?|from|by|late|vocals|penyanyi|musisi)\s+/u
const named = (intro) => [
  intro[0]?.match(/(?<!written |produced |composed |penned |directed )\b(?:by|oleh)\b(.*?)(?:\.$|,? (?:for|from|released|featuring|features|as the|sent|written|produced|composed|recorded)\b|$)/i)?.[1],
  intro[0]?.match(/\b(?:featuring|features|feat\.|with|menampilkan|bersama)\b(.*?)(?:\.$|\bfrom (?:his|her|their|the|\S+['’]s?)\s|\breleased\b|$)/i)?.[1],
  ...intro.map((s) => s.match(/\b[Vv]ocals (?:are |were )?(?:performed|sung|provided|contributed) by (.*?)(?:, (?:former|who)\b|[,.]$|$)/)?.[1]),
].filter(Boolean).flatMap((part) => part.split(/,|\band\b|\bwith\b|\bdan\b/))
  .map((p) => p.replace(ROLE, '').trim()).filter((n) => /^(?:the )?[\p{Lu}\d$]/u.test(n) && n.split(' ').length < 5 && !/["“(]/.test(n))
const sentences = (t) => t.replace(/\s+/g, ' ').trim().split(/(?<=[^.\s][a-z\p{Ll}\d)”"’'\]][.!?]["”’)]*)\s+(?=["“‘(]?[\p{Lu}\d])|(?<=\s\p{Lu}[.])\s+(?=(?:It|The|He|She|They|This|In|On|As|After|Its|His|Her|Their)\s)/u).filter(Boolean)
// Can it stand alone? Not half a quotation, and not one that leans on the sentence before it.
const whole = (s) => (s.match(/["“”]/g) ?? []).length % 2 === 0 && !/^(?:(?:\w+ ){1,3}(?:later|earlier|after that)|Later|Then|Afterwards|He|She|They)\b/.test(s)
/** The first sentences that fit into `room` letters; one at least. */
const some = (list, room) => { let text = ''; for (const s of list) { if (text && text.length + s.length > room) break; text += (text ? ' ' : '') + s } return text }

/** Who else is on the song: those its title names, then the others it is credited to. */
export async function guestsOf({ title, artist }) {
  const lead = await leadOf(artist), rest = artist.slice(lead.length).split(/\s*(?:,|&|\bfeat\.?|\bx\b)\s*/i)
  const inTitle = title.match(/[([\s](?:feat|ft|with)\.?\s+([^)\]]+)/i)?.[1].split(/\s*(?:,|&|\band\b)\s*/i) ?? []
  const all = [...inTitle, ...rest].map((n) => n.trim()).filter((n) => n && plain(n) !== plain(lead))
  return { lead, guests: all.filter((n, i) => all.findIndex((x) => plain(x) === plain(n)) === i).slice(0, 4) }
}

/** An article taken apart: what the song is, how it came to be, who is on it besides `lead`, and what it says about each
    of them being there. */
export function tell(text, lead, credited = []) {
  const parts = text.split(/\n==+ *([^=\n]+?) *==+\n/), intro = sentences(parts[0]), parted = []
  for (let i = 1; i < parts.length; i += 2) if (!DRY.test(parts[i]) && parts[i + 1].trim()) parted.push([parts[i], sentences(parts[i + 1])])
  const guests = [...credited, ...named(intro)].filter((n, i, all) => plain(n) !== plain(lead) && all.findIndex((x) => plain(x) === plain(n)) === i).slice(0, 4)
  const all = [...intro.slice(1), ...parted.flatMap(([, s]) => s)], with_ = {}
  for (const name of guests) {
    const key = plain(name), last = key.split(' ').at(-1), says = (s) => { const t = ` ${plain(s)} `; return t.includes(` ${key} `) || (last.length > 3 && t.includes(` ${last} `)) }
    const worth = (s) => (/\b(invit|ask(ed|ing)|reach(ed)? out|call(ed|ing) |recruit|brought|enlist|join|sent|suggest|chose|want(ed|ing)|collab|work(ed|ing)|wrote|written|co-wr|record(ed|ing)|verse|contribut|friend|idea|mengajak|menggandeng|bekerja|menulis|rekaman|kolaborasi)/i.test(s) ? 3 : 0)
      + (/\b(because|after|since|so that|when|originally|first time|karena|setelah|ketika)\b/i.test(s) ? 1 : 0)
      - (/\b(chart|peaked|number one|certified|review|critic|rated|praised|ranked|video|perform(ed|ance)|tour|nominat|lawsuit|streams|magazine)/i.test(s) ? 3 : 0) - (s.length > 420 ? 2 : 0)
    const best = all.map((s, i) => ({ s, i, n: says(s) && whole(s) ? worth(s) : -9 })).filter((x) => x.n >= 3).sort((a, b) => b.n - a.n || a.i - b.i).slice(0, 2).sort((a, b) => a.i - b.i)
    if (best.length) with_[name] = some(best.map((x) => x.s.replace(/^(?:However|Additionally|Moreover), (.)/, (_, c) => c.toUpperCase())), 420)
  }
  const made = MAKING.map((m) => parted.find(([h]) => m.test(h))).find(Boolean), used = Object.values(with_).join(' ')
  return { guests, song: some(intro, 360), more: some(intro, 1100), made: made ? some(made[1].filter((s) => !used.includes(s)), 380) : '', madeMore: made ? some(made[1], 1400) : '', with: with_ }
}

// What was read is kept, so that the same is never asked twice.
const SHELF = 'told-1'
async function read(name, lead, guests) {
  const all = JSON.parse(localStorage.getItem(SHELF) ?? '{}'), key = `${name}|${lead}|${guests}`
  if (key in all) return all[key]
  const a = await invoke('story', { title: name, artist: lead }), told = a?.text ? tell(a.text, lead, guests) : null, now = JSON.parse(localStorage.getItem(SHELF) ?? '{}')
  localStorage.setItem(SHELF, JSON.stringify(Object.fromEntries([...Object.entries(now).slice(-250), [key, told]])))
  return told
}

const kept = new Map() // the latest songs
/** The cards for a song, in the order they are told. Each is a promise of { id, label, title, text, more, art, round, to } or of nothing. */
export async function factsOf(track) {
  if (!kept.has(track.id)) {
    if (kept.size > 30) kept.delete(kept.keys().next().value)
    kept.set(track.id, gather(track).catch(() => (kept.delete(track.id), [])))
  }
  return kept.get(track.id)
}
async function gather(track) {
  const { lead, guests: credited } = await guestsOf(track), name = headline(track.title)
  const article = read(name, lead, credited).catch(() => null)
  const known = page('about', { name: lead }).catch(() => null)
  const person = async (who, label) => {
    const to = who === lead ? artistOf(track) : ['artist', { id: who, by: who, seed: { kind: 'artist', title: who, art: '' } }]
    const [a, more] = await Promise.all([load(toView(to)).catch(() => null), who === lead ? known : page('about', { name: who }).catch(() => null)])
    const text = sentences(a?.story || more?.story || ''), heard = a?.listeners ? `${short(a.listeners)} monthly listeners` : more?.audience ?? ''
    if (!text.length && !heard) return null
    return { id: `who ${who}`, label, title: a?.name ?? who, art: a?.art || more?.photo, round: true, note: heard, text: some(text, 300), more: some(text, 1100), to: a?.url ? ['artist', { url: a.url, seed: { kind: 'artist', title: a.name, art: a.art } }] : to }
  }
  const album = async () => {
    const to = albumOf(track)
    if (!to || !track.album) return null
    const a = await load(toView(to)).catch(() => null), n = a?.tracks?.findIndex((t) => plain(t.title) === plain(track.title)) ?? -1
    const single = a?.tracks?.length === 1
    return { id: 'album', label: single ? 'The single' : 'From the album', title: a?.title ?? track.album, art: track.art, note: !single && n >= 0 ? `Track ${n + 1} of ${a.tracks.length}` : '', text: '', to }
  }
  const plays = known.then((k) => k?.plays?.find(([t]) => plain(headline(t)) === plain(name))?.[1] ?? '')
  const song = Promise.all([article, plays]).then(([a, n]) => (a?.song || n ? { id: 'song', label: 'The song', title: name, art: track.art, note: n, text: a?.song ?? '', more: a?.more } : null))
  // The article may name more of them.
  const guests = (await Promise.race([article, new Promise((r) => setTimeout(r, 4000))]))?.guests ?? credited
  return [
    song,
    ...guests.map(async (g) => {
      const [a, who] = await Promise.all([article, person(g, `With ${g}`)]), why = a?.with[g]
      return why ? { ...who, id: `who ${g}`, label: 'How they came together', title: who?.title ?? g, round: true, text: why, more: [why, who?.text].filter(Boolean).join('\n\n') } : who && { ...who, label: 'Also on this song' }
    }),
    article.then((a) => (a?.made ? { id: 'made', label: 'Behind the song', title: 'How it was made', text: a.made, more: a.madeMore } : null)),
    album(),
    person(lead, 'The artist'),
  ]
}
