import {readFileSync,writeFileSync,renameSync} from 'node:fs'
import {Config,initial,languages,Profile,zen} from './assistant'
import type {SafeStorage} from 'electron'

export class UserError extends Error {}
export function normalize(c:Config):Config{
  const bad=new UserError('Check the provider, API base URL, model IDs and language.')
  if(!c||!['zen','compatible','opencode'].includes(c.provider)||!Object.hasOwn(languages,c.language))throw bad
  let url=''
  if(c.provider!=='opencode'){
    let parsed:URL
    try{parsed=new URL(c.provider==='zen'?zen:c.url)}catch{throw bad}
    if(parsed.protocol!=='https:'||parsed.username||parsed.password||parsed.search||parsed.hash||
      !/^\/[a-z0-9._/-]*$/i.test(parsed.pathname)||parsed.href.length>512)throw bad
    url=parsed.href.replace(/\/+$/,'')
  }
  for(const field of [c.model,c.transcription,c.speech,c.speaker]){
    if(typeof field!=='string'||!/^[a-z0-9][a-z0-9_:/.-]{0,126}$/i.test(field))throw bad
  }
  return {provider:c.provider,url,model:c.model,
    language:c.language,voice:c.voice===true,transcription:c.transcription,speech:c.speech,speaker:c.speaker}
}
export class Vault {
  private config:Config=initial
  private key=''
  private stored=false
  constructor(private file:string,private storage:SafeStorage){
    try{
      const data=JSON.parse(readFileSync(file,'utf8'))
      this.config=normalize(data.config)
      if(data.encrypted&&this.secure()){
        const value=JSON.parse(storage.decryptString(Buffer.from(data.encrypted,'base64')))
        if(value.url===this.config.url&&typeof value.key==='string'){
          this.key=value.key
          this.stored=true
        }
      }
    }catch{/* No usable key. Never downgrade to plaintext. */}
  }
  private secure(){
    return this.storage.isEncryptionAvailable()&&(process.platform!=='linux'||
      ['gnome_libsecret','kwallet','kwallet5','kwallet6'].includes(this.storage.getSelectedStorageBackend()))
  }
  profile():Profile{
    return {...this.config,keyState:this.config.provider==='opencode'?'cli':this.stored?'encrypted':this.key?'session':'none'}
  }
  resolve(input=this.config,typed=''){
    const config=normalize(input)
    if(config.provider==='opencode')return {config,key:''}
    const key=typed.trim()||(config.url===this.config.url?this.key:'')
    if(!/^[\x21-\x7e]{1,4096}$/.test(key))throw new UserError('Enter an API key for this endpoint in AI settings.')
    return {config,key}
  }
  save(input:Config,typed:string,forget=false){
    const config=normalize(input)
    const key=forget||config.provider==='opencode'?'':this.resolve(config,typed).key
    const encrypted=key&&this.secure()?this.storage.encryptString(JSON.stringify({url:config.url,key})).toString('base64'):undefined
    writeFileSync(this.file+'.tmp',JSON.stringify({config,encrypted}),{mode:0o600})
    renameSync(this.file+'.tmp',this.file)
    this.config=config
    this.key=key
    this.stored=!!encrypted
    return this.profile()
  }
}
export type Credentials=ReturnType<Vault['resolve']>
export type Message={role:'system'|'assistant'|'user';content:string}
async function request(auth:Credentials,path:string,body:FormData|object,signal:AbortSignal){
  const form=body instanceof FormData
  const res=await fetch(`${auth.config.url}/${path}`,{
    method:'POST',redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(120000)]),
    headers:{Authorization:`Bearer ${auth.key}`,...(form?{}:{'Content-Type':'application/json'})},
    body:form?body:JSON.stringify(body)
  })
  if(!res.ok||!res.body){
    await res.body?.cancel()
    throw new UserError(`Provider returned HTTP ${res.status}. Check the endpoint, key, model and quota.`)
  }
  return res
}
export async function* streamLines(body:ReadableStream<Uint8Array>){
  const reader=body.getReader(),decoder=new TextDecoder()
  let pending='',bytes=0
  try{
    for(;;){
      const {value,done}=await reader.read()
      bytes+=value?.length??0
      if(bytes>4_000_000)throw new UserError('Provider response exceeded the size limit.')
      pending+=decoder.decode(value,{stream:!done})
      const lines=pending.split(/\r?\n/)
      pending=done?'':lines.pop()!
      for(const line of lines)if(line.startsWith('data:')){
        const data=line.slice(5).trim()
        if(data==='[DONE]')return
        if(!data)continue
        const parsed=JSON.parse(data)
        if(parsed.error)throw new UserError('The provider interrupted the stream.')
        const delta=parsed.choices?.[0]?.delta?.content
        if(typeof delta==='string')yield delta
      }
      if(done)throw new UserError('Stream ended before the completion marker.')
    }
  }finally{await reader.cancel().catch(()=>{})}
}
export async function reply(auth:Credentials,messages:Message[],signal:AbortSignal,emit:(s:string)=>void){
  const res=await request(auth,'chat/completions',{model:auth.config.model,messages,stream:true},signal)
  let text='',sent=0
  // Hold a suffix so a literal key echoed across chunks cannot reach the UI.
  for await(const token of streamLines(res.body!)){
    text+=token
    if(text.length>128000||text.includes(auth.key))throw new UserError('Response blocked by privacy or size limits.')
    const end=Math.max(0,text.length-auth.key.length+1)
    if(end>sent){emit(text.slice(sent,end));sent=end}
  }
  if(!text.trim())throw new UserError('The provider returned no text.')
  if(sent<text.length)emit(text.slice(sent))
  return text
}
export async function transcribe(auth:Credentials,audio:Uint8Array,signal:AbortSignal){
  const body=new FormData()
  body.append('model',auth.config.transcription)
  body.append('language',auth.config.language)
  body.append('file',new Blob([new Uint8Array(audio)],{type:'audio/webm'}),'voice.webm')
  const res=await request(auth,'audio/transcriptions',body,signal)
  const {text}=await res.json() as {text?:string}
  if(typeof text!=='string'||!text.trim()||text.includes(auth.key))throw new UserError('No usable transcript. Please type instead.')
  return text.slice(0,8000)
}
export async function speech(auth:Credentials,text:string,signal:AbortSignal){
  const res=await request(auth,'audio/speech',{model:auth.config.speech,voice:auth.config.speaker,
    input:text.slice(0,4000),response_format:'mp3'},signal)
  const reader=res.body!.getReader(),chunks:Uint8Array[]=[]
  let size=0
  for(;;){
    const {value,done}=await reader.read()
    if(done)break
    size+=value.length
    if(size>12_000_000){await reader.cancel();throw new UserError('Audio response too large. Read the text instead.')}
    chunks.push(value)
  }
  return Buffer.concat(chunks)
}
