<script>
  // How good songs may sound, by where they come from, and what the one playing is really made of.
  import { iphone, native } from '../lib/iphone.js'
  import { library, local, save, toast } from '../lib/library.svelte.js'
  import { player, current, renew } from '../lib/player.svelte.js'
  import { LEVELS, made, tune } from '../lib/sound.svelte.js'
  import { go } from '../lib/nav.svelte.js'
  import { tapLight } from '../lib/afterglow.js'
  import { fold } from '../lib/motion.js'
  import Icon from './Icon.svelte'
  import Swap from './Swap.svelte'
  const places = iphone ? [['wifi', 'On Wi-Fi', 'wifi'], ['cellular', 'On mobile data', 'cell'], ['download', 'Downloads', 'save']] : [['pc', 'On this PC', 'disc']]
  const says = iphone
    ? { lossless: 'Your own lossless files first, then the best stream.', high: 'AAC at 128 kbps, about 1 MB a minute.', saver: 'AAC at 48 kbps, about 0.4 MB a minute.' }
    : { lossless: 'Your own lossless files first, then the best stream.', high: 'The best stream there is, mostly Opus at up to 160 kbps.', saver: 'Opus at about 70 kbps, half the data.' }
  const sound = $derived(player.media?.codec ? player.media : null)
  const track = $derived(current())
  let busy = $state(false)

  function choose(e, place, level) {
    if (library.quality[place] === level) return
    tapLight(e, e.currentTarget.parentElement)
    library.quality[place] = level
    save('quality')
    if (iphone) tune()
    else renew()
  }
  async function add(e) {
    if (!iphone) return go('files')
    busy = true
    try {
      const { added, refused } = await native('add_files')
      if (added) {
        local.tracks = await native('local_tracks')
        toast(added === 1 ? 'File added' : `${added} files added`)
      }
      if (refused) toast(refused)
    } catch (e) { toast(String(e)) }
    busy = false
  }
</script>

<section>
  <h2>Quality</h2>
  {#each places as [place, name, icon]}
    {@const level = library.quality[place]}
    <div class="place">
      <p><Icon name={icon} size={20} /><strong>{name}</strong></p>
      <div class="levels" role="radiogroup" aria-label={name} style:--at={Object.keys(LEVELS).indexOf(level)}>
        <i class="thumb" aria-hidden="true">{#if level === 'lossless'}<i class="rim"></i>{/if}</i>
        {#each Object.entries(LEVELS) as [key, words]}
          <button role="radio" aria-checked={level === key} class={{ on: level === key }} onclick={(e) => choose(e, place, key)}>{words}</button>
        {/each}
      </div>
      <small class="dim"><Swap text={says[level]} /></small>
    </div>
  {/each}
  <p class="dim when">A change counts from the next song.</p>

  <div class="now">
    {#if track && sound}<div transition:fold>
      <p class="dim">{track.title} plays in</p>
      <strong class={['big', { true: sound.lossless }]}><Swap text={sound.lossless ? 'Lossless' : sound.codec} /></strong>
      <p>{sound.lossless ? made(sound) : sound.kbps ? `${sound.kbps} kbps` : ''}<span class="dim">{sound.source}</span></p>
    </div>{/if}
    <p class="dim">Free sources have no lossless songs. Add FLAC{iphone ? ', ALAC' : ''} or WAV files of your own, and Aftertone plays those instead of the stream.</p>
    <button class="pill" disabled={busy} onclick={add}>{iphone ? 'Add music files' : 'Add a music folder'}</button>
  </div>
</section>

<style>
  section { display: grid; gap: 18px; align-content: start; min-width: 0; }
  .place { display: grid; gap: 9px; min-width: 0; }
  .place p { display: flex; align-items: center; gap: 10px; }
  .place p :global(svg) { color: var(--accent); }
  strong { font-size: 16px; font-weight: 650; }
  .levels { position: relative; display: grid; grid-template-columns: repeat(3, 1fr); padding: 4px; border-radius: 25px; background: var(--raise); }
  .levels button { position: relative; min-height: 42px; border-radius: 21px; text-align: center; font-weight: 600; color: var(--dim); transition: color 0.25s; }
  .levels button:hover, .levels .on { color: var(--text); }
  .thumb { position: absolute; inset: 4px auto 4px 4px; width: calc((100% - 8px) / 3); border-radius: 21px; overflow: hidden; background: var(--hover); translate: calc(var(--at) * 100%) 0; transition: translate 0.42s cubic-bezier(0.2, 0.9, 0.25, 1.12); }
  small { font-size: 13px; padding: 0 4px; }
  small :global(b) { white-space: normal; }
  .when { margin-top: -6px; padding: 0 4px; font-size: 13px; }
  .now { display: grid; gap: 14px; justify-items: start; padding-top: 18px; border-top: 1px solid var(--line); }
  .now > p { max-width: 52ch; }
  .big { display: block; margin: 4px 0 6px; font: 800 clamp(40px, 4.4vw, 60px) / 0.92 var(--display); letter-spacing: -0.045em; text-transform: uppercase; color: var(--ink); }
  .true { background: linear-gradient(100deg, var(--g1), var(--g2) 40%, #fff 55%, var(--g3)); background-clip: text; color: transparent; }
  .now span { margin-left: 10px; }
</style>
