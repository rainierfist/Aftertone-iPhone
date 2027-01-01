<script>
  import { calm } from '../lib/motion.js'
  let { name, size = 18 } = $props()
  // One sign turns into the next, as when play becomes pause.
  const turn = (_, { back = false } = {}) => ({ duration: calm.matches ? 0 : back ? 130 : 240, css: (t) => `opacity: ${t}; scale: ${0.6 + t * 0.4}` })
  const fill = {
    play: 'M8 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8A.8.8 0 0 0 8 5.2z',
    pause: 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z',
    next: 'M5 5.6v12.8a.7.7 0 0 0 1.1.6L15.5 13v6H18V5h-2.500v6L6.100 5a.7.7 0 0 0-1.100.6z',
    prev: 'M19 5.600v12.800a.7.7 0 0 1-1.100.6L8.500 13v6H6V5h2.500v6l9.400-6a.7.7 0 0 1 1.100.6z',
    hearted: 'M12 20.500S3.500 15.500 3.500 9.300A4.600 4.600 0 0 1 12 6.900a4.600 4.600 0 0 1 8.500 2.400c0 6.200-8.500 11.200-8.500 11.200z',
    more: 'M5 10.300a1.700 1.700 0 1 0 0 3.400 1.700 1.700 0 0 0 0-3.400zm7 0a1.700 1.700 0 1 0 0 3.400 1.700 1.700 0 0 0 0-3.400zm7 0a1.700 1.700 0 1 0 0 3.400 1.700 1.700 0 0 0 0-3.400z',
  }
  const line = {
    heart: fill.hearted,
    home: 'M4 11l8-7 8 7v9h-5.500v-6h-5v6H4z',
    clock: 'M12 7v5l3 2M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17z',
    folder: 'M3.500 18.500v-13h6l2 2.500h9v10.500z',
    search: 'M11 4.500a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM16 16l4 4',
    back: 'M14.500 5.500L8 12l6.500 6.500',
    forward: 'M9.500 5.500L16 12l-6.500 6.500',
    plus: 'M12 5v14M5 12h14',
    close: 'M6 6l12 12M18 6L6 18',
    min: 'M5 12h14',
    max: 'M6 6h12v12H6z',
    shuffle: 'M4 7h3c5 0 5 10 10 10h3M4 17h3c1.700 0 2.800-1.100 3.600-2.600M13.400 9.600C14.200 8.100 15.300 7 17 7h3M17.500 4.500L20 7l-2.500 2.500M17.500 14.500L20 17l-2.500 2.500',
    repeat: 'M4 12V9.500A2.500 2.500 0 0 1 6.500 7H20M17 4l3 3-3 3M20 12v2.500a2.500 2.500 0 0 1-2.500 2.500H4M7 20l-3-3 3-3',
    volume: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11',
    muted: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5',
    lyrics: 'M4 6h16M4 11h10M4 16h13',
    queue: 'M4 6h16M4 11h16M4 16h9M17 14v6l4-3z',
    expand: 'M14 4.500h5.500V10M10 19.500H4.500V14M19 5l-6 6M5 19l6-6',
    shrink: 'M19.500 10H14V4.500M4.500 14H10v5.500M14 10l5.500-5.500M10 14l-5.500 5.500',
    swap: 'M4 8h14M15 4.500L18.500 8 15 11.500M20 16H6M9 12.500L5.500 16 9 19.500',
    down: 'M5.5 9.5L12 16l6.5-6.5',
    phone: 'M8 3.5h8a1.500 1.500 0 0 1 1.500 1.500v14a1.500 1.500 0 0 1-1.500 1.500H8A1.500 1.500 0 0 1 6.500 19V5A1.500 1.500 0 0 1 8 3.500zM11 17.500h2',
    list: 'M4 6h16M4 12h16M4 18h16',
    after: 'M4.500 4.500v8l6-4zM14 6h6M14 11h6M4 17h16',
    check: 'M5 12.500l4.500 4.500L19 7.500',
    fill: 'M17.500 17.500L7 7M7 15V7h8',
    person: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.500 20c.6-3.700 3.600-5.500 7.500-5.500s6.900 1.800 7.500 5.500',
    disc: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM12 9.800a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 0 0 0-4.400z',
    sound: 'M6 4v5M6 13v7M12 4v9M12 17v3M18 4v3M18 11v9M4 11h4M10 15h4M16 9h4',
    wifi: 'M3.500 9.800a12.400 12.400 0 0 1 17 0M6.500 13.200a8 8 0 0 1 11 0M9.500 16.400a3.700 3.700 0 0 1 5 0M12 19.400v.01',
    cell: 'M5 19v-3M9.700 19v-6.500M14.300 19V9M19 19V5',
    save: 'M12 4v11M7 10.500l5 5 5-5M5 20h14',
    camera: 'M4 8.500h3.200L8.800 6h6.400l1.600 2.500H20V18.500H4zM12 10.200a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  }
</script>

<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
  {#key name}<g in:turn out:turn={{ back: true }}>
    {#if fill[name]}<path d={fill[name]} fill="currentColor" />
    {:else}<path d={line[name]} fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />{/if}
  </g>{/key}
</svg>

<style>
  g { transform-origin: 12px 12px; }
</style>
