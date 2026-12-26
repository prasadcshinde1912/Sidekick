// Render the production rigs on six treadmills using the same Travel samples.
const {app,BrowserWindow}=require('electron')
const {buildSync}=require('esbuild')
const {mkdtempSync,writeFileSync}=require('node:fs')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const dir=mkdtempSync(join(tmpdir(),'sidekick-gaits-'))
console.log(dir)
app.setPath('userData',dir)
const bundle=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  import {animator} from './src/character'
  import {packs} from './src/model'
  import {Travel} from './src/travel'
  const travel=new Travel()
  travel.reset(360)
  let pose='Walk right'
  const canvas=document.createElement('canvas'),part=document.createElement('canvas')
  canvas.width=1080;canvas.height=222
  part.width=part.height=360
  const c=canvas.getContext('2d')
  window.ready=Promise.all(packs.map(animator)).then(draws=>{
    window.render=i=>{
      const next=travel.advance(1+i*40,pose,150,360)
      if(next&&next!=='Idle')pose=next
      c.fillStyle='#162232';c.fillRect(0,0,1080,222)
      c.textAlign='center';c.font='bold 15px system-ui'
      draws.forEach((draw,k)=>{
        draw(part,pose,i*.04,false,travel.sample(180,150))
        c.fillStyle='#435365'
        c.fillRect(180*k,174,180,1)
        for(let n=0;n<6;n++)c.fillRect(180*k+n*30+Math.round(travel.right)%30,174,2,6)
        c.drawImage(part,k*180,7,180,180)
        c.fillStyle=packs[k].accent;c.fillText(packs[k].name,90+k*180,205)
      })
      return canvas.toDataURL()
    }
  })
`},loader:{'.svg':'text'},bundle:true,write:false}).outputFiles[0].text
app.whenReady().then(async()=>{
  const win=new BrowserWindow({show:false,webPreferences:{sandbox:true}})
  await win.loadURL('about:blank')
  await win.webContents.executeJavaScript(bundle+'\nwindow.ready')
  for(let i=0;i<154;i++){
    const data=await win.webContents.executeJavaScript(`render(${i})`)
    writeFileSync(join(dir,`${String(i).padStart(3,'0')}.png`),Buffer.from(data.split(',')[1],'base64'))
  }
  app.quit()
}).catch(e=>{console.error(e);app.exit(1)})
