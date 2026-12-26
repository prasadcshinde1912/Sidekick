// Distances in fractions of one square sprite. A cycle is two steps.
export type Motion={distance:number;turn:number;pace:number}
const profiles={
  kuro:{stride:.39,stance:.64,height:.042},
  ren:{stride:.54,stance:.56,height:.091},
  kaede:{stride:.42,stance:.67,height:.033},
  lyra:{stride:.49,stance:.58,height:.066},
  pip:{stride:.30,stance:.53,height:.091},
  sol:{stride:.36,stance:.68,height:.062}
}
const smooth=(u:number)=>u*u*(3-2*u)
export function gait(id:string,m:Motion){
  const {stride,stance,height}=profiles[id as keyof typeof profiles]
  const phase=(m.turn>.5?0:m.distance/stride)%1
  const angle=phase*Math.PI*2
  const pivot=1-Math.abs(Math.cos(Math.PI*m.turn))
  const weight=Math.sin(angle)*(1-pivot),impact=Math.cos(2*angle)
  const swing=Math.cos(angle-.26)*(1-pivot)
  const foot=(side:number)=>{
    const p=(phase+(side<0?.5:0))%1
    const u=Math.max(0,(p-stance)/(1-stance))
    // The stance slope is exactly -1. Swing adds one full stride, with
    // zero relative ground velocity at release and touchdown.
    const reach=id==='sol'?smooth(Math.min(1,Math.max(0,(u-.17)/.66))):
      id==='lyra'?smooth(u**1.23):id==='kuro'?smooth(u**.82):smooth(u)
    const arc=Math.sin(Math.PI*u)
    const lift=id==='sol'?Math.min(1,arc*1.9):id==='pip'?Math.sqrt(arc):
      id==='ren'?arc*(1+.32*Math.cos(Math.PI*u)):arc*arc
    return {x:stride*(stance/2-p+reach)*(1-pivot),y:height*lift*(1-pivot),
      pitch:arc*(id==='lyra'?.49:id==='sol'?0:.22)*Math.cos(Math.PI*u)*(1-pivot),planted:p<=stance}
  }
  const sway=Math.sin(angle-.45)*(1-pivot)
  const load=(1+impact)/2
  const power=.5+.5*m.pace
  const body=()=>{
    switch(id){
      case 'kuro':return {drop:39+5*load,lean:.32+.14*power,shift:6*sway,trail:.24+.13*weight,arm:.32*swing,elbow:-.46}
      case 'ren':return {drop:6+15*load,lean:.035+.045*impact,shift:10*sway,trail:.10*sway,arm:.14+.72*swing,elbow:-1.21}
      case 'kaede':return {drop:10+4*load,lean:.085,shift:3*sway,trail:.06*Math.sin(angle-.8),arm:.15+.27*swing,elbow:-.42}
      case 'lyra':return {drop:9+8*load,lean:-.04+.04*sway,shift:12*sway,trail:.09+.2*Math.sin(angle-1),arm:.33+.46*Math.cos(angle-.65),elbow:-.28}
      case 'pip':return {drop:1-7*(1-load),lean:.11*weight,shift:3*sway,trail:.25*sway,arm:.25+.69*swing,elbow:0}
      default:return {drop:4*load**4,lean:.055*Math.tanh(4*weight),shift:5*Math.tanh(3*sway),trail:.04*sway,arm:.16+.33*Math.tanh(4*swing),elbow:0}
    }
  }
  const pose=body()
  return {...pose,drop:pose.drop*(1-pivot),foot,weight,impact,pivot,reverse:m.turn>.5}
}

// Two links between the hip and ankle. The boot is oriented independently.
export function legIK(x:number,y:number){
  const d=Math.hypot(x,y)
  const along=(110**2-90**2+d*d)/(2*d)
  const across=Math.sqrt(Math.max(0,110**2-along**2))
  return {x:(x*along+y*across)/d,y:(y*along-x*across)/d}
}
