import {contextBridge, ipcRenderer} from 'electron'
import type {Bridge} from './model'
const api:Bridge = {
  resizeChat:edge=>ipcRenderer.send('resize-chat',edge),
  stride:()=>ipcRenderer.invoke('stride'),
  assistant:req=>ipcRenderer.invoke('assistant',req),
  notices:fn=>{ipcRenderer.on('notice',(_,event)=>fn(event))},
  settingsPage:fn=>{ipcRenderer.on('page',(_,page)=>fn(page))},
  dismissed:fn=>{ipcRenderer.on('dismiss',()=>fn())},
  importPack:()=>ipcRenderer.invoke('import-pack'),
  removePack:id=>ipcRenderer.invoke('remove-pack',id),
  sprite:id=>ipcRenderer.invoke('sprite',id),
  subscribe(fn) {
    ipcRenderer.on('state', (_,state)=>fn(state))
    ipcRenderer.send('ready')
  },
  action:name=>ipcRenderer.send('action',name),
  update:p=>ipcRenderer.send('update',p),
  frame:data=>ipcRenderer.send('frame',data)
}
contextBridge.exposeInMainWorld('sidekick',api)
