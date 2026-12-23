<script>
  // The music video, silent and following the song you are hearing. When the video uses another cut
  // of the song it cannot follow, so it runs as a loop.
  import { invoke, aac, STREAM } from '../lib/api.svelte.js'
  import { player, audio, current, lineUp } from '../lib/player.svelte.js'
  import Lyrics from './Lyrics.svelte'
  let clip = $state(null)
  let match = $state(null) // where the song falls in the video; null = runs freely
  let status = $state('Finding the video…')
  let shown = $state(false)
  let run = 0
  const id = $derived(current()?.id)

  $effect(() => {
    if (!id) return
    const mine = ++run
    clip = null
    match = null
    shown = false
    status = 'Finding the video…'
    invoke('video', { track: $state.snapshot(current()), aac }).then(async (found) => {
      if (mine !== run) return
      clip = found
      status = 'Matching it to the song…'
      const same = player.media?.videoId === found.videoId
      const to = same ? { shift: 0, speed: 1 } : found.sound ? await lineUp(found.sound).catch(() => null) : null
      if (mine !== run) return
      match = to
      status = to === null ? 'This video uses a different cut of the song, so it plays as a loop' : ''
    }, (e) => mine === run && (status = String(e)))
    return () => run++
  })

  function follow(video) {
    const step = () => {
      const want = match ? audio.currentTime * match.speed + match.shift : 0
      const inside = !match || (want >= 0 && want < video.duration)
      shown = video.readyState > 1 && inside
      if (!player.playing || player.loading || !inside) return video.paused || video.pause()
      if (match) {
        const off = want - video.currentTime
        if (Math.abs(off) > 0.35) video.currentTime = want + 0.1
        video.playbackRate = Math.abs(off) > 0.04 && Math.abs(off) <= 0.35 ? match.speed + Math.sign(off) * 0.06 : match.speed
      }
      if (video.paused) video.play().catch(() => {})
    }
    const t = setInterval(step, 200)
    step()
    return () => clearInterval(t)
  }
</script>

<div class="video">
  {#if clip}{#key clip.key}<video class={{ shown }} src={STREAM + clip.key} muted playsinline loop={!match} preload="auto" {@attach follow}></video>{/key}{/if}
  <div class="words"><Lyrics big /></div>
  {#if status}<p class={["status", { stay: !clip || status.startsWith("Matching") }]}>{status}</p>{/if}
</div>

<style>
  .video { position: absolute; inset: 0; overflow: hidden; background: #000; }
  video { width: 100%; height: 100%; object-fit: cover; opacity: 0; transition: opacity 0.7s; }
  .shown { opacity: 1; }
  .words { position: absolute; left: 0; bottom: 0; width: min(760px, 100%); height: 46%; padding: 0 28px 118px; background: radial-gradient(ellipse at 0 100%, rgb(0 0 0 / 0.85), transparent 70%); }
  .words :global(footer) { display: none; }
  .words :global(.scroll button) { font-size: clamp(22px, 2.4vw, 36px); padding: 5px 0; }
  .status { animation: away 0.6s 6s forwards; position: absolute; top: 88px; left: 50%; translate: -50% 0; padding: 9px 16px; border-radius: 99px; background: rgb(0 0 0 / 0.7); font-weight: 600; width: max-content; max-width: calc(100% - 32px); text-align: center; }
  @media (max-width: 760px) { .video { position: relative; height: 100%; border-radius: 22px; } .words { height: 62%; padding: 0 4px 6px; } .status { top: 14px; } }
  .stay { animation: none; }
  @keyframes away { to { opacity: 0; visibility: hidden; } }
</style>
