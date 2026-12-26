import React,{useEffect,useRef,useState} from 'react'
import {Config,initial,languages,Profile,WhatsApp,zen} from './assistant'

const api=window.sidekick
const free=(model:string)=>/-(?:free)$/i.test(model)
const preferred=['opencode/hy4-flash-free','opencode/flint-v1.1-free','opencode/deepseek-v4.1-flash-free']
export function Connections({close}:{close:()=>void}){
  const [c,set]=useState<Profile>({...initial,keyState:'none'})
  const [account,setAccount]=useState<WhatsApp>({phoneId:'',version:'v23.0',contacts:''})
  const key=useRef<HTMLInputElement>(null),token=useRef<HTMLInputElement>(null)
  const [status,report]=useState('')
  const [busy,lock]=useState(false)
  const [messaging,tab]=useState(false)
  const [models,setModels]=useState<string[]>([])
  const [modelsError,setModelsError]=useState('')
  const [modelsBusy,setModelsBusy]=useState(false)
  const [query,setQuery]=useState('')
  useEffect(()=>{
    api.assistant({type:'profile'}).then(r=>{if(r.profile)set(r.profile)})
    api.assistant({type:'whatsapp'}).then(r=>{if(r.account)setAccount(r.account)})
  },[])
  useEffect(()=>{
    if(c.provider!=='opencode')return
    let active=true
    setModelsBusy(true)
    setModelsError('')
    api.assistant({type:'models'}).then(r=>{
      if(!active)return
      if(r.models){
        setModels(r.models)
        set(current=>{
          if(r.models!.includes(current.model))return current
          const next=preferred.find(m=>r.models!.includes(m))??r.models!.find(free)??r.models![0]??''
          return {...current,model:next}
        })
      }else{
        setModels([])
        setModelsError(r.error||'Could not load OpenCode models.')
      }
    }).catch(()=>{
      if(active){
        setModels([])
        setModelsError('Unable to reach the main process.')
      }
    }).finally(()=>{if(active)setModelsBusy(false)})
    return ()=>{active=false}
  },[c.provider])
  function edit(p:Partial<Config>){set({...c,...p});report('')}
  async function submit(type:'save'|'test'|'forget'){
    if(busy)return
    lock(true)
    report(type==='test'?'Checking connection…':'')
    try{
      const r=messaging?await api.assistant({type:'whatsapp',account:type==='forget'?{...account,phoneId:''}:account,token:token.current?.value}):
        await api.assistant(type==='forget'?{type}:{type,key:key.current?.value??'',config:c})
      if(r.profile)set(r.profile)
      if(r.account)setAccount(r.account)
      if(type!=='test'&&!r.error){
        if(key.current)key.current.value=''
        if(token.current)token.current.value=''
      }
      const state=(r.profile||r.account)?.keyState
      report(r.error||r.text||(type==='forget'?'Removed.':state==='session'?'Session only: secure OS key storage unavailable.':state==='cli'?'Saved. OpenCode CLI uses your existing OpenCode login.':'Saved using OS encryption.'))
    }catch{report('Unable to complete request.')}
    finally{lock(false)}
  }
  const filtered=models.filter(m=>m.toLowerCase().includes(query.trim().toLowerCase()))
  const cli=c.provider==='opencode'
  const needsModel=!messaging&&cli&&(!c.model||modelsBusy)
  return <section className="connections">
    <div className="bar"><button onClick={close}>‹ Back</button><h2>Connections</h2></div>
    <div className="bar"><button aria-pressed={!messaging} onClick={()=>{tab(false);report('')}}>AI &amp; voice</button>
      <button aria-pressed={messaging} onClick={()=>{tab(true);report('')}}>WhatsApp</button></div>
    <fieldset disabled={busy}>
    {messaging?<div key="wa">
      <p>Use a WhatsApp Business Cloud API account. Add consenting recipients by exact name and international number.</p>
      <label>Phone number ID<input value={account.phoneId} onChange={e=>setAccount({...account,phoneId:e.target.value})}/></label>
      <label>Graph API version<input value={account.version} onChange={e=>setAccount({...account,version:e.target.value})}/></label>
      <label>Access token · {account.keyState}<input type="password" autoComplete="off" ref={token} placeholder="Leave blank to reuse for this account"/></label>
      <label>Local contacts<textarea rows={4} placeholder="Name = +countrycode…" value={account.contacts} onChange={e=>setAccount({...account,contacts:e.target.value})}/></label>
      <small>Contacts are stored locally in plaintext. Each send requires approval.</small>
    </div>:<div key="ai">
      <label>Provider<select value={c.provider} onChange={e=>{
        if(key.current)key.current.value=''
        const provider=e.target.value as Config['provider']
        if(provider==='opencode'){
          setQuery('');setModels([]);setModelsError('')
          edit({...initial,provider:'opencode',url:'',model:''})
        }else edit(provider==='zen'?initial:{...initial,provider:'compatible',url:'https://api.openai.com/v1',transcription:'whisper-1',speech:'gpt-4o-mini-tts'})
      }}><option value="zen">OpenCode Zen / Console</option><option value="compatible">OpenAI compatible</option><option value="opencode">OpenCode CLI</option></select></label>
      {cli?<div className="cli">
        <p>Use the official OpenCode CLI with your existing OpenCode login and available models. Sidekick does not store a separate API key. Free models are marked Free; provider quotas and approval boundaries still apply.</p>
        <label>Search models<input type="search" value={query} placeholder="Search models or providers…" onChange={e=>setQuery(e.target.value)}/></label>
        <div className="models" role="group" aria-label="Available OpenCode models">
          {filtered.map(m=><button type="button" key={m} aria-pressed={c.model===m} onClick={()=>edit({model:m})}>
            <span>{m}</span>{free(m)&&<em>Free</em>}
          </button>)}
          {!filtered.length&&<small>{modelsBusy?'Loading models…':models.length?'No models match your search.':'No models available.'}</small>}
        </div>
        <small>{modelsBusy?'Loading models from the OpenCode CLI…':modelsError||`Selected: ${c.model||'none'} · ${filtered.length} of ${models.length} models`}</small>
      </div>:<div className="keyed">
        <label>HTTPS base URL<input readOnly={c.provider==='zen'} value={c.provider==='zen'?zen:c.url} onChange={e=>edit({url:e.target.value})}/></label>
        <label>API key · {c.keyState}<input ref={key} type="password" autoComplete="off" placeholder="Blank reuses key for the same URL"/></label>
        <label>Model ID<input list="models" value={c.model} onChange={e=>edit({model:e.target.value})}/></label>
        <datalist id="models">{['gpt-5.4-mini','gpt-5.4','gpt-4o-mini','qwen3.8-flash','deepseek-v4-pro'].map(m=><option key={m}>{m}</option>)}</datalist>
      </div>}
      <div className="bar"><label>Reply language<select value={c.language} onChange={e=>edit({language:e.target.value as Config['language']})}>
        {Object.entries(languages).map(([code,name])=><option value={code} key={code}>{name}</option>)}</select></label>
        <label className="check"><input type="checkbox" checked={c.voice} onChange={e=>edit({voice:e.target.checked})}/> Speak replies</label></div>
      <details><summary>Voice models</summary>
        <label>Transcription<input value={c.transcription} onChange={e=>edit({transcription:e.target.value})}/></label>
        <label>Cloud speech fallback<input value={c.speech} onChange={e=>edit({speech:e.target.value})}/></label>
        <label>Voice ID<input value={c.speaker} onChange={e=>edit({speaker:e.target.value})}/></label>
      </details>
      <small>{cli?'Chat and coding still require approval. Voice transcription and cloud speech require an API-key provider.':'Testing sends a short prompt. Cloud usage may incur charges. Saving clears the conversation. No local model runs.'}</small>
    </div>}
    <div className="bar"><button className="primary" disabled={messaging&&!account.phoneId||needsModel} onClick={()=>submit('save')}>Save</button>
      {!messaging&&<button disabled={needsModel} onClick={()=>submit('test')}>Test connection</button>}
      <button onClick={()=>submit('forget')}>Forget</button></div>
    </fieldset>
    <p role="status">{status}</p>
  </section>
}
