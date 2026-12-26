const {mkdtempSync}=require('node:fs')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const assert=require('node:assert/strict')
const {spawnSync}=require('node:child_process')

if(!process.versions.electron){
  const profile=mkdtempSync(join(tmpdir(),'sidekick-cycles-'))
  for(const mode of ['quit','destroy-overlay','close-overlay','destroy-settings','quit-hidden']){
    const result=spawnSync(require('electron'),[__filename,mode,profile],{
      timeout:12000,encoding:'utf8',killSignal:'SIGKILL'
    })
    console.log(mode,result.stdout.trim())
    assert.equal(result.status,0,String(result.error||result.stderr))
    assert.match(result.stdout,/clean: 0 windows/)
    assert.doesNotMatch(result.stderr,/Object has been destroyed|Uncaught|Traceback/)
  }
}else{
  const {app,BrowserWindow,ipcMain}=require('electron')
  const [, ,mode,profile]=process.argv
  app.setPath('userData',profile)
  const wait=ms=>new Promise(r=>setTimeout(r,ms))
  let frames=0,completed=false
  ipcMain.on('frame',()=>frames++)
  process.on('uncaughtException',err=>{console.error(err);app.exit(1)})
  app.on('quit',()=>{
    if(completed)console.log(`clean: ${BrowserWindow.getAllWindows().length} windows`)
  })
  require('../dist/main')
  app.whenReady().then(async()=>{
    for(let i=0;i<80&&frames<3;i++)await wait(50)
    assert(frames>=3)
    const windows=BrowserWindow.getAllWindows()
    const settings=windows.find(w=>w.webContents.getURL().endsWith('#settings'))
    const overlay=windows.find(w=>w!==settings)
    const run=js=>settings.webContents.executeJavaScript(js)
    if(mode==='quit')await run(`sidekick.update({name:'Saved across launches'})`)
    else assert.equal(await run(`document.querySelector('.name input').value`),'Saved across launches')
    for(let i=0;i<4;i++){
      settings.close()
      await wait(90)
      assert(!settings.isDestroyed())
      app.emit('activate')
      await wait(125)
      assert(settings.isVisible())
      await run(`sidekick.action('hide')`)
      await wait(100)
      assert(!overlay.isVisible())
      const before=frames
      await run(`sidekick.action('hide')`)
      await wait(160)
      assert(frames>before)
      assert(!overlay.isDestroyed())
    }
    completed=true
    if(mode==='destroy-overlay')overlay.destroy()
    else if(mode==='close-overlay')overlay.close()
    else if(mode==='destroy-settings')settings.destroy()
    else {
      if(mode==='quit-hidden'){
        await run(`sidekick.action('hide')`)
        await wait(100)
      }
      await run(`sidekick.action('quit')`)
    }
  }).catch(err=>{console.error(err);app.exit(1)})
}
