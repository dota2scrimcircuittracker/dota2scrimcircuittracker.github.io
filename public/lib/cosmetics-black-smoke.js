// Black Smoke: the Wrapped opening slide's drifting smoke as a card finish. Two tileable textures
// (scripts/gen/black-smoke.py: black wisps with a pale haze so they read on dark art) drift one tile per
// cycle so the loop never jumps; the second is mirrored and slower. Motion is the .w2 slide (cosmetics-wave2.css),
// paced on --particle-speed. The textures carry .exp-texture so the card watcher leaves their href alone.
import {layer} from './cosmetics-wave-finishes.js';

const TILES=[
 {src:'/img/cosmetics/black-smoke-a.webp',size:300,t:45,dx:1,dy:-1,opacity:.62,mirror:false},
 {src:'/img/cosmetics/black-smoke-b.webp',size:440,t:70,dx:1,dy:1,opacity:.46,mirror:true},
];

function blackSmoke(item,id){
 let defs='',body='';
 TILES.forEach((tile,k)=>{
  const s=tile.size,p=`${id}-smoke-${k}`;
  defs+=`<pattern id="${p}" width="${s}" height="${s}" patternUnits="userSpaceOnUse"><image class="exp-texture" href="${tile.src}" width="${s}" height="${s}"/></pattern>`;
  // One tile of slack on every side covers the drift; mirrored about the card's centre line.
  const sheet=`<rect x="${-s}" y="${-s}" width="${300+2*s}" height="${400+2*s}" fill="url(#${p})"/>`;
  const drift=`<g class="w2 slide" style="--t:${tile.t}s;--dx:${tile.dx*s}px;--dy:${tile.dy*s}px">${sheet}</g>`;
  body+=`<g opacity="${tile.opacity}"${tile.mirror?' transform="matrix(-1 0 0 1 300 0)"':''}>${drift}</g>`;
 });
 return layer(item,id,defs,`<g class="w2f">${body}</g>`);
}

export const BLACK_SMOKE_FINISHES={'black-smoke':blackSmoke};
// Picker swatches are SVG drawn as an <img>, which can't load the textures; this one is the two tiles as CSS
// backgrounds instead (.black-smoke-swatch, cosmetics-wave3.css), held still.
export const blackSmokeSwatchHtml=()=>'<span class="exp-finish black-smoke-swatch" aria-hidden="true"></span>';
