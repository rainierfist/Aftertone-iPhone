<script>

  import { untrack } from 'svelte'
  import { getCurrentWindow } from '@tauri-apps/api/window'
  import { desktop, busy, invoke } from '../lib/api.svelte.js'
  import Icon from './Icon.svelte'
  import { nav, go, step, home, showStage } from '../lib/nav.svelte.js'
  import { glass } from '../lib/glass.js'
  import { isLink } from '../lib/format.js'
  import { iphone } from '../lib/iphone.js'
  import { overview, suggest } from '../lib/spotify.js'
  import { melt } from '../lib/motion.js'
  const win = desktop && getCurrentWindow()
  let text = $state('')
  let field
  let timer
  // Restore the search field on history navigation without submitting new input. While someone types, the page follows
  // the field instead, so a space at the end stays for the next word.
  $effect(() => {
    const q = nav.view.name === 'search' ? nav.view.q ?? '' : ''
    clearTimeout(timer)
    if (untrack(() => text).trim() !== q) text = q
  })
  const link = $derived(isLink(text))

  function submit() {
    clearTimeout(timer)
    const q = text.trim()
    if (!q) {
      if (nav.view.name === 'search' && !nav.stage) nav.view = { ...nav.view, q }
      return
    }
    if (isLink(q)) {
      text = ''
      return go('link', { url: q })
    }
    if (nav.view.name !== 'search') return go('search', { q, source: 'all' })
    showStage(false)
    if (nav.view.q !== q) nav.view = { ...nav.view, q }
  }
  function clear() {
    text = ''
    submit()
    field.focus()
  }
  // The search takes a moment to get up, so it is woken as soon as a mouse comes near.
  const wake = () => invoke('official_ready').catch(() => {})
  // A field that is empty when it is picked shows the recent searches.
  function focused() {
    nav.typing = true
    setTimeout(wake, iphone ? 400 : 0) // once the keyboard stands
    if (!text && nav.view.name !== 'search') go('search', { q: '', source: 'all' })
  }
  function typed() {
    clearTimeout(timer)
    if (isLink(text)) return
    timer = setTimeout(submit, iphone ? 350 : 250)
    guess(text.trim().toLowerCase())
  }
  // Half a word is not worth a search while the next letter is coming, but words that others search for as well are
  // looked up at once. And what someone types can often be told before they are done: when two letters in a row point
  // to the same words, these are looked up already, and are there by the time they are finished or picked.
  let hunch = ''
  async function guess(q) {
    if (q.length < 2) return
    const ways = await suggest(q), best = ways.find((s) => s !== q)
    if (text.trim().toLowerCase() !== q) return
    if (ways.includes(q)) submit()
    if (!best?.startsWith(q) || q.length < 3) return
    if (best === hunch) overview(best, true).catch(() => {})
    hunch = best
  }
</script>

<header class="frame" data-tauri-drag-region>
  {#if !nav.phone}<button class="mark" onclick={home} aria-label="Aftertone, go to home"><i><b></b><u></u></i>aftertone</button>{/if}
  <div class="find" data-tauri-drag-region>
    <button class="icon" disabled={!nav.back.length} onclick={() => step('back', 'forward')} aria-label="Back"><Icon name="back" /></button>
    {#if !nav.phone}<button class="icon" disabled={!nav.forward.length} onclick={() => step('forward', 'back')} aria-label="Forward"><Icon name="forward" /></button>{/if}
    <form class={['glass', { pending: busy.count > busy.ahead }]} {@attach glass} onpointerenter={(e) => e.pointerType === 'mouse' && wake()} onsubmit={(e) => { e.preventDefault(); submit() }}>
      <Icon name="search" />
      <input id="search" bind:this={field} bind:value={text} oninput={typed} onfocus={focused} onblur={() => (nav.typing = false)} placeholder={nav.phone ? 'Search or paste a link' : 'Search, or paste a link from any music service'} spellcheck="false" autocomplete="off" aria-label="Search or paste a link" />
      {#if link}<button class="open" transition:melt={{ grow: 0.8 }}>Open link</button>{/if}
      <!-- Pressing it must not take the field's focus, or a phone's keyboard would drop and rise again. -->
      {#if text}<button type="button" class="clear" transition:melt={{ grow: 0.6, ms: 180 }} onmousedown={(e) => e.preventDefault()} onclick={clear} aria-label="Clear search"><i><Icon name="close" size={14} /></i></button>{/if}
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
  .clear { display: grid; place-items: center; flex: none; width: 44px; height: 44px; margin: 0 -6px 0 -10px; color: var(--text); }
  .clear i { display: grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; background: var(--raise); transition: background 0.2s; }
  .clear:hover i { background: var(--hover); }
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
