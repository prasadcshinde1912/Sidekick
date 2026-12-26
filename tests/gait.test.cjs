const test=require('node:test')
const assert=require('node:assert/strict')
const {Travel}=require('../dist/travel')
const {gait}=require('../dist/gait')
const {packs}=require('../dist/model')
test('edge pivots pass through a centered forward pose and reverse just once',()=>{
  for(const {id} of packs){
    let previous=1,changes=0
    for(let i=0;i<=24;i++){
      const g=gait(id,{distance:2.43,turn:i/24,pace:0})
      const facing=(g.reverse?-1:1)*(1-g.pivot)
      assert(facing<=previous&&previous-facing<.14)
      if(i===12)assert(Math.abs(facing)<1e-8)
      if(previous>=0&&facing<0)changes++
      previous=facing
    }
    assert.equal(changes,1)
    assert.equal(previous,-1)
  }
})
for(const pack of packs)test(`${pack.name}: stance contact during acceleration, cruise and braking`,()=>{
  for(const size of [80,110,140])for(const speed of [30,100,240]){
    const travel=new Travel()
    let previous,contacts=0
    for(let ms=1;ms<40000;ms+=20){
      const rest=travel.advance(ms,'Walk left',speed,800)
      const sample=travel.sample(size,speed)
      const g=gait(pack.id,sample)
      const feet=[g.foot(-1),g.foot(1)]
      assert(feet.some(f=>f.planted))
      feet.forEach((f,i)=>{
        if(!f.planted)return
        assert.equal(f.y,0)
        const ground=Math.round(travel.right)+f.x*size
        if(previous?.[i].planted){
          assert(Math.abs(ground-previous[i].ground)<1e-8)
          contacts++
        }
        f.ground=ground
      })
      previous=feet
      if(rest)break
    }
    assert.equal(travel.right,800)
    assert(contacts>100)
  }
})
