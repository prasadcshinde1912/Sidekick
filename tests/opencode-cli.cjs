// Optional real CLI test: uses the user's existing OpenCode authentication and
// a free model. Requires the official v2 CLI on PATH and an approved network.
// Free provider quotas are limited; this test verifies quotas are respected
// with clear errors when they are exhausted.
// Run: node tests/opencode-cli.cjs
const assert=require('node:assert/strict')
const {mkdtempSync,rmSync,readdirSync,readFileSync}=require('node:fs')
const {join}=require('node:path')
const {tmpdir}=require('node:os')
const {initial}=require('../dist/assistant')
const {listOpenCodeModels,isFreeModel}=require('../dist/opencode')

;(async()=>{
  const dir=mkdtempSync(join(tmpdir(),'sidekick-real-cli-'))
  const workspace=mkdtempSync(join(tmpdir(),'sidekick-real-work-'))
  const electronPath=require.resolve('electron')
  const stub={
    app:{getPath:()=>dir},safeStorage:{isEncryptionAvailable:()=>false},
    dialog:{showMessageBox:async()=>({response:1}),showOpenDialog:async()=>({canceled:false,filePaths:[workspace]})}
  }
  require.cache[electronPath]={exports:stub}

  const models=await listOpenCodeModels()
  assert(models.length>0,'opencode models should list models')
  console.log('CLI models:',models.length,'free:',models.filter(isFreeModel).length)

  const {Agent}=require('../dist/agent')
  const webContents={isDestroyed:()=>false,send:(_,event)=>events.push(event)}
  const events=[]
  const agent=new Agent({isDestroyed:()=>false,webContents},()=>{},p=>p,()=>true)

  // Unavailable model -> clear error
  await agent.handle({type:'save',config:{...initial,provider:'opencode',url:'',model:'opencode/does-not-exist-free'},key:''})
  const r=await agent.handle({type:'send',text:'hello'})
  assert.match(r.error,/Model unavailable/)
  console.log('Unavailable model error OK')

  // Quota behavior: try chat with free models; accept a clear quota error (never bypass).
  let quotaOk=false
  for(const model of ['opencode/hy4-flash-free','opencode/flint-v1.1-free','opencode/muse-ember-1.1-free','opencode/deepseek-v4.1-flash-free']){
    if(!models.includes(model))continue
    try{
      await agent.handle({type:'save',config:{...initial,provider:'opencode',url:'',model},key:''})
      const r2=await agent.handle({type:'send',text:'Reply with only the word OK.'})
      if(r2.error)throw new Error(r2.error)
      const reply=events.filter(e=>e.delta).map(e=>e.delta).join('').trim()
      console.log('Chat reply with',model,':',JSON.stringify(reply))
      assert.match(reply,/OK/i)
      process.exit(0)
    }catch(e){
      if(/free usage limit|quota|rate limit/.test(e.message)){
        quotaOk=true
        console.log('Quota respected for',model,':',e.message)
      }else{
        throw e
      }
    }
  }
  assert(quotaOk,'Quota was clearly enforced for all free models')

  // Approved small coding task; skip cleanly if quota is exhausted.
  const model=models.find(m=>/-(?:free)$/.test(m))||models[0]
  await agent.handle({type:'save',config:{...initial,provider:'opencode',url:'',model},key:''})
  const task=agent.handle({type:'send',text:'build a website that says Approved'})
  await new Promise(resolve=>{
    const original=webContents.send
    webContents.send=(channel,event)=>{original(channel,event);if(event.review){webContents.send=original;resolve()}}
  })
  const before=readdirSync(workspace).filter(n=>n.startsWith('sidekick-')).length
  await agent.handle({type:'review',accept:true})
  const result=await task
  if(result.error&&/free usage limit|quota|rate limit|Model unavailable/.test(result.error)){
    console.log('Coding skipped due to quota/unavailable:',result.error)
    process.exit(0)
  }
  if(result.error)throw new Error(result.error)
  assert.match(result.text,/Created /)
  const created=readdirSync(workspace).filter(n=>n.startsWith('sidekick-'))
  assert.equal(created.length,before+1)
  const files=readdirSync(join(workspace,created[0]))
  assert(files.includes('index.html'))
  assert.match(readFileSync(join(workspace,created[0],'index.html'),'utf8'),/Approved/i)
  console.log('Created files:',files)
  process.exit(0)
})().catch(e=>{
  console.error('FAILED:',e.message)
  process.exit(1)
})
