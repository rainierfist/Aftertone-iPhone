<script>
  import { onMount } from 'svelte'
  import { native } from '../lib/iphone.js'
  import { toast } from '../lib/library.svelte.js'
  import { fold } from '../lib/motion.js'
  let { brief = false } = $props() // only the time that is left, to stand beside other words
  let open = $state(false)
  let expires = $state(null)
  let now = $state(Date.now())
  let minutes = $derived(Math.ceil((expires - now) / 60000))
  const check = async () => {
    now = Date.now()
    expires = await native('expiry').catch(() => null)
  }
  onMount(() => {
    check()
    const timer = setInterval(() => now = Date.now(), 15000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  })
</script>

{#snippet left()}<span class:urgent={expires && minutes < 1440}>
    {#if !expires}Check expiry in SideStore
    {:else if minutes <= 0}Refresh now
    {:else}{Math.floor(minutes / 1440)}d {Math.floor(minutes / 60) % 24}h {minutes % 60}m left{/if}
  </span>{/snippet}
{#if brief}{@render left()}{:else}
<section>
  <button class="head" onclick={() => (open = !open)} aria-expanded={open}>App renewal {@render left()}</button>
  {#if open}<div transition:fold>
  {#if expires}<p>Signed until {new Date(expires).toLocaleString()}</p>{/if}
  <p>Connect to Wi-Fi and turn on LocalDevVPN. In SideStore, choose My Apps and tap Refresh All.</p>
  <button class="pill" onclick={() => native('sidestore').catch(toast)}>Open SideStore</button>
  <p>For one-tap renewal, create a shortcut named <strong>Refresh Aftertone</strong> with SideStore’s <strong>Refresh All Apps</strong> action. It renews all active apps.</p>
  <button class="pill" onclick={() => native('refresh').catch(toast)}>Run refresh shortcut</button>
  </div>{/if}
</section>
{/if}

<style>
  section { margin-top: 34px; background: var(--solid); border-radius: 18px; }
  .head { width: 100%; padding: 16px; font-weight: 650; }
  div { display: grid; justify-items: start; padding: 0 16px 16px; }
  .head span { float: right; }
  span { color: var(--dim); font-size: 13px; font-variant-numeric: tabular-nums; }
  .urgent { color: #ffba78; }
  p { color: var(--dim); margin: 12px 0; line-height: 1.45; }
</style>
