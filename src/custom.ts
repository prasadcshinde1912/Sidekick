import {randomUUID} from 'node:crypto'
import {lstatSync,readFileSync,mkdirSync,writeFileSync,readdirSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {Pack,poses} from './model'

function read(dir:string,name:string,limit:number){
  const file=join(dir,name)
  const stat=lstatSync(file)
  if(!stat.isFile()||stat.size>limit)throw Error('Invalid pack file')
  return readFileSync(file)
}
function inspect(dir:string,id:string){
  if(!lstatSync(dir).isDirectory())throw Error('Expected a pack directory')
  const {version,name,frames,fps,license}=JSON.parse(read(dir,'manifest.json',4096).toString())
  if((version!==1&&version!==2)||typeof name!=='string'||!name.trim()||name.length>24||
    /[\x00-\x1f\u202a-\u202e]/.test(name)||!Number.isInteger(frames)||frames<1||frames>16||
    !Number.isInteger(fps)||fps<1||fps>30)throw Error('Invalid manifest')
  const pack:Pack={id,version,name:name.trim(),frames,fps,rig:3,art:'sprites.png',accent:'#69eed3',
    license:typeof license==='string'?license.slice(0,120):'User supplied'}
  const bytes=read(dir,pack.art,12*1024*1024)
  if(bytes.toString('hex',0,16)!=='89504e470d0a1a0a0000000d49484452'||bytes[25]!==6)
    throw Error('Expected RGBA PNG')
  const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20)
  const size=width/frames
  if(!Number.isInteger(size)||size<32||size>512||size*(version===1?8:poses.length)!==height||width*height>8_388_608)
    throw Error('Invalid sprite dimensions')
  return {pack,bytes,width,height}
}

export class CustomPacks {
  private entries=new Map<string,{pack:Pack;bytes:Buffer}>()
  get list(){return Array.from(this.entries.values(),e=>e.pack)}
  sprite(id:string){
    const item=this.entries.get(id)
    if(!item)throw Error('Unknown pack')
    return item.bytes
  }
  constructor(private root:string,private decode:(data:Buffer,w:number,h:number)=>Buffer){
    mkdirSync(root,{recursive:true})
    for(const id of readdirSync(root)){
      if(!/^custom-[0-9a-f-]{36}$/.test(id)||this.entries.size>=8)continue
      try{this.load(join(root,id),id,false)}
      catch{console.warn('Skipped an invalid custom sprite pack')}
    }
  }
  private load(dir:string,id:string,copy:boolean){
    const {pack,bytes,width,height}=inspect(dir,id)
    const png=this.decode(bytes,width,height)
    if(!png.length||png.length>12*1024*1024)throw Error('Invalid sprite data')
    if(copy){
      const dest=join(this.root,id)
      mkdirSync(dest)
      try{
        writeFileSync(join(dest,'sprites.png'),png)
        writeFileSync(join(dest,'manifest.json'),JSON.stringify(pack))
      }catch(error){rmSync(dest,{recursive:true,force:true});throw error}
    }
    this.entries.set(id,{pack,bytes:png})
    return id
  }
  import(dir:string){
    if(this.entries.size>=8)throw Error('Pack limit reached')
    return this.load(dir,`custom-${randomUUID()}`,true)
  }
  remove(id:string){
    if(!this.entries.has(id))return
    rmSync(join(this.root,id),{recursive:true,force:true})
    this.entries.delete(id)
  }
}
