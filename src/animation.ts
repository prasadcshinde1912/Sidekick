import {packs,Pose,walking} from './model'
import {gait,Motion} from './gait'

const rigs:Record<string,string> = {
  pip:require('./packs/pip/rig.svg'), sol:require('./packs/sol/rig.svg')
}
const cache = new Map<string,Promise<Record<string,HTMLImageElement>>>()
export function loadRig(id:string) {
  if(!cache.has(id)) cache.set(id,decode(rigs[id]))
  return cache.get(id)!
}
async function decode(svg:string) {
  const doc = new DOMParser().parseFromString(svg,'image/svg+xml')
  const parts:Record<string,HTMLImageElement> = {}
  await Promise.all(Array.from(doc.querySelectorAll('g')).map(async group=>{
    const image = new Image()
    image.src = URL.createObjectURL(new Blob([`<svg xmlns="http://www.w3.org/2000/svg"
      width="640" height="640" viewBox="0 0 160 160" stroke="#16182f" stroke-width="3"
      stroke-linejoin="round" stroke-linecap="round">${doc.querySelector('defs')!.outerHTML}${group.outerHTML}</svg>`],
      {type:'image/svg+xml'}))
    try {await image.decode(); parts[group.id]=image}
    finally {URL.revokeObjectURL(image.src)}
  }))
  return parts
}

export function paint(canvas:HTMLCanvasElement,rig:Record<string,HTMLImageElement>,
  id:string, pose:Pose,t:number,portrait:boolean,motion?:Motion) {
  const c=canvas.getContext('2d',{willReadFrequently:true})!
  const scale=canvas.width/160
  c.setTransform(scale,0,0,scale,0,0)
  c.clearRect(0,0,160,160)
  const g=walking(pose)?gait(id,motion??{distance:t*.85,pace:1,turn:0}):undefined
  const yaw=g?1-g.pivot:0
  const left=(pose==='Walk left')!==!!g?.reverse
  if(left){c.translate(160,0);c.scale(-1,1)}
  c.imageSmoothingQuality='high'
  if(portrait){c.translate(-36,-3);c.scale(1.45,1.45)}
  const wave=Math.sin(t*5)
  const sit=pose==='Sit'||pose==='Sleep'
  const sleep=pose==='Sleep'
  const breath=Math.sin(t*(sleep?1.8:3))
  function joint(x:number,y:number,angle:number,fn:()=>void) {
    c.save();c.translate(x,y);c.rotate(angle);c.translate(-x,-y);fn();c.restore()
  }
  function part(name:string){c.drawImage(rig[name],0,0,160,160)}
  function pair(fn:(side:number)=>void){
    fn(1)
    c.save();c.translate(160,0);c.scale(-1,1);fn(-1);c.restore()
  }
  c.save()
  const bob=g?g.drop:sit?17:breath*2
  c.translate(g?.shift??0,bob)
  if(g){c.translate(80,0);c.scale(-yaw,1);c.translate(-80,0)}
  joint(99,107,g?g.trail:breath*.09,()=>part('tail'))
  c.restore()
  if(g){
    for(const side of [-1,1]){
      const f=g.foot(side)
      c.save()
      c.translate(80+160*f.x-side*g.pivot*15,145-160*f.y)
      c.rotate(f.pitch)
      c.scale(side===1&&yaw<.5?1:-1,1);c.translate(-64,-145);part('foot');c.restore()
    }
  }else if(!sit)pair(()=>part('foot'))
  c.translate(g?.shift??0,bob)
  function shoulder(s:number){
    c.save()
    c.translate(16*yaw,0)
    joint(51,103,.13+(g!.arm-.18*s-.13)*yaw,()=>part('arm'))
    c.restore()
  }
  if(g){c.save();c.translate(160,0);c.scale(-1,1);shoulder(-1);c.restore()}
  c.save()
  if(g){
    c.fillStyle='#2d4059';c.beginPath();c.roundRect(55,91,43,38,14);c.fill()
    c.translate(80+11*yaw,0);c.scale(1-.36*yaw,1);c.translate(-80,0)
  }
  part('body')
  c.restore()
  if(sit) pair(()=>joint(65,121,1.04,()=>part('foot')))
  const tilt=g?g.lean:sleep?.22:pose==='Think'?-.16:pose==='Listen'?.14:breath*.026
  joint(80,92,tilt,()=>{
    c.translate(0,sleep?7+breath:pose==='Speak'?wave*2:0)
    c.translate(80+6*yaw,0);c.scale(1-.09*yaw,1);c.translate(-80,0)
    // Keep the shell and antenna continuous as the visor sweeps across them.
    if(left){c.save();c.translate(160,0);c.scale(-1,1);part('head');c.restore()}
    else part('head')
    if(g){
      c.fillStyle='#26364e';c.beginPath();c.arc(45,65,13*yaw,0,Math.PI*2);c.fill()
      c.fillStyle=id==='pip'?'#4effe1':'#ffba39';c.beginPath();c.arc(45,65,7*yaw,0,Math.PI*2);c.fill()
      c.translate(80+25*yaw,0);c.scale(1-.35*yaw,1);c.translate(-80,0)
    }
    part('visor')
    c.save()
    c.translate(0,69)
    c.scale(1,sleep||t%4.2>4.04?.12:1)
    c.translate(0,-69)
    part('eyes')
    c.restore()
    if(pose==='Speak'){
      c.fillStyle=packs.find(p=>p.id===id)!.accent
      c.beginPath();c.ellipse(80,id==='pip'?80:87,6,4+3*Math.sin(t*14),0,0,Math.PI*2);c.fill()
    }
  })
  if(g)shoulder(1)
  else pair(s=>{
    const angle=s===-1 && pose==='Wave'?2.18+.39*wave:
      s===-1 && pose==='Listen'?2.45+.06*wave:
      s===1 && pose==='Think'?-2.12+.08*breath:
      pose==='Speak'?.52+s*wave*.38:sit?-.4:.13+breath*.07
    joint(51,103,angle,()=>part('arm'))
  })
  c.fillStyle=packs.find(p=>p.id===id)!.accent
  if(sleep){
    c.font='bold 18px sans-serif';c.fillText('z',119,43+breath*4);c.fillText('Z',132,29+breath*4)
  }
  if(pose==='Think'||pose==='Listen'){
    for(let i=0;i<3;i++){
      const h=pose==='Think'?6:14+8*Math.sin(t*7+i)
      c.beginPath();c.roundRect(132+i*9,38-h/2,6,h,3);c.fill()
    }
  }
}
