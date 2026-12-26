export type Language='en'|'hi'|'mr'
export type Activity='Listen'|'Think'|'Speak'|'Work'
export type Panel='chat'|'wheel'|'ai'
export const wheel=['Idle','Wave','Walk right','Sit','Dance','Talk','Walk left','Settings'] as const
export type WhatsApp={phoneId:string;version:string;contacts:string;keyState?:string}
export const languages={en:'English',hi:'हिन्दी',mr:'मराठी'}
export const zen='https://opencode.ai/inference/openai/v1'
export type Provider='zen'|'compatible'|'opencode'
export const initial={
  provider:'zen' as Provider,url:zen,model:'gpt-5.4-mini',
  language:'en' as Language,voice:false,transcription:'whisper-large-v3',speech:'kokoro-82m',speaker:'alloy'
}
export type Config=typeof initial
export type Profile=Config&{keyState:'none'|'session'|'encrypted'|'cli'}
export type Request=
  |{type:'whatsapp';account?:WhatsApp;token?:string}
  |{type:'profile'|'forget'|'cancel'|'clear'|'mic'|'models'}
  |{type:'save'|'test';config:Config;key:string}
  |{type:'send';text:string}
  |{type:'transcribe';audio:Uint8Array}
  |{type:'speaking'|'listening';active:boolean}
  |{type:'review';accept:boolean}
  |{type:'read'}
export type Result={error?:string;profile?:Profile;text?:string;audio?:Uint8Array;spoken?:boolean;account?:WhatsApp;models?:string[]}
export type Notice={status?:string;delta?:string;review?:string;reset?:boolean}
export function intent(text:string){
  const command=text.trim().toLowerCase().replace(/[.!।]+$/,'').trim()
  if(/\bwhats\s?app\b/.test(command))return 'whatsapp'
  if(command==='dance')return 'Dance'
  if(['walk left','बाएँ चलो','बाईं ओर चलो','डावीकडे चल'].includes(command))return 'Walk left'
  if(['walk right','दाएँ चलो','दाईं ओर चलो','उजवीकडे चल'].includes(command))return 'Walk right'
  if(['stop walking','stop','रुको','थांब'].includes(command))return 'Idle'
  if(/^(open|launch) (the )?calculator$/.test(command)||['कैलकुलेटर खोलो','कॅल्क्युलेटर उघड'].includes(command))return 'calculator'
  if(/^(\/code\s+|(build|create|make|develop) (me )?(an? )?(website|web ?app|web ?site|landing page|app|script|game)\b)/.test(command))return 'code'
  return 'chat'
}
