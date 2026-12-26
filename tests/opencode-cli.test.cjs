const {test}=require('node:test')
const assert=require('node:assert/strict')
const {mkdtempSync,writeFileSync,readFileSync,existsSync,chmodSync,rmSync}=require('node:fs')
const {join}=require('node:path')
const {tmpdir}=require('node:os')
const {randomUUID}=require('node:crypto')
const {initial}=require('../dist/assistant')
const {Vault,normalize,UserError}=require('../dist/provider')
const {cliError,isFreeModel,listOpenCodeModels,parseModelList,opencodeChat,runOpenCode}=require('../dist/opencode')
const {parseFiles}=require('../dist/coding')

test('OpenCode CLI config needs no API key and keeps API-key modes intact',t=>{
  const dir=mkdtempSync(join(tmpdir(),'sidekick-cli-config-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'provider.json'),key=randomUUID()
  const vault=new Vault(file,{isEncryptionAvailable:()=>false})
  const cli={...initial,provider:'opencode',url:'',model:'opencode/hy4-flash-free'}
  const profile=vault.save(cli,'')
  assert.equal(profile.keyState,'cli')
  assert.equal(profile.url,'')
  assert.deepEqual(vault.resolve(),{config:normalize(cli),key:''})
  assert(!readFileSync(file,'utf8').includes('"encrypted"'))
  assert.equal(vault.save(initial,key).keyState,'session')
  assert.equal(vault.save(cli,'').keyState,'cli')
  assert.equal(vault.resolve().key,'')
  assert.throws(()=>normalize({...cli,model:''}))
  assert.throws(()=>normalize({...initial,provider:'compatible',url:'http://example.org'}))
})

test('CLI errors distinguish unavailable models, quotas and authentication',()=>{
  assert.equal(isFreeModel('opencode/hy4-flash-free'),true)
  assert.equal(isFreeModel('opencode/big-pickle'),false)
  const models=parseModelList('b/paid\na/free\nopencode/hy4-flash-free\nbad model\na/free\n')
  assert.deepEqual(models,['opencode/hy4-flash-free','a/free','b/paid'])
  assert.match(cliError({type:'provider.no-route',message:'Model unavailable: x/y'},'x/y').message,/Model unavailable/)
  assert.match(cliError({type:'provider.free-limit',status:429,message:'Free usage limit reached.'},'opencode/hy4-flash-free').message,/free usage limit reached/)
  assert.match(cliError({type:'provider.error',status:429,message:'Too many requests'},'x/y').message,/quota or rate limit/)
  assert.match(cliError({type:'provider.error',status:401,message:'Unauthorized'},'x/y').message,/authentication failed/)
  const hidden=cliError({type:'provider.error',status:400,message:'bad',response:{body:'secret-token-value'}},'x/y')
  assert(hidden instanceof UserError)
  assert(!hidden.message.includes('secret-token-value'))
})

test('official CLI adapter lists, streams and cancels with isolated deny policies',async t=>{
  const bin=mkdtempSync(join(tmpdir(),'sidekick-fake-opencode-'))
  const log=join(bin,'calls.jsonl')
  const oldPath=process.env.PATH
  const oldLog=process.env.FAKE_OPENCODE_LOG
  const script=join(bin,'opencode')
  writeFileSync(script,`#!/usr/bin/env node
const fs=require('node:fs')
const args=process.argv.slice(2)
const input=fs.readFileSync(0,'utf8')
const configDir=process.env.OPENCODE_CONFIG_DIR||''
let config=null
try{config=JSON.parse(fs.readFileSync(configDir+'/opencode.json','utf8'))}catch{}
if(process.env.FAKE_OPENCODE_LOG)fs.appendFileSync(process.env.FAKE_OPENCODE_LOG,JSON.stringify({args,input,cwd:process.cwd(),configDir,config,state:process.env.XDG_STATE_HOME})+'\\n')
if(args[0]==='models'){
  process.stdout.write('z/paid\\na/free\\nopencode/hy4-flash-free\\nopencode/hy4-flash-free\\ninvalid model\\n')
  process.exit(0)
}
const model=args[args.indexOf('--model')+1]||''
if(model.includes('missing')){
  process.stdout.write(JSON.stringify({type:'error',error:{type:'provider.no-route',message:'Model unavailable: '+model}})+'\\n')
  process.exit(0)
}
if(model.includes('quota')){
  process.stdout.write(JSON.stringify({type:'error',error:{type:'provider.free-limit',status:429,message:'Free usage limit reached.'}})+'\\n')
  process.exit(0)
}
if(model.includes('hang')){
  process.stdout.write(JSON.stringify({type:'step_start'})+'\\n')
  setTimeout(()=>process.exit(0),10000)
  return
}
process.stdout.write(JSON.stringify({type:'step_start'})+'\\n')
process.stdout.write(JSON.stringify({type:'text',part:{id:'p1',text:'Hello'}})+'\\n')
process.stdout.write(JSON.stringify({type:'text',part:{id:'p1',text:'Hello world'}})+'\\n')
process.stdout.write(JSON.stringify({type:'text',part:{id:'p2',text:'!'}})+'\\n')
`,{mode:0o755})
  chmodSync(script,0o755)
  process.env.PATH=`${bin}:${oldPath}`
  process.env.FAKE_OPENCODE_LOG=log
  t.after(()=>{
    if(oldPath===undefined)delete process.env.PATH
    else process.env.PATH=oldPath
    if(oldLog===undefined)delete process.env.FAKE_OPENCODE_LOG
    else process.env.FAKE_OPENCODE_LOG=oldLog
    rmSync(bin,{recursive:true,force:true})
  })
  const models=await listOpenCodeModels()
  assert.deepEqual(models,['opencode/hy4-flash-free','a/free','z/paid'])
  let received=''
  const text=await opencodeChat('opencode/hy4-flash-free','hello cli',new AbortController().signal,delta=>{received+=delta})
  assert.equal(text,'Hello world!')
  assert.equal(received,text)
  const calls=readFileSync(log,'utf8').trim().split('\n').map(line=>JSON.parse(line))
  const run=calls.find(call=>call.args[0]==='run')
  assert(run.args.includes('--standalone')&&run.args.includes('--format')&&run.args.includes('json')&&run.args.includes('--archived'))
  assert.equal(run.args[run.args.indexOf('--model')+1],'opencode/hy4-flash-free')
  assert.equal(run.input,'hello cli')
  assert(!run.cwd.includes('Sidekick'))
  assert.match(run.configDir,/sidekick-opencode-/)
  for(const action of ['tool.use','mcp.use','plugin.use','skill.use','websearch.use'])
    assert(run.config.policies.some(p=>p.action===action&&p.resource==='*'&&p.effect==='deny'))
  assert(run.config.permissions.some(p=>p.action==='*'&&p.resource==='*'&&p.effect==='deny'))
  assert(!existsSync(run.configDir))
  await assert.rejects(()=>opencodeChat('opencode/missing-free','hi',new AbortController().signal,()=>{}),/Model unavailable/)
  await assert.rejects(()=>opencodeChat('opencode/quota-free','hi',new AbortController().signal,()=>{}),/free usage limit reached/)
  const controller=new AbortController()
  const hanging=runOpenCode({model:'opencode/hang-free',prompt:'hi',signal:controller.signal})
  setTimeout(()=>controller.abort(),80)
  await assert.rejects(hanging,/Cancelled/)
})

test('parseFiles accepts JSON with fences, surrounding text, and repairs trailing commas',()=>{
  // Plain JSON
  assert.equal(parseFiles('{"files":[{"name":"index.html","content":"<h1>hi</h1>"}]}').length,1)
  // Markdown fences
  assert.equal(parseFiles('```json\n{"files":[{"name":"a.txt","content":"x"}]}\n```').length,1)
  // Text before and after JSON
  assert.equal(parseFiles('Here is the result:\n{"files":[{"name":"b.md","content":"# hi"}]}\nDone.').length,1)
  // Multiple text chunks concatenated (simulating split stream events)
  assert.equal(parseFiles('{"files":[{"name":"c.js","content":"const x=1;"}]}' + '{"files":[{"name":"d.txt","content":"y"}]}').length,1)
  // Trailing comma repair
  assert.equal(parseFiles('{"files":[{"name":"e.txt","content":"x",}]}').length,1)
  // Invalid: not JSON at all
  assert.throws(()=>parseFiles('no json here'),/supported file set/)
  // Invalid: no files array
  assert.throws(()=>parseFiles('{"other":1}'),/supported file set/)
  // Invalid: empty files
  assert.throws(()=>parseFiles('{"files":[]}'),/supported file set/)
  // Invalid: too many files
  const many={files:Array.from({length:13},(_,i)=>({name:`f${i}.txt`,content:`c${i}`}))}
  assert.throws(()=>parseFiles(JSON.stringify(many)),/supported file set/)
  // Invalid: bad filename
  assert.throws(()=>parseFiles('{"files":[{"name":"../evil","content":"x"}]}'),/supported file set/)
  // Invalid: content too large
  assert.throws(()=>parseFiles('{"files":[{"name":"big.txt","content":"'+'x'.repeat(100001)+'"}]}'),/supported file set/)
})
