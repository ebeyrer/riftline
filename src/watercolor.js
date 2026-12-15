import { WORLD_W as W, WORLD_H as H, TILE } from './constants.js';

const pigments = {
  '#3cf0ff': '#61edec', '#21d9ff': '#32cfe9', '#8a5cff': '#aa83ff',
  '#ffb020': '#ffb948', '#ff3d7f': '#ff5482',
  '#1d2436': '#24314c', '#262f45': '#405475', '#3a4357': '#536781',
};
export const pigment = color => pigments[color] || color;

function surface(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c.getContext('2d');
}

// Independent seeds keep painting out of the simulation's random stream.
function random(seed) {
  return () => (seed = seed * 16807 % 2147483647) / 2147483647;
}

// Seamless value noise. Coarse scales model water spreading, finer ones
// pick out pigment in the hollows of the paper.
function noise(size, step, rnd) {
  const n = size / step;
  const grid = Float32Array.from({ length: n * n }, () => rnd() - 0.5);
  return (x, y) => {
    x /= step;
    y /= step;
    const i = x | 0, j = y | 0, u = x - i, v = y - j;
    const a = j * n, b = ((j + 1) % n) * n, k = (i + 1) % n;
    return (grid[a+i]*(1-u) + grid[a+k]*u)*(1-v) + (grid[b+i]*(1-u) + grid[b+k]*u)*v;
  };
}

function textures() {
  const size = 256, rnd = random(927);
  const paper = surface(size, size), wash = surface(size, size);
  const grain = paper.createImageData(size, size), tint = wash.createImageData(size, size);
  const [hill, pool, fleck, tooth] = [64, 16, 4, 2].map(s => noise(size, s, rnd));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = 4 * (y * size + x);
    const relief = tooth(x,y) - tooth((x+1)%size,(y+1)%size) + rnd() - 0.5;
    const density = hill(x,y) + pool(x,y)*0.7 + fleck(x,y)*0.45 + relief*0.18;
    grain.data.set(relief > 0 ? [255,246,217,relief*42] : [18,22,46,-relief*55], i);
    tint.data.set(density > 0 ? [255,235,196,density*138] : [16,30,70,-density*170], i);
  }
  paper.putImageData(grain, 0, 0);
  wash.putImageData(tint, 0, 0);
  return { paper: paper.canvas, wash: wash.canvas };
}

function contour(g, w, h, r, rnd) {
  const bend = Math.min(1.6, h/7, w/7);
  const drift = () => (rnd()-0.5)*bend*2;
  g.beginPath();
  g.moveTo(r, 0);
  g.quadraticCurveTo(w/2, drift(), w-r, 0);
  g.quadraticCurveTo(w, 0, w, r);
  g.quadraticCurveTo(w+drift(), h/2, w, h-r);
  g.quadraticCurveTo(w, h, w-r, h);
  g.quadraticCurveTo(w/2, h+drift(), r, h);
  g.quadraticCurveTo(0, h, 0, h-r);
  g.quadraticCurveTo(drift(), h/2, 0, r);
  g.quadraticCurveTo(0, 0, r, 0);
  g.closePath();
}

export class Watercolor {
  constructor(ctx) {
    const { paper, wash } = textures();
    this.paper = ctx.createPattern(paper, 'repeat');
    this.granulation = ctx.createPattern(wash, 'repeat');
    this.wash = wash;
    this.shapes = new Map();
    this.motion = matchMedia('(prefers-reduced-motion: reduce)');
    this.phase = 0;
  }

  begin() {
    this.phase = this.motion.matches ? 0 : Math.floor(performance.now()/120) % 6;
  }

  finish(g) {
    g.fillStyle = this.paper;
    g.fillRect(0, 0, W, H);
  }

  glaze(g, x, y, w, h) {
    g.save();
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 0.55;
    g.fillStyle = this.granulation;
    g.fillRect(x, y, w, h);
    g.restore();
  }

  background(g) {
    const rnd = random(617);
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#192946');
    sky.addColorStop(0.56, '#607997');
    sky.addColorStop(0.8, '#c5a8a0');
    sky.addColorStop(1, '#453d62');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#ffebc8aa';
    g.beginPath();
    g.arc(W*0.73, H*0.27, 58, 0, 2*Math.PI);
    g.fill();
    // Successive transparent ridgelines leave the horizon showing through.
    for (let j = 0; j < 5; j++) {
      g.fillStyle = ['#524e7666','#454d7588','#33486aba','#203758cb','#192844ee'][j];
      g.beginPath();
      g.moveTo(0,H);
      let offset = 0;
      for (let x = 0; x <= W; x += 4) {
        offset = offset*0.94 + (rnd()-0.5)*13;
        g.lineTo(x, 350+j*71+Math.sin(x/91+j*4)*58+Math.sin(x/32+j)*14+offset);
      }
      g.lineTo(W,H);
      g.fill();
      g.strokeStyle = '#19284444';
      g.stroke();
    }
    g.scale(2.5, 2.5);
    g.fillStyle = g.createPattern(this.wash, 'repeat');
    g.fillRect(0, 0, W/2.5, H/2.5);
  }

  // Door height varies continuously. Scale a single full-height stamp.
  box(g, x, y, w, h, radius = 1, variant = this.phase, height = h) {
    const color = pigment(g.fillStyle);
    const key = [color,w,height,radius,variant].join('/');
    let stamp = this.shapes.get(key);
    if (!stamp) {
      const rnd = random(1013 + variant*193 + w*31 + height*17);
      const brush = surface((w+4)*2, (height+4)*2);
      brush.scale(2,2);
      brush.translate(2,2);
      contour(brush,w,height,radius,rnd);
      brush.fillStyle = color;
      brush.globalAlpha = 0.96;
      brush.fill();
      brush.clip();
      brush.drawImage(this.wash, rnd()*160, rnd()*160, w*2,height*2, 0,0,w,height);
      brush.strokeStyle = '#152442';
      brush.globalAlpha = 0.26;
      brush.lineWidth = 4;
      brush.stroke();
      brush.globalAlpha = 0.68;
      brush.lineWidth = 1.6;
      brush.stroke();
      stamp = brush.canvas;
      this.shapes.set(key, stamp);
    }
    const s = h/height;
    g.drawImage(stamp, x-2,y-2*s,w+4,h+4*s);
  }

  tile(g,x,y,pale) {
    const v = ((x/TILE)*13 + (y/TILE)*7) % 11;
    g.fillStyle = pale ? ['#eee1c7','#e0dcca','#f3e6d4'][v%3] : ['#26334c','#28384e','#2d3851'][v%3];
    this.box(g,x,y,TILE,TILE,1,v);
    g.strokeStyle = pale ? '#fff8dfaa' : '#92adb966';
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(x+2,y+TILE-4);
    g.quadraticCurveTo(x+v/4,y+14,x+2,y+2);
    g.lineTo(x+TILE-3,y+2+v/9);
    g.stroke();
  }

  rim(g, depth, half) {
    const rnd = random(1147 + this.phase*269);
    g.beginPath();
    for (let i = 0; i < 36; i++) {
      const a = i*Math.PI/18;
      g.lineTo(Math.cos(a)*(depth+rnd()-0.5), Math.sin(a)*(half+rnd()-0.5));
    }
    g.closePath();
    g.stroke();
  }
}

// Built once per glow color. Overlapping stains feather the outer edge.
export function bloom(g, color) {
  const rnd = random(313);
  g.fillStyle = color;
  for (let i = 0; i < 55; i++) {
    const a = rnd()*Math.PI*2, r = rnd()*24;
    g.globalAlpha = 0.06 + rnd()*0.12;
    g.beginPath();
    g.arc(32+r*Math.cos(a),32+r*Math.sin(a),2+rnd()*7,0,Math.PI*2);
    g.fill();
  }
}
