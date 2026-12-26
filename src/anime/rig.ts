import {Pose,walking} from '../model'
import {Hero,palettes,portrait} from './portrait'
import {limbs} from './limbs'
import {gait,legIK,Motion} from '../gait'

const costumes:Record<Hero,string>={
  ren:require('../packs/ren/costume.svg'),kaede:require('../packs/kaede/costume.svg'),
  kuro:require('../packs/kuro/costume.svg'),lyra:require('../packs/lyra/costume.svg')
}
const sword=`<path fill="#13203b" d="M-52 -9L-49 -15L-3 -4Q77 27 166 18L167 25Q70 36 -7 5Z"/>
  <path fill="none" stroke="#5b91be" stroke-width="2" d="M4 1Q82 29 164 21"/>
  <path stroke="#ffda89" stroke-width="3" d="M-50 -12L-45 -10M-39 -10L-34 -8M-28 -7L-22 -6M-17 -4L-11 -3M8 2L12 3M156 22L164 22"/>
  <path fill="#efb459" d="M-6 -14L2 -10L-5 16L-12 13Z"/>`
const star=`<circle r="17" stroke="#fce58d" fill="none" stroke-width=".8"/>
  <path fill="#fee692" stroke="#8a50b3" d="M0 -22L4 -6L14 -12L7 -3L24 0L6 4L13 14L3 7L0 24L-4 6L-14 13L-7 4L-23 0L-6 -4L-12 -12L-4 -6Z"/>
  <path fill="white" stroke="none" d="M0 -14L4 0L0 14L-4 0Z"/>`

type Layer=(ctx:CanvasRenderingContext2D)=>void
type Rig=Record<string,Layer>
const cache=new Map<Hero,Promise<Rig>>()
export function animeRig(id:Hero){
  if(!cache.has(id))cache.set(id,build(id))
  return cache.get(id)!
}
async function build(id:Hero){
  const [skin,shade]=palettes[id]
  const parts:Record<string,string>={...portrait(id),...limbs(id),sword,star,
    neck:`<path fill="${skin}" d="M-11 -17L-12 3L-22 12L0 36L22 11L11 3L10 -15Z"/>
    <path fill="${shade}" stroke="none" d="M-11 -12L10 -13L10 6L-9 18L-2 3Z"/>`}
  const doc=new DOMParser().parseFromString(costumes[id],'image/svg+xml')
  for(const el of doc.documentElement.children)parts[el.id]=el.innerHTML
  const rig:Rig={}
  // Rasterize local coordinates once. Keep the face at portrait resolution.
  const bounds:Record<string,number[]>={
    trail:[-200,-95,360,310],chest:[-62,-12,125,210],back:[-60,-90,120,180],
    sword:[-55,-20,230,60],thigh:[-40,-20,80,151],shin:[-43,-15,70,139],
    calf:[-43,-15,70,139],boot:[-43,-15,70,139],
    star:[-26,-26,52,52],upper:[-25,-25,50,100],fore:[-20,-10,40,76],
    palm:[-23,-5,46,44],fist:[-16,-5,32,32],relaxed:[-16,-5,32,39],neck:[-30,-22,60,62]
  }
  await Promise.all(Object.entries(parts).map(async([key,markup])=>{
    const [x,y,w,h]=bounds[key]||[-52,-92,104,128]
    const scale=bounds[key]?2:5
    const source=`<svg xmlns="http://www.w3.org/2000/svg" width="${w*scale}" height="${h*scale}"
      viewBox="${x} ${y} ${w} ${h}" stroke="#19152b" stroke-width="${bounds[key]?1.04:.66}"
      stroke-linejoin="round" stroke-linecap="round">${markup}</svg>`
    const img=new Image()
    img.src=URL.createObjectURL(new Blob([source],{type:'image/svg+xml'}))
    try{await img.decode();rig[key]=c=>c.drawImage(img,x,y,w,h)}
    finally{URL.revokeObjectURL(img.src)}
  }))
  return rig
}

export function drawAnime(canvas:HTMLCanvasElement,id:Hero,rig:Rig,pose:Pose,t:number,portrait:boolean,motion?:Motion){
  const c=canvas.getContext('2d',{willReadFrequently:true})!
  const scale=canvas.width/500
  c.setTransform(scale,0,0,scale,0,0)
  c.clearRect(0,0,500,500)
  c.imageSmoothingQuality='high'
  const sleep=pose==='Sleep',sit=sleep||pose==='Sit',walk=walking(pose)
  const g=walk?gait(id,motion??{distance:t*.85,pace:1,turn:0}):undefined
  const yaw=g?1-g.pivot:0
  const beat=g?g.weight:Math.sin(t*(sleep?1.55:2.7))
  const lift=g?g.drop:beat*1.9
  const y=sit&&!portrait?139:0
  const male=id==='ren'||id==='kuro'
  const joint=(x:number,y:number,a:number,draw:()=>void)=>{
    c.save();c.translate(x,y);c.rotate(a);draw();c.restore()
  }
  function side(s:number,draw:()=>void){
    c.save();c.scale(s,1);draw();c.restore()
  }
  function leg(s:number){
    if(g){
      const f=g.foot(s)
      const hip=g.shift-s*(7+g.pivot*12)
      const x=f.x*500-hip-s*g.pivot*22,y=200-lift-f.y*500
      const knee=legIK(x,y)
      const link=(dx:number,dy:number,length:number,key:string)=>{
        joint(0,0,-Math.atan2(dx,dy),()=>{
          c.scale(-.94,Math.hypot(dx,dy)/length)
          rig[key](c)
        })
      }
      joint(hip,236+lift,0,()=>{
        joint(knee.x,knee.y,0,()=>link(x-knee.x,y-knee.y,90,'calf'))
        joint(x,y,f.pitch,()=>{c.scale(s===1&&yaw<.5?1:-1,1);c.translate(0,-90);rig.boot(c)})
        link(knee.x,knee.y,110,'thigh')
      })
      return
    }
    const angle=sit?1.23:male?.18+s*.065:.105+s*.05
    const bend=sit?-2.66:-.055
    side(s,()=>joint(-18,137-lift*.35,angle,()=>{
      joint(0,110,bend,()=>{
        if(sit)c.scale(-1,1)
        rig.shin(c)
      })
      rig.thigh(c)
    }))
  }
  function arm(s:number){
    let a=g?g.arm:.27+beat*.024,b=g?g.elbow*s:-.34+.08*s,wrist=0
    if(g&&id==='kaede'&&s===-1){a=.12;b=1.04}
    if(g&&id==='kuro')a=.83*s+g.arm
    if(g&&id==='lyra')wrist=.3*g.weight
    if(g){
      a=.27+(a-.27)*yaw
      b=-.34+(b+.34)*yaw
      wrist*=yaw
    }
    let open=false
    if(sit){a=.45;b=-1.72;open=true}
    if(s===-1){
      if(pose==='Wave'){a=1.38;b=1.65+.32*Math.sin(6.8*t);wrist=.3*Math.sin(6.8*t-.6);open=true}
      if(pose==='Listen'){a=1.25;b=2.66+beat*.04;wrist=-.58;open=true}
      if(pose==='Think'){a=.04;b=3.64+beat*.02}
      if(pose==='Speak'){a=.65+beat*.08;b=1.22+Math.sin(4.9*t)*.2;wrist=-.35;open=true}
    }else if(pose==='Think'){a=.14;b=-1.95}
    side(s,()=>joint((male?-40:-35)*(1-.67*yaw),24+s*5*yaw,a,()=>{
      if(g)c.scale(1+.16*yaw,1)
      const reach=pose==='Think'&&s===-1?.72:1
      c.save();c.scale(1,reach);rig.upper(c);c.restore()
      joint(0,61*reach,b,()=>{
        rig.fore(c)
        joint(0,57,wrist,()=>rig[open?'palm':male?'fist':'relaxed'](c))
      })
    }))
  }
  if(portrait){c.translate(250,-15);c.scale(3.55,3.55)}
  else c.translate(250,0)
  const left=(pose==='Walk left')!==!!g?.reverse
  if(left)c.scale(-1,1)
  if(g){
    leg(-1);leg(1)
    c.translate(g.shift,236+lift)
    c.rotate(g.lean*(1-g.pivot))
    c.scale(1-.18*yaw,1)
    c.translate(0,-236-lift)
  }
  joint(0,99+y+lift,0,()=>{
    joint(0,id==='kaede'?-50:12,g?g.trail:.055*Math.sin(t*3.4),()=>{
      c.translate(0,id==='kaede'?50:-12)
      if(g&&id!=='lyra')c.scale(yaw,1)
      rig.trail(c)
    })
    if(!g){leg(1);leg(-1)}
    if(id==='kaede')joint(g?29*yaw:29,97,(sit?.14:.63)+beat*.025,()=>side(g?-yaw:1,()=>rig.sword(c)))
    if(walk){c.save();c.filter=`brightness(${1-.24*yaw})`;arm(-1);c.restore()}
    joint(0,0,sleep?.06:beat*.009,()=>{
      const tilt=g?-.7*g.lean*(1-g.pivot)+beat*.02:sleep?.35:pose==='Listen'?.19:pose==='Think'?-.12:beat*.026
      joint(-5*yaw,0,tilt,()=>{c.scale(.93+.15*yaw,.93);rig.back(c)})
      rig.neck(c)
      c.save()
      if(g){
        const [, , , ,dark,trim]=palettes[id]
        c.fillStyle=dark;c.beginPath();c.roundRect(-36,9,60,121,24);c.fill()
        c.fillStyle=trim;c.fillRect(-30,89,36,7)
        c.transform(1-.33*yaw,-.07*yaw,-.035*yaw,1,15*yaw,0)
      }
      side(left?-1:1,()=>rig.chest(c))
      c.restore()
      arm(1);if(!walk)arm(-1)
      joint(10*yaw,sleep?9:pose==='Speak'?Math.sin(6*t)*1.7:0,tilt,()=>{
        c.scale(.93+.14*yaw,.93)
        const profile=g&&yaw>.5
        if(g&&!profile)c.translate(10*yaw,0)
        rig[profile?'profile':'face'](c)
        const blink=t%4.7
        const closed=sleep||blink>4.55||(pose==='Wave'&&Math.cos(t*3)>.8)
        joint(0,-33,0,()=>{
          if(profile){
            c.beginPath();c.rect(0,-18,27,32);c.clip()
            c.translate(26,0);c.scale(-.95,1)
          }
          c.scale(1,closed?1:blink>4.47?Math.max(.15,(4.55-blink)/.08):1)
          c.translate(0,33)
          rig[closed?'shut':'eyes'](c)
        })
        const talking=pose==='Speak'&&Math.sin(15*t)>.1
        if(!profile)rig[talking?'talk':sleep||pose==='Think'?'focus':'lips'](c)
        if(g)c.transform(1+.05*yaw,0,-.09*yaw,1,-9*yaw,-2*yaw)
        side(left?-1:1,()=>rig.hair(c))
      })
      if(id==='lyra')joint(g?-114*yaw:-114,48+beat*8,t*.66,()=>{if(g)c.globalAlpha=yaw;rig.star(c)})
    })
  })
}
