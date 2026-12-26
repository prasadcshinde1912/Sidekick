// Render deterministic preview frames using the same browser animation modules
// as both Electron windows. This is separate from the live compositor capture.
const {app,BrowserWindow}=require('electron')
const {buildSync}=require('esbuild')
const {mkdtempSync,writeFileSync}=require('node:fs')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const dir=mkdtempSync(join(tmpdir(),'sidekick-gallery-'))
console.log('Gallery:',dir)
app.setPath('userData',dir)
const bundle=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  import {animator} from './src/character'
  import {packs,poses} from './src/model'
  const heroes=packs.filter(p=>p.rig===2)
  const canvas=document.createElement('canvas')
  canvas.width=960;canvas.height=300
  const c=canvas.getContext('2d')
  const part=document.createElement('canvas')
  part.width=part.height=480
  window.ready=Promise.all(heroes.map(animator)).then(draws=>{
    window.render=i=>{
      const pose=poses[Math.floor(i/24)]
      c.fillStyle='#1b2b40';c.fillRect(0,0,960,300)
      c.textAlign='center'
      c.font='bold 15px system-ui'
      c.fillStyle='#9cf6df';c.fillText(pose,480,23)
      draws.forEach((draw,k)=>{
        draw(part,pose,i/20,false)
        c.drawImage(part,k*240,28,240,240)
        c.fillStyle=heroes[k].accent
        c.fillText(heroes[k].name,120+k*240,285)
      })
      return canvas.toDataURL()
    }
  })
`},loader:{'.svg':'text'},bundle:true,write:false}).outputFiles[0].text
app.whenReady().then(async()=>{
  const win=new BrowserWindow({show:false,webPreferences:{sandbox:true}})
  await win.loadURL('about:blank')
  await win.webContents.executeJavaScript(bundle+'\nwindow.ready')
  for(let i=0;i<9*24;i++){
    const data=await win.webContents.executeJavaScript(`render(${i})`)
    writeFileSync(join(dir,`${String(i).padStart(3,'0')}.png`),Buffer.from(data.split(',')[1],'base64'))
  }
  app.quit()
}).catch(e=>{console.error(e);app.exit(1)})
