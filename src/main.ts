import {app,BrowserWindow,dialog,ipcMain,Menu,nativeImage,screen,session,Tray} from 'electron'
import {CustomPacks} from './custom'
import {spawn,ChildProcess} from 'node:child_process'
import {readFileSync,writeFileSync,renameSync} from 'node:fs'
import {join} from 'node:path'
import {Action,preferences,poses,State,packs,walking,Pose} from './model'
import {Agent} from './agent'
import {Panel,Request} from './assistant'
import {Travel} from './travel'
import {compact,fitChat,restoreSizes,Size} from './panel'
import {createInterface} from 'node:readline'

const wayland=process.platform==='linux' && !!(process.env.WAYLAND_DISPLAY || process.env.XDG_SESSION_TYPE==='wayland')
const file=join(app.getPath('userData'),'preferences.json')
const appIcon=join(__dirname,'../icon.png')
let settings:BrowserWindow, overlay:BrowserWindow, tray:Tray
let panel:BrowserWindow|undefined,agent:Agent|undefined,shown:Panel|undefined
let panelReady=false
let lastPosition:Electron.Rectangle|undefined
let clickStart:Electron.Point|undefined
let queuedPanel:Buffer|undefined
let helper:ChildProcess|undefined, quitting=false, blocked=false
let inputTimer:NodeJS.Timeout|undefined
let drag:{x:number,y:number}|undefined
let pixels:Uint8ClampedArray|undefined
const travel=new Travel()
let dockWidth=0,dockDrag=false
let state:State={...preferences(null),custom:[],mode:wayland?'Wayland overlay':'Desktop',
  displays:[],pose:'Idle',paused:false,hidden:false,resting:false}
const catalog=()=>[...packs,...state.custom]

function live(win:BrowserWindow){
  return !quitting && !win.isDestroyed() && !win.webContents.isDestroyed()
}
function stopInput(){
  clearInterval(inputTimer)
  inputTimer=undefined
  pixels=undefined
  drag=undefined
  interactive=false
}
function shutdown(){
  if(quitting)return
  quitting=true
  if(saveTimer)saveSizes()
  agent?.cancel()
  stopInput()
  helper?.stdin?.end()
  if(!tray.isDestroyed())tray.destroy()
}
// A destroyed renderer cannot service controls or provide an input mask.
// Tear down both surfaces instead of leaving an orphaned transparent window.
function surfaceLost(){
  if(quitting)return
  shutdown()
  setImmediate(()=>app.quit())
}
function openSettings(ai=false){
  if(!live(settings))return
  dismiss()
  settings.webContents.send('page',ai?'ai':'chat')
  if(settings.isMinimized()) settings.restore()
  settings.show()
  settings.focus()
}
function transmit(){
  for(const win of [overlay,settings]) if(live(win))win.webContents.send('state',state)
  if(panel&&live(panel))panel.webContents.send('state',state)
}
const sizesPath=join(app.getPath('userData'),'chat-size.json')
let sizes=restoreSizes()
let pw=compact.width,ph=compact.height
let chatDrag:{edge:string;point:Electron.Point;start:Electron.Rectangle}|undefined
let saveTimer:NodeJS.Timeout|undefined
let repaintTimer:NodeJS.Timeout|undefined
function refreshPanel(win:BrowserWindow){
  clearTimeout(repaintTimer)
  win.webContents.invalidate()
  // A resize can invalidate the Chromium surface before its new backing
  // buffer is ready. Repaint after the last drag event, even for static text.
  repaintTimer=setTimeout(async()=>{
    if(!shown||!live(win))return
    const page=shown,w=pw,h=ph
    const frame=await win.capturePage().catch(()=>undefined)
    if(frame&&live(win)&&shown===page&&pw===w&&ph===h)panelFrame(frame)
  },125)
}
function saveSizes(){
  clearTimeout(saveTimer)
  saveTimer=undefined
  try{
    writeFileSync(sizesPath+'.tmp',JSON.stringify(sizes),{mode:0o600})
    renameSync(sizesPath+'.tmp',sizesPath)
  }catch{console.warn('Could not save chat size')}
}
function currentSize(){
  return fitChat(sizes.large?sizes.big:sizes.small,area())
}
function resizeChat(size:Size,edge=''){
  if(shown!=='chat'||!panel||!live(panel))return
  const a=area(),b=chatDrag?.start??panel.getBounds()
  const {width,height}=fitChat(size,a)
  if(edge&&pw===width&&ph===height)return
  if(edge)sizes[sizes.large?'big':'small']={width,height}
  clearTimeout(saveTimer)
  saveTimer=setTimeout(saveSizes,200)
  pw=width;ph=height
  if(wayland&&helper){
    panel.setSize(width,height)
    refreshPanel(panel)
    return
  }
  const x=b.x+(edge.includes('w')?b.width-width:0)
  const y=b.y+(edge.includes('n')?b.height-height:0)
  panel.setBounds({x:Math.max(a.x,Math.min(a.x+a.width-width,x)),
    y:Math.max(a.y,Math.min(a.y+a.height-height,y)),width,height})
}
function panelFrame(image?:Electron.NativeImage){
  const pipe=helper?.stdin
  if(!pipe?.writable)return
  const header=Buffer.alloc(8)
  header[0]=255
  header[1]=image?(shown==='wheel'?1:2):0
  header.writeUInt16LE(pw,2);header.writeUInt16LE(ph,4)
  if(!image){queuedPanel=undefined;pipe.write(header);return}
  const size=image.getSize()
  if(!size.width||!size.height)return
  const bitmap=image.resize({width:pw,height:ph}).toBitmap()
  if(bitmap.length!==pw*ph*4)return
  const frame=Buffer.concat([header,bitmap])
  if(blocked)queuedPanel=frame
  else if(!pipe.write(frame))blocked=true
}
function dismiss(){
  if(!shown)return
  chatDrag=undefined
  clearTimeout(repaintTimer)
  shown=undefined
  if(state.wheelOpen){
    state.wheelOpen=false
    transmit()
  }
  if(lastPosition&&live(overlay))overlay.setBounds(lastPosition)
  lastPosition=undefined
  if(panel&&live(panel)){
    panel.webContents.send('dismiss')
    if(wayland&&helper)panelFrame()
    else panel.hide()
  }
}
function toggleWheel(){
  if(shown==='wheel')dismiss()
  else showPanel('wheel')
}
function showPanel(page:Panel='chat'){
  if(quitting)return
  if(shown&&page!==shown)dismiss()
  shown=page
  const size=page==='wheel'?compact:currentSize()
  pw=size.width;ph=size.height
  if(page==='wheel'&&!state.wheelOpen){
    state.wheelOpen=true
    drag=clickStart=undefined
    transmit()
  }
  if(!panel||!live(panel)){
    panelReady=false
    const win=panel=new BrowserWindow({width:pw,height:ph,show:false,frame:false,resizable:true,icon:appIcon,
      transparent:true,alwaysOnTop:true,skipTaskbar:true,hasShadow:false,
      webPreferences:{offscreen:!!(wayland&&helper),sandbox:true,nodeIntegration:false,contextIsolation:true,
        backgroundThrottling:false,preload:join(__dirname,'preload.js')}})
    agent=new Agent(win,(activity,status)=>{
      if(quitting)return
      state.activity=activity
      state.status=status
      transmit()
    },pose=>{
      if(walking(pose)){
        if(state.hidden)action('hide')
        state.paused=false
      }
      update({pose})
      if(walking(pose)&&state.reduced)return 'Walking selected. Reduce motion is on.'
      if(walking(pose)&&state.mode==='Window dock')return 'Walking preview only: overlay unavailable.'
      return pose==='Idle'?'Walking stopped.':`Selected ${pose}.`
    },()=>shown==='chat')
    win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
    win.webContents.on('will-navigate',e=>e.preventDefault())
    win.on('blur',()=>{if(!wayland&&shown==='chat'&&!agent?.pending)dismiss()})
    win.on('close',e=>{if(!quitting){e.preventDefault();dismiss()}})
    win.on('closed',()=>{agent?.cancel();panel=undefined;shown=undefined})
    win.webContents.on('render-process-gone',()=>{dismiss();win.destroy()})
    if(wayland&&helper){
      win.webContents.setFrameRate(24)
      win.webContents.on('paint',(_e,_rect,image)=>{if(shown&&panelReady)panelFrame(image)})
    }
    win.loadFile(join(__dirname,'../index.html'),{hash:'panel'})
    return
  }
  if(!panelReady)return
  panel.webContents.send('page',page)
  if(wayland&&helper){
    panel.setSize(pw,ph)
    panel.webContents.focus()
    refreshPanel(panel)
  }else{
    const b=overlay.getBounds(),a=area()
    const center=b.x+b.width/2
    const desired=page==='wheel'?center-pw/2:b.x-a.x>=a.x+a.width-b.x-b.width?b.x-pw-10:b.x+b.width+10
    const x=Math.round(Math.max(a.x,Math.min(a.x+a.width-pw,desired)))
    const y=Math.round(Math.max(a.y,Math.min(a.y+a.height-ph,b.y+b.height/2-ph/2)))
    if(page==='wheel'){
      lastPosition=b
      overlay.setPosition(Math.round(x+(pw-b.width)/2),Math.round(y+(ph-b.height)/2))
    }
    panel.setResizable(false)
    panel.setBounds({x,y,width:pw,height:ph})
    panel.show()
    panel.focus()
  }
}
function panelInput(json:string){
  if(!shown||!panel||!live(panel))return
  const web=panel.webContents
  const input=JSON.parse(json)
  if(input.text)web.sendInputEvent({type:'char',keyCode:input.text})
  else if(input.edit==='paste')web.paste()
  else if(input.edit==='copy')web.copy()
  else if(input.edit==='selectAll')web.selectAll()
  else if(input.type)web.sendInputEvent(input)
}
function menu(){
  return Menu.buildFromTemplate([
    {label:'Talk',click:()=>showPanel()},
    {label:'Sidekick settings',click:()=>openSettings()},
    {label:'Character',submenu:catalog().map(p=>({label:p.name,type:'radio' as const,checked:p.id===state.pack,click:()=>update({pack:p.id})}))},
    {label:'Animation',submenu:poses.map(p=>({label:p,type:'radio' as const,checked:p===state.pose,click:()=>update({pose:p})}))},
    {type:'separator'},
    {label:state.paused?'Resume':'Pause',click:()=>action('pause')},
    {label:'Click through',type:'checkbox',checked:state.passthrough,click:()=>update({passthrough:!state.passthrough})},
    {label:state.hidden?'Show companion':'Hide companion',click:()=>action('hide')},
    {label:'Quit Sidekick',click:()=>app.quit()}
  ])
}
function displays(){
  return screen.getAllDisplays().map((d,i)=>({id:String(d.id),label:d.label||`Screen ${i+1}`}))
}
function area(){
  return (screen.getAllDisplays().find(d=>String(d.id)===state.display)??screen.getPrimaryDisplay()).workArea
}
function place(x?:number,y?:number){
  if(wayland||!live(overlay))return
  const a=area(),n=state.size
  const right=a.x+a.width-n,bottom=a.y+a.height-n
  const target=Math.max(a.x,Math.min(right,x??right-Math.round(travel.right)))
  if(drag)travel.reset(right-target)
  overlay.setBounds({x:target,
    y:Math.max(a.y,Math.min(bottom,y??bottom-24)),width:n,height:n})
}
function advance(){
  if(!walking(state.pose)||state.activity||state.status||shown==='wheel'||state.paused||state.reduced||drag||dockDrag)return
  const bounds=wayland?null:area()
  const span=(bounds?.width??dockWidth)-state.size
  const next=travel.advance(performance.now(),state.pose,state.travel,span)
  if(next){
    state.resting=next==='Idle'
    if(next!=='Idle')state.pose=next
    refresh()
  }
}
function positionFrame(){
  if(!wayland&&walking(state.pose)&&!drag&&shown!=='wheel'){
    const bounds=area(),span=bounds.width-state.size
    const x=bounds.x+span-Math.round(travel.right),b=overlay.getBounds()
    if(b.x!==x)overlay.setPosition(x,b.y,false)
  }
}
function sendDock(frame?:Uint8ClampedArray){
  const stream=helper?.stdin
  if(!stream?.writable || (blocked && frame))return
  const header=Buffer.alloc(8)
  header[0]=frame?state.size:0
  header[1]=state.displays.findIndex(d=>d.id===state.display)+1
  header[2]=Number(state.passthrough)
  header.writeUInt32LE(Math.max(0,Math.round(travel.right)),4)
  const packet=frame?Buffer.concat([header,Buffer.from(frame.buffer,frame.byteOffset,frame.byteLength)]):header
  if(!stream.write(packet))blocked=true
}
function startDock(){
  const child=helper=spawn('/usr/bin/python3',['-I',join(__dirname,'../linux/dock.py')],
    {env:{...process.env,GDK_BACKEND:'wayland'},stdio:['pipe','pipe','inherit']})
  function fallback(){
    if(quitting||helper!==child)return
    helper=undefined
    state.mode='Window dock'
    transmit()
    openSettings()
  }
  child.once('error',fallback)
  child.once('exit',fallback)
  child.stdin!.on('error',fallback)
  child.stdin!.on('drain',()=>{
    blocked=false
    if(queuedPanel){blocked=!child.stdin!.write(queuedPanel);queuedPanel=undefined}
  })
  createInterface({input:child.stdout!}).on('line',line=>{
    if(quitting||helper!==child)return
    const [event,value]=line.split(' ')
    if(event==='wheel')toggleWheel()
    if(event==='chat')showPanel('chat')
    if(event==='chat-blur'&&shown==='chat'&&!agent?.pending)dismiss()
    if(event==='resize'){
      const [,width,height]=line.split(' ').map(Number)
      if(Number.isFinite(width)&&Number.isFinite(height))resizeChat({width,height},'gtk')
    }
    if(event==='input'){try{panelInput(line.slice(6))}catch{/* Ignore stale events. */}}
    if(event==='width')dockWidth=Number(value)
    if(event==='drag')dockDrag=true
    if(event==='drop'){
      dockDrag=false
      travel.reset(Number(value))
      state.resting=false
      transmit()
    }
  })
}
function update(p:Partial<State>){
  if(quitting||!p||typeof p!=='object')return
  const previous=state
  if(p.pose&&!agent?.pending&&!state.activity)state.status=''
  const next=preferences({...state,...p},state.custom)
  if(!state.displays.some(d=>d.id===next.display))next.display=''
  state={...state,...next,pose:p.pose && (p.pose==='Dance'||(poses as readonly Pose[]).includes(p.pose))?p.pose:state.pose}
  if(previous.pose!==state.pose||previous.display!==state.display||p.pose){
    travel.reset(previous.display===state.display?travel.right:32)
    state.resting=false
  }
  if(state.passthrough&&!previous.passthrough){
    drag=undefined
    if(!wayland&&live(overlay)){interactive=false;overlay.setIgnoreMouseEvents(true)}
  }
  if(previous.size!==state.size||previous.display!==state.display){
    pixels=undefined
    place()
  }
  try {
    writeFileSync(file+'.tmp',JSON.stringify(next),{mode:0o600})
    renameSync(file+'.tmp',file)
  } catch {console.warn('Unable to save preferences')}
  refresh()
}
function refresh(){
  if(quitting||tray.isDestroyed())return
  transmit()
  tray.setContextMenu(menu())
  tray.setToolTip(`${state.name||catalog().find(p=>p.id===state.pack)?.name} · Sidekick`)
}
function action(a:Action){
  if(!live(overlay)||!live(settings))return
  switch(a){
    case 'quit':app.quit();return
    case 'pause':state.paused=!state.paused;break
    case 'hide':
      dismiss()
      state.hidden=!state.hidden
      drag=undefined
      if(state.hidden){
        stopInput()
        if(!wayland)overlay.setIgnoreMouseEvents(true)
        overlay.hide()
        sendDock()
      }
      else if(state.mode==='Window dock')openSettings()
      break
    case 'settings':openSettings();return
    case 'ai':openSettings(true);return
    case 'wheel':toggleWheel();return
    case 'chat':showPanel(a);return
    case 'dismiss':dismiss();return
    case 'menu':menu().popup({window:settings});return
    case 'drag':{
      if(wayland||state.passthrough)return
      if(shown==='wheel'){showPanel('chat');return}
      const p=screen.getCursorScreenPoint(),b=overlay.getBounds()
      clickStart=p
      drag={x:p.x-b.x,y:p.y-b.y}
      return
    }
    case 'release':
      if(drag&&clickStart){
        const p=screen.getCursorScreenPoint()
        if(Math.hypot(p.x-clickStart.x,p.y-clickStart.y)<5)showPanel()
      }
      drag=undefined;clickStart=undefined;state.resting=false;transmit();return
    default:return
  }
  refresh()
}
function hitTest(){
  if(!live(overlay)||state.hidden&&!shown){stopInput();return}
  const p=screen.getCursorScreenPoint()
  if(shown&&panel&&live(panel)){
    if(chatDrag){
      const {point,start,edge}=chatDrag
      const dx=p.x-point.x,dy=p.y-point.y
      resizeChat({width:start.width+(edge.includes('w')?-dx:edge.includes('e')?dx:0),
        height:start.height+(edge.includes('n')?-dy:edge.includes('s')?dy:0)},edge)
      return
    }
    const b=panel.getBounds(),x=p.x-b.x,y=p.y-b.y
    const hit=shown==='wheel'?Array.from({length:8},(_,i)=>i*Math.PI/4).some(a=>
      Math.hypot(x-pw/2-126*Math.sin(a),y-ph/2+126*Math.cos(a))<42):
      x>=6&&x<pw-6&&y>=6&&y<ph-6
    panel.setIgnoreMouseEvents(!hit)
  }
  if(state.hidden||!pixels||state.passthrough)return
  if(drag){place(p.x-drag.x,p.y-drag.y);return}
  const b=overlay.getBounds(),x=p.x-b.x,y=p.y-b.y,n=state.size
  const hit=x>=0&&y>=0&&x<n&&y<n&&pixels[4*(y*n+x)+3]>24
  if(hit!==interactive){
    interactive=hit
    overlay.setIgnoreMouseEvents(!hit)
  }
}
let interactive=false
function windowFor(companion:boolean){
  const win=new BrowserWindow({
    icon:appIcon,
    width:companion?state.size:Math.min(1080,Math.max(370,screen.getPrimaryDisplay().workArea.width-24)),
    height:companion?state.size:Math.min(700,Math.max(480,screen.getPrimaryDisplay().workArea.height-24)),
    minWidth:companion?undefined:370,minHeight:companion?undefined:480,
    frame:!companion,transparent:companion,alwaysOnTop:companion,focusable:!companion,
    skipTaskbar:companion,resizable:!companion,hasShadow:!companion,show:false,
    backgroundColor:companion?'#00000000':'#0c0e10',autoHideMenuBar:true,
    webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,
      backgroundThrottling:!companion,preload:join(__dirname,'preload.js')}
  })
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  win.webContents.on('will-navigate',e=>e.preventDefault())
  win.loadFile(join(__dirname,'../index.html'),{hash:companion?'overlay':'settings'})
  return win
}
function launch(){
  try{sizes=restoreSizes(JSON.parse(readFileSync(sizesPath,'utf8')))}catch{/* First launch. */}
  state.expanded=sizes.large
  const library=new CustomPacks(join(app.getPath('userData'),'custom-packs'),(bytes,w,h)=>{
    const image=nativeImage.createFromBuffer(bytes)
    const {width,height}=image.getSize()
    if(width!==w||height!==h)throw Error('Image decode failed')
    return image.toPNG()
  })
  state.custom=library.list
  try {Object.assign(state,preferences(JSON.parse(readFileSync(file,'utf8')),state.custom))}
  catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')console.warn('Preferences unreadable; using defaults')}
  const mic=(w:Electron.WebContents|null)=>!!(panel&&live(panel)&&w===panel.webContents&&agent?.micAllowed())
  session.defaultSession.setPermissionRequestHandler((w,p,cb,d)=>cb(p==='media'&&mic(w)&&
    'mediaTypes' in d&&d.mediaTypes?.length===1&&d.mediaTypes[0]==='audio'))
  session.defaultSession.setPermissionCheckHandler((w,p,_origin,d)=>p==='media'&&mic(w)&&d.mediaType==='audio')
  Menu.setApplicationMenu(null)
  if(process.platform==='darwin')app.dock?.setIcon(appIcon)
  state.displays=displays()
  settings=windowFor(false)
  // Observe actual presses without consuming them. Focus changes alone are
  // ambiguous, especially on a desktop configured to follow the pointer.
  settings.webContents.on('before-mouse-event',(_,mouse)=>{
    if(shown==='wheel'&&mouse.type==='mouseDown')dismiss()
  })
  settings.webContents.on('before-input-event',(_,key)=>{
    if(shown==='wheel'&&key.type==='keyDown'&&key.key==='Escape')dismiss()
  })
  overlay=windowFor(true)
  settings.on('close',e=>{
    if(!quitting){
      e.preventDefault()
      if(state.mode==='Window dock'||(state.hidden&&process.platform==='linux'))settings.minimize()
      else settings.hide()
    }
  })
  if(wayland)startDock()
  else {
    overlay.setIgnoreMouseEvents(true)
    place()
  }
  const icon=nativeImage.createFromPath(join(__dirname,'../tray.png')).resize({width:20,height:20})
  tray=new Tray(icon)
  tray.on('click',()=>showPanel())
  app.once('before-quit',shutdown)
  app.once('will-quit',shutdown)
  overlay.once('close',stopInput)
  for(const win of [settings,overlay]){
    win.once('closed',surfaceLost)
    win.once('unresponsive',surfaceLost)
    win.webContents.once('destroyed',surfaceLost)
    win.webContents.once('render-process-gone',surfaceLost)
  }
  refresh()
  function changed(){
    if(quitting)return
    state.displays=displays()
    if(shown==='chat')resizeChat(currentSize())
    place()
    refresh()
  }
  screen.on('display-added',changed)
  screen.on('display-removed',changed)
  screen.on('display-metrics-changed',changed)
  function trusted(e:Electron.IpcMainEvent|Electron.IpcMainInvokeEvent){
    return [settings,overlay,panel].some(w=>w&&live(w) && w.webContents===e.sender && e.senderFrame===w.webContents.mainFrame)
  }
  ipcMain.handle('assistant',async(e,r:Request)=>{
    if(!trusted(e)||!r)return {error:'Access denied.'}
    const config=['profile','save','forget','test','whatsapp','models'].includes(r.type)
    if(config&&e.sender!==settings.webContents&&!(r.type==='profile'&&panel&&e.sender===panel.webContents))return {error:'Settings only.'}
    if(!config&&(!panel||e.sender!==panel.webContents))return {error:'Chat only.'}
    if(!agent){showPanel();dismiss()}
    return agent?.handle(r)
  })
  ipcMain.on('resize-chat',(e,edge:string)=>{
    if(!trusted(e)||!panel||e.sender!==panel.webContents||shown!=='chat')return
    if(edge==='toggle'){
      sizes.large=!sizes.large
      state.expanded=sizes.large
      resizeChat(currentSize())
      transmit()
    }else if(!wayland||!helper){
      if(!edge)chatDrag=undefined
      else if(/^(n|s|e|w|ne|nw|se|sw)$/.test(edge)){
        chatDrag={edge,point:screen.getCursorScreenPoint(),start:panel.getBounds()}
        inputTimer??=setInterval(hitTest,16)
      }
    }
  })
  ipcMain.handle('sprite',(e,id)=>{
    if(trusted(e))return library.sprite(id)
  })
  ipcMain.handle('import-pack',async e=>{
    if(!trusted(e)||e.sender!==settings.webContents)return ''
    if(state.custom.length>=8)return 'Remove a custom pack before adding another (limit: 8).'
    const pick=await dialog.showOpenDialog(settings,{title:'Choose a Sidekick sprite pack folder',properties:['openDirectory']})
    if(pick.canceled||!live(settings))return ''
    try{
      const id=library.import(pick.filePaths[0])
      state.custom=library.list
      update({pack:id})
      return ''
    }catch{return 'Check manifest.json and sprites.png against the sprite pack format.'}
  })
  ipcMain.handle('remove-pack',async(e,id)=>{
    if(!trusted(e)||e.sender!==settings.webContents||!state.custom.some(p=>p.id===id))return
    const result=await dialog.showMessageBox(settings,{message:'Remove this imported copy?',detail:'The original folder will stay untouched.',buttons:['Cancel','Remove'],cancelId:0})
    if(result.response!==1||!live(settings))return
    library.remove(id)
    state.custom=library.list
    update({})
  })
  ipcMain.on('ready',e=>{
    if(!trusted(e))return
    e.reply('state',state)
    if(panel&&live(panel)&&e.sender===panel.webContents){panelReady=true;if(shown)showPanel(shown)}
  })
  ipcMain.on('update',(e,p)=>{if(trusted(e))update(p)})
  ipcMain.handle('stride',e=>{
    if(!trusted(e)||e.sender!==overlay.webContents)return
    advance()
    return travel.sample(state.size,state.travel)
  })
  ipcMain.on('action',(e,a)=>{if(trusted(e))action(a)})
  ipcMain.on('frame',(e,data)=>{
    if(!live(overlay)||e.sender!==overlay.webContents||state.hidden||!(data instanceof Uint8ClampedArray)||data.length!==state.size**2*4)return
    positionFrame()
    if(wayland)sendDock(data)
    else {
      pixels=data
      if(!overlay.isVisible())overlay.showInactive()
      inputTimer??=setInterval(hitTest,16)
    }
  })
  app.on('activate',()=>openSettings())
  app.on('second-instance',()=>showPanel())
}
if(!app.requestSingleInstanceLock())app.quit()
else app.whenReady().then(launch)
