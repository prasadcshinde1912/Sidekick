import {spawn} from 'node:child_process'
import {mkdtemp,realpath,rm,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Credentials,UserError} from './provider'
import {runOpenCode} from './opencode'

export type Files=ReadonlyArray<{name:string;content:string}>

// Strip markdown fences and extract the first top-level JSON object from model
// output. OpenCode may wrap the JSON in ```fences, prepend reasoning text, or
// split the response across multiple text events, so we cannot assume the
// whole string is valid JSON.
function extractJSON(text:string):any|null{
  let depth=0,start=-1,inString=false,escape=false
  for(let i=0;i<text.length;i++){
    const ch=text[i]
    if(inString){
      if(escape)escape=false
      else if(ch==='\\')escape=true
      else if(ch==='"')inString=false
      continue
    }
    if(ch==='"'){inString=true;continue}
    if(ch==='{'){if(depth===0)start=i;depth++}
    else if(ch==='}'){depth--;if(depth===0&&start>=0){
      const slice=text.slice(start,i+1)
      try{return JSON.parse(slice)}catch{return null}
    }}
  }
  return null
}

function repairJSON(text:string):any|null{
  // Bounded repair: drop trailing commas before closing brackets/braces.
  const fixed=text.replace(/,\s*([}\]])/g,'$1')
  try{return JSON.parse(fixed)}catch{return null}
}

export function parseFiles(output:string):Files{
  const invalid=new UserError('OpenCode did not return a supported file set. Nothing was saved.')
  let cleaned=output.trim()
  // Strip fences wherever they appear (not only at the very start/end).
  cleaned=cleaned.replace(/^```(?:json)?\s*/m,'').replace(/\s*```$/m,'').trim()
  let parsed:any
  try{parsed=JSON.parse(cleaned)}catch{
    parsed=extractJSON(cleaned)||repairJSON(cleaned)
    if(!parsed)throw invalid
  }
  const files=parsed?.files
  if(!Array.isArray(files)||!files.length||files.length>12)throw invalid
  const seen=new Set<string>()
  return files.map(file=>{
    if(typeof file?.name!=='string'||!/^[a-z0-9_-]{1,64}\.(html|css|js|ts|jsx|tsx|py|md|txt|json)$/i.test(file.name)
      ||/^(con|nul|aux|prn|com[0-9]|lpt[0-9])\./i.test(file.name)||seen.has(file.name.toLowerCase())||
      typeof file.content!=='string'||file.content.length>100000||file.content.includes('\0'))throw invalid
    seen.add(file.name.toLowerCase())
    return {name:file.name,content:file.content}
  })
}
export async function publish(workspace:string,files:Files,progress:(s:string)=>void){
  if(await realpath(workspace)!==workspace)throw new UserError('Workspace changed. Choose it again.')
  const dir=await mkdtemp(join(workspace,'sidekick-'))
  for(const file of files){
    await writeFile(join(dir,file.name),file.content,{flag:'wx',mode:0o600})
    progress(`Created ${file.name}`)
  }
  return dir
}

// Run in a new location, with its own home and no workspace files. OpenCode
// proposes text; only the host can materialize a reviewed set of new files.
export async function generate(auth:Credentials,prompt:string,signal:AbortSignal,progress:(s:string)=>void){
  const instructions=`Create a new project for the request below. No tools. Return ONLY valid JSON: {"files":[{"name":"index.html","content":"..."}]}. Use up to 12 flat files, simple filenames, extensions html css js ts jsx tsx py md txt json. For websites include index.html, no external resources. Never request credentials.\nRequest: ${prompt}`
  if(auth.config.provider==='opencode'){
    const {text}=await runOpenCode({
      model:auth.config.model,prompt:instructions,signal,progress,timeoutMs:180000,maxBytes:2_000_000
    })
    return parseFiles(text)
  }
  const dir=await mkdtemp(join(tmpdir(),'sidekick-code-'))
  try{
    const model=auth.config.model
    const config={
      update:'disable',snapshots:false,
      permissions:[{action:'*',resource:'*',effect:'deny'}],
      policies:['tool.use','mcp.use','plugin.use','skill.use'].map(action=>({action,resource:'*',effect:'deny'})),
      providers:{sidekick:{name:'Sidekick',env:['SIDEKICK_PROVIDER_KEY'],package:'@opencode/ai/providers/openai-compatible',
        settings:{baseURL:auth.config.url},models:{[model]:{name:model}}}},
      model:`sidekick/${model}`
    }
    await writeFile(join(dir,'opencode.json'),JSON.stringify(config),{mode:0o600})
    const env:NodeJS.ProcessEnv={PATH:process.env.PATH,HOME:dir,USERPROFILE:dir,
      XDG_CONFIG_HOME:join(dir,'config'),XDG_STATE_HOME:join(dir,'state'),XDG_DATA_HOME:join(dir,'data'),
      XDG_CACHE_HOME:join(dir,'cache'),TMPDIR:dir,TMP:dir,TEMP:dir,APPDATA:dir,LOCALAPPDATA:dir,
      SIDEKICK_PROVIDER_KEY:auth.key,SystemRoot:process.env.SystemRoot}
    const args=['run','--standalone','--format','json','--log-level','none','--model',config.model]
    const raw=await new Promise<string>((resolve,reject)=>{
      const child=spawn('opencode',args,{cwd:dir,env,windowsHide:true,stdio:['pipe','pipe','ignore']})
      let output='',timedOut=false
      const stop=()=>{child.kill('SIGKILL')}
      const timer=setTimeout(()=>{timedOut=true;stop()},180000)
      signal.addEventListener('abort',stop,{once:true})
      if(signal.aborted)stop()
      child.on('spawn',()=>progress('OpenCode started · generating files'))
      child.stdin.on('error',()=>{})
      child.stdin.end(instructions)
      child.stdout.setEncoding('utf8').on('data',(chunk:string)=>{
        output+=chunk
        if(output.length>2_000_000)stop()
        else progress(`OpenCode · ${Buffer.byteLength(output)} bytes received`)
      })
      child.once('error',()=>reject(new UserError('Cannot launch OpenCode. Install the v2 CLI and check PATH.')))
      child.once('close',code=>{
        clearTimeout(timer)
        signal.removeEventListener('abort',stop)
        if(timedOut||code!==0||output.includes(auth.key))reject(new UserError('OpenCode failed. Check your v2 CLI, model, key and connection.'))
        else resolve(output)
      })
    })
    let text=''
    for(const line of raw.split('\n')){
      if(!line.trim())continue
      const event=JSON.parse(line)
      if(event.type==='text')text+=event.part?.text??event.text??''
      if(event.type==='error')throw new UserError('OpenCode rejected the request. Check the provider and model.')
    }
    return parseFiles(text)
  }finally{await rm(dir,{recursive:true,force:true,maxRetries:3})}
}
