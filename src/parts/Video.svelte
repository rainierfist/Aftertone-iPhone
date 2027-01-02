<script>
  // The song's own video, as it was made: all of it, in a frame of its own shape, and running along with what you hear
  // where it is the same cut. Beside it stand the cards of Facts.svelte. On an iPhone the video opens in its own player.
  import { STREAM } from '../lib/api.svelte.js'
  import { player, audio, current, toggle } from '../lib/player.svelte.js'
  import { nav } from '../lib/nav.svelte.js'
  import { iphone } from '../lib/iphone.js'
  import { edgesIn, filmFor, filmOf, framesOf } from '../lib/films.js'
  import { FILMS, ownFilm, watch as play } from '../lib/ownfilm.svelte.js'
  import { library, save, toast } from '../lib/library.svelte.js'
  import { missing } from '../lib/format.js'
  import { tapLight } from '../lib/afterglow.js'
  import { melt } from '../lib/motion.js'
  import { untrack } from 'svelte'
  import Art from './Art.svelte'
  import Choice from './Choice.svelte'
  import Facts from './Facts.svelte'
  import Icon from './Icon.svelte'
  let { active = true } = $props()
  const track = $derived(current()), id = $derived(track?.id)

  let clip = $state.raw(null), filming = $state(''), status = $state(''), none = $state(false)
  let still = $state.raw([]), tries = $state(0) // a picture out of the film, until it runs
  let wide = $state(false) // it has the window to itself
  let W = $state(1), H = $state(1)
  let cut = $state.raw({ tall: 0, wide: 0 }), shape = $state(16 / 9) // the bars of the film, which are left out, and its shape without them
  const fills = $derived(wide && Math.max(shape / (W / H), W / H / shape) < 1.2) // next to nothing is lost by that
  const size = $derived(fills ? { w: W, h: H } : { w: Math.min(W, H * shape), h: Math.min(H, W / shape) })

  let run = 0
  $effect(() => {
    if (!id || !active) return
    const mine = ++run, song = untrack(() => $state.snapshot(track)), media = player.media, level = library.film.pc
    untrack(() => {
      if (clip?.song === id) return
      clip = null
      filming = ''
      none = false
      status = ''
      still = []
      tries = 0
      cut = { tall: 0, wide: 0 }
      shape = 16 / 9
    })
    filmFor(song).then(async (film) => {
      const frames = film ? await framesOf(film) : []
      if (mine !== run) return
      if (frames.length) { still = frames[0].urls; if (!untrack(() => clip)) fit(frames[0].cut) }
      if (iphone) none = !film
    })
    if (iphone || !media || untrack(() => clip?.level === level)) return () => run++
    const late = setTimeout(() => (status = untrack(() => clip) ? 'Changing the quality…' : 'Finding the video…'), 1500)
    ownFilm(song).then((got) => {
      if (mine !== run) return
      status = got && !got.match && filmOf(id) ? 'This video uses a different cut of the song, so it plays as a loop' : ''
      none = !got
      if (!got) return
      if (clip?.key === got.key) return void (clip.level = level) // it was never made any larger
      if (!clip) fit(got.cut)
      clip = { ...got, song: id, level }
    }, () => { if (mine === run) { none = !clip; status = '' } }).finally(() => clearTimeout(late))
    return () => { run++; clearTimeout(late) }
  })
  function fit(bars, w = 16, h = 9) {
    cut = bars ?? { tall: 0, wide: 0 }
    shape = (w * (1 - 2 * cut.wide)) / (h * (1 - 2 * cut.tall))
  }

  const follow = (mine) => (video) => {
    const { match } = mine
    let lost = 0, looks = [], sought = -Infinity, lead = 0.1
    const step = () => {
      if (clip !== mine && filming !== mine.key) return video.pause() // it is fading out
      const want = match ? audio.currentTime * match.speed + match.shift : 0, inside = !match || (want >= 0 && want < video.duration)
      lost = video.readyState > 2 ? 0 : lost + 1 // waiting for a moment does not end it
      const runs = filming === mine.key
      if (inside && (runs ? lost < 10 : !lost)) { if (clip === mine) filming = mine.key } else if (runs) filming = ''
      if (!active || !player.playing || player.loading || !inside) return video.paused || video.pause()
      if (match) {
        const off = want - video.currentTime
        // A jump takes its time to arrive, and another one meanwhile would start the loading over, again and again. So it
        // goes as far ahead as the last one took, and a film that is a little early waits there for the song.
        if (off < -0.35 && off > -6) return video.paused || video.pause()
        if (Math.abs(off) > 1.2 && (video.readyState > 2 || performance.now() - sought > 6000)) { sought = performance.now(); video.currentTime = want + lead }
        video.playbackRate = Math.abs(off) > 0.04 && Math.abs(off) <= 1.2 ? match.speed * (1 + Math.sign(off) * Math.max(0.06, Math.min(0.3, Math.abs(off) * 0.5))) : match.speed
      }
      if (video.paused) video.play().catch(() => {})
    }
    // Bars count only where several looks at the running film agree on them, and go back as soon as there is picture in them.
    const look = () => {
      if (filming !== mine.key || video.paused) return
      try {
        const e = edgesIn(video)
        if (!e) return
        looks = [...looks, e].slice(-5)
        const least = (k) => Math.min(...looks.map((l) => l[k])), now = { tall: least('tall'), wide: least('wide') }
        const less = now.tall < cut.tall - 0.01 || now.wide < cut.wide - 0.01, more = looks.length === 5 && (now.tall > cut.tall + 0.01 || now.wide > cut.wide + 0.01)
        if (less || more) fit(now, video.videoWidth, video.videoHeight)
      } catch {}
    }
    video.addEventListener('seeked', () => (lead = Math.min(5, Math.max(0.1, (performance.now() - sought) / 1000 + 0.1))))
    video.addEventListener('loadedmetadata', () => fit(cut, video.videoWidth, video.videoHeight), { once: true })
    const t = setInterval(step, 200), l = setInterval(look, 700)
    untrack(step)
    return () => { clearInterval(t); clearInterval(l); if (filming === mine.key) filming = ''; video.pause(); setTimeout(() => { video.removeAttribute('src'); video.load() }, 500) } // gives its memory back
  }

  // With the window to itself, everything but the film fades while nobody moves.
  $effect(() => {
    if (!wide || !active || !player.playing) return
    let t
    const wake = (e) => {
      if (e?.type === 'pointermove' && !e.movementX && !e.movementY) return
      nav.dark = false
      clearTimeout(t)
      t = setTimeout(() => (nav.dark = !document.querySelector('footer:hover, .modes:hover, .facts:hover, dialog[open]')), 2800)
    }
    wake()
    for (const type of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(type, wake, { passive: true })
    return () => { nav.dark = false; clearTimeout(t); for (const type of ['pointermove', 'pointerdown', 'keydown', 'wheel']) removeEventListener(type, wake) }
  })
  const back = (e) => { if (e.key === 'Escape' && sizes) { e.stopPropagation(); sizes = false } else if (e.key === 'Escape' && wide && !nav.menu) { e.stopPropagation(); wide = false } }

  let sizes = $state(false) // the choice of its quality is open
  const made = $derived(!clip ? '' : clip.size > 1440 ? '4K' : `${clip.size}p`)
  function resize(e, level) {
    tapLight(e, e.currentTarget.parentElement)
    sizes = false
    library.film.pc = level
    save('film')
  }
  const aside = (e) => { if (sizes && !e.target.closest?.('.sizes, .size')) sizes = false }

  let opening = $state(false)
  async function watch(e) {
    tapLight(e)
    if (opening) return
    opening = true
    try { await play(await filmFor($state.snapshot(track))) } catch { toast('That video can’t be shown here.') } finally { opening = false }
  }
</script>

<svelte:window onkeydowncapture={back} onpointerdown={aside} />

<div class={['video', { wide, phone: nav.phone }]}>
  <div class="room" bind:clientWidth={W} bind:clientHeight={H}>
    <div class="frame" style:width="{size.w}px" style:height="{size.h}px">
      {#if none}<div class="cover"><Art {track} size={nav.phone ? 120 : 220} /></div>{/if}
      <div class="film" style:left="{(-100 * cut.wide) / (1 - 2 * cut.wide)}%" style:top="{(-100 * cut.tall) / (1 - 2 * cut.tall)}%" style:width="{100 / (1 - 2 * cut.wide)}%" style:height="{100 / (1 - 2 * cut.tall)}%">
        {#if still[tries]}{#key tries}<img src={still[tries]} alt="" draggable="false" onload={(e) => missing(e.currentTarget) && tries++} onerror={() => tries++} />{/key}{/if}
        {#each clip ? [clip] : [] as c (c.key)}
          <video class={{ filming: filming === c.key }} crossorigin="anonymous" src={STREAM + c.key} muted playsinline disablepictureinpicture loop={!c.match} preload="auto" {@attach follow(c)} out:melt={{ ms: 300, delay: clip ? 1800 : 0 }}></video>
        {/each}
      </div>
      {#if iphone}{#if !none}<button class="hit go" onclick={watch} aria-label="Play the video" disabled={opening}><span class={{ pending: opening }}><Icon name="play" size={30} /></span></button>{/if}
      {:else}
        <button class="hit" onclick={toggle} ondblclick={() => !nav.phone && (wide = !wide)} aria-label={player.playing ? 'Pause' : 'Play'}></button>
        {#if !nav.phone && clip}
          <button class={['size', { dark: nav.dark && !sizes }]} onclick={(e) => { tapLight(e); sizes = !sizes }} aria-label="Video quality, now {made}" aria-expanded={sizes}>{made}</button>
          {#if sizes}<div class="sizes" transition:melt={{ ms: 200 }}><Choice label="Video quality" options={FILMS} value={library.film.pc} pick={resize} /></div>{/if}
        {/if}
        {#if !nav.phone}<button class={['icon grow', { dark: nav.dark }]} onclick={(e) => { tapLight(e); wide = !wide }} aria-label={wide ? 'Show what there is to know beside it' : 'Fill the window'} aria-pressed={wide}><Icon name={wide ? 'shrink' : 'expand'} size={20} /></button>{/if}
      {/if}
      {#if none}<p class="note">This song has no video.</p>{:else if status}<p class={['note', { brief: clip }]}>{status}</p>{/if}
    </div>
  </div>
  <Facts float={wide} {active} />
</div>

<style>
  .video { position: absolute; inset: 0; padding: 84px 44px 132px; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr) clamp(280px, 25vw, 380px); gap: 32px; }
  .room { min-width: 0; min-height: 0; display: grid; place-content: center; overflow: hidden; }
  .frame { position: relative; overflow: hidden; border-radius: 22px; background: #0b0b0d; transition: border-radius 0.3s; }
  .film { position: absolute; }
  img, video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  video { opacity: 0; transition: opacity 0.35s; }
  .filming { opacity: 1; }
  .cover { position: absolute; inset: 0; display: grid; place-content: center; padding-bottom: 30px; }
  .hit { position: absolute; inset: 0; border-radius: inherit; }
  .go { display: grid; place-content: center; }
  .go span { position: relative; display: grid; place-content: center; width: 68px; height: 68px; border-radius: 50%; color: #fff; background: rgb(0 0 0 / 0.56); }
  .grow { position: absolute; right: 14px; bottom: 14px; width: 44px; height: 44px; color: #fff; background: rgb(0 0 0 / 0.5); overflow: hidden; transition: opacity 0.4s, bottom 0.3s; }
  .size { position: absolute; right: 66px; bottom: 14px; height: 44px; padding: 0 16px; border-radius: 22px; color: #fff; background: rgb(0 0 0 / 0.5); font-weight: 650; font-variant-numeric: tabular-nums; overflow: hidden; transition: opacity 0.4s, bottom 0.3s; }
  .size:hover { background: rgb(0 0 0 / 0.68); }
  .sizes { position: absolute; z-index: 2; right: 14px; bottom: 68px; width: min(360px, calc(100% - 28px)); border-radius: 25px; background: rgb(14 14 17 / 0.9); }
  .note { position: absolute; left: 50%; bottom: 20px; translate: -50% 0; margin: 0; padding: 9px 16px; border-radius: 99px; background: rgb(0 0 0 / 0.66); font-weight: 600; width: max-content; max-width: calc(100% - 140px); text-align: center; pointer-events: none; }
  .brief { animation: away 0.6s 6s forwards; }
  @keyframes away { to { opacity: 0; visibility: hidden; } }

  .wide { display: block; padding: 0; }
  .wide .room { position: absolute; inset: 0; background: #000; }
  .wide .frame { border-radius: 0; }
  .wide .grow { right: 28px; bottom: 118px; }
  .wide .size { right: 80px; bottom: 118px; }
  .wide .sizes { right: 28px; bottom: 172px; }
  .wide :is(.grow, .size).dark { opacity: 0; }
  .wide::after { content: ''; position: absolute; inset: 0; pointer-events: none; background: linear-gradient(rgb(0 0 0 / 0.5), transparent 18%, transparent 74%, rgb(0 0 0 / 0.66)); transition: opacity 1s; }
  .wide:has(.grow.dark)::after { opacity: 0; }

  .phone { position: relative; inset: auto; grid-area: 1 / 1; height: 100%; padding: 6px 14px 0; grid-template: auto minmax(0, 1fr) / minmax(0, 1fr); gap: 14px; }
  .phone .room { height: min(56vw, 34vh); }
  .phone .frame { border-radius: 18px; }
</style>
