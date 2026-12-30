import { defineConfig } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'

// A finger has nothing to point with, but iOS lights up what it scrolls over and leaves it lit. So every `:hover`
// in the app waits for `.mouse`, which `pointing` (lib/motion.js) sets. `:where` leaves the order of the rules as it was.
const mouseOnly = { postcssPlugin: 'mouse-only', Rule(rule) {
  if (rule.selector.includes(':hover')) rule.selectors = rule.selectors.map((s) => s.includes(':hover') && !s.startsWith(':where(.mouse)') ? `:where(.mouse) ${s}` : s)
} }

export default defineConfig({
  plugins: [svelte()],
  css: { postcss: { plugins: [mouseOnly] } },
  clearScreen: false,
  server: { port: 1420, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
  build: { target: ['chrome120','safari17'] },
})
