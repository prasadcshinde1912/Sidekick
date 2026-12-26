import {Pose,walking} from './model'

// Coordinates relative to the right work-area edge, in logical pixels. Only
// advance on rendered frames, so stalled or reduced-motion renderers can't roam.
export class Travel {
  right=32
  private last=0
  private rest=0
  private velocity=0
  private distance=0
  sample(size:number,speed:number){
    return {distance:this.distance/size,turn:this.rest?1-this.rest/.48:0,pace:this.velocity/speed}
  }
  reset(right=this.right){
    this.right=right
    this.last=this.rest=this.velocity=this.distance=0
  }
  advance(now:number,pose:Pose,speed:number,span:number){
    if(!walking(pose)||span<=0)return
    const dt=this.last?Math.min(.08,(now-this.last)/1000):0
    this.last=now
    this.right=Math.min(span,Math.max(0,this.right))
    if(this.rest>0){
      this.rest=Math.max(0,this.rest-dt)
      if(this.rest===0){this.distance=0;return pose==='Walk left'?'Walk right':'Walk left'}
      return
    }
    const left=pose==='Walk left'
    const remaining=left?span-this.right:this.right
    const acceleration=speed*5
    this.velocity=Math.min(speed,this.velocity+dt*acceleration,Math.sqrt(2*acceleration*remaining))
    const step=this.velocity*dt
    const before=Math.round(this.right)
    if(remaining<=step+.3){
      this.right=left?span:0
      this.distance+=Math.abs(Math.round(this.right)-before)
      this.velocity=0
      this.rest=.48
      return 'Idle'
    }
    this.right+=left?step:-step
    this.distance+=Math.abs(Math.round(this.right)-before)
  }
}
