// Two libraries changed apart from each other become one, and nothing is lost or comes back.
import assert from 'node:assert/strict'
import {merge,same} from '../src/lib/merge.js'
const s=(id,more={})=>({id,title:'T'+id,artist:'A',art:'a',...more}), ids=(l)=>l.map(x=>x.id).join('')
const list=(id,tracks,more={})=>({id,title:'P'+id,tracks:[...tracks].map(c=>s(c)),...more})
const go=(base,mine,theirs)=>{ // both ways round must hold the same things
  const a=merge(base,mine,theirs),b=merge(base,theirs,mine)
  const sorted=v=>Array.isArray(v)?[...v].map(x=>x.tracks?{...x,tracks:sorted(x.tracks)}:x).sort((x,y)=>x.id<y.id?-1:1):v
  assert(same(sorted(a),sorted(b)),JSON.stringify([a,b])); return a
}
const l=(t)=>[...t].map(c=>s(c))
assert(same({a:1,b:[{c:2,d:3}]},{b:[{d:3,c:2}],a:1}) && !same({a:1},{a:1,b:0}) && same({a:1,b:null},{a:1}))
assert.equal(ids(go(l('abc'),l('xabc'),l('yabc'))),'xyabc') // liked on both
assert.equal(ids(go(l('abc'),l('ac'),l('yabc'))),'yac') // unliked here, liked there
assert.equal(ids(go(l('abc'),l('ab'),l('bc'))),'b') // unliked on both
assert.equal(ids(go(l('abc'),[],l('abc'))),'') // all unliked here
assert.equal(ids(go(l('abcd'),l('cabd'),l('xabcd'))),'cxabd') // played again here
assert.equal(ids(go([],l('ab'),l('bc'))),'abc') // met for the first time
assert.equal(ids(merge([],[s('a')],[{...s('a'),id:'z'},s('b')])),'ab') // the same song under two ids
assert.equal(ids(merge(l('ab'),l('ab').map(t=>({...t,art:'new'})),l('b'))),'b') // a better cover does not bring a song back
assert.equal(merge(l('a'),l('a').map(t=>({...t,art:'new'})),l('a').map(t=>({...t,album:'L'})))[0].art,'new')
assert.equal(merge(l('a'),l('a').map(t=>({...t,art:'new'})),l('a').map(t=>({...t,album:'L'})))[0].album,'L')
// Playlists
const P=[list('1','abc'),list('2','de')]
let r=go(P,[list('1','abcx'),P[1]],[list('1','bcy'),P[1]]); assert.equal(ids(r[0].tracks),'bcxy')
r=go(P,[P[1]],P); assert.equal(ids(r),'2') // deleted
r=go(P,[P[1]],[list('1','abcz'),P[1]]); assert.equal(r.length,2) // deleted here, but filled there
r=go(P,[list('3',''),...P],[list('4',''),...P]); assert.equal(ids(r),'3412')
r=merge(P,[{...P[0],title:'New name'},P[1]],[{...P[0],cover:'c'},P[1]]); assert.deepEqual([r[0].title,r[0].cover],['New name','c'])
// Notes by name, and searches
assert.deepEqual(merge({a:1,b:2},{a:1,b:2,c:3},{a:5}),{a:5,c:3})
assert.deepEqual(merge({a:1,b:2},{b:2},{a:1,b:3}),{b:3})
const card=(url)=>({kind:'artist',id:null,url,title:url})
assert.equal(merge([card('x')],[card('y'),card('x')],[{kind:'song',track:s('q')},card('x')]).length,3)
assert.equal(merge(null,null,[card('x')]).length,1)
// By chance: whatever happened, what one side added is there, what one side removed is gone, and a second meeting changes nothing.
let seed=7; const rnd=(n)=>(seed=(seed*16807)%2147483647)%n
for(let i=0;i<3000;i++){
  const base=l('abcdefgh'.slice(0,rnd(9))), turn=(side)=>{ let now=[...base]; const gone=[],come=[]
    for(let k=rnd(5);k--;){ if(rnd(2)&&now.length){const x=now.splice(rnd(now.length),1)[0];(come.includes(x.id)?come.splice(come.indexOf(x.id),1):gone.push(x.id))} else {const id=side+k+i;now.unshift(s(id));come.push(id)} }
    return {now,gone,come} }
  const A=turn('m'),B=turn('t'),out=merge(base,A.now,B.now),has=out.map(t=>t.id)
  assert.equal(new Set(has).size,has.length)
  for(const id of [...A.come,...B.come])assert(has.includes(id)); for(const id of [...A.gone,...B.gone])assert(!has.includes(id))
  assert.equal(has.length,base.filter(t=>!A.gone.includes(t.id)&&!B.gone.includes(t.id)).length+A.come.length+B.come.length)
  assert(same(merge(out,out,out),out))
}
console.log('sync passed')
