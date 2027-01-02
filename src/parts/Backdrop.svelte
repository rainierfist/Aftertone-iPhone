<script module>
  import { invoke } from '../lib/api.svelte.js'
  import { findHead } from '../lib/faces.js'
  import { iphone } from '../lib/iphone.js'
  import { barsOf, detail, fine, isBlank, photoOf, picked } from '../lib/pictures.js'
  // As many pixels as the picture takes up in a window as large as the screen.
  const sharp = iphone ? 1600 : Math.min(1900, Math.max(1200, Math.round(screen.width * 0.66 * devicePixelRatio)))
  // Stops along a soft curve from `a` to `b`. A plain gradient shows where it starts and where it ends.
  const soft = (from, to, a = 0, b = 1, bend = 1) => Array.from({ length: 11 }, (_, i) => {
    const t = i / 10
    return `rgb(0 0 0 / ${(a + (b - a) * (t * t * (3 - 2 * t)) ** bend).toFixed(3)}) ${(from + (to - from) * t).toFixed(1)}px`
  }).join(', ')
  const photos = new Map() // by artist, so going back shows the photo at once

  // Deezer lost some photos in one size and still has them in another.
  const sizeOf = async (url) => (!(await isBlank(url, sharp)) ? sharp : (await isBlank(url, 1000)) ? 0 : 1000)
  function remember(key, photo) {
    photos.set(key, photo)
    if (photos.size <= 12) return
    const [oldest, { src }] = photos.entries().next().value
    photos.delete(oldest)
    if (src.startsWith('blob:')) URL.revokeObjectURL(src)
  }

  // A photo that the head fills, or without a clear head, gives way to one from another service that shows all of it.
  // So does one with far too little in it for its size, when there is one with much more.
  async function best(url, name) {
    const fits = async (u) => { const h = (await findHead(u))?.h; return h > 0.08 && h < 0.75 }
    if (!name) return url
    const px = await sizeOf(url)
    const good = px && (iphone || (await fits(url)))
    let most = good ? await detail(sized(url, px)).catch(() => sharp) : 0
    if (most > sharp * 0.55) return url
    let pick = null
    for (const other of await invoke('more_photos', { name }).catch(() => [])) {
      if (!(await fits(other))) continue
      const has = await detail(sized(other, sharp)).catch(() => 0)
      if (!good && !pick) [pick, most] = [other, has]
      else if (has > most * 1.4) [pick, most] = [other, has]
    }
    return pick ?? (px ? url : photoOf(name, url))
  }
</script>

<script>
  // The picture behind a page: a photo of the artist who fills most of it, or one of the app's
  // own masked figures, printed in the song's colours, when there is nobody to show.
  import { untrack } from 'svelte'
  import { library } from '../lib/library.svelte.js'
  import { claim } from '../lib/color.js'
  import { sized } from '../lib/format.js'
  import { melt } from '../lib/motion.js'
  // `figure` picks the drawing, `tag` is printed across it; `low` keeps the picture quiet behind busy content;
  // `look` is what the page takes its colour from; `spot` is the clear part of the page where the head goes:
  // its middle, as fractions of the backdrop's width and height. `own` is a photo the listener chose for the page,
  // `spare` one to fall back on: large enough for a card, but not for a window.
  let { own = '', photo = '', spare = '', tracks = [], artist = null, figure = 0, tag = '', low = false, look = null, spot = { x: 0.64, y: 0.46 } } = $props()

  $effect(() => look && claim({ ...look }))
  const lead = $derived.by(() => {
    if (artist?.id || artist?.name) return artist
    const count = new Map()
    for (const t of tracks) {
      const name = t.artist.split(/[,&•]| feat\. /)[0].trim()
      if (!name) continue
      const a = count.get(name) ?? { id: t.artistId ?? null, name, n: 0 }
      a.id ??= t.artistId ?? null
      a.n++
      count.set(name, a)
    }
    return [...count.values()].reduce((a, b) => (b.n > (a?.n ?? 0) ? b : a), null)
  })
  const who = $derived(lead && `${lead.id ?? ''}|${lead.name}`)
  let found = $state(null) // null while looking, '' when there is no photo
  $effect(() => {
    const chosen = own || (library.photos[lead?.name?.toLowerCase()] ?? picked(lead?.name)[0])
    const key = chosen || who
    if (photos.has(key)) return void (found = photos.get(key))
    let live = true
    const [id, name] = [lead?.id ?? null, lead?.name ?? '']
    const given = chosen || (photo && !photo.includes('/artist//') ? photo : '')
    // A photo that is certain, and any on the phone, shows at once and is refined in its place.
    const soon = given && (chosen || !who || iphone) ? given : iphone ? untrack(() => spare) : ''
    found = soon ? { url: soon, src: sized(soon, 1000) } : null
    const first = chosen || !who ? Promise.resolve(given) : (given ? Promise.resolve(given) : invoke('portrait', { id, name })).then((url) => best(url, name)).then((url) => url || spare)
    first.then(async (url) => {
      if (!url) return live && (found = '')
      const px = (await sizeOf(url)) || sharp
      if (live && !found) found = { url, src: sized(url, px) }
      const got = { url, src: await fine(url, px, sharp) }
      remember(key, got)
      if (live) found = got
    }).catch(() => live && (found = given && { url: given, src: sized(given, 1000) }))
    return () => (live = false)
  })

  // The photo always fills the whole side of the window and only slides, as far as the head needs to stay in view.
  const framePortrait = (url) => (img) => {
    const drake = url === '/artists/drake.jpg'
    let head = drake ? {y: .426, h: .265} : null, inner = { x: 0, y: 0, w: 1, h: 1 } // without the bars some photos have
    const position = () => {
      const box = img.parentElement
      const deck = box.parentElement.querySelector('.hero > .deck')
      const safe = parseFloat(getComputedStyle(box.parentElement).paddingTop) - 74
      const H = box.clientHeight
      const room = deck ? 174 : 190
      const center = Math.max(0, safe) + 60 + room / 2
      const height = deck && drake ? Math.min(800, H * .98)
        : Math.max(box.clientWidth / inner.w, head ? Math.min(H / inner.h, (room - 16) / head.h) : H * (deck ? .98 : .8) / inner.h)
      const offset = center - height * (head?.y ?? inner.y + .29 * inner.h)
      const start = height * inner.y, end = height * (inner.y + inner.h)
      img.style.height = height + 'px'
      img.style.top = offset + 'px'
      const seen = box.clientWidth / height // how much of the photo's width, which is square when it has bars
      const from = Math.min(inner.x + inner.w - seen, Math.max(inner.x, (head?.x ?? .5) * (1 - seen)))
      img.style.objectPosition = (inner.w < 1 && seen < inner.w ? from / (1 - seen) : head?.x ?? .5) * 100 + '% 50%'
      img.style.maskImage = `linear-gradient(${soft(start, start + Math.max(44, 84 - offset - start))}, ${soft((start + end) * .5, Math.min(end, H - offset), 1, 0)})`
    }
    const resize = new ResizeObserver(position)
    resize.observe(img.parentElement)
    position()
    let active = true
    if (!drake) barsOf(url).then(bars => { if (active && bars) { inner = bars; position() } })
    if (!drake && !low) findHead(url).then(face => {
      if (active && face?.h > .08 && face.h < .75 && face.y < .72) { head = face; position() }
    }).catch(() => {})
    return () => { active = false; resize.disconnect() }
  }
  const place = (url) => (img) => {
    let gone = false, head, inner = { x: 0, y: 0, w: 1, h: 1 } // without the bars some photos have
    const set = () => {
      const W = img.parentElement.clientWidth, H = img.parentElement.clientHeight
      const clear = W - parseFloat(getComputedStyle(img).getPropertyValue('--side')) // up to the panel, if that is open
      const iw = img.naturalWidth * inner.w, ih = img.naturalHeight * inner.h
      if (!W || !iw) return
      const home = !!img.parentElement.parentElement.querySelector('.hero > .deck')
      const concert = home && url === '/artists/drake.jpg'
      const { x, y, h } = concert ? { x: .486, y: .426, h: .265 } : head ? { x: (head.x - inner.x) / inner.w, y: (head.y - inner.y) / inner.h, h: head.h / inner.h } : { x: 0.5, y: 0.32, h: 0.56 }
      const mobile = innerWidth <= 760
      const s = mobile ? Math.max(W / iw, Math.min(H / ih, W * 0.77 / (h * ih))) : Math.max(W / iw, H / ih)
      const wide = iw * s, high = ih * s
      const left = Math.min(0, Math.max(W - wide, (mobile ? 0.5 : home ? .54 : spot.x) * clear - x * wide))
      const crown = 44 - (y - h / 2) * high // the lowest the photo must start for the hair to clear the window's edge
      const top = Math.min(0, Math.max(crown, mobile ? H * 0.2 - y * high : home ? Math.min(215, H * .245) - y * high : Math.max(H - high, spot.y * H - y * high)))
      const out = { x: wide / inner.w * inner.x, y: high / inner.h * inner.y }
      img.style.cssText = `width: ${wide / inner.w}px; height: ${high / inner.h}px; left: ${left - out.x}px; top: ${top - out.y}px`
      const t = out.y + Math.max(0, -top), b = out.y + Math.min(high, H - top)
      // Up to the window's top and right edge; darker at the top, for the search bar and the window's buttons.
      img.style.setProperty('--x', mobile ? '#000, #000' : soft(clear * 0.04 - left + out.x, clear * 0.74 - left + out.x, 0, 1, 1.6))
      img.style.setProperty('--y', `${soft(t, t + 210, mobile ? 0 : 0.4)}, ${soft(b - H * 0.5, b, 1, 0)}`)
      img.dataset.set = ''
    }
    const size = new ResizeObserver(set)
    Promise.all([findHead(url), barsOf(url), img.decode().catch(() => {})]).then(([found, bars]) => { if (!gone) { head = found; inner = bars ?? inner; size.observe(img.parentElement) } })
    return () => { gone = true; size.disconnect() }
  }
</script>

<div class={['back', { low, libraryArt: figure === 0 && look?.hue === 128 }]} aria-hidden="true" out:melt={{ ms: 360 }}>
  {#if found}{#key found.url}
    {#if iphone}
      <img class="nativePortrait" src={found.src} alt="" {@attach framePortrait(found.url)} out:melt={{ ms: 420 }} onanimationend={(e) => (e.currentTarget.style.animation = 'none')} onerror={() => found = ''} />
    {:else}
      <img src={found.src} alt="" {@attach place(found.url)} out:melt={{ ms: 420 }} />
    {/if}
  {/key}
  {:else if found === ''}<i out:melt style:--figure="url(/figures/{figure}.webp)" style:--x="{[204, 250, 204][figure]}px"></i><i class="two" out:melt style:--figure="url(/figures/{figure}b.webp)" style:--x="{[204, 250, 204][figure]}px"></i>{#if tag}<p transition:melt>{tag}</p>{/if}{/if}
</div>

<style>
  .back { position: absolute; z-index: -1; top: 0; right: calc(0px - var(--side)); width: calc(66% + var(--side)); height: clamp(700px, 92vh, 1100px); overflow: hidden; pointer-events: none; }
  i, img:global([data-set]) { animation: unveil 1.1s cubic-bezier(0.16, 1, 0.3, 1); }
  img { position: absolute; max-width: none; opacity: 0; mask: linear-gradient(90deg, var(--x)), linear-gradient(var(--y)); mask-composite: intersect; }
  img:global([data-set]) { opacity: 1; }
  /* The figures are printed in two inks, one layer each. */
  /* Match the ink layers to the source canvas so the fade finishes inside every edge. */
  i {
    position: absolute; top: 16px; right: calc(var(--side) - var(--x)); height: 630px; aspect-ratio: 4 / 3;
    background: var(--ink-1);
    mask: linear-gradient(transparent, #000 12%, #000 55%, rgb(0 0 0 / 0.4) 78%, transparent 98%),
      linear-gradient(90deg, transparent, #000 16%, #000 84%, transparent),
      var(--figure) center / 100% 100% no-repeat;
    mask-composite: intersect;
  }
  .two { background: var(--ink-2); }
  p { position: absolute; left: calc((100% - var(--side)) * 0.48); right: calc(var(--side) + 2%); top: 68%; text-align: center; font: 800 clamp(34px, 4.6vw, 76px) / 0.86 var(--display); letter-spacing: -0.045em; word-spacing: 0.03em; text-transform: uppercase; text-wrap: balance; color: var(--paper); }
  .low { opacity: 0.36; }
  .back:has(.nativePortrait) { width: 100%; height: 94svh; }
  .back.low:has(.nativePortrait) { opacity: 0.66; }
  img.nativePortrait {
    inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 50% 35%;
    opacity: 0.8; mask: linear-gradient(transparent, #000 19%, #000 48%, transparent 94%);
    animation: portraitIn 320ms ease-out;
  }
  @keyframes portraitIn { from { opacity: 0; } }
  @keyframes unveil { from { opacity: 0; scale: 1.06; } }
  /* It recedes as the page scrolls, so no bright picture ends at the search bar. */
  @supports (animation-timeline: scroll()) {
    @media (min-width: 761px) { :global(main) .back { animation: recede linear both; animation-timeline: scroll(); animation-range: 0 420px; } }
  }
  @keyframes recede { to { opacity: 0.14; } }
  @media (max-width: 760px) {
    .back { width: 100%; height: min(94svh, 210vw); }
    i {
      top: 12.4%; height: 80%; right: auto; left: 50%; translate: -50% 0;
      opacity: 0.55;
    }
    .libraryArt i { top: 6.65%; height: 65%; left: 53%; translate: -53% 0; }
    .back { mask: linear-gradient(#000 56%, transparent 100%); }
    img:global([data-set]) { opacity: 0.68; }
    p { display: none; }
  }
</style>
