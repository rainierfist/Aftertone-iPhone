<script>
  // What a playlist shows of itself: its cover, the photo behind its page and a few words about it.
  import Icon from './Icon.svelte'
  import Art from './Art.svelte'
  import { save, picture } from '../lib/library.svelte.js'
  import { sized } from '../lib/format.js'
  import { melt } from '../lib/motion.js'
  let { list } = $props()
  const first = $derived(list.tracks.find((t) => t.art)?.art)
</script>

<section>
  <div class="shots">
    <div>
      <button class="shot" onclick={() => picture(list, 'cover')} aria-label="Choose a cover photo">
        <Art url={list.cover || list.art || first} size="100%" />
        <i><Icon name="camera" size={20} /></i>
      </button>
      <p><strong>Cover</strong>{#if list.cover}<button class="link dim" onclick={() => picture(list, 'cover', true)} transition:melt aria-label="Remove the cover photo">Remove</button>{/if}</p>
    </div>
    <div class="wide">
      <button class="shot" onclick={() => picture(list, 'back')} aria-label="Choose a background photo">
        {#key list.back}<span transition:melt={{ ms: 320 }} style:background-image={list.back ? `url("${sized(list.back, 500)}")` : 'none'}></span>{/key}
        <i><Icon name="camera" size={20} /></i>
      </button>
      <p><strong>Background</strong>{#if list.back}<button class="link dim" onclick={() => picture(list, 'back', true)} transition:melt aria-label="Remove the background photo">Remove</button>{/if}</p>
    </div>
  </div>
  <label><strong>About</strong>
    <textarea rows="3" maxlength="400" value={list.detail ?? ''} placeholder="What is this playlist for?" oninput={(e) => { list.detail = e.target.value; save() }}></textarea>
  </label>
</section>

<style>
  section { max-width: 520px; margin: 6px 0 22px; padding: 16px; border-radius: 22px; background: oklch(from var(--solid) calc(l + 0.03) c h / 0.92); display: grid; gap: 16px; }
  .shots { display: flex; gap: 14px; }
  .shots > div { width: 128px; flex: none; }
  .shots > .wide { flex: 1; min-width: 0; width: auto; }
  .shot { position: relative; display: block; width: 100%; height: 128px; border-radius: 16px; overflow: hidden; background: var(--raise); }
  .shot > :global(span) { position: absolute; inset: 0; border-radius: 0; background-position: center 30%; background-size: cover; }
  .shot i { position: absolute; right: 8px; bottom: 8px; display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; background: var(--solid); color: var(--text); transition: scale 0.25s cubic-bezier(0.2, 0.9, 0.3, 1.6); }
  .shot:hover i { scale: 1.1; }
  p { display: flex; justify-content: space-between; gap: 10px; min-height: 22px; margin-top: 8px; font-size: 13px; }
  strong { font-weight: 650; font-size: 13px; }
  label { display: grid; gap: 8px; }
  textarea { width: 100%; padding: 12px 14px; border: 0; border-radius: 14px; background: var(--raise); color: var(--text); font: inherit; font-size: 16px; line-height: 1.4; resize: none; user-select: text; }
  textarea::placeholder { color: var(--dim); }
</style>
