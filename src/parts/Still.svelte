<script>
  // The picture of a video, looked for once it is about to be seen; `near` tells that it soon will be.
  import { costly, filmFrame, frameOf, pictureOf } from '../lib/films.js'
  import { missing } from '../lib/format.js'
  import { calm, melt } from '../lib/motion.js'
  let { film, near = false } = $props()
  let found = $state.raw(null)
  let tries = $state(0)
  let asked = false
  async function show() {
    if (asked) return
    asked = true
    const own = film.clip && !(await costly()) && frameOf(film.clip)
    const picture = pictureOf(film)
    found = framed(own && (await Promise.race([own, new Promise((r) => setTimeout(r, 1200))]))) ?? (await picture)
    if (found.own) return
    // Where the preview will start is what the picture shows in the end, even if it takes a moment.
    const better = framed((await own) || (found.poor && (await filmFrame(film))))
    if (better) [found, tries] = [better, 0]
  }
  const framed = (f) => (f ? { urls: [f.url], zoom: 1, own: true } : null)
  $effect(() => { if (near) show() })
  function whenSeen(node) {
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      io.disconnect()
      show()
    }, { root: node.closest('main'), rootMargin: '500px' })
    io.observe(node)
    return () => io.disconnect()
  }
  function develop(img) {
    if (calm.matches || img.complete) return
    img.style.opacity = 0
    img.addEventListener('load', () => { if (missing(img)) return; img.style.opacity = ''; img.animate([{ opacity: 0 }, { opacity: 1 }], 280) }, { once: true })
  }
</script>

<span {@attach whenSeen}>
  {#if found?.urls[tries]}{#key found.urls[tries]}<img src={found.urls[tries]} style:--zoom={found.zoom} crossorigin={found.urls[tries] === film.spare ? undefined : 'anonymous'} alt="" draggable="false" onload={(e) => missing(e.currentTarget) && tries++} onerror={() => tries++} {@attach develop} out:melt={{ ms: 380 }} />{/key}{/if}
</span>

<style>
  span { position: absolute; inset: 0; overflow: hidden; }
  img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; scale: var(--zoom, 1); }
</style>
