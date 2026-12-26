const {Travel}=require('../dist/travel')
const test=require('node:test')
const assert=require('node:assert/strict')
test('walk eases in, crosses the screen, rests and turns at either edge',()=>{
  const t=new Travel()
  t.reset(0)
  const changes=[]
  let pose='Walk left'
  for(let now=20;now<3500;now+=20){
    const event=t.advance(now,pose,200,192)
    if(event){
      changes.push([event,t.right])
      if(event!=='Idle')pose=event
    }
    assert(t.right>=0&&t.right<=192)
  }
  assert.deepEqual(changes,[['Idle',192],['Walk right',192],['Idle',0],['Walk left',0]])
})
test('speed operates in logical pixels per second, with bounded resume delta',()=>{
  for(const speed of [30,100,240]){
    const t=new Travel()
    for(let n=10;n<=510;n+=10)t.advance(n,'Walk left',speed,1500)
    const start=t.right
    for(let n=520;n<=1510;n+=10)t.advance(n,'Walk left',speed,1500)
    assert(Math.abs(t.right-start-speed)<.01)
    const before=t.right
    t.advance(99000,'Walk left',speed,1500)
    assert(t.right-before<=speed*.081)
  }
})
