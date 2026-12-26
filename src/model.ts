import pip from './packs/pip/manifest.json'
import sol from './packs/sol/manifest.json'
import ren from './packs/ren/manifest.json'
import kaede from './packs/kaede/manifest.json'
import lyra from './packs/lyra/manifest.json'
import kuro from './packs/kuro/manifest.json'
import type {Activity,Request,Result,Notice,Panel} from './assistant'

export interface Pack {
  id:string;name:string;art:string;accent:string;license:string;rig:number
  role?:string;frames?:number;fps?:number;version?:number
}
export const packs:Pack[] = [pip,sol,ren,kaede,lyra,kuro]
export const poses = ['Idle','Walk left','Walk right','Sit','Sleep','Wave','Listen','Think','Speak'] as const
export type Pose = typeof poses[number]|'Dance'
export const walking=(pose:Pose)=>pose==='Walk left'||pose==='Walk right'
export const defaults = {pack:'pip', name:'', size:110, speed:1, travel:100, display:'', reduced:false, passthrough:false}
export type Preferences = typeof defaults
export interface State extends Preferences {
  wheelOpen?:boolean
  expanded?:boolean
  activity?:Activity
  status?:string
  custom:Pack[]
  displays: {id:string, label:string}[]
  mode:'Desktop'|'Wayland overlay'|'Window dock'
  pose:Pose
  paused:boolean
  hidden:boolean
  resting:boolean
}
export function preferences(input:Partial<Preferences> | null,custom:Pack[]=[]):Preferences {
  const p = input ?? {}
  return {
    pack:[...packs,...custom].find(c=>c.id===p.pack)?.id ?? (p.pack==='yuna'?'lyra':defaults.pack),
    name:typeof p.name==='string' ? p.name.replace(/[\x00-\x1f]/g,'').slice(0,32) : '',
    size:typeof p.size==='number' && Number.isFinite(p.size) ? Math.round(Math.max(80,Math.min(140,p.size))) : 110,
    speed:typeof p.speed==='number' && Number.isFinite(p.speed) ? Math.max(.5,Math.min(2,p.speed)) : 1,
    travel:typeof p.travel==='number'&&Number.isFinite(p.travel)?Math.round(Math.max(30,Math.min(240,p.travel))):100,
    passthrough:p.passthrough===true,
    display:typeof p.display==='string' ? p.display.slice(0,64) : '',
    reduced:p.reduced===true
  }
}
export type Action = 'pause'|'hide'|'settings'|'quit'|'menu'|'drag'|'release'|'chat'|'ai'|'wheel'|'dismiss'
export interface Bridge {
  resizeChat(edge:string):void
  stride():Promise<import('./gait').Motion>
  assistant(req:Request):Promise<Result>
  notices(fn:(event:Notice)=>void):void
  settingsPage(fn:(panel:Panel)=>void):void
  dismissed(fn:()=>void):void
  importPack():Promise<string>
  removePack(id:string):Promise<void>
  sprite(id:string):Promise<Uint8Array>
  subscribe(fn:(state:State)=>void):void
  update(p:Partial<Preferences>&{pose?:Pose}):void
  action(name:Action):void
  frame(data:Uint8ClampedArray):void
}
