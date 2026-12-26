// Run with electron tests/smoke.cjs after building. Uses a temporary profile.
const {app,BrowserWindow,ipcMain,dialog}=require('electron')
const {mkdtempSync,writeFileSync,readFileSync}=require('node:fs')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const {execFileSync}=require('node:child_process')
const assert=require('node:assert/strict')
const {packs,poses}=require('../dist/model')
const dir=mkdtempSync(join(tmpdir(),'sidekick-test-'))
console.log('Evidence:',dir)
app.setPath('userData',dir)
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
let frames=0, pixels
ipcMain.on('frame',(_,data)=>{frames++;pixels=data})
app.on('quit',()=>console.log('Clean quit'))
process.on('uncaughtException',e=>{console.error(e);app.exit(1)})
require('../dist/main')
app.whenReady().then(async()=>{
  await wait(2000)
  const wins=BrowserWindow.getAllWindows()
  const win=wins.find(w=>w.webContents.getURL().endsWith('#settings'))
  win.show()
  await wait(300)
  const overlay=wins.find(w=>w!==win)
  const run=script=>win.webContents.executeJavaScript(script)
  const update=async p=>{await run(`sidekick.update(${JSON.stringify(p)})`);await wait(180)}
  const action=async a=>{await run(`sidekick.action('${a}')`);await wait(180)}
  console.log(await run('document.body.innerText'),frames)
  writeFileSync(join(dir,'settings.png'),(await win.capturePage()).toPNG())
  assert(frames>1)
  assert.equal(pixels[3],0)
  assert.equal(pixels[(55*110+55)*4+3],255)
  if(process.env.HYPRLAND_INSTANCE_SIGNATURE && process.env.WAYLAND_DISPLAY){
    const actual=()=>JSON.parse(execFileSync('hyprctl',['-j','clients'])).filter(w=>w.pid===process.pid).map(w=>({at:w.at,xwayland:w.xwayland}))
    const before=actual()
    win.setPosition(47,53)
    await wait(200)
    console.log('Position request (47,53):',before,'->',actual(),'Electron reports',win.getPosition())
    const layers=()=>Object.values(JSON.parse(execFileSync('hyprctl',['-j','layers']))).flatMap(m=>Object.values(m.levels).flat()).filter(l=>l.namespace==='sidekick'&&Number(readFileSync(`/proc/${l.pid}/status`,'utf8').match(/PPid:\s+(\d+)/)?.[1])===process.pid)
    console.log('Layer:',layers())
    assert(layers().length)
    await action('hide')
    assert(!layers().length)
    await action('hide')
    assert(layers().length)
    const id=layers()[0].pid
    const panels=()=>Object.values(JSON.parse(execFileSync('hyprctl',['-j','layers']))).flatMap(m=>Object.values(m.levels).flat()).filter(l=>l.pid===id&&l.namespace==='sidekick-actions')
    for(const page of ['wheel','chat']){
      await action(page)
      await wait(800)
      const [b]=panels()
      console.log(page,b)
      if(!b)console.log(Object.values(JSON.parse(execFileSync('hyprctl',['-j','layers']))).flatMap(m=>Object.values(m.levels).flat()).filter(l=>l.namespace.startsWith('sidekick')))
      assert(b&&b.w===352&&b.h===414)
      await action('dismiss')
      assert(!panels().length)
    }
    for(const {id:pack} of packs){
      await update({pack,pose:'Walk left',travel:140})
      const start=layers()[0].x
      await wait(330)
      assert(layers()[0].x<start-10,pack)
    }
    await update({pose:'Idle',travel:100})
  }else{
    assert(overlay.isVisible())
    assert(!overlay.isFocused())
    const shot=await overlay.capturePage()
    writeFileSync(join(dir,'overlay.png'),shot.toPNG())
    console.log('Overlay capture:',shot.getSize(), 'corner alpha:',shot.toBitmap()[3])
    assert.equal(shot.toBitmap()[3],0)
    for(const [width,height] of [[375,650],[768,550],[934,660]]){
      win.setSize(width,height)
      await wait(160)
      assert(await run('document.documentElement.scrollWidth<=innerWidth'))
      assert(await run('Array.from(document.querySelectorAll("select,input")).every(e=>e.labels.length||e.ariaLabel)'))
      writeFileSync(join(dir,`settings-${width}.png`),(await win.capturePage()).toPNG())
    }
    await action('hide')
    assert(!overlay.isVisible())
    await action('hide')
    assert(overlay.isVisible())
    if(process.env.SIDEKICK_NESTED_TEST==='1'){
      const {spawn}=require('node:child_process')
      const {once}=require('node:events')
      const b=overlay.getBounds()
      win.setBounds({x:b.x-360,y:b.y-360,width:490,height:490})
      await run("window.clicks=0;window.addEventListener('pointerdown',e=>{window.clicks++;e.preventDefault()},true)")
      await overlay.webContents.executeJavaScript("window.clicks=0;window.addEventListener('pointerdown',()=>window.clicks++)")
      const child=spawn('python3',[join(__dirname,'pointer.py'),b.x,b.y,overlay.getNativeWindowHandle().readUInt32LE()],{stdio:'inherit'})
      assert.equal((await once(child,'exit'))[0],0)
      await wait(200)
      const result=[await run('clicks'),await overlay.webContents.executeJavaScript('clicks'),overlay.getBounds().x-b.x]
      console.log('Underlying clicks, character clicks, drag offset:',result,b,overlay.getBounds(),require('electron').screen.getCursorScreenPoint())
      assert.deepEqual(result,[1,1,-60])
    }
  }
  for(let i=0;i<packs.length;i++){
    await run(`document.querySelectorAll('.picker button')[${i}].click()`)
    await wait(250)
    const name=await run(`document.querySelector('.controls strong').innerText`)
    assert.equal(name,packs[i].name)
    const snapshots=new Set()
    for(const pose of poses){
      await update({pose})
      const png=await run(`document.querySelector('.actor canvas').toDataURL()`)
      if(pose==='Idle'&&i===3)writeFileSync(join(dir,'anime.png'),(await win.capturePage()).toPNG())
      snapshots.add(png)
      writeFileSync(join(dir,`${name}-${pose}.png`),Buffer.from(png.split(',')[1],'base64'))
    }
    assert.equal(snapshots.size,poses.length)
    if(packs[i].rig===2){
      await run("document.querySelector('.zoom').click()")
      await wait(180)
      const close=await run(`document.querySelector('.actor canvas').toDataURL()`)
      writeFileSync(join(dir,`${name}-portrait.png`),Buffer.from(close.split(',')[1],'base64'))
      await run("document.querySelector('.zoom').click()")
    }
    console.log(name,'rendered all states')
  }
  await update({name:'Nova',speed:1.4,size:135,reduced:true})
  const saved=JSON.parse(readFileSync(join(dir,'preferences.json')))
  assert.deepEqual(saved,{name:'Nova',speed:1.4,size:135,pack:'kuro',reduced:true,display:'',travel:100,passthrough:false})
  assert.equal(pixels.length,135*135*4)
  let count=frames
  await wait(300)
  assert.equal(count,frames)
  await update({reduced:false})
  await action('pause')
  count=frames
  await wait(300)
  assert.equal(count,frames)
  await action('pause')
  assert(frames>count)
  const png=await run(`(()=>{
    const c=document.createElement('canvas');c.width=128;c.height=512
    const g=c.getContext('2d')
    for(let row=0;row<8;row++)for(let frame=0;frame<2;frame++){
      g.fillStyle=frame?'red':'blue';g.fillRect(frame*64+12,row*64+10,40,40)
    }
    return c.toDataURL()
  })()`)
  writeFileSync(join(dir,'sprites.png'),Buffer.from(png.split(',')[1],'base64'))
  writeFileSync(join(dir,'manifest.json'),JSON.stringify({version:1,frames:2,fps:8,name:'Imported'}))
  dialog.showOpenDialog=async()=>({canceled:false,filePaths:[dir]})
  dialog.showMessageBox=async()=>({response:1})
  assert.equal(await run('sidekick.importPack()'),'')
  await wait(280)
  assert.equal(await run('document.querySelector(".picker span").textContent'),'Imported')
  const colors=new Set()
  for(let i=0;i<8;i++){
    const center=4*(67*135+67)
    colors.add([pixels[center],pixels[center+2]].join(','))
    await wait(60)
  }
  assert.deepEqual(colors,new Set(['255,0','0,255']))
  const imported=JSON.parse(readFileSync(join(dir,'preferences.json'))).pack
  await run(`sidekick.removePack('${imported}')`)
  await wait(180)
  assert.equal(JSON.parse(readFileSync(join(dir,'preferences.json'))).pack,'pip')
  assert(readFileSync(join(dir,'sprites.png')).length>0)
  // Use plain color swatches to check both directional rows with no art import.
  const directional=await run(`(()=>{
    const sheet=document.createElement('canvas');sheet.width=64;sheet.height=576
    const g=sheet.getContext('2d')
    for(let row=0;row<9;row++){
      g.fillStyle=row===1?'#ff0000':row===2?'#0000ff':'#ffffff'
      g.fillRect(12,64*row+10,40,40)
    }
    return sheet.toDataURL()
  })()`)
  writeFileSync(join(dir,'sprites.png'),Buffer.from(directional.split(',')[1],'base64'))
  writeFileSync(join(dir,'manifest.json'),JSON.stringify({version:2,frames:1,fps:12,name:'Directional'}))
  assert.equal(await run('sidekick.importPack()'),'')
  await update({pose:'Walk left',reduced:true,name:''})
  assert.equal(await run('document.querySelector(".controls strong").innerText'),'Directional')
  const center=4*(67*135+67)
  assert.equal(pixels[center],255)
  assert.equal(pixels[center+2],0)
  await update({pose:'Walk right',name:'Alias'})
  assert.equal(await run('document.querySelector(".controls strong").innerText'),'Alias')
  assert.equal(pixels[center],0)
  assert.equal(pixels[center+2],255)
  console.log('Custom sprite import, playback and isolated removal passed')
  console.log('Passed; quitting via renderer')
  await run("sidekick.action('quit')")
}).catch(e=>{console.error(e);app.exit(1)})
