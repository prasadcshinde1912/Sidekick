export type Size={width:number;height:number}
export const compact={width:352,height:414}
export const expanded={width:660,height:700}
export function fitChat(size:Size,area:Size):Size{
  const clamp=(n:number,min:number,max:number,fallback:number)=>
    Math.min(max,Math.max(min,Number.isFinite(n)?Math.round(n):fallback))
  return {width:clamp(size?.width,320,Math.min(area.width,1440),compact.width),
    height:clamp(size?.height,308,Math.min(area.height,1200),compact.height)}
}
export type ChatSizes={large:boolean;small:Size;big:Size}
export function restoreSizes(data?:Partial<ChatSizes>):ChatSizes{
  const max={width:1440,height:1200}
  return {large:data?.large===true,small:fitChat(data?.small??compact,max),big:fitChat(data?.big??expanded,max)}
}
