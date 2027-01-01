import {createServer} from 'node:http'
import {readFileSync,readdirSync} from 'node:fs'
const dir=new URL('.',import.meta.url)
const files={'/song.webm':['audio/webm',readFileSync(new URL('song.webm',dir))],'/plain.m4a':['audio/mp4',readFileSync(new URL('plain.m4a',dir))]}
// A film in three sizes, as YouTube hands them to an iPhone.
for(const f of readdirSync(new URL('film/',dir)))files['/film/'+f]=[f.endsWith('.ts')?'video/mp2t':'application/vnd.apple.mpegurl',readFileSync(new URL('film/'+f,dir))]
let gone=0
createServer((q,r)=>{
  const path=q.url.split('?')[0]
  if(path==='/gap'){gone=Date.now()+3000;return r.end()}
  if(Date.now()<gone)return q.socket.destroy()
  if(!files[path])return r.writeHead(404).end()
  const [type,d]=files[path],m=/bytes=(\d+)-(\d*)/.exec(q.headers.range||''),h={'Content-Type':type,'Accept-Ranges':'bytes'}
  if(!m){r.writeHead(200,{...h,'Content-Length':d.length});return r.end(d)}
  const a=+m[1],b=Math.min(m[2]?+m[2]:d.length-1,d.length-1)
  // As slow as YouTube is from here: a tenth of a second.
  setTimeout(()=>{r.writeHead(206,{...h,'Content-Range':`bytes ${a}-${b}/${d.length}`,'Content-Length':b-a+1});r.end(d.subarray(a,b+1))},100)
}).listen(8125,'127.0.0.1')
