// Portrait coordinates are relative to the chin. The same ink layers are
// reused for close-ups and the full-size rig, including the eyelid cycle.
export const palettes = {
  ren:['#ad5743','#773748','#e59564','#ffbb47','#281e31','#d15332','#fce9c3'],
  kaede:['#ffdfca','#e49786','#fff1db','#5accff','#19264b','#3883bb','#faf4e6'],
  lyra:['#e9ab86','#ae5d62','#ffdfae','#d996ff','#39234e','#8951ae','#eedbfd'],
  kuro:['#f5be9d','#bd765e','#ffdeba','#5af9dc','#162433','#277d84','#a7c1d3']
}
export type Hero=keyof typeof palettes

export function portrait(id:Hero){
  const [skin,shade,light,iris]=palettes[id]
  const male=id==='ren'||id==='kuro'
  const jaw=male?'L22 -22 Q20 -17 5 -2 Q0 1 -5 -2 Q-20 -17 -22 -22':
    'Q23 -23 18 -16 Q12 -9 3 -2 Q0 0 -3 -2 Q-12 -9 -18 -16 Q-23 -23 -24 -42'
  const mirror=(ink:string)=>`${ink}<g transform="scale(-1 1)">${ink}</g>`
  const eye=male?'M5 -33 Q13 -35 21 -38 Q19 -27 6 -31Z':
    id==='lyra'?'M5 -32 Q11 -40 21 -37 Q21 -24 7 -29Z':'M5 -32 Q11 -39 21 -37 Q18 -25 7 -30Z'
  const face=`
    ${mirror(`<path fill="${skin}" d="M21 -35 Q31 -43 29 -32 Q25 -19 20 -21Z"/>
      <path fill="${shade}" stroke="none" d="M24 -33 Q29 -37 25 -29 L23 -26Z"/>`)}
    <defs>
      <linearGradient id="warm" x2=".2" y2="1"><stop stop-color="${shade}"/><stop offset=".52" stop-color="${skin}"/><stop offset=".84" stop-color="${light}"/><stop offset="1" stop-color="${skin}"/></linearGradient>
      <radialGradient id="rose"><stop stop-color="#ff565f" stop-opacity=".34"/><stop offset="1" stop-color="#fd8080" stop-opacity="0"/></radialGradient>
      <clipPath id="jaw"><path d="M-24 -42 Q-26 -69 0 -69 Q26 -69 24 -42 ${jaw}Z"/></clipPath>
    </defs>
    <path fill="url(#warm)" d="M-24 -42 Q-26 -69 0 -69 Q26 -69 24 -42 ${jaw}Z"/>
    <g clip-path="url(#jaw)">
    <path stroke="none" fill="${shade}" d="M-23 -52 L23 -52 L25 -18 L5 -2 L-1 -1 L14 -17 L18 -27 L15 -41 L10 -37 L8 -45 L-1 -36 L1 -45 L-12 -38 L-10 -43 L-22 -33Z"/>
    ${mirror(`<ellipse cx="14" cy="-24" rx="10" ry="5" fill="url(#rose)" stroke="none"/>
      <path fill="none" stroke="#ad5252" opacity=".56" stroke-width=".28" d="M11 -23l1 -1 M13 -23l1 -1 M15 -23l1 -1 M17 -23l1 -1"/>`)}
    </g>
    <path stroke="none" fill="${light}" opacity=".85" d="M-18 -26 L-10 -25 L-16 -24Z M-1 -29 L-2 -21 L0 -22Z"/>
    <path fill="${shade}" stroke="none" d="M1 -30 L4 -22 L0 -20Z M-4 -9 L3 -9 L0 -7Z"/>
    <path fill="none" stroke-width=".65" d="M-1 -21l1 1 2 -1"/>
    ${mirror(`<path fill="#231831" stroke="none" d="${male?'M3 -36 L20 -44 L22 -43 L15 -42 L6 -36Z':'M4 -40 Q13 -46 21 -42 Q13 -43 6 -39Z'}"/>
      <path d="M7 -38 Q14 -41 18 -40 M12 -26 L18 -28" stroke="#793f53" fill="none" stroke-width=".56"/>`)}
    ${id==='ren'?'<path stroke="#773847" fill="none" d="M-15 -44l4 13 -1 -3 4 11"/><path stroke="#ffc48a" d="M-13 -40l5 16" stroke-width=".55"/>':''}
    ${id==='lyra'?mirror('<path fill="#ffc661" d="M24 -24l3 5 -3 12 -2 -10Z"/><path fill="#ae63fe" d="M24 -14l3 5 -3 7 -3 -7Z"/>'):''}`
  const eyes=`<defs>
    <clipPath id="eye"><path d="${eye}"/></clipPath>
    <linearGradient id="iris" x2="0" y2="1"><stop stop-color="#31204f"/><stop offset=".68" stop-color="${iris}"/><stop offset="1" stop-color="#fff9b4"/></linearGradient>
    </defs>`+mirror(`
    <path d="${eye}" fill="#fff7ef" stroke-width=".36"/>
    <g clip-path="url(#eye)">
      <path d="M4 -39L23 -42L22 -35Q13 -36 6 -31Z" stroke="none" fill="#beb6ca"/>
      <ellipse cx="12.4" cy="-33.8" rx="${male?3.75:4.9}" ry="6.3" fill="#30203d"/>
      <ellipse cx="12.4" cy="-32.8" rx="${male?2.85:3.95}" ry="4.55" fill="url(#iris)" stroke="none"/>
      <path fill="#16162f" stroke="none" d="M5 -40 H20 V-34 Q11 -36 6 -32Z"/>
      <ellipse cx="12.4" cy="-34" rx="1.9" ry="3.7" fill="#21152c" stroke="none"/>
      <path d="M10 -30 Q12 -28 15 -31 M10 -32L9 -31M15 -32L16 -31" fill="none" stroke="#fff5bb" stroke-width=".45"/>
      <circle cx="14.8" cy="-35.3" r="1.38" fill="white" stroke="none"/>
      <circle cx="10" cy="-31.5" r=".54" fill="white" stroke="none"/>
      <path fill="${iris}" stroke="none" d="M8 -34L12 -35L10 -34Z M12 -32L13 -31L12 -30L11 -31Z"/>
    </g>
    <path fill="#20142d" stroke="none" d="${male?'M3 -34 L20 -39 L24 -41 L20 -36 L16 -36 L6 -32Z':'M4 -32 Q10 -41 20 -39 L24 -41 L21 -37 L24 -38 L19 -33 L18 -36 Q11 -38 4 -32Z'}"/>
    <path fill="none" stroke="#402337" stroke-width=".35" d="M18 -29l1 .6M16 -28l.7 .65 M8 -36Q13 -40 19 -40"/>`)
  const shut=mirror('<path d="M5 -32 Q13 -28 22 -34 L19 -30 Q11 -27 5 -32Z" fill="#271833" stroke-width=".4"/>')
  const lips=id==='kuro'?`<path fill="#20293f" d="M-25 -30 L0 -24 L24 -30 L20 -12 L5 1 Q0 4 -6 0 L-22 -13Z"/>
    <path fill="#3b4c69" stroke="none" d="M-22 -27 L0 -23 L-15 -20 L0 -18 L-10 -17 L-3 -5 L-19 -14Z"/>
    <path fill="#0e1529" stroke="none" d="M0 -23 L23 -29 L19 -14 L4 0 L13 -18 L3 -15 L13 -22Z"/>
    <path d="M-20 -25 L-5 -23 M6 -22 L21 -26" stroke="#5aded3" fill="none"/>`:
    `<path fill="none" d="M-6 -13 Q-1 -12 3 -13 L6 -14" stroke-width=".85"/>`
  const talk=id==='kuro'?lips:`<path fill="#692a42" d="M-6 -14 L6 -14 Q1 -4 -6 -14Z"/><path stroke="#ffe9d2" d="M-4 -13 H4"/>`
  const focus=id==='kuro'?lips:'<path d="M-5 -12 Q0 -14 4 -12L0 -12.5Z" fill="#7b4054" stroke-width=".5"/>'
  const profile=`<path fill="${skin}" d="M-22 -48Q-15 -69 12 -60Q32 -53 29 -31L35 -22L29 -20Q29 -9 21 -2Q17 2 8 -3L-15 -17Z"/>
    <path fill="${shade}" stroke="none" d="M-22 -49L27 -50L25 -39L19 -43L16 -36L4 -41L-2 -29L-4 -17L13 -3L-16 -15Z"/>
    <path fill="${skin}" d="M-7 -30Q-19 -40 -16 -30Q-13 -20 -6 -21"/>
    <path fill="none" stroke="${shade}" d="M-13 -31L-9 -28L-11 -25M28 -27L31 -22L28 -22"/>
    <path fill="${light}" stroke="none" d="M7 -25L17 -26L14 -24Z"/>
    <path fill="#21172a" d="M2 -43L20 -39L20 -37L3 -41Z"/>
    ${id==='lyra'?'<path fill="#fbc55c" d="M-12 -22L-9 -14L-12 -6L-15 -14Z"/>':''}
    ${id==='ren'?'<path stroke="#773748" d="M7 -44L15 -23"/>':''}
    ${id==='kuro'?`<path fill="#20293f" d="M-10 -26L17 -23L32 -25L28 -10L19 1L3 -5L-10 -15Z"/>
      <path fill="#455872" stroke="none" d="M-6 -23L24 -19L8 -16L19 -12L-6 -15Z"/>
      <path fill="none" stroke="#5aded3" d="M2 -20L15 -18M23 -19L29 -21"/>`:
      '<path fill="none" d="M19 -13L28 -14"/>'}`
  return {face,eyes,shut,lips,talk,focus,profile}
}
