import {spawn} from 'node:child_process'
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {UserError} from './provider'

const MODEL=/^[a-z0-9][a-z0-9_:/.-]{0,126}$/i
const MAX_OUTPUT=2_000_000

export const isFreeModel=(model:string)=>/-(?:free)$/i.test(model)

export function parseModelList(output:string){
  return [...new Set(output.split(/\r?\n/).map(line=>line.trim()).filter(line=>MODEL.test(line)))]
    .sort((a,b)=>Number(isFreeModel(b))-Number(isFreeModel(a))||a.localeCompare(b))
}

// Never echo provider response bodies or CLI stderr to the UI. Only classify
// known failure shapes so the user gets an actionable message.
export function cliError(info:any,model:string){
  const type=String(info?.type??'')
  const message=String(info?.message??info?.error?.message??'')
  const status=Number(info?.status??info?.statusCode??info?.response?.status??0)
  const body=typeof info?.response?.body==='string'?info.response.body:''
  const text=`${type} ${message} ${body}`.toLowerCase()
  if(/no-route|no model|model unavailable|model not found|unknown model|invalid model/.test(text))
    return new UserError(`Model unavailable: ${model}. Choose another model in AI settings or check your OpenCode CLI access.`)
  if(/free-limit|free usage limit/.test(text))
    return new UserError(`OpenCode free usage limit reached for ${model}. Choose another available free model or check your OpenCode account limits.`)
  if(status===429||status===402||/quota|rate.?limit|usage limit|limit reached|insufficient|exceeded|too many requests/.test(text))
    return new UserError(`OpenCode quota or rate limit reached for ${model}. Try another available model or check your OpenCode account limits.`)
  if(status===401||status===403||/unauthori|forbidden|authentication|credential|login|api key|oauth|invalid token/.test(text))
    return new UserError(`OpenCode authentication failed for ${model}. Run "opencode auth login" or choose another available model.`)
  if(/timed out|timeout/.test(text))
    return new UserError(`OpenCode timed out while using ${model}. Check your connection, model and provider quota.`)
  return new UserError(`OpenCode could not complete the request with ${model}. Check that the model is available, your OpenCode login and provider quotas.`)
}

// Keep the user's OpenCode data (authentication) while replacing configuration
// with a private directory that denies tools, MCP servers, plugins and skills.
function isolatedConfig(){
  return {
    update:'disable',snapshots:false,
    permissions:[{action:'*',resource:'*',effect:'deny'}],
    policies:['tool.use','mcp.use','plugin.use','skill.use','websearch.use']
      .map(action=>({action,resource:'*',effect:'deny'}))
  }
}
function cliEnv(configDir:string,stateDir:string):NodeJS.ProcessEnv{
  return {...process.env,
    OPENCODE_CONFIG_DIR:configDir,
    OPENCODE_CONFIG_PROJECT_DISABLE:'1',
    OPENCODE_DISABLE_PROJECT_CONFIG:'1',
    OPENCODE_DISABLE_CLAUDE_CODE:'1',
    OPENCODE_DISABLE_AUTOUPDATE:'1',
    XDG_STATE_HOME:stateDir}
}
async function isolatedRoot(){
  const root=await mkdtemp(join(tmpdir(),'sidekick-opencode-'))
  const configDir=join(root,'config'),stateDir=join(root,'state'),cwd=join(root,'work')
  try{
    await mkdir(configDir,{recursive:true})
    await mkdir(stateDir,{recursive:true})
    await mkdir(cwd,{recursive:true})
    await writeFile(join(configDir,'opencode.json'),JSON.stringify(isolatedConfig()),{mode:0o600})
  }catch(e){
    await rm(root,{recursive:true,force:true}).catch(()=>{})
    throw e
  }
  return {root,configDir,stateDir,cwd}
}

type SpawnOptions={
  signal:AbortSignal;env:NodeJS.ProcessEnv;cwd:string;input?:string
  timeoutMs:number;maxBytes?:number;onSpawn?:()=>void;onChunk?:(chunk:string)=>void
}
function spawnCli(args:string[],options:SpawnOptions){
  const {signal,env,cwd,input='',timeoutMs,maxBytes=MAX_OUTPUT,onSpawn,onChunk}=options
  return new Promise<{code:number|null;stdout:string;stderr:string}>((resolve,reject)=>{
    let child:ReturnType<typeof spawn>
    try{
      child=spawn('opencode',args,{cwd,env,windowsHide:true,stdio:['pipe','pipe','pipe']})
    }catch{
      reject(new UserError('Cannot launch OpenCode. Install the official v2 CLI and check PATH.'))
      return
    }
    let stdout='',stderr='',bytes=0,settled=false
    const finish=(error?:Error,value?:{code:number|null;stdout:string;stderr:string})=>{
      if(settled)return
      settled=true
      clearTimeout(timer)
      signal.removeEventListener('abort',abort)
      if(error)reject(error)
      else resolve(value!)
    }
    const stop=()=>{try{child.kill('SIGKILL')}catch{}}
    const abort=()=>{stop();finish(new UserError('Cancelled.'))}
    const timer=setTimeout(()=>{stop();finish(new UserError('OpenCode timed out. Check your connection, model and provider quota.'))},timeoutMs)
    signal.addEventListener('abort',abort,{once:true})
    if(signal.aborted){abort();return}
    child.once('spawn',()=>{if(!settled)onSpawn?.()})
    child.once('error',()=>finish(new UserError('Cannot launch OpenCode. Install the official v2 CLI and check PATH.')))
    child.stdin!.on('error',()=>{})
    child.stdin!.end(input)
    child.stdout!.setEncoding('utf8')
    child.stdout!.on('data',(chunk:string)=>{
      if(settled)return
      bytes+=Buffer.byteLength(chunk)
      if(bytes>maxBytes){stop();finish(new UserError('OpenCode response exceeded the size limit.'));return}
      stdout+=chunk
      if(onChunk){
        try{onChunk(chunk)}catch(e){stop();finish(e instanceof Error?e:new UserError('OpenCode failed.'))}
      }
    })
    child.stderr!.setEncoding('utf8')
    child.stderr!.on('data',(chunk:string)=>{if(!settled&&stderr.length<100_000)stderr+=chunk})
    child.once('close',code=>{
      if(settled)return
      finish(undefined,{code,stdout,stderr})
    })
  })
}

export async function listOpenCodeModels(signal=AbortSignal.timeout(20000)){
  const dirs=await isolatedRoot()
  try{
    const result=await spawnCli(['models','--standalone','--log-level','none'],{
      signal,env:cliEnv(dirs.configDir,dirs.stateDir),cwd:dirs.cwd,timeoutMs:20000,maxBytes:500_000
    })
    if(result.code!==0)throw cliError({type:'exit',message:result.stderr},'the selected model')
    return parseModelList(result.stdout)
  }finally{await rm(dirs.root,{recursive:true,force:true,maxRetries:3})}
}

export async function runOpenCode(options:{
  model:string;prompt:string;signal:AbortSignal;onText?:(delta:string)=>void
  progress?:(status:string)=>void;timeoutMs?:number;maxBytes?:number
}){
  const {model,prompt,signal,onText,progress,timeoutMs=120000,maxBytes=MAX_OUTPUT}=options
  const dirs=await isolatedRoot()
  const parts=new Map<string,string>()
  const order:string[]=[]
  let pending='',received=0
  const line=(raw:string)=>{
    if(!raw.trim())return
    let event:any
    try{event=JSON.parse(raw)}catch{return}
    if(event?.type==='error')throw cliError(event.error??event,model)
    if(event?.type!=='text')return
    const value=typeof event.part?.text==='string'?event.part.text:typeof event.text==='string'?event.text:''
    if(!value)return
    const id=String(event.part?.id??event.part?.messageID??`part-${order.length}`)
    if(!parts.has(id)){
      order.push(id);parts.set(id,value);onText?.(value)
      return
    }
    const previous=parts.get(id)!
    if(value.startsWith(previous)){
      parts.set(id,value)
      const delta=value.slice(previous.length)
      if(delta)onText?.(delta)
    }else if(value.length>previous.length){
      parts.set(id,value)
      const delta=value.slice(previous.length)
      if(delta)onText?.(delta)
    }
  }
  try{
    const result=await spawnCli([
      'run','--standalone','--format','json','--log-level','none','--archived','--model',model
    ],{
      signal,env:cliEnv(dirs.configDir,dirs.stateDir),cwd:dirs.cwd,input:prompt,
      timeoutMs,maxBytes,onSpawn:()=>progress?.('OpenCode started · generating'),
      onChunk:chunk=>{
        received+=Buffer.byteLength(chunk)
        progress?.(`OpenCode · ${received} bytes received`)
        pending+=chunk
        const lines=pending.split(/\r?\n/)
        pending=lines.pop()!
        for(const value of lines)line(value)
      }
    })
    if(result.code!==0)throw cliError({type:'exit',message:result.stderr},model)
    if(pending)line(pending)
    return {text:order.map(id=>parts.get(id)!).join('')}
  }finally{await rm(dirs.root,{recursive:true,force:true,maxRetries:3})}
}

export async function opencodeChat(model:string,prompt:string,signal:AbortSignal,emit:(delta:string)=>void){
  const {text}=await runOpenCode({model,prompt,signal,onText:emit,timeoutMs:120000,maxBytes:MAX_OUTPUT})
  if(!text.trim())throw new UserError('OpenCode returned no text.')
  if(text.length>128000)throw new UserError('OpenCode response exceeded the size limit.')
  return text
}
