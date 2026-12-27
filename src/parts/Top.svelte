<script>

  import { getCurrentWindow } from '@tauri-apps/api/window'
  import { desktop, busy } from '../lib/api.svelte.js'
  import Icon from './Icon.svelte'
  import { nav, go, step, home } from '../lib/nav.svelte.js'
  import { glass } from '../lib/glass.js'
  import { isLink } from '../lib/format.js'
  import { iphone } from '../lib/iphone.js'
  import { melt } from '../lib/motion.js'
  const win = desktop && getCurrentWindow()
  let text = $state('')
  let timer
  // Restore the search field on history navigation without submitting new input.
  $effect(() => {
    const view = nav.view
    clearTimeout(timer)
    text = view.name === 'search' ? view.q ?? '' : ''
  })
  const link = $derived(isLink(text))

  function submit() {
    clearTimeout(timer)
    const q = text.trim()
    if (!q) return
    if (isLink(q)) {
      text = ''
      return go('link', { url: q })
    }
    if (nav.view.name === 'search') nav.view = { ...nav.view, q }
    else go('search', { q, source: 'all' })
    nav.stage = false
  }
  function typed() {
    clearTimeout(timer)
    if (!isLink(text)) timer = setTimeout(submit, iphone ? 350 : 150)
  }
</script>

<header data-tauri-drag-region>
  {#if !nav.phone}<button class="mark" onclick={home} aria-label="Aftertone, go to home"><i><b></b><u></u></i>aftertone</button>{/if}
  <div class="find" data-tauri-drag-region>
    <button class="icon" disabled={!nav.back.length && !nav.stage} onclick={() => step('back', 'forward')} aria-label="Back"><Icon name="back" /></button>
    {#if !nav.phone}<button class="icon" disabled={!nav.forward.length} onclick={() => step('forward', 'back')} aria-label="Forward"><Icon name="forward" /></button>{/if}
    <form class={['glass', { pending: busy.count }]} {@attach glass} onsubmit={(e) => { e.preventDefault(); submit() }}>
      <Icon name="search" />
      <input id="search" bind:value={text} oninput={typed} placeholder={nav.phone ? 'Search or paste a link' : 'Search, or paste a link from any music service'} spellcheck="false" autocomplete="off" aria-label="Search or paste a link" />
      {#if link}<button class="open" transition:melt={{ grow: 0.8 }}>Open link</button>{/if}
    </form>
    {#if nav.phone}<button class="icon" disabled={!nav.forward.length} onclick={() => step('forward', 'back')} aria-label="Forward"><Icon name="forward" /></button>{/if}
  </div>
  {#if desktop}<div class="win">
    <button onclick={() => win.minimize()} aria-label="Minimize"><Icon name="min" size={16} /></button>
    <button onclick={() => win.toggleMaximize()} aria-label="Maximize"><Icon name="max" size={14} /></button>
    <button class="x" onclick={() => win.close()} aria-label="Close"><Icon name="close" size={16} /></button>
  </div>{/if}
</header>

<style>
  header { position: absolute; inset: 0 0 auto; height: 72px; z-index: 20; display: grid; grid-template-columns: 1fr minmax(0, 560px) 1fr; align-items: center; pointer-events: none; }
  header > * { pointer-events: auto; }
  .mark { display: flex; align-items: center; gap: 9px; padding: 6px 0 0 24px; justify-self: start; font: 800 29px/1 var(--display); letter-spacing: -0.06em; color: var(--paper); }
  /* The head is printed in the two inks of the page, the glasses in the colour of the paper. */
  .mark * { display: block; pointer-events: none; }
  .mark i { position: relative; width: 50px; height: 50px; }
  .mark i::before, .mark b, .mark u { content: ''; position: absolute; inset: 0; background: var(--ink-1); mask: url(/logo/head.webp) center / contain no-repeat; }
  .mark b { background: var(--ink-2); mask-image: url(/logo/phones.webp); }
  .mark u { background: var(--paper); mask-image: url(/logo/shades.webp); }
  .find { display: flex; align-items: center; gap: 2px; }
  form { display: flex; align-items: center; gap: 10px; flex: 1; min-width: 0; height: 46px; margin-left: 8px; padding: 0 7px 0 18px; border-radius: 23px; color: var(--dim); }
  form:focus-within { outline: 2px solid var(--accent); outline-offset: 2px; }
  input { flex: 1; min-width: 0; background: none; border: 0; outline: 0; color: var(--text); user-select: text; }
  input::placeholder { color: var(--dim); }
  .open { padding: 6px 14px; border-radius: 99px; background: var(--accent); color: var(--on-accent); font-weight: 650; }
  .win { display: flex; align-self: start; justify-self: end; }
  .win button { width: 46px; height: 34px; display: grid; place-items: center; color: var(--dim); }
  .win button:hover { background: var(--hover); color: var(--text); }
  .win .x:hover { background: #c42b1c; color: #fff; }
  @media (max-width: 760px) {
    header { grid-template-columns: minmax(0, 1fr); height: auto; padding: calc(env(safe-area-inset-top) + 10px) 16px 0; }
    form { margin: 0; }
    .icon { width: 36px; height: 44px; flex: none; }
    .icon:disabled { opacity: 0.32; }
    input { font-size: 16px; }
  }
</style>
