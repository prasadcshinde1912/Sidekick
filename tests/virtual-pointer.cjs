// Bind only after the caller has verified its isolated test compositor.
const {execFileSync}=require('node:child_process')
const {join}=require('node:path')
const {createConnection}=require('node:net')
module.exports=(root,socket,width,height)=>{
  const globals=execFileSync('wayland-info').toString()
  const manager=Number(globals.match(/'zwlr_virtual_pointer_manager_v1'.*name:\s+(\d+)/)[1])
  const pointer=createConnection(join(root,socket))
  function request(id,opcode,...args){
    const buf=Buffer.alloc(8+args.length*4)
    buf.writeUInt32LE(id)
    buf.writeUInt32LE((buf.length<<16)|opcode,4)
    args.forEach((n,i)=>buf.writeUInt32LE(n,8+i*4))
    pointer.write(buf)
  }
  const name=Buffer.from('zwlr_virtual_pointer_manager_v1\0')
  const words=Array.from({length:name.length/4},(_,i)=>name.readUInt32LE(4*i))
  request(1,1,2)
  request(2,0,manager,name.length,...words,1,3)
  request(3,0,0,4)
  pointer.on('data',()=>{})
  return (op,x,y)=>{
    const time=Date.now()>>>0
    if(op==='set')request(4,1,time,Number(x),Number(y),width,height)
    else request(4,2,time,x==='button3'?273:272,Number(op==='press'))
    request(4,4)
  }
}
