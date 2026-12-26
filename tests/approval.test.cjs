// Main-process contract with temporary user data, deterministic dialog decisions
// and no network access. The actual OpenCode subprocess is tested separately.
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {mkdtempSync,rmSync,readdirSync}=require('node:fs')
const {join}=require('node:path')
const {tmpdir}=require('node:os')
const {randomUUID}=require('node:crypto')
const {initial}=require('../dist/assistant')

test('agent gates model, message, workspace and file operations',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'sidekick-approvals-'))
  t.after(()=>rmSync(dir,{recursive:true}))
  const key=randomUUID(),events=[],requests=[],dialogs=[],activities=[]
  let approve=false
  const stub={
    app:{getPath:()=>dir},safeStorage:{isEncryptionAvailable:()=>false},
    dialog:{
      showMessageBox:async options=>{dialogs.push(options);return {response:Number(approve)}},
      showOpenDialog:async()=>({canceled:false,filePaths:[dir]})
    }
  }
  const path=require.resolve('electron')
  require.cache[path]={exports:stub}
  t.after(()=>delete require.cache[path])
  const {Agent}=require('../dist/agent')
  const webContents={isDestroyed:()=>false,send:(_,e)=>events.push(e)}
  const agent=new Agent({isDestroyed:()=>false,webContents},a=>activities.push(a),p=>p,()=>true)
  const send=text=>agent.handle({type:'send',text})
  t.mock.method(global,'fetch',async(url,options)=>{
    requests.push(url)
    if(url.startsWith('https://graph.facebook.com/')){
      assert.equal(JSON.parse(options.body).text.body,'Hello')
      return Response.json({messages:[{id:'fixture'}]})
    }
    return new Response('data: {"choices":[{"delta":{"content":"नमस्ते"}}]}\n\ndata: [DONE]\n\n')
  })
  await agent.handle({type:'save',config:{...initial,language:'hi'},key})
  assert.equal((await send('walk left')).text,'Walk left')
  assert.equal((await send('test')).error,'Cancelled.')
  assert.equal((await send('open calculator')).error,'Cancelled.')
  assert.equal(requests.length,0)
  approve=true
  await send('test')
  assert(events.some(e=>e.delta==='नमस्ते'))
  assert(activities.includes('Think')&&activities.includes('Work'))
  await agent.handle({type:'whatsapp',account:{version:'v23.0',phoneId:'123456',contacts:'Ada = +12025550123'},token:randomUUID()})
  approve=false
  const message='Open WhatsApp, find Ada, send Hello'
  assert.equal((await send(message)).error,'Cancelled.')
  assert.match(dialogs.at(-1).detail,/Ada · \+12025550123[\s\S]+Hello$/)
  assert.equal(requests.length,1)
  approve=true
  assert.match((await send(message)).text,/Delivery is unconfirmed/)
  assert.equal(requests.length,2)
  const generation=t.mock.method(require('../dist/coding'),'generate',async()=>[{name:'index.html',content:'example'}])
  approve=false
  await send('build a website')
  assert.equal(generation.mock.callCount(),0)
  approve=true
  for(const accept of [false,true]){
    const task=send('build a website')
    await new Promise(resolve=>{
      const original=webContents.send
      webContents.send=(channel,e)=>{
        original(channel,e)
        if(e.review){webContents.send=original;resolve()}
      }
    })
    assert.equal(readdirSync(dir).filter(p=>p.startsWith('sidekick-')).length,0)
    await agent.handle({type:'review',accept})
    const result=await task
    if(accept)assert.match(result.text,/Created index.html/)
    else assert.match(result.error,/Discarded/)
  }
  assert(!JSON.stringify([events,dialogs]).includes(key))
})
