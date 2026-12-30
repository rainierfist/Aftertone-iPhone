<script>
  // One of a few, side by side, with a pane of glass that slides to the chosen one. `rim` names the choice that wears
  // the light around its edge; `pick` hears of a press with the event and the key.
  let { options, value, pick, label, rim = '' } = $props() // options: { key: words }
  const keys = $derived(Object.keys(options))
  // Few choices share the room alike; more of them take as much as their words need.
  const room = $derived(keys.map((k) => (keys.length > 3 ? options[k].length + 4.5 : 1)))
  const all = $derived(room.reduce((a, b) => a + b, 0))
  const at = $derived(Math.max(0, keys.indexOf(value)))
  const from = $derived(room.slice(0, at).reduce((a, b) => a + b, 0))
</script>

<div class="choice" role="radiogroup" aria-label={label} style:grid-template-columns={room.map((r) => `minmax(0, ${r}fr)`).join(' ')} style:--from={from / all} style:--part={room[at] / all}>
  <i class="thumb" aria-hidden="true">{#if value === rim}<i class="rim"></i>{/if}</i>
  {#each keys as key (key)}
    <button role="radio" aria-checked={value === key} class={{ on: value === key }} onclick={(e) => pick(e, key)}>{options[key]}</button>
  {/each}
</div>

<style>
  .choice { position: relative; display: grid; padding: 4px; border-radius: 25px; background: var(--raise); }
  button { position: relative; min-height: 42px; border-radius: 21px; text-align: center; font-weight: 600; white-space: nowrap; color: var(--dim); transition: color 0.25s; }
  button:hover, .on { color: var(--text); }
  .thumb { position: absolute; inset: 4px auto 4px calc(4px + (100% - 8px) * var(--from)); width: calc((100% - 8px) * var(--part)); border-radius: 21px; overflow: hidden; background: var(--hover); transition: left 0.42s cubic-bezier(0.2, 0.9, 0.25, 1.12), width 0.42s cubic-bezier(0.2, 0.9, 0.25, 1.12); }
</style>
