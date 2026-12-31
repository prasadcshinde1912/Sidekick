import React,{useEffect,useState} from 'react'
import {Config,initial,languages,Profile,WhatsApp,zen} from './assistant'
import type {State} from './model'

const api=window.sidekick
const free=(model:string)=>/-(?:free)$/i.test(model)
const preferred=['opencode/hy4-flash-free','opencode/flint-v1.1-free','opencode/deepseek-v4.1-flash-free']
export type SettingsView='character'|'ai'|'voice'|'settings'

function Chevron(){
  return <svg className="chevron" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6"/></svg>
}
function Switch({label,description,checked,change,title}:{
  label:string,description:string,checked:boolean,change:(v:boolean)=>void,title?:string
}){
  return <label className="toggle-row">
    <span className="toggle-copy">
      <span className="toggle-title">{title&&<span className="toggle-glyph" aria-hidden="true">{title}</span>}{label}</span>
      <small>{description}</small>
    </span>
    <input type="checkbox" role="switch" checked={checked} onChange={e=>change(e.target.checked)}/>
  </label>
}

export function Connections({view,s}:{view:SettingsView,s:State}){
  const [c,set]=useState<Profile>({...initial,keyState:'none'})
  const [account,setAccount]=useState<WhatsApp>({phoneId:'',version:'v23.0',contacts:''})
  const [keyDraft,setKeyDraft]=useState(''),[tokenDraft,setTokenDraft]=useState('')
  const [statuses,setStatuses]=useState<Partial<Record<SettingsView,string>>>({})
  const status=statuses[view]||''
  const report=(message:string)=>setStatuses(current=>({...current,[view]:message}))
  const [busy,lock]=useState(false)
  const [models,setModels]=useState<string[]>([])
  const [modelsError,setModelsError]=useState('')
  const [modelsBusy,setModelsBusy]=useState(false)
  const [query,setQuery]=useState('')
  const messaging=view==='settings'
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
      const r=messaging?await api.assistant({type:'whatsapp',account:type==='forget'?{...account,phoneId:''}:account,token:tokenDraft}):
        await api.assistant(type==='forget'?{type}:{type,key:keyDraft,config:c})
      if(r.profile)set(r.profile)
      if(r.account)setAccount(r.account)
      if(type!=='test'&&!r.error){
        if(messaging)setTokenDraft('')
        else setKeyDraft('')
      }
      const state=(r.profile||r.account)?.keyState
      report(r.error||r.text||(type==='forget'?'Removed.':state==='session'?'Session only: secure OS key storage unavailable.':state==='cli'?'Saved. OpenCode CLI uses your existing OpenCode login.':'Saved using OS encryption.'))
    }catch{report('Unable to complete request.')}
    finally{lock(false)}
  }
  if(view==='character')return <section className="connections" hidden/>
  const filtered=models.filter(m=>m.toLowerCase().includes(query.trim().toLowerCase()))
  const cli=c.provider==='opencode'
  const needsModel=!messaging&&cli&&(!c.model||modelsBusy)
  if(view==='settings')return <section className="connections view" id="panel-settings" role="tabpanel" aria-labelledby="tab-settings" key="settings">
    <header className="panel-head">
      <div>
        <span className="eyebrow">Desktop</span>
        <h2>Settings</h2>
        <p className="panel-desc">Display, overlay behavior, and messaging integrations.</p>
      </div>
    </header>
    <fieldset disabled={busy}>
      <div className="group">
        <div className="group-head"><h3>Display &amp; overlay</h3><span className="hint">Applies immediately</span></div>
        <label className="field">Screen
          <span className="select-wrap">
            <select disabled={s.mode==='Window dock'} value={s.display} onChange={e=>api.update({display:e.target.value})}>
              <option value="">Default display</option>{s.displays.map(d=><option key={d.id} value={d.id}>{d.label}</option>)}
            </select><Chevron/>
          </span>
        </label>
        <Switch label="Click through" description="Pass pointer events to the desktop; reopen from the tray." checked={s.passthrough} change={passthrough=>api.update({passthrough})} title="↗"/>
      </div>
      <div className="group">
        <div className="group-head"><h3>WhatsApp</h3><span className="hint">Cloud API</span></div>
        <p className="panel-desc">Use a WhatsApp Business Cloud API account. Add consenting recipients by exact name and international number.</p>
        <label className="field">Phone number ID<input value={account.phoneId} onChange={e=>setAccount({...account,phoneId:e.target.value})}/></label>
        <label className="field">Graph API version<input value={account.version} onChange={e=>setAccount({...account,version:e.target.value})}/></label>
        <label className="field">Access token · {account.keyState}<input type="password" autoComplete="off" value={tokenDraft} onChange={e=>setTokenDraft(e.target.value)} placeholder="Leave blank to reuse for this account"/></label>
        <label className="field">Local contacts<textarea rows={4} placeholder="Name = +countrycode…" value={account.contacts} onChange={e=>setAccount({...account,contacts:e.target.value})}/></label>
        <p className="note">Contacts are stored locally in plaintext. Each send requires approval.</p>
        <div className="actions">
          <button type="button" className="primary" disabled={!account.phoneId} onClick={()=>submit('save')}>Save</button>
          <button type="button" onClick={()=>submit('forget')}>Forget</button>
        </div>
      </div>
    </fieldset>
    <p role="status" className="status-line">{status}</p>
  </section>
  if(view==='voice')return <section className="connections view" id="panel-voice" role="tabpanel" aria-labelledby="tab-voice" key="voice">
    <header className="panel-head">
      <div>
        <span className="eyebrow">Voice</span>
        <h2>Speech &amp; language</h2>
        <p className="panel-desc">Choose how Sidekick listens and replies. Text remains available when audio is unavailable.</p>
      </div>
    </header>
    <fieldset disabled={busy}>
      <div className="group">
        <div className="group-head"><h3>Conversation</h3><span className="hint">Language</span></div>
        <div className="form-grid">
          <label className="field">Reply language
            <span className="select-wrap"><select value={c.language} onChange={e=>edit({language:e.target.value as Config['language']})}>
              {Object.entries(languages).map(([code,name])=><option value={code} key={code}>{name}</option>)}
            </select><Chevron/></span>
          </label>
        </div>
        <Switch label="Speak replies" description="Read answers aloud with a local voice or approved cloud speech." checked={c.voice} change={voice=>edit({voice})} title="♪"/>
      </div>
      <div className="group">
        <div className="group-head"><h3>Speech models</h3><span className="hint">Cloud</span></div>
        <div className="form-grid">
          <label className="field">Transcription<input value={c.transcription} onChange={e=>edit({transcription:e.target.value})}/></label>
          <label className="field">Cloud speech fallback<input value={c.speech} onChange={e=>edit({speech:e.target.value})}/></label>
          <label className="field">Voice ID<input value={c.speaker} onChange={e=>edit({speaker:e.target.value})}/></label>
        </div>
        <p className="note">{cli?'Voice transcription and cloud speech are not available with OpenCode CLI. Choose an API-key provider in AI for voice features.':'Hold the mic for up to 30 seconds, approve transcription, and review the draft before sending. Testing sends a short prompt; cloud usage may incur charges.'}</p>
      </div>
      <div className="actions">
        <button type="button" className="primary" disabled={needsModel} onClick={()=>submit('save')}>Save</button>
      </div>
    </fieldset>
    <p role="status" className="status-line">{status}</p>
  </section>
  return <section className="connections view" id="panel-ai" role="tabpanel" aria-labelledby="tab-ai" key="ai">
    <header className="panel-head">
      <div>
        <span className="eyebrow">Intelligence</span>
        <h2>AI connection</h2>
        <p className="panel-desc">Connect a provider for chat and coding. Requests wait for your approval before they are sent.</p>
      </div>
    </header>
    <fieldset disabled={busy}>
      <div className="group">
        <label className="field">Provider
          <span className="select-wrap"><select value={c.provider} onChange={e=>{
            setKeyDraft('')
            const provider=e.target.value as Config['provider']
            if(provider==='opencode'){
              setQuery('');setModels([]);setModelsError('')
              edit({...initial,provider:'opencode',url:'',model:''})
            }else edit(provider==='zen'?initial:{...initial,provider:'compatible',url:'https://api.openai.com/v1',transcription:'whisper-1',speech:'gpt-4o-mini-tts'})
          }}>
            <option value="zen">OpenCode Zen / Console</option>
            <option value="compatible">OpenAI compatible</option>
            <option value="opencode">OpenCode CLI</option>
          </select><Chevron/></span>
        </label>
        {cli?<div className="cli">
          <p className="panel-desc">Use the official OpenCode CLI with your existing OpenCode login and available models. Sidekick does not store a separate API key. Free models are marked Free; provider quotas and approval boundaries still apply.</p>
          <label className="field">Search models<input type="search" value={query} placeholder="Search models or providers…" onChange={e=>setQuery(e.target.value)}/></label>
          <div className="models" role="group" aria-label="Available OpenCode models">
            {filtered.map(m=><button type="button" key={m} aria-pressed={c.model===m} onClick={()=>edit({model:m})}>
              <span>{m}</span>{free(m)&&<em>Free</em>}
            </button>)}
            {!filtered.length&&<small>{modelsBusy?'Loading models…':models.length?'No models match your search.':'No models available.'}</small>}
          </div>
          <p className="note">{modelsBusy?'Loading models from the OpenCode CLI…':modelsError||`Selected: ${c.model||'none'} · ${filtered.length} of ${models.length} models`}</p>
        </div>:<div className="keyed">
          <label className="field">HTTPS base URL<input readOnly={c.provider==='zen'} value={c.provider==='zen'?zen:c.url} onChange={e=>edit({url:e.target.value})}/></label>
          <label className="field">API key · {c.keyState}<input value={keyDraft} onChange={e=>setKeyDraft(e.target.value)} type="password" autoComplete="off" placeholder="Blank reuses key for the same URL"/></label>
          <label className="field">Model ID<input list="models" value={c.model} onChange={e=>edit({model:e.target.value})}/></label>
          <datalist id="models">{['gpt-5.4-mini','gpt-5.4','gpt-4o-mini','qwen3.8-flash','deepseek-v4-pro'].map(m=><option key={m}>{m}</option>)}</datalist>
        </div>}
        <div className="actions">
          <button type="button" className="primary" disabled={needsModel} onClick={()=>submit('save')}>Save</button>
          <button type="button" disabled={needsModel} onClick={()=>submit('test')}>Test connection</button>
          <button type="button" onClick={()=>submit('forget')}>Forget</button>
        </div>
        <p className="note">{cli?'Chat and coding still require approval. Voice transcription and cloud speech require an API-key provider.':'Testing sends a short prompt. Cloud usage may incur charges. Saving clears the conversation. No local model runs.'}</p>
      </div>
    </fieldset>
    <p role="status" className="status-line">{status}</p>
  </section>
}
