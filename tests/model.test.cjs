const test=require('node:test')
const assert=require('node:assert/strict')
const {preferences,defaults,packs,poses}=require('../dist/model')
const fs=require('node:fs')
test('preferences reject invalid input and unknown keys',()=>{
  assert.deepEqual(preferences({pack:'../x',name:null,size:NaN,speed:Infinity,reduced:1,key:'ignored'}),defaults)
  assert.deepEqual(preferences(null),defaults)
})
test('preferences survive a JSON round trip and clamp limits',()=>{
  const p=preferences({pack:'sol',name:'Nova',size:999,speed:0,reduced:true})
  assert.equal(p.size,140)
  assert.equal(p.speed,.5)
  assert.deepEqual(preferences(JSON.parse(JSON.stringify(p))),p)
})
test('every original pack supplies the shared animation joints',()=>{
  assert.equal(new Set(poses).size,9)
  assert.equal(new Set(packs.map(p=>p.id)).size,6)
  for(const p of packs){
    const svg=fs.readFileSync(`src/packs/${p.id}/${p.art}`,'utf8')
    const joints=p.rig===1?['head','eyes','foot','tail','arm','body']:['chest','back','trail','hair']
    for(const joint of joints)assert(svg.includes(`id="${joint}"`))
  }
})
