const {test}=require('node:test')
const assert=require('node:assert/strict')
const {mkdtempSync,rmSync,readdirSync,readFileSync,writeFileSync,chmodSync}=require('node:fs')
const {join}=require('node:path')
const {tmpdir}=require('node:os')
const {initial}=require('../dist/assistant')

test('agent routes OpenCode CLI chat and coding through approvals and isolated files',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'sidekick-cli-agent-'))
  const workspace=mkdtempSync(join(tmpdir(),'sidekick-cli-work-'))
  const bin=mkdtempSync(join(tmpdir(),'sidekick-cli-bin-'))
  const log=join(dir,'calls.jsonl')
  const script=join(bin,'opencode')
  writeFileSync(script,`#!/usr/bin/env node
const fs=require('node:fs')
const args=process.argv.slice(2)
const input=fs.readFileSync(0,'utf8')
if(process.env.FAKE_OPENCODE_LOG)fs.appendFileSync(process.env.FAKE_OPENCODE_LOG,JSON.stringify({args,input,cwd:process.cwd()})+'\\n')
if(args[0]==='models'){process.stdout.write('opencode/hy4-flash-free\\na/free\\n');process.exit(0)}
const model=args[args.indexOf('--model')+1]||''
if(model.includes('missing')){
  process.stdout.write(JSON.stringify({type:'error',error:{type:'provider.no-route',message:'Model unavailable: '+model}})+'\\n')
  process.exit(0)
}
if(model.includes('quota')){
  process.stdout.write(JSON.stringify({type:'error',error:{type:'provider.free-limit',status:429,message:'Free usage limit reached.'}})+'\\n')
  process.exit(0)
}
const files=JSON.stringify({files:[{name:'index.html',content:'<h1>Approved</h1>'}]})
const text=input.includes('Return ONLY valid JSON')?files:'CLI reply'
process.stdout.write(JSON.stringify({type:'step_start'})+'\\n')
process.stdout.write(JSON.stringify({type:'text',part:{id:'p1',text}})+'\\n')
`,{mode:0o755})
  chmodSync(script,0o755)
  const oldPath=process.env.PATH,oldLog=process.env.FAKE_OPENCODE_LOG
  process.env.PATH=`${bin}:${oldPath}`
  process.env.FAKE_OPENCODE_LOG=log
  t.after(()=>{
    if(oldPath===undefined)delete process.env.PATH
    else process.env.PATH=oldPath
    if(oldLog===undefined)delete process.env.FAKE_OPENCODE_LOG
    else process.env.FAKE_OPENCODE_LOG=oldLog
    rmSync(dir,{recursive:true,force:true})
    rmSync(workspace,{recursive:true,force:true})
    rmSync(bin,{recursive:true,force:true})
  })
  let approve=false
  const events=[],dialogs=[],activities=[]
  const stub={
    app:{getPath:()=>dir},safeStorage:{isEncryptionAvailable:()=>false},
    dialog:{
      showMessageBox:async options=>{dialogs.push(options);return {response:Number(approve)}},
      showOpenDialog:async()=>({canceled:false,filePaths:[workspace]})
    }
  }
  const electronPath=require.resolve('electron')
  require.cache[electronPath]={exports:stub}
  t.after(()=>{
    delete require.cache[electronPath]
    delete require.cache[require.resolve('../dist/agent')]
  })
  const {Agent}=require('../dist/agent')
  const webContents={isDestroyed:()=>false,send:(_,event)=>events.push(event)}
  const agent=new Agent({isDestroyed:()=>false,webContents},a=>activities.push(a),p=>p,()=>true)
  const calls=()=>{
    try{return readFileSync(log,'utf8').trim().split('\n').filter(Boolean).map(line=>JSON.parse(line))}
    catch{return []}
  }
  const runs=()=>calls().filter(call=>call.args[0]==='run')
  const cli={...initial,provider:'opencode',url:'',model:'opencode/hy4-flash-free'}
  const profile=(await agent.handle({type:'save',config:cli,key:''})).profile
  assert.equal(profile.keyState,'cli')
  assert.deepEqual((await agent.handle({type:'models'})).models,['opencode/hy4-flash-free','a/free'])
  approve=false
  assert.equal((await agent.handle({type:'send',text:'hello'})).error,'Cancelled.')
  assert.equal(runs().length,0)
  approve=true
  const chat=await agent.handle({type:'send',text:'hello cli'})
  assert.equal(chat.error,undefined)
  assert.equal(events.filter(e=>e.delta).map(e=>e.delta).join(''),'CLI reply')
  assert.match(dialogs.at(-1).detail,/official OpenCode CLI[\s\S]+opencode\/hy4-flash-free/)
  assert.match(runs()[0].input,/You are Sidekick[\s\S]+User: hello cli/)
  assert(activities.includes('Think')&&activities.includes('Work'))
  assert.match((await agent.handle({type:'mic'})).error,/API-key provider/)
  approve=false
  await agent.handle({type:'save',config:{...cli,model:'opencode/missing-free'},key:''})
  approve=true
  assert.match((await agent.handle({type:'send',text:'hello'})).error,/Model unavailable/)
  await agent.handle({type:'save',config:{...cli,model:'opencode/quota-free'},key:''})
  assert.match((await agent.handle({type:'send',text:'hello'})).error,/free usage limit reached/)
  await agent.handle({type:'save',config:cli,key:''})
  approve=false
  const beforeCoding=runs().length
  assert.equal((await agent.handle({type:'send',text:'build a website'})).error,'Cancelled.')
  assert.equal(runs().length,beforeCoding)
  approve=true
  for(const accept of [false,true]){
    const task=agent.handle({type:'send',text:'build a website'})
    await new Promise(resolve=>{
      const original=webContents.send
      webContents.send=(channel,event)=>{
        original(channel,event)
        if(event.review){webContents.send=original;resolve()}
      }
    })
    assert.equal(readdirSync(workspace).filter(name=>name.startsWith('sidekick-')).length,0)
    await agent.handle({type:'review',accept})
    const result=await task
    if(accept){
      assert.match(result.text,/Created index\.html/)
      const created=readdirSync(workspace).filter(name=>name.startsWith('sidekick-'))
      assert.equal(created.length,1)
      assert.equal(readFileSync(join(workspace,created[0],'index.html'),'utf8'),'<h1>Approved</h1>')
    }else assert.match(result.error,/Discarded/)
  }
  assert.match(runs().at(-1).input,/Return ONLY valid JSON/)
  assert.equal(runs().at(-1).args[runs().at(-1).args.indexOf('--model')+1],'opencode/hy4-flash-free')
  assert(!JSON.stringify(events).includes('apiKey'))
})

test('agent accepts Nemotron-style coding responses with fences and surrounding text',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'sidekick-cli-agent-nem-'))
  const workspace=mkdtempSync(join(tmpdir(),'sidekick-cli-work-nem-'))
  const bin=mkdtempSync(join(tmpdir(),'sidekick-cli-bin-nem-'))
  const script=join(bin,'opencode')
  const bt='`'
  const nemText='Here is the landing page you requested:\n'+bt+bt+bt+'json\n{"files":[{"name":"index.html","content":"<h1>Approved landing page</h1><p>Built by Nemotron</p>"}]}\n'+bt+bt+bt+'\nHope that helps!'
  const fakeCli=`#!/usr/bin/env node
if(process.argv[2]==='models'){
  console.log('opencode/nemotron-3.5-super-vl-free')
}else{
  console.log(JSON.stringify({type:'step_start'}))
  console.log(JSON.stringify({type:'text',part:{id:'p1',text:${JSON.stringify(nemText)}}}))
}
`
  writeFileSync(script,fakeCli,{mode:0o755})
  chmodSync(script,0o755)
  const oldPath=process.env.PATH
  process.env.PATH=`${bin}:${oldPath}`
  t.after(()=>{
    if(oldPath===undefined)delete process.env.PATH
    else process.env.PATH=oldPath
    rmSync(dir,{recursive:true,force:true})
    rmSync(workspace,{recursive:true,force:true})
    rmSync(bin,{recursive:true,force:true})
  })
  let approve=true
  const events=[]
  const stub={
    app:{getPath:()=>dir},safeStorage:{isEncryptionAvailable:()=>false},
    dialog:{
      showMessageBox:async()=>({response:Number(approve)}),
      showOpenDialog:async()=>({canceled:false,filePaths:[workspace]})
    }
  }
  const electronPath=require.resolve('electron')
  require.cache[electronPath]={exports:stub}
  const {Agent}=require('../dist/agent')
  const webContents={isDestroyed:()=>false,send:(_,event)=>events.push(event)}
  const agent=new Agent({isDestroyed:()=>false,webContents},()=>{},p=>p,()=>true)
  const cli={...initial,provider:'opencode',url:'',model:'opencode/nemotron-3.5-super-vl-free'}
  await agent.handle({type:'save',config:cli,key:''})
  const task=agent.handle({type:'send',text:'build a landing page'})
  await new Promise(resolve=>{
    const original=webContents.send
    webContents.send=(channel,event)=>{original(channel,event);if(event.review){webContents.send=original;resolve()}}
  })
  await agent.handle({type:'review',accept:true})
  const result=await task
  assert.equal(result.error,undefined)
  assert.match(result.text,/Created index\.html/)
  const created=readdirSync(workspace).filter(n=>n.startsWith('sidekick-'))
  assert.equal(created.length,1)
  const html=readFileSync(join(workspace,created[0],'index.html'),'utf8')
  assert.equal(html,'<h1>Approved landing page</h1><p>Built by Nemotron</p>')
  delete require.cache[electronPath]
})
