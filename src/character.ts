import {loadRig,paint} from './animation'
import {Hero} from './anime/portrait'
import {animeRig,drawAnime} from './anime/rig'
import {Pack,Pose,poses} from './model'

type Draw=(canvas:HTMLCanvasElement,pose:Pose,time:number,portrait:boolean,motion?:import('./gait').Motion)=>void
const sprites=new Map<string,Promise<HTMLImageElement>>()
async function sprite(id:string){
  const bytes=await window.sidekick.sprite(id)
  const image=new Image()
  image.src=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:'image/png'}))
  try{await image.decode();return image}
  finally{URL.revokeObjectURL(image.src)}
}
export function retainSprites(packs:Pack[]){
  for(const id of sprites.keys())if(!packs.some(p=>p.id===id))sprites.delete(id)
}
export async function animator(pack:Pack):Promise<Draw>{
  if(pack.rig===1){
    const rig=await loadRig(pack.id)
    return (canvas,pose,t,portrait,m)=>paint(canvas,rig,pack.id,pose,t,portrait,m)
  }
  if(pack.rig===2){
    const id=pack.id as Hero,rig=await animeRig(id)
    return (canvas,pose,t,portrait,m)=>drawAnime(canvas,id,rig,pose,t,portrait,m)
  }
  if(!sprites.has(pack.id))sprites.set(pack.id,sprite(pack.id))
  const sheet=await sprites.get(pack.id)!
  const n=sheet.width/pack.frames!
  return (canvas,pose,time)=>{
    const c=canvas.getContext('2d',{willReadFrequently:true})!
    c.resetTransform()
    c.clearRect(0,0,canvas.width,canvas.height)
    const frame=Math.floor(time*pack.fps!)%pack.frames!
    let row=poses.indexOf(pose==='Dance'?'Wave':pose)
    if(pack.version===1){
      if(row>=2)row--
      if(pose==='Walk left'){c.translate(canvas.width,0);c.scale(-1,1)}
    }
    c.drawImage(sheet,frame*n,row*n,n,n,0,0,canvas.width,canvas.height)
  }
}
