<script>
  import { invoke } from '../lib/api.svelte.js'
  import { patchTrack } from '../lib/library.svelte.js'
  import { tilt, melt, calm } from '../lib/motion.js'
  import { missing, sized, smaller } from '../lib/format.js'
  import { isBlank, photoOf, coverOf, picked, trim, unframe } from '../lib/pictures.js'
  // `artist` is the name when the picture shows a person, `record` the artist and album when it is a cover without a track.
  // `track` may lack artwork when it came from a Spotify playlist; its cover is fetched once visible.
  let { url = '', track = null, size = 40, round = false, lean = false, artist = '', record = null } = $props()
  let failed = $state('')
  let tries = 0
  let found = $state('')
  let face = $state('') // stands in when the artist's own picture is blank
  const src = $derived((artist?.toLowerCase() === 'drake' && picked(artist)[0]) || face || track?.art || url || found)
  const px = $derived(typeof size === 'number' && size <= 60 ? 120 : 500)
  $effect(() => {
    const [name, own] = [artist, url]
    face = ''
    if (name) isBlank(own, px).then(async (blank) => {
      const other = blank && ((await photoOf(name, own)) || (await coverOf(name)))
      if (other && own === url) face = other
    })
  })

  // Artwork hosts sometimes refuse a burst of requests, so ask again a little later.
  function retry() {
    failed = src
    if (++tries < 4) setTimeout(() => (failed = ''), 2500 * tries)
    else if (artist && !face) coverOf(artist).then((cover) => (face = cover))
  }

  // A picture still on its way fades in when it is there; the one before it stays beneath until then.
  function develop(img) {
    const about = track ?? record, shown = src
    const there = () => about && unframe(img, shown, about)
    const none = () => missing(img) && img.src !== smaller(img.src) && (img.src = smaller(img.src))
    if (img.complete) return void (none() || there())
    if (!calm.matches) img.style.opacity = 0
    img.onload = () => { if (none()) return; img.style.opacity = ''; if (!calm.matches) img.animate([{ opacity: 0 }, { opacity: 1 }], 280); there() }
  }

  function whenSeen(node) {
    if (src || !track?.id.startsWith('sp:')) return
    const io = new IntersectionObserver(async ([e]) => {
      if (!e.isIntersecting) return
      io.disconnect()
      const t = track
      found = await invoke('spotify_art', { id: t.id.slice(3) }).catch(() => '')
      if (found) {
        t.art = found
        patchTrack(t.id, { art: found })
      }
    })
    io.observe(node)
    return () => io.disconnect()
  }
</script>

<span class={{ round, lean }} style:--size={typeof size === 'number' ? `${size}px` : size} {@attach whenSeen} {@attach lean && tilt}>
  {#if src && failed !== src}
    {#key sized(src, px)}<img src={sized(src, px)} alt="" loading="lazy" draggable="false" onerror={retry} {@attach develop} {@attach !!artist && trim(src, px)} out:melt={{ ms: 700 }} />{/key}
  {/if}
</span>

<style>
  span { display: block; position: relative; width: var(--size); aspect-ratio: 1; border-radius: 5px; overflow: hidden; background: var(--raise); flex: none; }
  .lean { transform: perspective(700px) rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg)); transition: transform 0.35s cubic-bezier(0.2, 0.8, 0.2, 1); position: relative; will-change: transform; }
  .lean::after { content: ''; position: absolute; inset: 0; border-radius: inherit; opacity: 0; transition: opacity 0.35s; pointer-events: none; background: radial-gradient(circle at var(--lx, 50%) var(--ly, 50%), rgb(255 255 255 / 0.32), transparent 55%); mix-blend-mode: soft-light; box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.25); }
  @media (hover: none) { .lean { transform: none; will-change: auto; } } /* a layer of its own for every cover is too much for a phone */
  .lean:global([data-lit])::after { opacity: 1; }
  .round { border-radius: 50%; }
  img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
</style>
