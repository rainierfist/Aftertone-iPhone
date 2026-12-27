<script>
  // Brings playlists in from other services: by link, or from a file the other service's export made.
  import { importLink, importFile } from '../lib/library.svelte.js'
  import { go } from '../lib/nav.svelte.js'
  import Case from './Case.svelte'
  import Icon from './Icon.svelte'
  import { fold, melt, giveWay } from '../lib/motion.js'
  let links = $state('')
  let jobs = $state([]) // { name, note, list }
  let picker

  async function run(name, work) {
    jobs.unshift({ name, note: 'Reading…', list: null })
    const job = jobs[0]
    try {
      const { list, note } = await work()
      Object.assign(job, { list, note })
    } catch (e) { job.note = String(e?.message ?? e) }
  }
  async function submit(e) {
    e.preventDefault()
    const all = links.split(/\s+/).filter(Boolean)
    links = ''
    for (const url of all) await run(url, () => importLink(url)) // one at a time, as the services dislike bursts
  }
  async function files(e) {
    const all = [...e.target.files]
    e.target.value = ''
    for (const f of all) await run(f.name, () => importFile(f))
  }
</script>

<section>
  <form onsubmit={submit}>
    <textarea bind:value={links} rows="3" placeholder="Paste playlist links, one per line" aria-label="Playlist links" spellcheck="false"></textarea>
    <div>
      <button class="pill go" disabled={!links.trim()}>Import</button>
      <button class="pill" type="button" onclick={() => picker.click()}>Choose a file</button>
      <input type="file" accept=".csv,text/csv" multiple hidden bind:this={picker} onchange={files} />
    </div>
  </form>
  <p class="dim">Links work for public playlists on Spotify, Apple Music, Deezer, YouTube, YouTube Music and SoundCloud. The name, cover, owner and description come along. For private lists, or Spotify lists over 100 songs, choose a CSV file exported from your account.</p>
  <ul aria-live="polite">
    {#each jobs as j}
      <li in:fold>
        {#if j.list}<button in:melt onclick={() => go('mine', { id: j.list.id })}><Case url={j.list.cover || j.list.art} track={j.list.cover || j.list.art ? null : j.list.tracks[0]} size={48} /><span><strong class="clip">{j.list.title}</strong><small class="dim">{j.note}</small></span><Icon name="forward" size={18} /></button>
        {:else}<span out:giveWay><strong class="clip">{j.name}</strong><small class="dim">{j.note}</small></span>{/if}
      </li>
    {/each}
  </ul>
</section>

<style>
  section { max-width: 620px; margin-bottom: 18px; padding: 18px; border-radius: 22px; background: oklch(from var(--solid) calc(l + 0.03) c h / 0.92); }
  form { display: grid; gap: 12px; }
  textarea { width: 100%; padding: 14px 16px; border: 0; border-radius: 14px; background: var(--raise); color: var(--text); font: inherit; resize: vertical; user-select: text; }
  textarea::placeholder { color: var(--dim); }
  form div { display: flex; gap: 10px; }
  .go { background: var(--accent); color: var(--on-accent); }
  .go:disabled { opacity: 0.45; }
  p { margin: 14px 0 0; font-size: 13px; line-height: 1.5; }
  ul { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
  li:first-child { margin-top: 14px; }
  li button { display: flex; align-items: center; gap: 14px; width: 100%; padding: 8px; border-radius: 14px; }
  li button:hover { background: var(--hover); }
  li span { display: grid; min-width: 0; flex: 1; }
  li > span { padding: 8px; }
</style>
