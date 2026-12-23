import { iphone, mobile } from './iphone.js'
import { untrack } from 'svelte'
import { invoke as tauri, isTauri } from '@tauri-apps/api/core'

// The same interface runs in the desktop window and, served by it, on a phone.
export const desktop = isTauri()
export const STREAM = desktop ? 'http://stream.localhost/' : '/stream/'
const ios = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
export const aac = ios || !new Audio().canPlayType('audio/webm; codecs="opus"')

// Searches and links in progress, shown as light circling the search bar.
export const busy = $state({ count: 0 })
const SHOWN = ['search', 'playlists', 'search_source', 'open_link', 'album', 'playlist', 'artist', 'home']

export async function invoke(cmd, args = {}) {
  if (!SHOWN.includes(cmd)) return ask(cmd, args)
  untrack(() => busy.count++)
  try { return await ask(cmd, args) } finally { busy.count-- }
}

async function ask(cmd, args) {
  if (iphone) return mobile(cmd, args)
  if (desktop) return tauri('api', { cmd, args })
  const res = await fetch(`/api/${cmd}`, { method: 'POST', body: JSON.stringify(args) }).catch(() => {
    throw 'Your PC did not answer. Check that Aftertone is open there and that both are on the same Wi-Fi.'
  })
  if (!res.ok) throw await res.text()
  return res.json()
}
