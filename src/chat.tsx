import React,{useEffect,useRef,useState} from 'react'
import {Panel,wheel} from './assistant'
import {packs,State} from './model'

const api=window.sidekick
const icons=[
  'M3 12q9-13 18 0-9 13-18 0ZM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  'M5 14l-2-4q0-2 2-1l4 4-3-9q1-2 2 0l3 6-1-8q1-2 2 0l2 8 1-7q2-1 2 1v8l2-4q2-1 2 1l-2 9q-6 9-14-4Z',
  'M3 12h17m-7-7 7 7-7 7','M5 4v11h14M7 15v6m10-6v6M9 6h7m-7 4h10',
  'M9 17V5l11-2v12M9 9l11-2M9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0M20 15a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  'M4 4h16v13H9l-5 4ZM8 10h8','M21 12H4m7-7-7 7 7 7',
  'M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0M9 4l3-2 3 2 4 1 1 4 2 3-2 3-1 4-4 1-3 2-3-2-4-1-1-4-2-3 2-3 1-4Z'
]
function Wheel({reduced}:{reduced:boolean}){
  const ref=useRef<HTMLDivElement>(null)
  useEffect(()=>ref.current?.querySelector('button')?.focus(),[])
  return <div ref={ref} className={'wheel '+(reduced?'still':'')} role="group" aria-label="Companion actions" onKeyDown={e=>{
    if(!e.key.startsWith('Arrow'))return
    e.preventDefault()
    const buttons=Array.from(ref.current!.querySelectorAll('button'))
    buttons[(buttons.indexOf(document.activeElement as HTMLButtonElement)+(['ArrowLeft','ArrowUp'].includes(e.key)?7:1))%8].focus()
  }}>
    {wheel.map((item,i)=>{
      const a=i*Math.PI/4
      return <button key={item} style={{left:176+126*Math.sin(a),top:207-126*Math.cos(a),animationDelay:`${i*22}ms`}}
        onClick={()=>{
          if(item==='Settings')api.action('settings')
          else if(item==='Talk')api.action('chat')
          else {api.update({pose:item});api.action('dismiss')}
        }}><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><path d={icons[i]}/></svg>{item}</button>
    })}
  </div>
}
type Line={kind:'user'|'assistant'|'info'|'error';text:string}
function Reply({text}:{text:string}){
  // Leave provider output as text, including incomplete fences during streaming.
  return <>{text.split(/^```([^\n`]*)\r?$/m).map((part,i,parts)=>{
    if(i%4===1||i%4===3)return null
    if(i%4===0)return part
    return <pre key={i} tabIndex={0} aria-label={parts[i-1].trim()||'Code'}>
      <code>{part.replace(/^\r?\n/,'').replace(/\r?\n$/,'')}</code>
    </pre>
  })}</>
}
function Handles(){
  return <>{['n','s','e','w','nw','ne','sw','se'].map(edge=>
    <span key={edge} aria-hidden="true" className={'grip '+edge} style={{cursor:edge+'-resize'}}
      onPointerDown={e=>{
        if(e.button!==0)return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        api.resizeChat(edge)
      }} onLostPointerCapture={()=>api.resizeChat('')}/>)}</>
}
export function Conversation({s,page}:{s:State,page:Panel}){
  const [lines,setLines]=useState<Line[]>([])
  const [draft,type]=useState(''),[busy,lock]=useState(false),[status,setStatus]=useState('')
  const [review,showReview]=useState(''),[recording,record]=useState(false)
  const last=useRef(''),input=useRef<HTMLInputElement>(null),log=useRef<HTMLDivElement>(null)
  const follow=useRef(true)
  const recorder=useRef<MediaRecorder|null>(null),held=useRef(false)
  const player=useRef<HTMLAudioElement|null>(null),generation=useRef(0)
  const add=(kind:Line['kind'],text:string)=>setLines(l=>[...l.slice(-60),{kind,text}])
  const name=s.name.trim()||[...packs,...s.custom].find(p=>p.id===s.pack)?.name
  function stopSpeech(){
    generation.current++
    window.speechSynthesis?.cancel()
    if(player.current){player.current.pause();URL.revokeObjectURL(player.current.src);player.current=null}
    void api.assistant({type:'speaking',active:false})
  }
  async function speak(text:string){
    const id=generation.current
    const {profile}=await api.assistant({type:'profile'})
    if(!profile||id!==generation.current)return
    const voice=window.speechSynthesis?.getVoices().find(v=>v.localService&&v.lang.toLowerCase().startsWith(profile.language))
    const mark=(active:boolean)=>{if(id===generation.current)void api.assistant({type:'speaking',active})}
    const fail=()=>{if(id===generation.current){mark(false);add('error','Speech unavailable. The reply is available as text.')}}
    if(voice){
      const utterance=new SpeechSynthesisUtterance(text.slice(0,4000))
      utterance.voice=voice;utterance.lang=voice.lang
      utterance.onstart=()=>mark(true);utterance.onend=()=>mark(false);utterance.onerror=fail
      speechSynthesis.speak(utterance)
      return
    }
    const result=await api.assistant({type:'read'})
    if(id!==generation.current)return
    if(!result.audio){fail();return}
    const audio=player.current=new Audio(URL.createObjectURL(new Blob([new Uint8Array(result.audio)],{type:'audio/mpeg'})))
    audio.onplaying=()=>mark(true)
    audio.onended=()=>{mark(false);URL.revokeObjectURL(audio.src)}
    audio.onerror=fail
    await audio.play().catch(fail)
  }
  async function send(text:string){
    if(!text.trim()||busy||recording)return
    stopSpeech()
    const ticket=generation.current
    follow.current=true
    add('user',text)
    last.current=''
    type('');lock(true)
    try{
      const r=await api.assistant({type:'send',text})
      if(r.error)add('error',r.error)
      if(r.text)add('info',r.text)
      if(r.spoken&&(last.current||r.text)){
        await new Promise(resolve=>setTimeout(resolve,310))
        if(ticket===generation.current)await speak(last.current||r.text!)
      }
    }catch{add('error','The request was interrupted.')}
    finally{lock(false);showReview('');input.current?.focus()}
  }
  function release(discard=false){
    held.current=false
    const m=recorder.current
    if(!m)return
    recorder.current=null
    if(discard)m.onstop=null
    if(m.state!=='inactive')m.stop()
    m.stream.getTracks().forEach(t=>t.stop())
    record(false)
    void api.assistant({type:'listening',active:false})
  }
  async function listen(){
    if(busy||held.current)return
    stopSpeech()
    held.current=true
    try{
      const r=await api.assistant({type:'mic'})
      if(r.error){add('error',r.error);held.current=false;return}
      if(!held.current)return
      const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false})
      if(!held.current){stream.getTracks().forEach(t=>t.stop());return}
      let m:MediaRecorder
      try{m=new MediaRecorder(stream,{mimeType:'audio/webm'})}
      catch(e){stream.getTracks().forEach(t=>t.stop());throw e}
      recorder.current=m
      const chunks:Blob[]=[]
      m.ondataavailable=e=>chunks.push(e.data)
      m.onstop=async()=>{
        lock(true)
        try{
          const audio=new Uint8Array(await new Blob(chunks).arrayBuffer())
          const result=await api.assistant({type:'transcribe',audio})
          if(result.text)type(result.text)
          else add('error',result.error||'No transcript. Please type.')
        }finally{lock(false);input.current?.focus()}
      }
      m.onerror=()=>release(true)
      m.start();record(true)
      void api.assistant({type:'listening',active:true})
      setTimeout(()=>{if(recorder.current===m)release()},30000)
    }catch{release(true);add('error','Microphone unavailable or permission denied. Type a message instead.')}
  }
  useEffect(()=>{
    api.dismissed(()=>{release(true);stopSpeech()})
    api.notices(event=>{
      if(event.reset){setLines([]);last.current=''}
      if(event.status!==undefined)setStatus(event.status)
      if(event.review)showReview(event.review)
      if(event.delta){
        const first=!last.current
        last.current+=event.delta
        const text=last.current
        setLines(l=>[...(first?l:l.slice(0,-1)),{kind:'assistant',text}])
      }
    })
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')api.action('dismiss')}
    window.addEventListener('keydown',escape)
    return ()=>window.removeEventListener('keydown',escape)
  },[])
  useEffect(()=>{if(page==='chat')input.current?.focus()},[page])
  useEffect(()=>{
    const bottom=()=>{if(log.current&&follow.current)log.current.scrollTop=log.current.scrollHeight}
    bottom()
    window.addEventListener('resize',bottom)
    return ()=>window.removeEventListener('resize',bottom)
  },[lines,page])
  if(page==='wheel')return <Wheel reduced={s.reduced}/>
  return <section className="bubble">
    <Handles/>
    <div className="bar"><img width="27" src="./icon.svg" alt=""/><strong>{name}</strong>
      <button title="Clear conversation" disabled={busy} onClick={()=>api.assistant({type:'clear'})}>Clear</button>
      <button aria-label={s.expanded?'Compact chat':'Expand chat'} title={s.expanded?'Compact chat':'Expand chat'}
        onClick={()=>api.resizeChat('toggle')}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d={s.expanded?'M3 14h7v7m11-11h-7V3M3 21l7-7M21 3l-7 7':'M3 14v7h7M21 10V3h-7M3 21l7-7M21 3l-7 7'}/>
        </svg></button>
      <button aria-label="AI settings" title="AI settings" onClick={()=>api.action('ai')}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h9m4 0h3M4 17h3m4 0h9M15 4v6M7 14v6"/></svg>
      </button>
      <button aria-label="Dismiss" onClick={()=>api.action('dismiss')}>×</button></div>
    {review?<><pre tabIndex={0}>{review}</pre><div className="bar">
      <button onClick={()=>api.assistant({type:'review',accept:false})}>Discard</button>
      <button className="primary" onClick={()=>api.assistant({type:'review',accept:true})}>Create these files</button></div></>:
      <><div className="conversation" ref={log} role="log" tabIndex={0} onScroll={e=>{
        const el=e.currentTarget
        follow.current=el.scrollHeight-el.clientHeight-el.scrollTop<24
      }}>
        {!lines.length&&<div className="starters"><h2>What’s next?</h2>
          <p>Try a local command or connect a model in AI settings.</p>
          {['Walk left','Stop walking','Open calculator','Build a website'].map(t=><button key={t} onClick={()=>send(t)}>{t}</button>)}</div>}
        {lines.map((line,i)=><div className={line.kind} key={i}>{line.kind==='assistant'?<Reply text={line.text}/>:line.text}</div>)}
      </div>
      <div className="task" role="status">{status||'Hold the mic to dictate · Enter to send'}</div>
      <form className="bar" onSubmit={e=>{e.preventDefault();send(draft)}}>
        <button type="button" disabled={busy} aria-label="Hold to talk" aria-pressed={recording}
          onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);listen()}} onPointerUp={()=>release()}
          onPointerCancel={()=>release(true)} onKeyDown={e=>{if(e.key===' '&&!e.repeat)listen()}} onKeyUp={e=>{if(e.key===' ')release()}}>
          <svg width="18" height="20" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" fill="none"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8"/></svg>
        </button>
        <input autoFocus ref={input} aria-label="Message" maxLength={8000} placeholder="Ask or give a task…" value={draft}
          onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();send(e.currentTarget.value)}}}
          onChange={e=>type(e.target.value)}/>
        {busy||status==='Speaking'?<button type="button" onClick={()=>{stopSpeech();api.assistant({type:'cancel'})}}>Stop</button>:
          <button className="primary" aria-label="Send" type="submit" disabled={!draft.trim()}>↑</button>}
      </form></>}
  </section>
}
