import assert from 'node:assert/strict'
const song = {video_id:'abcdef12345',title:'Song',artists:[{name:'Artist'}],duration_sec:180,thumbnail_url:'cover'}
globalThis.webkit = {messageHandlers:{aftertone:{postMessage:async raw=>{
  const {cmd,args} = JSON.parse(raw)
  if (cmd === 'searchYtMusic') return {tracks:[song,song],albums:[]}
  if (cmd === 'getYtmHome') {
    assert.deepEqual(args.seeds,[song.video_id])
    return {shelves:[{tracks:[song]}]}
  }
  if (cmd === 'lyrics') return '[01:05.20]Line'
  if (cmd === 'local_tracks') return []
  throw Error(cmd)
}}}}
const {mobile,iphone} = await import('../src/lib/iphone.js')
assert(iphone)
const {tracks} = await mobile('search',{query:'Song'})
assert.equal(tracks.length,1)
assert.equal(tracks[0].artist,'Artist')
assert.equal(tracks[0].id,'yt:abcdef12345')
assert.deepEqual(await mobile('radio',{videoId:song.video_id}),tracks)
assert.deepEqual(await mobile('local_tracks',{}),[])
assert.equal((await mobile('lyrics',{track:tracks[0]}))[0].lines[0].t,65.2)
console.log('iPhone adapter passed')
