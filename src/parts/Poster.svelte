<script>
  // A title set like a poster: as large as its longest line allows, and with `high` no taller than that in all.
  import { headline } from '../lib/format.js'
  let { text: full, tall = 120, high = Infinity, still = false } = $props() // `still` where the same words stood a moment ago

  const lines = $derived.by(() => {
    const text = headline(full)
    const words = text.trim().split(/\s+/)
    const want = Math.min(words.length, text.length <= 10 ? 1 : text.length <= 26 ? 2 : 3)
    const goal = text.length / want
    const out = [[]]
    for (const w of words) {
      const line = out.at(-1)
      const now = line.join(' ').length
      if (line.length && out.length < want && now + w.length / 2 >= goal) out.push([w])
      else line.push(w)
    }
    return out.map((l) => l.join(' '))
  })

  function fit(node) {
    let frame
    function set() {
      const room = node.clientWidth
      if (!room) return
      node.style.fontSize = '100px'
      const longest = Math.max(...[...node.querySelectorAll('.line > span')].map((r) => r.offsetWidth))
      node.style.fontSize = `${Math.min(tall, (room / longest) * 98, high / lines.length / 0.86)}px`
      node.dataset.set = ''
    }
    const again = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(set) }
    const size = new ResizeObserver(again)
    size.observe(node)
    document.fonts.load('800 40px "Inter Tight Variable"').then(again)
    $effect(set) // at once, or new words would be seen for a moment in the size of the last
    return () => { size.disconnect(); cancelAnimationFrame(frame) }
  }
</script>

<h1 class={{ still }} aria-label={full} {@attach fit}>
  {#key full}
    {#each lines as line, i}
      <span class="line" aria-hidden="true" style:--i={i}><span>{line}</span></span>
    {/each}
  {/key}
</h1>

<style>
  h1 { opacity: 0; line-height: 0.86; }
  h1:global([data-set]) { opacity: 1; }
  .line { display: block; white-space: nowrap; overflow: clip; overflow-clip-margin: 0.24em; }
  .line > span { display: inline-block; animation: up 0.8s cubic-bezier(0.16, 1, 0.3, 1) calc(var(--i) * 80ms) backwards; }
  .still .line > span { animation: none; }
  @keyframes up { from { transform: translateY(70%) scaleY(0.2); opacity: 0; } }
</style>
