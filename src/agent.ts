import {app,BrowserWindow,dialog,safeStorage} from 'electron'
import {spawn} from 'node:child_process'
import {realpath} from 'node:fs/promises'
import {join} from 'node:path'
import {Activity,intent,Notice,Request,Result,WhatsApp,initial} from './assistant'
import {contacts,delivery,sendWhatsApp} from './whatsapp'
import {readFileSync,writeFileSync} from 'node:fs'
import {Message,reply,speech,transcribe,UserError,Vault} from './provider'
import {generate,publish} from './coding'
import {isFreeModel,listOpenCodeModels,opencodeChat} from './opencode'
import type {Pose} from './model'

function cliPrompt(system:string,history:Message[],text:string){
  const lines=[system,'']
  for(const item of history)lines.push(`${item.role==='assistant'?'Assistant':'User'}: ${item.content}`,'')
  lines.push(`User: ${text}`,'','Assistant:')
  return lines.join('\n')
}

export function calculator(){
  const launchers:Record<string,string[]>={
    linux:['/usr/bin/gnome-calculator','/usr/bin/kcalc','/usr/bin/galculator','/usr/bin/xcalc'],
    darwin:['/usr/bin/open'],win32:[join(process.env.SystemRoot||'C:\\Windows','System32','calc.exe')]
  }
  return new Promise<void>((resolve,reject)=>{
    const options=[...(launchers[process.platform]||[])]
    function next(){
      const bin=options.shift()
      if(!bin)return reject(new UserError('No supported calculator found on this computer.'))
      const child=spawn(bin,process.platform==='darwin'?['-a','Calculator']:[],{stdio:'ignore',shell:false})
      child.once('error',next)
      child.once('spawn',()=>{child.unref();resolve()})
    }
    next()
  })
}

export class Agent {
  private vault=new Vault(join(app.getPath('userData'),'provider.json'),safeStorage)
  private messaging=new Vault(join(app.getPath('userData'),'whatsapp-key.json'),safeStorage)
  private contactsFile=join(app.getPath('userData'),'contacts.json')
  private account:WhatsApp={phoneId:'',version:'v23.0',contacts:''}
  private history:Message[]=[]
  private current?:AbortController
  private review?:(accept:boolean)=>void
  private micUntil=0
  private lastReply=''
  constructor(private window:BrowserWindow,private activity:(a?:Activity,status?:string)=>void,
    private move:(pose:Pose)=>string,private visible:()=>boolean){
    try{
      const data=JSON.parse(readFileSync(this.contactsFile,'utf8'))
      contacts(data)
      this.account={phoneId:data.phoneId,version:data.version,contacts:data.contacts}
    }catch{/* Optional contact book. */}
  }
  private dialogActive=false
  get pending(){return this.dialogActive}
  private result(text:string){
    this.lastReply=text
    return {text,spoken:this.vault.profile().voice}
  }
  private notify(event:Notice){
    if(!this.window.isDestroyed()&&!this.window.webContents.isDestroyed())this.window.webContents.send('notice',event)
  }
  private status(status:string,activity?:Activity){
    this.activity(activity,status)
    this.notify({status})
  }
  micAllowed(){return Date.now()<this.micUntil&&this.visible()}
  cancel(){
    this.micUntil=0
    this.current?.abort()
    this.review?.(false)
    this.activity()
  }
  private async approve(message:string,detail:string,label:string,signal:AbortSignal){
    signal.throwIfAborted()
    this.status('Approval needed')
    this.dialogActive=true
    try{
      const result=await dialog.showMessageBox({type:'question',buttons:['Cancel',label],defaultId:0,cancelId:0,message,detail})
      if(result.response!==1||signal.aborted)throw new UserError('Cancelled.')
    }finally{this.dialogActive=false}
  }
  async handle(r:Request):Promise<Result>{
    if(!r||typeof r!=='object')return {error:'Invalid request.'}
    if(r.type==='profile')return {profile:this.vault.profile()}
    if(r.type==='cancel'){this.cancel();return {}}
    if(r.type==='review'){this.review?.(r.accept===true);return {}}
    if(r.type==='models'){
      try{return {models:await listOpenCodeModels()}}
      catch(e){return {error:e instanceof UserError?e.message:'Could not list OpenCode models. Check the official CLI and login.'}}
    }
    if(r.type==='listening'||r.type==='speaking'){
      if(r.type==='listening'&&!r.active)this.micUntil=0
      if(!this.current)this.status(r.active?r.type==='speaking'?'Speaking':'Listening':'',r.active?r.type==='speaking'?'Speak':'Listen':undefined)
      return {}
    }
    if(this.current)return {error:'A request is still running.'}
    const job=this.current=new AbortController()
    const {signal}=job
    let failure=''
    try{
      if(r.type==='whatsapp'){
        if(r.account){
          if(!r.account.phoneId){
            this.messaging.save(initial,'',true)
            this.account={phoneId:'',version:'v23.0',contacts:''}
          }else{
            const {phoneId,version,contacts:book}=r.account
            contacts(r.account)
            if(typeof phoneId!=='string'||typeof version!=='string')throw new UserError('Invalid account.')
            this.messaging.save({...initial,provider:'compatible',url:`https://graph.facebook.com/${version}/${phoneId}`},r.token||'')
            this.account={phoneId,version,contacts:book}
          }
          writeFileSync(this.contactsFile,JSON.stringify(this.account),{mode:0o600})
        }
        return {account:{...this.account,keyState:this.messaging.profile().keyState}}
      }
      if(r.type==='clear'||r.type==='save'||r.type==='forget'){
        const profile=r.type==='clear'?this.vault.profile():r.type==='save'?this.vault.save(r.config,r.key):this.vault.save(this.vault.profile(),'',true)
        this.history=[]
        this.lastReply=''
        this.notify({reset:true})
        return {profile}
      }
      if(r.type==='test'){
        const auth=this.vault.resolve(r.config,r.key)
        if(auth.config.provider==='opencode'){
          const model=auth.config.model
          await this.approve('Test this model?',
            `Send a short test through the official OpenCode CLI using ${model}. ${isFreeModel(model)?'This is a free model; provider quotas and usage limits still apply.':'Provider usage may apply.'}`,
            'Test',signal)
          this.status('Testing model…','Think')
          await opencodeChat(model,'Reply with only OK.',signal,()=>{})
          return {text:'Connected. The selected model returned a reply through the official OpenCode CLI.'}
        }
        await this.approve('Test this model?',`Send a short test to ${auth.config.url} using ${auth.config.model}. Usage charges may apply.`,'Test',signal)
        this.status('Testing model…','Think')
        await reply(auth,[{role:'user',content:'Reply with only OK.'}],signal,()=>{})
        return {text:'Connected. The selected model returned a streaming reply.'}
      }
      if(r.type==='mic'){
        if(this.vault.resolve().config.provider==='opencode')throw new UserError('Voice input requires an API-key provider in AI settings.')
        this.micUntil=Date.now()+15000
        return {}
      }
      if(r.type==='transcribe'){
        const auth=this.vault.resolve()
        if(auth.config.provider==='opencode')throw new UserError('Voice transcription requires an API-key provider in AI settings.')
        if(!(r.audio instanceof Uint8Array)||!r.audio.length||r.audio.length>4_000_000)throw new UserError('Recording unavailable or too large. Please type instead.')
        await this.approve('Transcribe recording?',`Send this recording to ${auth.config.url} for transcription. Review the text before sending.`,'Transcribe',signal)
        this.status('Transcribing…','Think')
        return {text:await transcribe(auth,r.audio,signal)}
      }
      if(r.type==='read'&&this.lastReply){
        const auth=this.vault.resolve()
        if(auth.config.provider==='opencode')throw new UserError('Cloud speech requires an API-key provider in AI settings.')
        await this.approve('Use cloud speech?',`A local voice is unavailable. Send the following text to ${auth.config.url} for speech synthesis?\n\n${this.lastReply.slice(0,4000)}`,'Use speech',signal)
        this.status('Requesting audio…','Think')
        return {audio:await speech(auth,this.lastReply,signal)}
      }
      if(r.type!=='send'||typeof r.text!=='string'||!r.text.trim()||r.text.length>8000)throw new UserError('Enter a message of up to 8,000 characters.')
      const text=r.text.trim(),command=intent(text)
      if(command==='Walk left'||command==='Walk right'||command==='Idle'||command==='Dance')return {text:this.move(command)}
      if(command==='whatsapp'){
        if(!this.account.phoneId)throw new UserError('Configure WhatsApp Business Cloud API and contacts in AI settings first.')
        const item=delivery(text,this.account)
        const {key}=this.messaging.resolve({...initial,provider:'compatible',url:`https://graph.facebook.com/${this.account.version}/${this.account.phoneId}`})
        await this.approve('Send via WhatsApp Business?',`From phone ID ${this.account.phoneId}\nTo: ${item.name} · ${item.number}\n\nExact message:\n${item.message}`,'Send once',signal)
        this.status('Sending to WhatsApp…','Work')
        try{return this.result(await sendWhatsApp(this.account,key,item,signal))}
        catch(e){
          failure=e instanceof UserError?e.message:'Send outcome unknown. Check WhatsApp before retrying.'
          return {error:failure}
        }
      }
      if(command==='calculator'){
        await this.approve('Open Calculator?','Launch the system calculator on this computer.','Open',signal)
        this.status('Launching Calculator…','Work')
        await calculator()
        return this.result('Calculator launch requested.')
      }
      const auth=this.vault.resolve(),{url,model,language,voice}=auth.config
      if(auth.key&&text.includes(auth.key))throw new UserError('Remove the API key from your message.')
      const cli=auth.config.provider==='opencode'
      if(command==='code'){
        this.status('Choose a workspace')
        this.dialogActive=true
        const result=await dialog.showOpenDialog({title:'Choose a workspace for the new project',properties:['openDirectory']})
        this.dialogActive=false
        if(result.canceled||signal.aborted)throw new UserError('Cancelled.')
        const workspace=await realpath(result.filePaths[0])
        const plan=cli
          ?`1. Send this task through the official OpenCode CLI using ${model}.\n2. Generate new files in isolation with tools, MCP servers, plugins and skills denied.\n3. Review every file before creating a new folder in ${workspace}.\n\nNo shell commands, installs, deployment or overwrites.\n\nTask: ${text}`
          :`1. Send this task through OpenCode to ${url} (${model}).\n2. Generate new files in isolation. No existing workspace files are sent.\n3. Review every file before creating a new folder in ${workspace}.\n\nNo shell commands, installs, deployment or overwrites.\n\nTask: ${text}`
        this.status('Waiting for plan approval')
        await this.approve('Approve coding plan?',plan,'Generate',signal)
        this.status('Starting OpenCode…','Work')
        const files=await generate(auth,text,signal,status=>this.status(status,'Work'))
        signal.throwIfAborted()
        this.status('Review the proposed files')
        const approved=await new Promise<boolean>(resolve=>{
          this.review=resolve
          this.notify({review:`New folder in ${workspace}\n\n${files.map(f=>`── ${f.name} ──\n${f.content}`).join('\n\n')}`})
        })
        this.review=undefined
        if(!approved||signal.aborted)throw new UserError('Discarded. No project files written.')
        this.status('Saving approved files…','Work')
        const dir=await publish(workspace,files,status=>this.status(status,'Work'))
        return this.result(`Created ${files.map(f=>f.name).join(', ')} in ${dir}. No code was executed.`)
      }
      const free=isFreeModel(model)
      await this.approve('Send to provider?',cli
        ?`Send your message and ${this.history.length} previous chat messages through the official OpenCode CLI using ${model}. ${free?'This is a free model; provider quotas and usage limits apply.':'Provider usage may apply.'}`
        :`Send your message and ${this.history.length} previous chat messages to ${url} using ${model}. Usage charges may apply.`,'Send',signal)
      const user:Message={role:'user',content:text}
      const system=`Reply in ${{en:'English',hi:'Hindi',mr:'Marathi'}[language]}. You are Sidekick. You have no access to tools or the desktop. Do not claim to perform actions.`
      this.status('Waiting for model…','Think')
      let started=false
      const onDelta=(delta:string)=>{
        if(!started){this.status('Receiving reply…','Work');started=true}
        this.notify({delta})
      }
      const response=cli
        ?await opencodeChat(model,cliPrompt(system,this.history,text),signal,onDelta)
        :await reply(auth,[{role:'system',content:system},...this.history,user],signal,onDelta)
      this.lastReply=response
      this.history.push(user,{role:'assistant',content:response})
      this.history=this.history.slice(-12)
      return {spoken:voice}
    }catch(e){
      failure=signal.aborted?'Cancelled.':e instanceof UserError?e.message:'Operation failed. Check your provider, connection and local permissions.'
      return {error:failure}
    }finally{
      this.current=undefined
      this.dialogActive=false
      if(this.micUntil<=Date.now())this.micUntil=0
      this.status('')
      if(failure&&r.type==='send')this.activity(undefined,failure)
    }
  }
}
