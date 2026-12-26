import React,{useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {Bridge,packs,poses,Pose,State,walking} from './model'
import {animator,retainSprites} from './character'
import {Conversation} from './chat'
import {Connections} from './settings'
import {effects} from './effects'
import type {Panel} from './assistant'

declare global {interface Window {sidekick:Bridge}}
const api=window.sidekick
const overlay=location.hash==='#overlay'
const paths={
  zoom:'M10 3a7 7 0 1 0 0 14a7 7 0 1 0 0-14M15 15l6 6M7 10h6M10 7v6',
  shrink:'M10 3a7 7 0 1 0 0 14a7 7 0 1 0 0-14M15 15l6 6M7 10h6',
  pause:'M8 5v14M16 5v14',play:'M6 4l13 8-13 8Z',
  hide:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  show:'M3 3l18 18M10 5q7-1 12 7l-3 4M5 7l-3 5q5 9 14 6',
  quit:'M12 2v9M6 5a9 9 0 1 0 12 0',check:'M5 12l5 5 9-10',
  size:'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
  speed:'M3 18a10 10 0 1 1 18 0H3ZM12 14l5-6',
  display:'M3 4h18v13H3ZM12 17v4m-5 0h10',
  motion:'M3 8h5M1 12h6m-4 4h5m1-4a6 6 0 1 0 12 0 6 6 0 1 0-12 0',
  down:'M6 9l6 6 6-6',spark:'M10 3q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9ZM19 2v6m-3-3h6',
  edit:'M4 16L16 4l4 4L8 20l-5 1ZM13 7l4 4'
}
function Icon({name}:{name:keyof typeof paths}){
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={name==='pause'?3:1.8}><path d={paths[name]}/></svg>
}

function Character({state:s,portrait=false,zoom=false}:{state:State,portrait?:boolean,zoom?:boolean}){
  const ref=useRef<HTMLCanvasElement>(null)
  const clock=useRef(0)
  const work=useRef(0)
  const [system,setSystem]=useState(matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(()=>{
    const media=matchMedia('(prefers-reduced-motion: reduce)')
    const changed=()=>setSystem(media.matches)
    media.addEventListener('change',changed)
    return ()=>media.removeEventListener('change',changed)
  },[])
  const reduced=s.reduced||system
  const pack=[...packs,...s.custom].find(p=>p.id===s.pack)!
  const n=overlay?s.size:portrait?240:680
  useEffect(()=>{
    if(overlay&&(s.hidden||s.wheelOpen||s.mode==='Window dock'))return
    let done=false,timer:number
    const canvas=ref.current!
    animator(pack).then(paint=>{
      let last=performance.now()
      async function draw(){
        if(done)return
        const now=performance.now()
        const dt=Math.min(100,now-last)/1000
        if(!s.paused&&!reduced)clock.current+=dt*s.speed
        last=now
        const working=s.activity==='Work'
        if(reduced)work.current=Number(working)
        else if(!s.paused)work.current=Math.max(0,Math.min(1,work.current+dt*(working?2.2:-3.6)))
        const pose=s.activity==='Work'||work.current>.1?'Sit':s.activity||(s.status||s.resting&&pack.rig===3?'Idle':s.pose)
        const t=reduced?0:clock.current
        const moving=!portrait&&walking(s.pose)&&!s.activity
        const motion=moving&&overlay&&!reduced?await api.stride():undefined
        if(done)return
        paint(canvas,portrait?'Idle':pose==='Dance'?'Wave':pose,t,portrait||zoom,motion)
        if(!portrait&&!zoom)effects(canvas,s,t,work.current)
        if(overlay)api.frame(canvas.getContext('2d')!.getImageData(0,0,n,n).data)
        if(!portrait&&!s.paused&&!reduced)timer=window.setTimeout(draw,moving?1000/48:pack.rig===1?40:1000/30)
      }
      draw()
    })
    return ()=>{done=true;clearTimeout(timer)}
  },[s.pack,s.pose,s.activity,s.status,s.resting,s.speed,s.paused,reduced,n,s.hidden,s.wheelOpen,s.mode,s.display,s.passthrough,portrait,zoom])
  return <canvas ref={ref} width={n} height={n} aria-hidden="true"
    onContextMenu={overlay?e=>{e.preventDefault();api.action('wheel')}:undefined}
    onPointerDown={overlay?e=>{if(e.button===0){e.currentTarget.setPointerCapture(e.pointerId);api.action('drag')}}:undefined}
    onLostPointerCapture={overlay?()=>api.action('release'):undefined}/>
}
function Range({icon,label,value,min,max,step,unit,change}:{
  icon:'size'|'speed',label:string,value:number,min:number,max:number,step:number,unit:string,change:(v:number)=>void
}){
  return <label className="slider"><span><Icon name={icon}/>{label}</span>
    <input type="range" min={min} max={max} step={step} value={value}
      style={{'--progress':`${100*(value-min)/(max-min)}%`} as React.CSSProperties}
      onChange={e=>change(e.target.valueAsNumber)}/>
    <output>{unit==='×'?value.toFixed(1):value}{unit}</output></label>
}
function Settings({s,ai,tab}:{s:State,ai:boolean,tab:(p:Panel)=>void}){
  const pack=[...packs,...s.custom].find(p=>p.id===s.pack)!
  const [custom,setCustom]=useState(pack.rig===3)
  const [message,setMessage]=useState('')
  const [closeUp,setCloseUp]=useState(false)
  const zoom=closeUp&&pack.rig===2
  useEffect(()=>{setCustom(pack.rig===3);setMessage('')},[pack.id])
  const choices=custom?s.custom:packs
  const name=s.name.trim()||pack.name
  const toggle=s.hidden?'Show':'Hide'
  return <div className="app">
    <header><img src="./icon.svg" alt=""/><h1>Sidekick</h1>
      <div className={'status '+(s.hidden||s.paused?'off':'')}>{s.hidden?'Hidden':s.paused?'Paused':'Active'}</div>
      <button onClick={()=>tab(ai?'chat':'ai')}>{ai?'Character':'AI settings'}</button>
      <button onClick={()=>api.action('hide')}><Icon name={s.hidden?'show':'hide'}/>{toggle}</button>
      <button aria-label="Quit Sidekick" title="Quit Sidekick" onClick={()=>api.action('quit')}><Icon name="quit"/></button>
    </header>
    <main>
      <section className="stage" aria-label="Character preview">
        <div className="tag"><i/> Live preview</div>
        {pack.rig===2&&<button className="zoom" aria-label={zoom?'Show full character':'Show close-up'} title={zoom?'Show full character':'Show close-up'} onClick={()=>setCloseUp(!zoom)}><Icon name={zoom?'shrink':'zoom'}/></button>}
        <div className={'actor '+(pack.rig===2?'anime':'')+(zoom?' close-up':'')}>{s.mode==='Window dock'&&s.hidden?null:<Character state={s} zoom={zoom}/>}</div>
        <div className="controls">
          <strong title={name}>{name}</strong>
          <div className="playback">
            <label><Icon name="spark"/><select aria-label="Animation" value={s.pose} onChange={e=>api.update({pose:e.target.value as Pose})}>
              {[...poses,'Dance'].map(p=><option key={p}>{p}</option>)}</select><Icon name="down"/></label>
            <button title={s.paused?'Resume':'Pause'} aria-label={s.paused?'Resume':'Pause'} onClick={()=>api.action('pause')}><Icon name={s.paused?'play':'pause'}/></button>
          </div>
        </div>
      </section>
      {ai?<Connections close={()=>tab('chat')}/>:<section className="panel" aria-label="Settings">
        <div className="collection"><h2>Character</h2>
          <button aria-pressed={!custom} onClick={()=>setCustom(false)}>Included</button>
          <button aria-pressed={custom} onClick={()=>setCustom(true)}>Custom</button>
        </div>
        <div className="catalog">
        <div className="picker">
          {choices.map(p=><button key={p.id} title={p.role?`${p.name} · ${p.role}`:p.name} aria-pressed={s.pack===p.id} style={{'--tint':p.accent} as React.CSSProperties}
            onClick={()=>api.update({pack:p.id})}>
            {s.pack===p.id&&<b><Icon name="check"/></b>}
            <Character portrait state={{...s,pack:p.id,paused:true}}/><span>{p.name}</span>
          </button>)}
        </div>
        {custom&&<div className="imports">
          <button onClick={async()=>setMessage(await api.importPack())}>+ Import folder</button>
          {pack.rig===3&&<button onClick={()=>api.removePack(pack.id)}>Remove copy</button>}
          <small role="status">{message||'Choose a folder with manifest.json and sprites.png.'}</small>
        </div>}
        </div>
        <label className="name">Companion name
          <span><input maxLength={32} value={s.name} placeholder={pack.name} onChange={e=>api.update({name:e.target.value})}/><Icon name="edit"/></span>
        </label>
        <hr/>
        <h2>Display &amp; motion</h2>
        <Range icon="size" label="Size" value={s.size} min={80} max={140} step={1} unit=" px" change={size=>api.update({size})}/>
        <Range icon="speed" label="Animation speed" value={s.speed} min={.5} max={2} step={.1} unit="×" change={speed=>api.update({speed})}/>
        {walking(s.pose)&&<Range icon="speed" label="Walk speed" value={s.travel} min={30} max={240} step={5} unit=" px/s" change={travel=>api.update({travel})}/>}
        <label className="row"><Icon name="display"/>Screen
          <span><select disabled={s.mode==='Window dock'} value={s.display} onChange={e=>api.update({display:e.target.value})}>
            <option value="">Default display</option>{s.displays.map(d=><option key={d.id} value={d.id}>{d.label}</option>)}
          </select><Icon name="down"/></span>
        </label>
        <div className="switches">
        <label className="row"><Icon name="motion"/>Reduce motion
          <input type="checkbox" role="switch" checked={s.reduced} onChange={e=>api.update({reduced:e.target.checked})}/>
        </label>
        <label className="row">Click through
          <input type="checkbox" role="switch" checked={s.passthrough} onChange={e=>api.update({passthrough:e.target.checked})}/>
        </label>
        </div>
      </section>}
    </main>
    <footer><Icon name="display"/>{s.mode}<span>{s.mode==='Window dock'?'Overlay unavailable · preview only':s.passthrough?'Mouse passes through · Reopen from tray':'Click to talk · Drag to move · Right-click for actions'}</span></footer>
  </div>
}
function App(){
  const [state,set]=useState<State>()
  const [page,tab]=useState<Panel>('chat')
  useEffect(()=>{api.settingsPage(tab);api.subscribe(s=>{retainSprites(s.custom);set(s)})},[])
  if(!state)return null
  return overlay?<Character state={state}/>:location.hash==='#panel'?<Conversation s={state} page={page}/>:<Settings s={state} ai={page==='ai'} tab={tab}/>
}
createRoot(document.getElementById('root')!).render(<App/>)
