import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
const read = path => readFileSync(path,'utf8')
assert.equal(read('src/views/Search.svelte').match(/<Tracks .*? radio /g).length,2)
assert.match(read('src/parts/Tracks.svelte'), /radio \? playList\(\[t\], 0, context\)/)
const src = read('src/lib/player.svelte.js')
const song = id => ({id:'yt:'+id,title:id,artist:'Artist'})
const player = {queue:[song('a')],media:{videoId:'a'},repeat:'off'}
const checked = []
const ctx = {iphone:false,player,$state:{snapshot:t=>t},correct(){},idIn:()=>'',idOf:async ()=>'',leadOf:async a=>a,putRight:songs=>checked.push(songs.map(t=>t.title).join()), library:{autoplay:true},run:1,current:()=>player.queue[0],
  invoke:async cmd=>cmd==='radio' ? ['a','b','b','c'].map(song) : [song('a')]}
vm.runInNewContext(src.slice(src.indexOf('async function extend('),src.indexOf('export function toggle()')),ctx)
await ctx.extend(1)
assert.deepEqual(player.queue.map(t=>t.title),['a','b','c'])
player.queue.length=1
await ctx.extend(0)
assert.equal(player.queue.length,1)
ctx.library.autoplay=false
await ctx.extend(1)
assert.equal(player.queue.length,1)
ctx.library.autoplay=true
ctx.invoke=async cmd=>cmd==='artist_radio' ? [song('related')] : []
await ctx.extend(1)
assert.equal(player.queue[1].title,'related')
console.log('Search radio, duplicates, stale responses and autoplay passed')
