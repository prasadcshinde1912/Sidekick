// Real layer-shell resize and walking checks. Refuse the user's desktop.
const {app,BrowserWindow}=require('electron')
const {execFileSync}=require('node:child_process')
const {mkdtempSync,readFileSync,realpathSync,writeFileSync}=require('node:fs')
const {join}=require('node:path')
const assert=require('node:assert/strict')
const {packs}=require('../dist/model')
const {XDG_RUNTIME_DIR:root,WAYLAND_DISPLAY:socket,HYPRLAND_INSTANCE_SIGNATURE:id}=process.env
assert(/^\/tmp\/opencode\/[\w-]+$/.test(root)&&realpathSync(root)===root)
assert(/^wayland-\d+$/.test(socket)&&realpathSync(join(root,socket))===join(root,socket))
const query=(...args)=>JSON.parse(execFileSync('hyprctl',['-j',...args]))
assert(query('instances').some(i=>i.instance===id&&i.wl_socket===socket))
const monitors=query('monitors')
assert.equal(monitors.length,1)
const [screen]=monitors
assert(screen.name.startsWith('WAYLAND-'))
const width=Math.floor(screen.width/screen.scale),height=Math.floor(screen.height/screen.scale)
assert(width>=400&&height>=480)
const layer=name=>Object.values(query('layers')).flatMap(m=>Object.values(m.levels).flat()).find(l=>l.namespace===name)
const character=()=>layer('sidekick'),chat=()=>layer('sidekick-actions')
assert(!character())
const pointer=require('./virtual-pointer.cjs')(root,socket,width,height)
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const move=async(x,y)=>{pointer('set',Math.round(x),Math.round(y));await wait(135)}
const button=async op=>{pointer(op,'button1');await wait(150)}
const dir=mkdtempSync(join(root,'chat-'))
console.log(dir,width,height)
app.setPath('userData',dir)
require('../dist/main')
app.whenReady().then(async()=>{
  await wait(1900)
  const settings=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('#settings'))
  const run=js=>settings.webContents.executeJavaScript(js)
  const action=async a=>{await run(`sidekick.action('${a}')`);await wait(600)}
  await move(105,height-100)
  await action('chat')
  await wait(450)
  const panel=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('#panel'))
  const inspect=js=>panel.webContents.executeJavaScript(js)
  const check=async()=>{
    const b=chat()
    console.log('Layer',b&&[b.x,b.y,b.w,b.h])
    assert(b&&b.x>=0&&b.y>=0&&b.x+b.w<=width+1&&b.y+b.h<=height+1)
    assert.deepEqual(await inspect('[innerWidth,innerHeight]'),[b.w,b.h])
    return b
  }
  const initial=await check()
  writeFileSync(join(dir,'compact.png'),(await panel.capturePage()).toPNG())
  const drag=async(x,y,dx,dy)=>{
    await move(x,y)
    await button('press')
    for(let n=1;n<=4;n++)await move(x+dx*n/4,y+dy*n/4)
    await button('release')
    await wait(800)
    return check()
  }
  const b=await drag(initial.x+initial.w-11,initial.y+180,-24,0)
  assert(Math.abs(b.w-328)<4&&b.h===414)
  const c=await drag(b.x+b.w-13,b.y+13,48,-48)
  assert(c.w>b.w+30&&c.h>b.h+30)
  const saved=JSON.parse(readFileSync(join(dir,'chat-size.json')))
  assert.deepEqual(saved.small,{width:c.w,height:c.h})
  await action('dismiss')
  await action('chat')
  const restored=await check()
  assert.equal(restored.w,c.w)
  assert.equal(restored.h,c.h)
  const toggle=async()=>{
    const b=chat()
    const [x,y]=await inspect(`(()=>{const r=document.querySelector('button[title$="chat"]').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`)
    await move(b.x+x,b.y+y)
    await button('press');await button('release');await wait(500)
    return check()
  }
  const large=await toggle()
  assert(large.w>c.w&&large.h>c.h)
  panel.webContents.send('notice',{delta:'Text\n'.repeat(120)+'```js\nconst x = "<img src=x>";'+'a'.repeat(200)+'\n```\nDone.'})
  await wait(200)
  assert(await inspect(`document.querySelector('code').textContent.startsWith('const x')&&!document.querySelector('.conversation img')`))
  assert(await inspect(`document.querySelector('pre').scrollWidth>document.querySelector('pre').clientWidth`))
  writeFileSync(join(dir,'expanded.png'),(await panel.capturePage()).toPNG())
  await inspect(`document.querySelector('.conversation').scrollTop=0`)
  await wait(200)
  panel.webContents.send('notice',{delta:'more'})
  await wait(200)
  assert.equal(await inspect(`document.querySelector('.conversation').scrollTop`),0)
  assert.equal((await toggle()).w,c.w)
  await action('dismiss')
  for(const pack of packs){
    for(const direction of ['left','right']){
      await run(`sidekick.update({pack:'${pack.id}',travel:120,pose:'Walk ${direction}'})`)
      await wait(125)
      const x=character().x
      await wait(450)
      const dx=character().x-x
      console.log(pack.name,direction,dx)
      assert(direction==='left'?dx < -14:dx > 14)
      await run("sidekick.update({pose:'Idle'})")
      await wait(140)
    }
  }
  app.quit()
}).catch(e=>{console.error(e);app.exit(1)})
