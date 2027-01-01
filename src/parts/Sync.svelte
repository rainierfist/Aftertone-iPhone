<script>
  // The same likes, playlists and history here and on the PC.
  import { accept, part, pc, syncNow } from '../lib/sync.svelte.js'
  import { tapLight } from '../lib/afterglow.js'
  import { calm, fold } from '../lib/motion.js'
  let now = $state(Date.now())
  $effect(() => { const t = setInterval(() => (now = Date.now()), 15000); return () => clearInterval(t) })
  // Whoever comes from the code finds the question right there.
  let place = $state()
  $effect(() => {
    if (!pc.invited) return
    const t = setTimeout(() => place.scrollIntoView({ block: 'center', behavior: calm.matches ? 'instant' : 'smooth' }), 450)
    return () => clearTimeout(t)
  })
  const ago = $derived.by(() => {
    const m = Math.floor((Math.max(now, pc.when) - pc.when) / 60000)
    return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : `on ${new Date(pc.when).toLocaleDateString()}`
  })
</script>

<section bind:this={place}>
  <h2>Your PC</h2>
  {#if pc.invited}<div transition:fold>
    <p><strong>Connect to {pc.invited.name}?</strong> Your likes, playlists and history will be the same on both. Nothing is deleted.</p>
    <div class="acts"><button class="pill on" onclick={(e) => { tapLight(e); accept() }}>Connect</button><button class="pill" onclick={() => (pc.invited = null)}>Not now</button></div>
  </div>{:else if pc.name}<div transition:fold>
    <p><strong>{pc.name}</strong> {#if pc.trouble === 'forgotten'}needs a new code. Open iPhone in Aftertone on your PC and scan it again.
      {:else if pc.busy && !pc.when}is being asked…
      {:else if !pc.when}does not answer. Open Aftertone there, and use the same Wi-Fi.
      {:else if pc.trouble}was last in sync {ago}. It goes on by itself once both are at home with Aftertone open.
      {:else}is in sync, checked {ago}.{/if}</p>
    <div class="acts"><button class="pill" onclick={(e) => { tapLight(e); syncNow() }}>Sync now</button><button class="pill" onclick={part}>Disconnect</button></div>
  </div>{:else}<p transition:fold>Keep the same likes, playlists and history on both. Open <strong>iPhone</strong> in Aftertone on your PC, then point this phone’s Camera at the code there.</p>{/if}
</section>

<style>
  section { margin-top: 34px; }
  h2 { margin-bottom: 8px; }
  p { margin: 0; color: var(--dim); line-height: 1.5; }
  strong { color: var(--text); }
  .acts { display: flex; gap: 10px; margin-top: 14px; }
  .pill { overflow: hidden; }
</style>
