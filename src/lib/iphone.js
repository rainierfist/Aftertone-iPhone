const bridge = globalThis.webkit?.messageHandlers?.aftertone
export const iphone = !!bridge
export async function native(cmd, args = {}) {
  try {
    return await bridge.postMessage(JSON.stringify({cmd,args}))
  } catch (e) { throw e.message || String(e) }
}
function songs(rows = []) {
  const seen = new Set()
  return rows.map(t => ({
    id: 'yt:' + (t.video_id || t.id), title: t.title,
    artist: t.artists?.map(a => a.name).join(', ') || t.author || '',
    duration: t.duration_sec || 0, art: t.thumbnail_url || '',
    album: '', albumId: t.album_id, explicit: t.is_explicit
  })).filter(t => {
    const key = (t.title + '|' + t.artist).toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
const album = a => ({kind:'album',id:a.browse_id,title:a.title,art:a.thumbnail_url,
  subtitle:a.artists?.map(x=>x.name).join(', ') || String(a.year || '')})

export async function mobile(cmd, args) {
  const catalogue = (method=cmd) => native('aftertone',{...args,cmd:method,
    ...(args.track ? {track:{...args.track,albumId:null,artistId:null}} : {})})
  if (cmd === 'search_source' && args.source === 'deezer') return catalogue('deezer')
  if (cmd === 'search_source' && args.source === 'videos') {
    const found = await catalogue('videos').catch(() => [])
    if (found.length) return found
  }
  if (cmd === 'search_source' && ['youtube', 'videos'].includes(args.source)) {
    return songs(await native('searchYouTube', {query:args.query}))
  }
  if (['artist','mix','about','story','spotify_page','spotify_who','spotify_lists','spotify_cards','clips','suggest','portrait','cover_by','more_photos','open_link','spotify_art','lookup','settle','release','full_covers'].includes(cmd)) return catalogue()
  if (['official','official_cards','official_releases','official_videos','official_songs','official_ready'].includes(cmd)) return native(cmd,args)
  if (['album','playlist'].includes(cmd) && /^\d+$/.test(args.id)) return native('aftertone',{cmd,id:Number(args.id)})
  if (cmd === 'playlists') { // Spotify first
    const lists = await native(cmd,args).catch(()=>[])
    if (lists.length) return lists
  }
  if (['search','home','playlists','lyrics'].includes(cmd)) {
    const data = await catalogue().catch(()=>null)
    if (cmd==='home' && (data?.indonesia?.length || data?.world?.length)) return data
    if (cmd==='search' && (data?.tracks?.length || data?.artists?.length || data?.albums?.length)) return data
    if (Array.isArray(data) && data.length) return data
  }
  switch (cmd) {
    case 'search':
    case 'search_source': {
      const result = await native('searchYtMusic', {query:args.query})
      const tracks = songs(result.tracks)
      if (!tracks.length) {
        const videos = songs(await native('searchYouTube', {query:args.query}))
        if (cmd === 'search_source') return videos
        tracks.push(...videos)
      }
      return cmd === 'search' ? {tracks,albums:(result.albums || []).map(album)} : tracks
    }
    case 'playlists': {
      const result = await native('searchYtMusic', {query:args.query})
      return (result.playlists || []).filter(p=>p.playlist_id).map(p=>({
        kind:'playlist',id:p.playlist_id,title:p.title,art:p.thumbnail_url,subtitle:p.author || 'Playlist'
      }))
    }
    case 'playlist': {
      const p = await native('getYtmPlaylist',{id:args.id})
      if (!p?.tracks?.length) throw 'Playlist unavailable'
      return {kind:'playlist',id:args.id,title:p.title,art:p.thumbnail_url,subtitle:p.author,tracks:songs(p.tracks)}
    }
    case 'album': {
      const a = await native('getYtmAlbum', {id:args.id})
      if (!a) throw 'Album unavailable'
      return {...album(a),tracks:songs(a.tracks).map(t=>({...t,album:a.title,art:t.art || a.thumbnail_url}))}
    }
    case 'home':
    case 'radio': {
      const {shelves} = await native('getYtmHome', {seeds:args.videoId ? [args.videoId] : []})
      const picked = songs(shelves[0]?.tracks)
      if (cmd === 'radio') return picked
      const world = songs(shelves.find(s=>s.id==='top_songs')?.tracks)
      if (!world.length && !picked.length) throw 'Charts unavailable. Open Library for downloads.'
      return {world:world.length ? world : picked,picked:world.length ? picked : [],
        releases:shelves.flatMap(s=>s.albums || []).map(album),indonesia:[],like:[],artists:[],albums:[],playlists:[]}
    }
    case 'lyrics': {
      const lrc = await native('lyrics', {title:args.track.title,artist:args.track.artist})
      const lines = lrc.split('\n').flatMap(line=>{
        const m = line.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)/)
        return m ? [{t:Number(m[1])*60+Number(m[2]),text:m[3]}] : []
      })
      return lines.length ? [{lines,source:'LRCLIB',synced:true}] : []
    }
    case 'words_ready': return false
    case 'words_saved': return null

    case 'library': case 'save': case 'local_tracks': case 'picture': case 'photo': return native(cmd,args)
    default: throw 'This feature is only available on the desktop.'
  }
}
