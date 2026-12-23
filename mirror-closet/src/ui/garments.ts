import type { GarmentType } from '../domain/types';

/* Drawn garments, in a 300 x 620 space shared with the figure. Colors are validated #rrggbb on load. */
type Draw = (color: string) => string;

const shade=(d: string, c: string, x = '')=>`<path d="${d}" fill="${c}" ${x}/><path d="${d}" fill="url(#sh)"/>`;
const L = '#00000038', W = '#ffffff70';
const sleeves=(c: string, w: number, y = 288)=>['M120 112Q99 114 96 155L91 205L84 '+y,'M180 112Q201 114 204 155L209 205L216 '+y].map((d,i)=>`<path d="${d}" fill="none" stroke="#00000038" stroke-width="${w+2}" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round"/>${i?`<path d="${d}" fill="none" stroke="#0002" stroke-width="${w*.45}" transform="translate(${w*.25} 0)"/>`:''}`).join('');
const TORSO='M128 95Q150 114 172 95L190 102Q203 107 202 126L194 172L194 294L106 294L106 172L98 126Q97 107 110 102Z',SHORT='M128 95Q150 114 172 95L192 102Q205 107 209 120L224 172L197 180L192 160L194 294L106 294L108 160L103 180L76 172L91 120Q95 107 108 102Z';
const collar = (c: string) =>`<path d="M128 93L150 114L138 124L122 100ZM172 93L150 114L162 124L178 100Z" fill="${c}" stroke="${L}"/>`;
const btn=(y0: number, y1: number, n: number, x = 150)=>Array.from({length:n},(_,i)=>`<circle cx="${x}" cy="${y0+(y1-y0)*i/(n-1)}" r="1.9" fill="${W}" stroke="${L}" stroke-width=".6"/>`).join('');
const PANT=(l: number, t: number) =>`M108 272L192 272Q200 336 197 400L${192-t} ${l}L${158} ${l}L152 338L148 338L142 ${l}L${108+t} ${l}L103 400Q100 336 108 272Z`;
const mir = (s: string) =>s+`<g transform="matrix(-1 0 0 1 300 0)">${s}</g>`;
export const GARMENT: Record<GarmentType, Draw> = {
tee:c=>shade(SHORT,c,`stroke="${L}"`)+`<path d="M128 96Q150 118 172 96" fill="none" stroke="${L}" stroke-width="3"/>`,
polo:c=>shade(SHORT,c,`stroke="${L}"`)+collar(c)+`<path d="M150 114V152" stroke="${L}" stroke-width="2"/>`+btn(124,146,3),
shirt:c=>sleeves(c,25)+shade(TORSO,c,`stroke="${L}"`)+collar(c)+`<path d="M146 116V294M154 116V294" stroke="${L}" stroke-width=".9"/>`+btn(130,282,7),
knit:c=>sleeves(c,29)+shade(TORSO,c,`stroke="${L}"`)+`<path d="M128 97Q150 119 172 97" fill="none" stroke="${L}" stroke-width="5"/><path d="M107 286H193" stroke="${L}" stroke-width="14" stroke-dasharray="2 3"/><path d="M118 140V276M130 140V276M170 140V276M182 140V276" stroke="${L}" stroke-width="1.3" stroke-dasharray="5 3"/>`,
hoodie:c=>shade('M118 104Q112 68 150 66Q188 68 182 104Q150 134 118 104Z',c)+`<path d="M130 100Q128 78 150 77Q172 78 170 100Q150 112 130 100Z" fill="#0005"/>`+sleeves(c,30)+shade(TORSO,c,`stroke="${L}"`)+`<path d="M122 228H178L186 268H114Z" fill="none" stroke="${L}" stroke-width="2"/><path d="M141 110V150M159 110V146" stroke="${W}" stroke-width="2.5"/>`,
blazer:c=>sleeves(c,30)+mir(shade('M127 92L108 99Q95 104 96 124L101 316Q124 326 144 312L147 214Z',c,`stroke="${L}"`)+`<path d="M127 92L112 132L124 136L118 146L146 214Z" fill="${c}" stroke="${L}" stroke-width="1.6"/><path d="M107 262H132" stroke="${L}" stroke-width="4"/>`)+`<circle cx="143" cy="224" r="3" fill="${W}"/>`,
jacket:c=>sleeves(c,31)+mir(shade('M126 92L108 99Q94 104 95 124L99 292L140 292L140 118Z',c,`stroke="${L}"`)+`<path d="M126 90L118 112L139 124Z" fill="${c}" stroke="${L}" stroke-width="1.5"/><path d="M99 284H140" stroke="${L}" stroke-width="13" /><path d="M108 158H131V184H108Z" fill="none" stroke="${L}" stroke-width="1.6"/>`),
coat:c=>sleeves(c,33)+mir(shade('M126 90L107 98Q92 103 93 124L99 280L92 446L143 446L145 210Z',c,`stroke="${L}"`)+`<path d="M126 90L106 138L122 142L116 152L145 214Z" fill="${c}" stroke="${L}" stroke-width="1.8"/><path d="M103 292L128 298" stroke="${L}" stroke-width="5"/>`)+btn(236,306,3,138),
trousers:c=>shade(PANT(570,3),c,`stroke="${L}"`)+`<path d="M127 292L124 566M173 292L176 566" stroke="${L}" stroke-width="1.2"/><path d="M108 278H192" stroke="#1b1114" stroke-width="9"/><rect x="144" y="273" width="12" height="10" fill="#cfc6bd"/>`,
jeans:c=>shade(PANT(570,7),c,`stroke="${L}"`)+`<path d="M108 285H192M150 285V336M110 290Q114 312 130 288M190 290Q186 312 170 288M118 562H144M156 562H182" fill="none" stroke="${W}" stroke-width="1.4" stroke-dasharray="4 2"/>`,
shorts:c=>shade('M108 272L192 272L202 412L156 412L151 338L149 338L144 412L98 412Z',c,`stroke="${L}"`)+`<path d="M108 284H192M150 284V336" stroke="${L}" stroke-width="1.6"/>`,
sneakers:c=>mir(shade('M113 560H141L143 590H101Q102 574 113 566Z',c,`stroke="${L}"`)+`<path d="M99 590H144V599H99Z" fill="#f5f2ee" stroke="${L}"/><path d="M116 570L134 573M113 577L132 580" stroke="${W}" stroke-width="2.2"/>`),
loafers:c=>mir(shade('M114 562H140L142 595H100Q100 578 114 570Z',c,`stroke="${L}"`)+`<path d="M99 595H143V600H99Z" fill="#1b1114"/><path d="M109 577H140" stroke="${L}" stroke-width="5"/>`),
boots:c=>mir(shade('M111 520H143L143 592H99Q100 574 111 568Z',c,`stroke="${L}"`)+`<path d="M97 592H145V601H97Z" fill="#1b1114"/><path d="M118 534H136M118 544H136M118 554H136M116 564H135" stroke="${W}" stroke-width="1.7"/>`)};

