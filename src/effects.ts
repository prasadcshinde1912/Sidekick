import type {State} from './model'

// Composite accessories after the rig so imported sprite sheets use the same
// timing and their bitmap pixels stay unchanged.
export function effects(canvas:HTMLCanvasElement,s:State,time:number,work:number){
  const c=canvas.getContext('2d')!,n=canvas.width
  c.setTransform(n/160,0,0,n/160,0,0)
  if(s.pose==='Dance'&&!s.activity){
    const beat=Math.sin(time*8)
    const image=c.getImageData(0,0,n,n)
    const tmp=document.createElement('canvas')
    tmp.width=tmp.height=n
    tmp.getContext('2d')!.putImageData(image,0,0)
    c.clearRect(0,0,160,160)
    c.save();c.translate(80+beat*9,148-Math.abs(beat)*12);c.rotate(beat*.16)
    c.scale(.86,.86);c.drawImage(tmp,-80,-148,160,160);c.restore()
  }
  if(work>.24){
    const open=Math.min(1,(work-.24)*1.7)
    const laptop=(x:number,y:number,w:number,h:number,fill:string,r=3)=>{
      c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=fill;c.fill()
      c.lineWidth=1.5;c.strokeStyle='#101429';c.stroke()
    }
    laptop(49,137,62,6,'#8496b4')
    for(const side of [-1,1]){
      const y=127+(open===1?Math.sin(time*19)*side*3:0)
      laptop(74+side*28,y,13,9,'#a4bbc9',4)
    }
    c.save();c.translate(80,139);c.scale(1,open)
    laptop(-26,-33,52,33,'#253652',4)
    laptop(-22,-30,44,26,'#344d6b')
    c.fillStyle='#71ffdd';c.font='bold 13px monospace';c.textAlign='center';c.fillText('</>',0,-13)
    c.restore()
  }
  if(s.status){
    const text=s.status.startsWith('OpenCode')?'Coding…':s.status.slice(0,20)
    c.font='bold 11px system-ui';c.textAlign='center'
    const width=Math.min(156,c.measureText(text).width+16)
    c.beginPath();c.roundRect(80-width/2,1,width,18,8);c.fillStyle='#101826ed';c.fill()
    c.fillStyle='#8ffbe2';c.fillText(text,80,14,146)
  }
}
