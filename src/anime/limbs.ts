import {Hero,palettes} from './portrait'

export function limbs(id:Hero){
  const [skin,shade,light,,dark,trim,cloth]=palettes[id]
  const robes=id==='lyra'||id==='kaede'
  const belt=id==='lyra'?'#ffcf7e':id==='ren'?'#f3ab51':id==='kuro'?'#51dacc':'#99deff'
  const upper=robes?`
    <path fill="${cloth}" d="M-14 -3Q-3 -20 12 -3L13 26L18 53L10 68L-13 65L-19 53L-13 28Z"/>
    <path fill="${trim}" opacity=".75" stroke="none" d="M11 8L4 33L10 29L2 47L-8 52L9 50L-5 60L10 64L16 53Z"/>
    <path fill="none" stroke="#857690" d="M-13 18L-9 24L-12 42L-8 38M-15 52L-8 56"/>
    <path fill="${dark}" d="M-17 3Q-14 -17 9 -9L15 11L-19 23Z"/>
    <path fill="${trim}" d="M-17 11L9 0L15 6L-18 19Z"/>
    <path fill="none" stroke="${belt}" stroke-width="1.8" d="M-16 4L9 -5M-17 21L13 10"/>`:
    `<path fill="${id==='ren'?skin:dark}" d="M-15 6Q-12 -12 4 -11Q17 -6 15 21L17 37L11 55L10 68L-10 68L-13 49L-15 43L-13 25Z"/>
    <path fill="${id==='ren'?shade:'#0d1526'}" stroke="none" d="M12 3L6 22L-9 29L1 28L-4 40L8 33L6 48L-5 58L10 53L16 34Z"/>
    <path fill="${id==='ren'?light:'#576279'}" stroke="none" d="M-11 14Q-15 7 -3 0L-7 19L-11 25Z M-10 34L-2 30L-8 47Z"/>
    <path fill="none" stroke="${id==='ren'?'#6b3440':'#88a8bd'}" d="M-8 55L0 60L4 56M-11 28L-7 26"/>
    ${id==='kuro'?`<path fill="#44546b" d="M-17 2Q-9 -13 11 -7L15 14L-16 25L-20 18Z"/>
      <path fill="#8395a9" d="M-17 2L9 -6L-12 8L-18 17Z"/>
      <path stroke="${belt}" stroke-width="2" d="M-14 19L11 10M-14 35L13 31"/>`:''}`
  const fore=`<path fill="${id==='ren'?cloth:dark}" d="M-10 -4L10 -3L13 14L7 58L-7 58L-13 21Z"/>
    <path stroke="none" fill="${id==='ren'?'#b38475':trim}" d="M3 0L11 11L7 49L0 54L-4 40L1 16L-9 13Z"/>
    ${id==='ren'?`<path fill="none" stroke="#815864" d="M-10 3L11 8L-12 12L12 20L-10 24L10 31L-9 34L8 42L-7 46L7 50"/>`:
    `<path fill="${id==='kuro'?'#75869d':trim}" d="M-12 0L8 3L9 13L-3 49L-11 29Z"/>
    <path fill="${id==='kuro'?'#d1dee6':cloth}" opacity=".8" stroke="none" d="M-11 2L-3 6L-7 28Z"/>
    <path fill="none" stroke="${belt}" d="M-10 7L5 11L-3 39L-7 22L-1 23M-8 50L8 47" stroke-width="1.6"/>`}
    <path fill="${dark}" d="M-8 49L8 51L8 58L-8 59Z"/>
    <path stroke="${belt}" d="M-6 53L7 54"/>`
  const glove=id==='kuro'?'#20253a':skin
  const palm=`<path fill="${glove}" d="M-7 -1L7 -1L10 7L19 14Q20 17 16 17L10 14L9 26Q8 31 5 27L4 18L3 32Q1 35 0 31L-1 18L-2 31Q-5 33 -5 29L-5 17L-7 26Q-10 28 -10 24L-10 10Z"/>
    <path stroke="${shade}" stroke-width=".75" d="M7 8Q2 10 4 15L-6 12" fill="none"/>`
  const fist=`<path fill="${glove}" d="M-7 -1L6 -1L11 7L8 17L4 21L-6 19L-10 11Z"/>
    <path stroke-width=".8" fill="none" d="M7 5L1 11L4 15L8 12M-7 14L-3 16L-1 12M-4 19L-3 16L3 18"/>`
  const thigh=`<path fill="${dark}" d="M-19 -14L20 -11L24 39L18 79L22 93L12 119L-17 119L-24 99L-19 82L-24 56Z"/>
    <path fill="${robes?trim:'#424057'}" stroke="none" d="M-15 0L8 21L-10 15L6 66L-8 48L-4 83L11 99L-11 90L-1 100L-15 107L-20 99L-16 76L-21 55Z"/>
    <path fill="#100f22" opacity=".62" stroke="none" d="M17 2L10 46L13 61L-3 39L16 76L10 86L17 81L22 36Z"/>
    <path fill="none" stroke="#141526" d="M-16 75L-4 88M-20 98L-9 101M14 39L16 24"/>
    ${id==='kuro'?`<path fill="#121b2a" d="M-23 41L22 35L22 43L-23 49Z M-22 54L20 49L21 55L-23 61Z"/>
      <path fill="#494353" d="M-26 35L-5 34L-3 62L-22 65Z"/><path stroke="#86a9ad" d="M-24 46L-7 43"/>`:''}
    ${robes?`<path fill="${dark}" d="M-23 -4L18 5L30 117L10 111L-3 126L-36 116Z"/>
      <path stroke="none" fill="${trim}" d="M-20 5L-6 52L-6 113L-16 107L-12 80L-26 108L-23 70Z M5 19L16 107L10 97Z"/>
      <path stroke="${belt}" stroke-width="1.8" fill="none" d="M-31 110L-4 119L10 106L25 111M-25 105L-19 90L-17 106L-7 100"/>`:''}`
  const shin=`<path fill="${dark}" d="M-16 -9L14 -8L20 23L10 75L11 105L-10 105L-12 73L-21 21Z"/>
    <path fill="${id==='ren'?'#ded2c5':trim}" d="M-19 10L14 19L8 83L-12 79Z"/>
    <path fill="#121329" opacity=".47" stroke="none" d="M3 19L14 21L6 81L-4 75L1 66L-3 62L5 56L0 51Z"/>
    ${id==='ren'?`<path fill="none" stroke="#906965" d="M-16 21L12 30L-16 35L11 43L-14 46L10 55L-13 58L9 68L-12 71L7 76"/>`:
    `<path fill="${dark}" d="M-20 -4L-1 -12L14 1L8 21L-9 33L-19 18Z"/>
     <path fill="${trim}" stroke="none" d="M-17 0L0 -9L-8 11L-7 28L-13 17Z"/>
     <path fill="none" stroke="${belt}" d="M-16 2L-6 8L8 2M-12 29L-8 65L-3 45M-12 71L9 76"/>`}
    <path fill="#252036" d="M-13 81L10 78L13 86L7 95L14 111L9 118L-35 118Q-40 112 -30 108L-12 97L-16 92Z"/>
    <path fill="${trim}" d="M-14 90L5 85L-8 98L-22 106L-10 106L-21 111L-32 110L-10 97Z"/>
    <path fill="none" stroke="${belt}" d="M-30 114L8 114M-14 85L8 82"/>`
  const relaxed=`<path fill="${skin}" d="M-6 -2L6 -2L7 6L11 16L9 18L4 12L5 23L2 30L0 29L-1 25L-4 27L-6 24L-9 14Z"/>
    <path fill="${shade}" stroke="none" d="M-6 0L5 0L-4 4L-5 16L-1 24L-6 22L-8 14Z"/>
    <path stroke-width=".7" fill="none" d="M-1 25L0 21L-2 16M-5 14L-3 21L-4 25"/>`
  const split=shin.indexOf('<path fill="#252036"')
  return {upper,fore,palm,fist,relaxed,thigh,shin,calf:shin.slice(0,split),boot:shin.slice(split)}
}
