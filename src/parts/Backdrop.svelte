<script module>
  import { invoke } from '../lib/api.svelte.js'
  import { findHead } from '../lib/faces.js'
  import { isBlank, photoOf, picked } from '../lib/pictures.js'
  const sharp = Math.round(1200 * Math.min(2, devicePixelRatio))
  const photos = new Map() // by artist, so going back shows the photo at once

  // A photo that the head fills, or without a clear head, gives way to one from another service that shows all of it.
  async function best(url, name) {
    const fits = async (u) => { const h = (await findHead(u))?.h; return h > 0.08 && h < 0.75 }
    if (!name) return url
    const blank = await isBlank(url, sharp)
    if (!blank && (await fits(url))) return url
    const others = await invoke('more_photos', { name }).catch(() => [])
    for (const other of others) if (await fits(other)) return other
    return blank ? photoOf(name, url) : url
  }
</script>

<script>
  // The picture behind a page: a photo of the artist who fills most of it, or one of the app's
  // own masked figures, printed in the song's colours, when there is nobody to show.
  import { library } from '../lib/library.svelte.js'
  import { iphone } from '../lib/iphone.js'
  import { claim } from '../lib/color.js'
  import { sized } from '../lib/format.js'
  import { melt } from '../lib/motion.js'
  // `figure` picks the drawing, `tag` is printed across it; `low` keeps the picture quiet behind busy content;
  // `look` is what the page takes its colour from; `spot` is the clear part of the page where the head goes:
  // its middle, as fractions of the backdrop's width and height. `own` is a photo the listener chose for the page.
  let { own = '', photo = '', tracks = [], artist = null, figure = 0, tag = '', low = false, look = null, spot = { x: 0.64, y: 0.46 } } = $props()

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
    if (own) return void (found = own)
    const key = who
    const chosen = library.photos[lead?.name?.toLowerCase()] ?? picked(lead?.name)[0]
    if (chosen) return void (found = chosen)
    if (!key) return void (found = photo)
    if (photos.has(key)) return void (found = photos.get(key))
    found = null
    let live = true
    const [id, name] = [lead.id ?? null, lead.name ?? '']
    const given = photo && !photo.includes('/artist//') ? photo : ''
    if (iphone && given) return void (found = given)
    const first = given ? Promise.resolve(given) : invoke('portrait', { id, name })
    first.then((url) => iphone && url ? url : best(url, name)).then((url) => { if (url) photos.set(key, url); if (live) found = url }, () => live && (found = given))
    return () => (live = false)
  })

  // The photo always fills the whole side of the window and only slides, as far as the head needs to stay in view.
  function framePortrait(img) {
    const url = img.getAttribute('src')
    const drake = url === '/artists/drake.jpg'
    let head = drake ? {y: .426, h: .265} : null
    const position = () => {
      const box = img.parentElement
      const deck = box.parentElement.querySelector('.hero > .deck')
      const safe = parseFloat(getComputedStyle(box.parentElement).paddingTop) - 74
      const H = box.clientHeight
      const room = deck ? 174 : 190
      const center = Math.max(0, safe) + 60 + room / 2
      const height = deck && drake ? Math.min(800, H * .98)
        : head ? Math.max(box.clientWidth, Math.min(H, (room - 16) / head.h)) : H * (deck ? .98 : .8)
      const offset = center - height * (head?.y ?? .29)
      img.style.height = height + 'px'
      img.style.top = offset + 'px'
      img.style.objectPosition = (head?.x ?? .5) * 100 + '% 50%'
      img.style.maskImage = 'linear-gradient(transparent, black ' + Math.max(34, 64 - offset) + 'px, black 54%, transparent 98%)'
    }
    const resize = new ResizeObserver(position)
    resize.observe(img.parentElement)
    position()
    let active = true
    if (!drake && !low) findHead(url).then(face => {
      if (active && face?.h > .08 && face.h < .75 && face.y < .72) { head = face; position() }
    }).catch(() => {})
    return () => { active = false; resize.disconnect() }
  }
  const place = (url) => (img) => {
    let gone = false, head
    const set = () => {
      const W = img.parentElement.clientWidth, H = img.parentElement.clientHeight
      const iw = img.naturalWidth, ih = img.naturalHeight
      if (!W || !iw) return
      const home = !!img.parentElement.parentElement.querySelector('.hero > .deck')
      const concert = home && url === '/artists/drake.jpg'
      const { x, y, h } = concert ? { x: .486, y: .426, h: .265 } : head ?? { x: 0.5, y: 0.32, h: 0.56 }
      const mobile = innerWidth <= 760
      const s = mobile ? Math.max(W / iw, Math.min(H / ih, W * 0.77 / (h * ih))) : Math.max(W / iw, H / ih)
      const wide = iw * s, high = ih * s
      const left = Math.min(0, Math.max(W - wide, (mobile ? 0.5 : home ? .54 : spot.x) * W - x * wide))
      const crown = 44 - (y - h / 2) * high // the lowest the photo must start for the hair to clear the window's edge
      const top = mobile ? Math.max(crown, H * 0.41 - y * high)
        : home ? Math.max(crown, Math.min(215, H * .245) - y * high)
        : Math.max(crown, Math.min(0, Math.max(H - high, spot.y * H - y * high)))
      img.style.cssText = `width: ${wide}px; height: ${high}px; left: ${left}px; top: ${top}px`
      const t = Math.max(0, -top), b = Math.max(0, top + high - H)
      img.style.setProperty('--x', `transparent ${-left}px, rgb(0 0 0 / 0.32) ${W * 0.48 - left}px, #000 ${W * 0.78 - left}px`)
      img.style.setProperty('--y', `${top > 1 ? 'transparent' : '#000'} ${t}px, #000 ${t + (top > 1 ? 90 : 0)}px, #000 ${high - b - H * 0.4}px, transparent ${high - b}px`)
      img.dataset.set = ''
    }
    const size = new ResizeObserver(set)
    Promise.all([findHead(url), img.decode().catch(() => {})]).then(([found]) => { if (!gone) { head = found; size.observe(img.parentElement) } })
    return () => { gone = true; size.disconnect() }
  }
</script>

<div class={['back', { low, libraryArt: figure === 0 && look?.hue === 128 }]} aria-hidden="true" out:melt={{ ms: 360 }}>
  {#if found}{#key found}
    {#if iphone}
      <img class="nativePortrait" src={sized(found, low ? 360 : 720)} alt="" {@attach framePortrait} out:melt={{ ms: 420 }} onanimationend={(e) => (e.currentTarget.style.animation = 'none')} onerror={() => found = ''} />
    {:else}
      <img src={sized(found, sharp)} alt="" {@attach place(found)} out:melt={{ ms: 420 }} />
    {/if}
  {/key}
  {:else if found === ''}<i out:melt style:--figure="url(/figures/{figure}.webp)" style:--x="{[204, 250, 204][figure]}px"></i><i class="two" out:melt style:--figure="url(/figures/{figure}b.webp)" style:--x="{[204, 250, 204][figure]}px"></i>{#if tag}<p transition:melt>{tag}</p>{/if}{/if}
</div>

<style>
  .back { position: absolute; z-index: -1; top: 0; right: 0; width: 66%; height: clamp(700px, 92vh, 1100px); overflow: hidden; pointer-events: none; }
  i, img:global([data-set]) { animation: unveil 1.1s cubic-bezier(0.16, 1, 0.3, 1); }
  img { position: absolute; max-width: none; opacity: 0; mask: linear-gradient(90deg, var(--x)), linear-gradient(var(--y)); mask-composite: intersect; }
  img:global([data-set]) { opacity: 1; }
  /* The figures are printed in two inks, one layer each. */
  /* Match the ink layers to the source canvas so the fade finishes inside every edge. */
  i {
    position: absolute; top: 16px; right: calc(0px - var(--x)); height: 630px; aspect-ratio: 4 / 3;
    background: var(--ink-1);
    mask: linear-gradient(transparent, #000 12%, #000 55%, rgb(0 0 0 / 0.4) 78%, transparent 98%),
      linear-gradient(90deg, transparent, #000 16%, #000 84%, transparent),
      var(--figure) center / 100% 100% no-repeat;
    mask-composite: intersect;
  }
  .two { background: var(--ink-2); }
  p { position: absolute; left: 48%; right: 2%; top: 68%; text-align: center; font: 800 clamp(34px, 4.6vw, 76px) / 0.86 var(--display); letter-spacing: -0.045em; word-spacing: 0.03em; text-transform: uppercase; text-wrap: balance; color: var(--paper); }
  .low { opacity: 0.42; }
  .back:has(.nativePortrait) { width: 100%; height: 94svh; }
  .back.low:has(.nativePortrait) { opacity: 0.66; }
  img.nativePortrait {
    inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 50% 35%;
    opacity: 0.8; mask: linear-gradient(transparent, #000 19%, #000 48%, transparent 94%);
    animation: portraitIn 320ms ease-out;
  }
  @keyframes portraitIn { from { opacity: 0; } }
  @keyframes unveil { from { opacity: 0; scale: 1.08; filter: blur(16px); } }
  @media (max-width: 760px) {
    .back { width: 100%; height: min(94svh, 210vw); }
    i {
      top: 12.4%; height: 80%; right: auto; left: 50%; translate: -50% 0;
      opacity: 0.55;
    }
    .libraryArt i { top: 6.65%; height: 65%; left: 53%; translate: -53% 0; }
    img { mask: linear-gradient(transparent, #000 24%, #000 52%, transparent 95%); opacity: 0; }
    .back { mask: linear-gradient(#000 56%, transparent 100%); }
    img:global([data-set]) { opacity: 0.68; }
    p { display: none; }
  }
</style>
