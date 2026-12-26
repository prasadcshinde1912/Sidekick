import type {WhatsApp} from './assistant'
import {UserError} from './provider'

export function contacts(account:WhatsApp){
  if(!/^\d{5,24}$/.test(account.phoneId)||!/^v\d{1,3}\.0$/.test(account.version)||
    typeof account.contacts!=='string'||account.contacts.length>16000)throw new UserError('Check the WhatsApp phone ID, API version and contacts.')
  return account.contacts.split('\n').filter(s=>s.trim()).map(line=>{
    const [name,number,...extra]=line.split('=').map(s=>s.trim())
    if(!name||extra.length||!/^\+[1-9]\d{6,14}$/.test(number)||/[\p{Cc}\p{Cf}]/u.test(name))throw new UserError('Enter one contact per line: Name = +countrycode…')
    return {name,number}
  })
}
export function delivery(text:string,account:WhatsApp){
  const match=text.match(/^(?:open\s+)?whats\s?app[,:]?\s+(?:find\s+)?([^,\n]+?),?\s+send\s+([\s\S]+)$/i)
  if(!match)throw new UserError('Use “WhatsApp NAME, send MESSAGE”. Only configured contacts are eligible.')
  const matches=contacts(account).filter(c=>c.name.toLowerCase()===match[1].trim().toLowerCase())
  if(matches.length!==1)throw new UserError('No unique recipient. Check the exact name in WhatsApp settings.')
  const message=match[2].trim()
  if(!message||message.length>4096||/[\u202a-\u202e\u2066-\u2069\0]/.test(message))throw new UserError('Check the message length and characters.')
  return {...matches[0],message}
}
export async function sendWhatsApp(account:WhatsApp,token:string,item:ReturnType<typeof delivery>,signal:AbortSignal){
  const response=await fetch(`https://graph.facebook.com/${account.version}/${account.phoneId}/messages`,{
    method:'POST',redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(30000)]),
    headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},
    body:JSON.stringify({messaging_product:'whatsapp',to:item.number.slice(1),type:'text',text:{preview_url:false,body:item.message}})
  })
  if(!response.ok)throw new UserError(`WhatsApp returned HTTP ${response.status}. No acceptance confirmed.`)
  const body=await response.json() as {messages?:{id:string}[]}
  if(!body.messages?.[0]?.id)throw new UserError('No message ID returned. Check WhatsApp before retrying.')
  return `WhatsApp accepted the message for ${item.name} (${item.number}). Delivery is unconfirmed.`
}
