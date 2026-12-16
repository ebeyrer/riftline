import { WORLD_W as W, WORLD_H as H } from './constants.js';
import { blob, hash, random } from './watercolor-sprites.js';

const PAD = 24, width = W + 2 * PAD, height = H + 2 * PAD;
const layer = (id, tint) => ({ id, tint });
// Order is back to front. The final edge glaze can be left off.
export const BACKDROPS = {
  'dawn-cliffs': [layer('sun', '#dfa996'), layer('hills', '#625d87'), layer('cliffs', '#253957'), layer('mist', '#ffdec4')],
  'crystal-cavern': [layer('depths', '#386577'), layer('vault', '#101b38'), layer('crystals', '#87cfbb'), layer('shade', '#111731')],
  'flooded-ruins': [layer('overcast', '#9ab9b2'), layer('aqueduct', '#303e5c'), layer('water', '#305974'), layer('mist', '#dae9d7')],
  'storm-sky': [layer('overcast', '#8191ac'), layer('squall', '#222944'), layer('hills', '#182946'), layer('shade', '#181e39')],
  'misty-forest': [layer('overcast', '#aac2aa'), layer('hills', '#426561'), layer('pines', '#102e40'), layer('mist', '#dfebce')],
  'dusk-canyon': [layer('sun', '#cf806b'), layer('mesas', '#843f49'), layer('cliffs', '#432d49'), layer('shade', '#351e38')],
  'aurora-night': [layer('aurora', '#77cbaa'), layer('hills', '#19203e'), layer('pines', '#080f28'), layer('shade', '#0b1330')],
  'glass-lab': [layer('depths', '#7699ac'), layer('pipes', '#172f4b'), layer('glass', '#b7dfdd'), layer('shade', '#122345')],
};
export const EDGE_LAYERS = ['mist', 'shade'];
export const BACKDROP_IDS = Object.keys(BACKDROPS);
export const recipeFor = id => BACKDROP_IDS.includes(id) ? BACKDROPS[id] : null;

function sky({ g, tint, cloud, rnd }, top) {
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, top);
  grad.addColorStop(0.66, tint);
  grad.addColorStop(1, '#26314d');
  g.fillStyle = grad;
  g.fillRect(-PAD, -PAD, width, height);
  for (let i = 0; i < 90; i++)
    cloud(rnd()*W, rnd()*H, 220, 15 + rnd()*70, i%2 ? tint : top, 0.12);
}

function ridge({ rnd, shape, tint }, base, amplitude, step, opacity) {
  const points = [[-PAD, H+PAD]];
  let drift = 0;
  for (let x = -PAD; x < width; x += step) {
    drift = drift*0.88 + (rnd()-0.5)*amplitude;
    points.push([x, base + drift + Math.sin(x/109 + base)*44]);
  }
  shape(tint, opacity, [...points, [width, H+PAD]]);
}

const paintings = {
  sun(p) {
    sky(p, '#343959');
    const x = 800 + p.rnd()*220;
    p.cloud(x, 224, 180, 180, '#ffe4ba', 0.42);
    p.g.fillStyle = '#ffe9c59a';
    p.g.beginPath();
    p.g.arc(x, 224, 61, 0, Math.PI*2);
    p.g.fill();
    for (let i = 0; i < 24; i++) p.cloud(x-180+p.rnd()*400, 232+p.rnd()*110, 250, 9, p.tint, 0.34);
  },
  overcast(p) { sky(p, '#344761'); },
  depths(p) { sky(p, '#0e1832'); },
  aurora(p) {
    sky({ ...p, tint: '#41557b' }, '#101633');
    const { g, rnd, tint, cloud } = p;
    g.fillStyle = '#ffffda75';
    for (let i = 0; i < 320; i++) g.fillRect(rnd()*W, rnd()*440, rnd()*2, 1.6);
    for (let x = -PAD; x < width; x += 3) {
      const y = 200 + 68*Math.sin(x/166) + 21*Math.sin(x/65);
      cloud(x, y, 14, 84+rnd()*110, tint, 0.16);
      cloud(x, y+52, 12, 25, tint, 0.14);
    }
  },
  hills(p) {
    for (let i = 0; i < 3; i++) ridge(p, 361+i*88, 21, 5, 0.36+i*0.1);
  },
  cliffs(p) {
    for (let i = 0; i < 2; i++) {
      ridge(p, 482+i*72, 34, 6, 0.47);
      for (let j = 0; j < 38; j++) {
        const d = p.rnd()*390, x = i ? W-d : d, y = 146+d*1.15+p.rnd()*89;
        p.shape(p.tint, 0.24, [[x-68,y+51],[x,y],[x+35,y+8],[x+108,760],[x-100,760]]);
      }
    }
  },
  mesas({ rnd, tint, dab }) {
    for (let i = 0; i < 13; i++) {
      const x = i*106, y = 230+rnd()*216, w = 37+rnd()*88;
      for (let j = 0; j < 6; j++) dab(x-j*5, y+j*42, w+j*14, 480, tint, 0.29);
    }
  },
  vault(p) {
    for (let i = 0; i < 2; i++) {
      p.g.translate(0, H);
      p.g.scale(1, -1);
      ridge(p, 546, 54, 8, 0.57);
      ridge(p, 629, 85, 5, 0.62);
    }
  },
  crystals(p) {
    const { rnd, tint, shape, cloud } = p;
    for (let i = 0; i < 34; i++) {
      const x = rnd()*W, y = 730-rnd()*70, h = 135+rnd()*300, tip = x+rnd()*140-70;
      cloud(tip, y-h, 83, 98, tint, 0.33);
      shape(tint, 0.32, [[x-32,y],[tip-18,y-h+44],[tip,y-h],[tip+25,y-h+32],[x+31,y]]);
      shape('#e2ffe6', 0.19, [[x,y],[tip-18,y-h+44],[tip,y-h]]);
    }
    ridge({ ...p, tint: '#17223c' }, 638, 26, 6, 0.78);
  },
  aqueduct({ g, tint, rnd, dab }) {
    for (let x = -36; x < W; x += 174) {
      const y = x < 500 ? 294 : 363;
      if (x === 486) continue;
      dab(x-25, y-37-rnd()*32, 50, 465, tint, 0.43);
      if (x === 312) continue;
      for (let j = 0; j < 4; j++) {
        g.beginPath();
        g.arc(x+87, y+76, 87+rnd()*6, Math.PI, 2*Math.PI);
        g.lineWidth = 36+rnd()*14;
        g.globalAlpha = 1;
        g.strokeStyle = tint+'29';
        g.stroke();
      }
      dab(x, y-47, 178, 24, tint, 0.48);
    }
  },
  water({ rnd, tint, dab, cloud }) {
    dab(-PAD, 483, width, 300, tint, 0.78);
    for (let i = 0; i < 420; i++) cloud(rnd()*W, 482+rnd()*250, 8+rnd()*101, 1+rnd()*5, i%2 ? '#e7efe2' : '#152346', 0.24);
  },
  squall({ rnd, cloud, tint, shape }) {
    for (let i = 0; i < 155; i++) cloud(rnd()*W, rnd()*288, 198, 78, tint, 0.24);
    for (let i = 0; i < 460; i++) {
      const x = rnd()*width, y = rnd()*H;
      shape('#dde7ed', 0.19, [[x,y],[x+2,y],[x-44,y+87]]);
    }
  },
  pines({ rnd, tint, shape, dab }) {
    for (let i = 0; i < 84; i++) {
      const x = rnd()*W, y = 143+rnd()*355, size = 0.48+rnd()*0.75;
      dab(x-3, y, 6, H-y+30, tint, 0.28);
      for (let j = 1; j < 17; j++) {
        const w = (j*3+rnd()*13)*size, b = y+j*18*size;
        shape(tint, 0.23, [[x-w,b],[x,y+(j-4)*18*size],[x+w,b+8],[x,b-9]]);
      }
    }
  },
  pipes({ g, tint, rnd, dab }) {
    for (let i = 0; i < 9; i++) {
      const x = 34+i*152, y = 84+rnd()*305;
      g.beginPath();
      g.moveTo(-PAD,y);
      g.arcTo(x,y,x,760,49);
      g.lineTo(x,760);
      for (const w of [31,24,17,4]) {
        g.lineWidth = w;
        g.globalAlpha = 1;
        g.strokeStyle = w === 4 ? '#deffff30' : tint+'38';
        g.stroke();
      }
      for (let b = y+81; b < height; b += 124) dab(x-21,b,42,16,tint,0.45);
    }
  },
  glass({ rnd, tint, dab, cloud }) {
    for (let x = 56; x < W; x += 212) {
      const y = 85+rnd()*164;
      dab(x,y,122,523,tint,0.16);
      dab(x+12,y+11,8,490,tint,0.32);
      dab(x,y,122,20,'#20314b',0.48);
      for (let j = 0; j < 31; j++) cloud(x+rnd()*122, y+rnd()*489, 6, 7, tint, 0.48);
    }
  },
  mist({ rnd, tint, cloud }) {
    for (let i = 0; i < 83; i++) cloud(rnd()*W, H-rnd()*87, 248, 102, tint, 0.17);
  },
  shade({ rnd, tint, cloud }) {
    for (let i = 0; i < 90; i++) cloud(i%2 ? W : 0, rnd()*H, 52+rnd()*144, 158, tint, 0.16);
  },
};
export const LAYER_IDS = Object.keys(paintings);

export function paintLayer(g, { id, tint }, chamber, wash) {
  const rnd = random(hash(chamber + '/' + id));
  function shape(color, alpha, points) {
    g.beginPath();
    for (const [x,y] of points) g.lineTo(x,y);
    g.closePath();
    g.fillStyle = color;
    g.globalAlpha = alpha;
    g.fill();
  }
  function dab(x,y,w,h,color,alpha) {
    blob(g,x,y,w,h,Math.min(9,w/3),rnd,2);
    g.fillStyle = color;
    g.globalAlpha = alpha;
    g.fill();
  }
  function cloud(x,y,w,h,color,alpha) {
    g.save();
    g.translate(x,y);
    g.scale(w,h);
    const fade = g.createRadialGradient(0,0,0,0,0,1);
    fade.addColorStop(0,color);
    fade.addColorStop(1,color+'00');
    g.fillStyle = fade;
    g.globalAlpha = alpha;
    g.fillRect(-1,-1,2,2);
    g.restore();
  }
  g.save();
  g.translate(PAD,PAD);
  paintings[id]({ g, rnd, tint, shape, dab, cloud });
  // Keep the exposed paper transparent between silhouettes.
  g.globalCompositeOperation = 'source-atop';
  g.globalAlpha = 0.4;
  g.scale(1.8,1.8);
  g.fillStyle = g.createPattern(wash,'repeat');
  g.fillRect(-PAD,-PAD,width,height);
  g.restore();
}

export function parallax(previous, body, dt, reduced) {
  if (reduced || !body) return { x: 0, y: 0 };
  const ease = 1 - Math.exp(-Math.min(0.05, Math.max(0,dt))*8);
  const follow = (old, pos, half) => {
    const target = Math.max(-1, Math.min(1, 1-pos/half));
    return old + (target-old)*ease;
  };
  return { x: follow(previous.x,body.x,W/2), y: follow(previous.y,body.y,H/2) };
}

export class Backdrop {
  constructor(recipe, chamber, wash, scale) {
    this.scale = scale;
    this.layers = recipe.map((spec, i) => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(width*scale);
      canvas.height = Math.ceil(height*scale);
      const g = canvas.getContext('2d');
      g.scale(canvas.width/width,canvas.height/height);
      paintLayer(g,spec,chamber,wash);
      // Far layers barely move; the edge glaze moves most, and nothing travels past 20 px
      // (PAD keeps the canvas covered at full travel).
      const edge = EDGE_LAYERS.includes(spec.id);
      return { canvas, travel: edge ? 20 : [5,10,15][Math.min(i,2)] };
    });
    this.offset = { x: 0, y: 0 };
  }

  draw(g, body, time, reduced, pixelScale, originX, originY) {
    this.offset = parallax(this.offset,body,time-(this.time ?? time),reduced);
    this.time = time;
    // A native-size blit avoids resampling four large surfaces. Keep easing
    // continuous and round only the final destination in device pixels.
    const native = pixelScale === this.scale;
    if (native) {
      g.save();
      g.resetTransform();
    }
    for (const { canvas, travel } of this.layers) {
      const x = -PAD + this.offset.x * travel;
      const y = -PAD + this.offset.y * travel * 0.6;
      if (native) g.drawImage(canvas, Math.round(originX + x*pixelScale), Math.round(originY + y*pixelScale));
      else g.drawImage(canvas, x, y, width, height);
    }
    if (native) g.restore();
  }
}
