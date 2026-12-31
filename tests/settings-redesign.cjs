// Run after npm run build: electron tests/settings-redesign.cjs
// Hidden windows, synthetic profile and request recorder; no real main-process actions or network.
// Optional --capture-settings writes the README screenshot; use only in a dedicated test compositor.
const assert=require('node:assert/strict')
const {app,BrowserWindow,nativeImage}=require('electron')
const {mkdtempSync,writeFileSync,rmSync}=require('node:fs')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const {initial}=require('../dist/assistant')
const {defaults}=require('../dist/model')
const dir=mkdtempSync(join(tmpdir(),'sidekick-settings-regression-'))
app.setPath('userData',dir)
app.disableHardwareAcceleration()
process.on('exit',()=>rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:50}))
const profile={...initial,keyState:'none'}
const account={phoneId:'example',version:'v23.0',contacts:'',keyState:'none'}
const capture=process.argv.includes('--capture-settings')
const state={...defaults,pack:capture?'ren':defaults.pack,custom:[],displays:[],mode:'Desktop',pose:'Idle',paused:true,hidden:false,resting:false}
const preload=join(dir,'preload.cjs')
writeFileSync(preload,`
const {contextBridge}=require('electron')
let navigate, resolveSave
const sent=[]
const profile=${JSON.stringify(profile)}
const account=${JSON.stringify(account)}
contextBridge.exposeInMainWorld('sidekick',{
  subscribe:fn=>fn(${JSON.stringify(state)}),settingsPage:fn=>{navigate=fn},
  assistant:req=>{
    if(req.type==='profile')return Promise.resolve({profile})
    if(req.type==='whatsapp'&&!req.account)return Promise.resolve({account})
    if(req.type==='models')return Promise.resolve({models:['test-free']})
    sent.push(req)
    return new Promise(resolve=>{resolveSave=resolve})
  },
  update:()=>{},action:()=>{},frame:()=>{},notices:()=>{},dismissed:()=>{}
})
contextBridge.exposeInMainWorld('mockSettings',{
  navigate:p=>navigate(p),requests:()=>sent,complete:r=>{resolveSave(r);resolveSave=null}
})
`)
const wait=ms=>new Promise(r=>setTimeout(r,ms))
async function ready(run,expression){
  for(let i=0;i<100;i++){if(await run(expression))return;await wait(50)}
  throw new Error('Expected renderer state not reached: '+expression)
}
async function main(){
  for(const [file,size] of [['icon.png',512],['tray.png',80]]){
    const image=nativeImage.createFromPath(join(__dirname,'..',file))
    assert.equal(image.isEmpty(),false)
    assert.deepEqual(image.getSize(),{width:size,height:size})
  }
  const createWindow=()=>new BrowserWindow({show:capture,width:1000,height:780,webPreferences:{preload,sandbox:true,contextIsolation:true,backgroundThrottling:false}})
  const win=createWindow()
  const run=js=>win.webContents.executeJavaScript(js)
  const select=async tab=>{await run(`document.getElementById('tab-${tab}').click()`);await ready(run,`document.querySelector('.app').dataset.view==='${tab}'`)}
  const type=async (panel,value)=>{await run(`(()=>{const field=document.querySelector('#panel-${panel} input[type=password]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,${JSON.stringify(value)});field.dispatchEvent(new Event('input',{bubbles:true}))})()`)}
  const read=panel=>run(`document.querySelector('#panel-${panel} input[type=password]').value`)
  const submit=panel=>run(`[...document.querySelectorAll('#panel-${panel} button')].find(b=>b.textContent==='Save').click()`)
  const status=panel=>run(`document.querySelector('#panel-${panel} [role=status]').textContent`)
  await win.loadFile(join(__dirname,'../index.html'),{hash:'settings'})
  await ready(run,"!!document.querySelector('.app')")
  await ready(run,"document.querySelector('.brand img')?.complete && document.querySelector('.brand img').naturalWidth===512")
  if(capture){
    await ready(run,`(()=>{const canvas=document.querySelector('.stage canvas');return canvas&&canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data.some((v,i)=>i%4===3&&v!==0)})()`)
    await wait(150)
    const screenshot=await win.capturePage()
    assert(screenshot.getSize().width>=900&&screenshot.getSize().height>=600,'Screenshot must contain the full settings window')
    writeFileSync(join(__dirname,'../docs/settings.png'),screenshot.toPNG())
    console.log('Saved README settings screenshot from synthetic profile')
    win.destroy()
    return
  }
  assert.equal(await run("[...document.querySelectorAll('[role=tab]')].every(t=>!!document.getElementById(t.getAttribute('aria-controls')))"),true)
  await select('ai')
  await ready(run,"!!document.querySelector('#panel-ai input[type=password]')")
  await wait(100)
  await type('ai','synthetic-key')
  await select('voice')
  await select('ai')
  assert.equal(await read('ai'),'synthetic-key')
  await select('settings')
  await type('settings','synthetic-token')
  await select('character')
  await select('settings')
  assert.equal(await read('settings'),'synthetic-token')
  await select('voice')
  await submit('voice')
  await ready(run,"mockSettings.requests().length===1")
  assert.equal((await run("mockSettings.requests()"))[0].key,'synthetic-key')
  await select('settings')
  await run("mockSettings.complete({text:'AI saved'})")
  await wait(150)
  assert.equal(await read('settings'),'synthetic-token')
  assert.equal(await status('settings'),'')
  await select('voice')
  assert.equal(await status('voice'),'AI saved')
  await select('ai')
  assert.equal(await read('ai'),'')
  await run("mockSettings.navigate('ai')")
  await select('voice')
  await run("mockSettings.navigate('ai')")
  await ready(run,"document.querySelector('.app').dataset.view==='ai'")
  await run("mockSettings.navigate('chat')")
  await ready(run,"document.querySelector('.app').dataset.view==='character'")
  await select('settings')
  await run("mockSettings.navigate('chat')")
  await ready(run,"document.querySelector('.app').dataset.view==='character'")
  console.log('PASS: labeled tabs, repeated external routing, unsaved credential retention and scoped async save')
  for(const kind of ['overlay','panel']){
    const surface=createWindow()
    const open=js=>surface.webContents.executeJavaScript(js)
    await surface.loadFile(join(__dirname,'../index.html'),{hash:kind})
    await ready(open,kind==='overlay'?"!!document.querySelector('#root>canvas')":"!!document.querySelector('#root>.bubble')")
    assert.deepEqual(await open("[getComputedStyle(document.documentElement).backgroundColor,getComputedStyle(document.body).backgroundColor]"),['rgba(0, 0, 0, 0)','rgba(0, 0, 0, 0)'])
    if(kind==='panel'){
      await ready(open,"document.querySelector('.bar img')?.complete && document.querySelector('.bar img').naturalWidth===512")
      await open("mockSettings.navigate('wheel')")
      await ready(open,"!!document.querySelector('#root>.wheel')")
      assert.deepEqual(await open("[getComputedStyle(document.documentElement).backgroundColor,getComputedStyle(document.body).backgroundColor]"),['rgba(0, 0, 0, 0)','rgba(0, 0, 0, 0)'])
    }
    surface.destroy()
  }
  console.log('PASS: transparent overlay and conversation backgrounds; Swift icon decoded in settings, chat, app and tray assets')
  win.destroy()
}
app.whenReady().then(main).then(()=>app.quit()).catch(e=>{console.error(e);app.exit(1)})
