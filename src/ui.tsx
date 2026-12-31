import React,{useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {Bridge,packs,poses,Pose,State,walking} from './model'
import {animator,retainSprites} from './character'
import {Conversation} from './chat'
import {Connections,SettingsView} from './settings'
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
  edit:'M4 16L16 4l4 4L8 20l-5 1ZM13 7l4 4',
  character:'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM5 21a7 7 0 0 1 14 0',
  voice:'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11a7 7 0 0 0 14 0M12 18v3M8.5 21h7',
  settings:'M4 7h9m4 0h3M4 17h3m4 0h9M15 4v6M7 14v6',
  chat:'M4 5h16v11H9l-5 4ZM8 9h8m-8 3h5',
  actions:'M12 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm0 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM5 12a2 2 0 1 0 4 0 2 2 0 0 0-4 0Zm10 0a2 2 0 1 0 4 0 2 2 0 0 0-4 0Z',
  cursor:'M5 3l14 7-6 2-2 6Z',import:'M12 5v14m-7-7h14',
  trash:'M4 7h16M9 7V4h6v3m-9 0 1 13h8l1-13M10 11v5m4-5v5'
}
type IconName=keyof typeof paths
function Icon({name,size=18}:{name:IconName,size?:number}){
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={name==='pause'?2.8:1.7}><path d={paths[name]}/></svg>
}
function useSystemReduced(){
  const [reduced,setReduced]=useState(matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(()=>{
    const media=matchMedia('(prefers-reduced-motion: reduce)')
    const changed=()=>setReduced(media.matches)
    media.addEventListener('change',changed)
    return ()=>media.removeEventListener('change',changed)
  },[])
  return reduced
}
function Character({state:s,portrait=false,zoom=false}:{state:State,portrait?:boolean,zoom?:boolean}){
  const ref=useRef<HTMLCanvasElement>(null)
  const clock=useRef(0)
  const work=useRef(0)
  const system=useSystemReduced()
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
  icon:IconName,label:string,value:number,min:number,max:number,step:number,unit:string,change:(v:number)=>void
}){
  const display=unit==='×'?value.toFixed(1):value
  return <label className="slider">
    <span className="slider-label"><Icon name={icon} size={16}/>{label}</span>
    <input type="range" aria-label={label} min={min} max={max} step={step} value={value}
      style={{'--progress':`${100*(value-min)/(max-min)}%`} as React.CSSProperties}
      onChange={e=>change(e.target.valueAsNumber)}/>
    <output>{display}{unit}</output>
  </label>
}
function Toggle({icon,label,description,checked,onChange}:{
  icon?:IconName,label:string,description:string,checked:boolean,onChange:(v:boolean)=>void
}){
  return <label className="toggle-row">
    <span className="toggle-copy">
      <span className="toggle-title">{icon&&<Icon name={icon} size={16}/>}{label}</span>
      <small>{description}</small>
    </span>
    <input type="checkbox" role="switch" checked={checked} onChange={e=>onChange(e.target.checked)}/>
  </label>
}
const tabs:{id:SettingsView,label:string,icon:IconName}[]=[
  {id:'character',label:'Character',icon:'character'},
  {id:'ai',label:'AI',icon:'spark'},
  {id:'voice',label:'Voice',icon:'voice'},
  {id:'settings',label:'Settings',icon:'settings'}
]
function Settings({s,view,setView}:{s:State,view:SettingsView,setView:(view:SettingsView)=>void}){
  const pack=[...packs,...s.custom].find(p=>p.id===s.pack)!
  const [visited,setVisited]=useState(view!=='character')
  const [custom,setCustom]=useState(pack.rig===3)
  const [message,setMessage]=useState('')
  const [closeUp,setCloseUp]=useState(false)
  const systemReduced=useSystemReduced()
  const zoom=closeUp&&pack.rig===2
  useEffect(()=>{setCustom(pack.rig===3);setMessage('')},[pack.id])
  useEffect(()=>{if(view!=='character')setVisited(true)},[view])
  const choices=custom?s.custom:packs
  const name=s.name.trim()||pack.name
  const toggle=s.hidden?'Show':'Hide'
  const tag=s.hidden?'Hidden':s.status||(s.paused?'Paused':'Live preview')
  function moveTab(to:'next'|'prev'|'first'|'last'){
    let index=tabs.findIndex(t=>t.id===view)
    if(to==='first')index=0
    else if(to==='last')index=tabs.length-1
    else index=(index+(to==='next'?1:-1)+tabs.length)%tabs.length
    const next=tabs[index]
    setView(next.id)
    requestAnimationFrame(()=>document.getElementById(`tab-${next.id}`)?.focus())
  }
  return <div className="app" data-reduced={s.reduced||systemReduced} data-view={view}>
    <header className="topbar">
      <div className="brand">
        <img src="./icon.svg" alt=""/>
        <div><h1>Sidekick</h1><span>AI companion</span></div>
      </div>
      <nav className="tabs" role="tablist" aria-label="Settings sections" onKeyDown={e=>{
        if(e.key==='ArrowRight'){e.preventDefault();moveTab('next')}
        else if(e.key==='ArrowLeft'){e.preventDefault();moveTab('prev')}
        else if(e.key==='Home'){e.preventDefault();moveTab('first')}
        else if(e.key==='End'){e.preventDefault();moveTab('last')}
      }}>
        {tabs.map(t=><button key={t.id} id={`tab-${t.id}`} type="button" role="tab"
          aria-selected={view===t.id} aria-controls={`panel-${t.id}`} tabIndex={view===t.id?0:-1}
          onClick={()=>setView(t.id)}><Icon name={t.icon} size={16}/><span>{t.label}</span></button>)}
      </nav>
      <div className="top-actions">
        <div className={'status '+(s.hidden||s.paused?'off':'')}><i aria-hidden="true"/><span>{s.hidden?'Hidden':s.paused?'Paused':'Active'}</span></div>
        <button type="button" className="hide-btn" onClick={()=>api.action('hide')}><Icon name={s.hidden?'show':'hide'} size={17}/><span>{toggle}</span></button>
        <button type="button" className="icon-btn quit-btn" aria-label="Quit Sidekick" title="Quit Sidekick" onClick={()=>api.action('quit')}><Icon name="quit" size={17}/></button>
      </div>
    </header>
    <main className="workspace">
      <section className="stage" aria-label="Character preview" style={{'--accent':pack.accent} as React.CSSProperties}>
        <div className="stage-scene" aria-hidden="true"/>
        <div className="stage-glow" aria-hidden="true"/>
        <div className="stage-top">
          <div className={'tag '+(s.hidden||s.paused?'off':'')}><i aria-hidden="true"/><span>{tag}</span></div>
          {pack.rig===2&&<button type="button" className="zoom" aria-label={zoom?'Show full character':'Show close-up'} title={zoom?'Show full character':'Show close-up'} onClick={()=>setCloseUp(!zoom)}><Icon name={zoom?'shrink':'zoom'} size={17}/></button>}
        </div>
        <div className={'actor '+(pack.rig===2?'anime ':'')+(zoom?'close-up':'')} key={pack.id}>
          {s.mode==='Window dock'&&s.hidden?null:<Character state={s} zoom={zoom}/>}
        </div>
        <div className="stage-fade" aria-hidden="true"/>
        <div className="controls">
          <div className="identity">
            <span className="eyebrow">{pack.role||'Companion'}</span>
            <strong title={name}>{name}</strong>
          </div>
          <div className="playback">
            <label className="select-control">
              <Icon name="spark" size={16}/>
              <select aria-label="Animation" value={s.pose} onChange={e=>api.update({pose:e.target.value as Pose})}>
                {[...poses,'Dance'].map(p=><option key={p}>{p}</option>)}
              </select>
              <Icon name="down" size={15}/>
            </label>
            <button type="button" className="icon-btn" title={s.paused?'Resume':'Pause'} aria-label={s.paused?'Resume':'Pause'} onClick={()=>api.action('pause')}><Icon name={s.paused?'play':'pause'} size={16}/></button>
            <button type="button" className="talk-btn" title="Open conversation" aria-label="Talk" onClick={()=>api.action('chat')}><Icon name="chat" size={16}/><span>Talk</span></button>
            <button type="button" className="icon-btn" title="Companion actions" aria-label="Companion actions" onClick={()=>api.action('wheel')}><Icon name="actions" size={17}/></button>
          </div>
        </div>
      </section>
      <div className="inspector">
        <section className="panel" id="panel-character" role="tabpanel" aria-labelledby="tab-character" hidden={view!=='character'}>
          <div className="panel-head character-head">
            <div>
              <span className="eyebrow">Companion</span>
              <h2>Character</h2>
            </div>
            <div className="segmented collection" role="group" aria-label="Character library">
              <button type="button" aria-pressed={!custom} onClick={()=>setCustom(false)}>Included</button>
              <button type="button" aria-pressed={custom} onClick={()=>setCustom(true)}>Custom</button>
            </div>
          </div>
          <div className="catalog">
            <div className="picker">
              {choices.map(p=><button type="button" key={p.id} title={p.role?`${p.name} · ${p.role}`:p.name} aria-pressed={s.pack===p.id} style={{'--tint':p.accent} as React.CSSProperties}
                onClick={()=>api.update({pack:p.id})}>
                {s.pack===p.id&&<b><Icon name="check" size={12}/></b>}
                <Character portrait state={{...s,pack:p.id,paused:true}}/><span>{p.name}</span>
                {p.role&&<small>{p.role}</small>}
              </button>)}
            </div>
            {custom?<div className="imports">
              <button type="button" onClick={async()=>setMessage(await api.importPack())}><Icon name="import" size={15}/>Import folder</button>
              {pack.rig===3&&<button type="button" onClick={()=>api.removePack(pack.id)}><Icon name="trash" size={15}/>Remove copy</button>}
              <small role="status">{message||'Choose a folder with manifest.json and sprites.png.'}</small>
            </div>:null}
          </div>
          <label className="field name">
            <span>Companion name</span>
            <span className="input-wrap"><input maxLength={32} value={s.name} placeholder={pack.name} onChange={e=>api.update({name:e.target.value})}/><Icon name="edit" size={16}/></span>
          </label>
          <div className="group">
            <div className="group-head"><h3>Motion</h3><span className="hint">Saved automatically</span></div>
            <div className="control-stack">
              <Range icon="size" label="Size" value={s.size} min={80} max={140} step={1} unit=" px" change={size=>api.update({size})}/>
              <Range icon="speed" label="Animation speed" value={s.speed} min={.5} max={2} step={.1} unit="×" change={speed=>api.update({speed})}/>
              {walking(s.pose)&&<Range icon="speed" label="Walk speed" value={s.travel} min={30} max={240} step={5} unit=" px/s" change={travel=>api.update({travel})}/>}
            </div>
            <Toggle icon="motion" label="Reduce motion" description="Freeze poses and soften interface transitions" checked={s.reduced} onChange={reduced=>api.update({reduced})}/>
          </div>
        </section>
        {(visited||view!=='character')&&<Connections view={view} s={s}/>}
        {tabs.filter(t=>t.id!=='character'&&t.id!==view).map(t=><section key={t.id} id={`panel-${t.id}`} role="tabpanel" aria-labelledby={`tab-${t.id}`} hidden/>)}
      </div>
    </main>
    <footer>
      <span className="mode"><Icon name="display" size={15}/>{s.mode}</span>
      <span>{s.mode==='Window dock'?'Overlay unavailable · preview only':s.passthrough?'Mouse passes through · Reopen from tray':'Click to talk · Drag to move · Right-click for actions'}</span>
    </footer>
  </div>
}
function App(){
  const [state,set]=useState<State>()
  const [page,tab]=useState<Panel>('chat')
  const [view,setView]=useState<SettingsView>('character')
  useEffect(()=>{api.settingsPage(p=>{tab(p);setView(p==='ai'?'ai':'character')});api.subscribe(s=>{retainSprites(s.custom);set(s)})},[])
  if(!state)return null
  return overlay?<Character state={state}/>:location.hash==='#panel'?<Conversation s={state} page={page}/>:<Settings s={state} view={view} setView={setView}/>
}
createRoot(document.getElementById('root')!).render(<App/>)
