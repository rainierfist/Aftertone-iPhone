<script>
  // How good songs may sound, by where they come from, and what the one playing is really made of.
  import { iphone, native } from '../lib/iphone.js'
  import { library, local, save, toast } from '../lib/library.svelte.js'
  import { player, current, renew } from '../lib/player.svelte.js'
  import { LEVELS, made, tune } from '../lib/sound.svelte.js'
  import { go } from '../lib/nav.svelte.js'
  import { tapLight } from '../lib/afterglow.js'
  import { fold } from '../lib/motion.js'
  import Choice from './Choice.svelte'
  import { FILMS } from '../lib/ownfilm.svelte.js'
  import Icon from './Icon.svelte'
  import Swap from './Swap.svelte'
  const places = iphone ? [['wifi', 'On Wi-Fi', 'wifi'], ['cellular', 'On mobile data', 'cell'], ['download', 'Downloads', 'save']] : [['pc', 'On this PC', 'disc']]
  const says = iphone
    ? { lossless: 'Your own lossless files first, then the best stream.', high: 'The best stream there is, mostly Opus at up to 160 kbps.', saver: 'Opus at about 70 kbps, half the data.' }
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
  function resize(e, place, level) {
    if (library.film[place] === level) return
    tapLight(e, e.currentTarget.parentElement)
    library.film[place] = level
    save('film')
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
  <h2>Music quality</h2>
  {#each places as [place, name, icon]}
    {@const level = library.quality[place]}
    <div class="place">
      <p><Icon name={icon} size={20} /><strong>{name}</strong></p>
      <Choice label={name} options={LEVELS} value={level} rim="lossless" pick={(e, key) => choose(e, place, key)} />
      <small class="dim"><Swap text={says[level]} /></small>
    </div>
  {/each}
  <p class="dim when">A change counts from the next song.</p>

  <h2>Video quality</h2>
  {#each places.filter(([place]) => place !== 'download') as [place, name, icon]}
    <div class="place">
      <p><Icon name={icon} size={20} /><strong>{name}</strong></p>
      <Choice label="Video quality {name.toLowerCase()}" options={FILMS} value={library.film[place]} pick={(e, key) => resize(e, place, key)} />
    </div>
  {/each}
  <p class="dim when">A video that was never made that large plays in the best there is. Smaller ones take less data and memory.</p>

  <div class="now">
    {#if track && sound}<div transition:fold>
      <p class="dim">{track.title} plays in</p>
      <strong class={['big', { true: sound.lossless }]}><Swap text={sound.lossless ? 'Lossless' : sound.codec} /></strong>
      <p>{sound.lossless ? made(sound) : sound.kbps ? `${sound.kbps} kbps` : ''}{#if sound.source === 'Your files'}<span class="dim">Your own file</span>{/if}</p>
    </div>{/if}
    <p class="dim">Streamed songs are never lossless. Add FLAC{iphone ? ', ALAC' : ''} or WAV files of your own, and Aftertone plays those instead.</p>
    <button class="pill" disabled={busy} onclick={add}>{iphone ? 'Add music files' : 'Add a music folder'}</button>
  </div>
</section>

<style>
  section { display: grid; gap: 18px; align-content: start; min-width: 0; }
  .place { display: grid; gap: 9px; min-width: 0; }
  .place p { display: flex; align-items: center; gap: 10px; }
  .place p :global(svg) { color: var(--accent); }
  strong { font-size: 16px; font-weight: 650; }
  small { font-size: 13px; padding: 0 4px; }
  small :global(b) { white-space: normal; }
  .when { margin-top: -6px; padding: 0 4px; font-size: 13px; }
  .now { display: grid; gap: 14px; justify-items: start; padding-top: 18px; border-top: 1px solid var(--line); }
  .now > p { max-width: 52ch; }
  .big { display: block; margin: 4px 0 6px; font: 800 clamp(40px, 4.4vw, 60px) / 0.92 var(--display); letter-spacing: -0.045em; text-transform: uppercase; color: var(--ink); }
  .true { background: linear-gradient(100deg, var(--g1), var(--g2) 40%, #fff 55%, var(--g3)); background-clip: text; color: transparent; }
  .now span { margin-left: 10px; }
</style>
