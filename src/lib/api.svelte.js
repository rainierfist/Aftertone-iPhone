import { iphone, mobile } from './iphone.js'
import { untrack } from 'svelte'
import { invoke as tauri, isTauri } from '@tauri-apps/api/core'

// The same interface runs in the desktop window and, served by it, on a phone.
export const desktop = isTauri()
export const STREAM = desktop ? 'http://stream.localhost/' : '/stream/'
const ios = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
export const aac = ios || !new Audio().canPlayType('audio/webm; codecs="opus"')

// Searches and links in progress, shown as light circling the search bar. What is only fetched `ahead` is not shown.
export const busy = $state({ count: 0, ahead: 0 })
const SHOWN = ['search', 'playlists', 'search_source', 'open_link', 'album', 'playlist', 'mix', 'artist', 'spotify_page', 'home']

export async function invoke(cmd, args = {}) {
  if (!SHOWN.includes(cmd) && (cmd !== 'official' || args.later)) return ask(cmd, args)
  untrack(() => busy.count++)
  try { return await ask(cmd, args) } finally { busy.count-- }
}

// Pages already opened, so going back to one shows it whole at once.
const pages = new Map()
const named = (cmd, args) => cmd + JSON.stringify(args)
export const recall = (cmd, args) => pages.get(named(cmd, args))
export async function page(cmd, args) {
  const got = await invoke(cmd, args)
  if (pages.size > 60) pages.delete(pages.keys().next().value)
  pages.set(named(cmd, args), got)
  return got
}

function unify(value) {
  if (Array.isArray(value)) return value.map(unify)
  if (!value || typeof value !== 'object') return value
  if (typeof value.artist === 'string' && /^(muhammad )?tulus$/i.test(value.artist.trim())) {
    value.artist = 'Tulus'
    if (!value.artistId || /^yt:/.test(value.id)) value.artistId = 1619043
  }
  if (value.kind === 'artist' && /^muhammad tulus$/i.test(value.title)) { value.title = 'Tulus'; value.id = 1619043 }
  if (value.kind === 'album' && /^muhammad tulus$/i.test(value.subtitle)) value.subtitle = 'Tulus'
  for (const key of ['tracks','artists','albums','picked','world','indonesia','history','liked','playlists','library','related','releases','like','recent']) {
    if (value[key]) value[key] = unify(value[key])
  }
  if (Array.isArray(value.artists)) {
    const names = new Set()
    value.artists = value.artists.filter(a => {
      if (a.title !== 'Tulus') return true
      if (names.has(a.title)) return false
      names.add(a.title)
      return true
    })
  }
  return value
}
async function ask(cmd,args) {
  if (args.query) args = {...args,query:args.query.replace(/\bmuhammad tulus\b/ig,'Tulus')}
  const data = await request(cmd,args)
  return ['lyrics','words_saved','words_hear'].includes(cmd) ? data : unify(data)
}
async function request(cmd, args) {
  if (iphone) return mobile(cmd, args)
  if (desktop) return tauri('api', { cmd, args })
  const res = await fetch(`/api/${cmd}`, { method: 'POST', body: JSON.stringify(args) }).catch(() => {
    throw 'Your PC did not answer. Check that Aftertone is open there and that both are on the same Wi-Fi.'
  })
  if (!res.ok) throw await res.text()
  return res.json()
}
