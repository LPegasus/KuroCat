import { KuroCatEngine } from '../../catEngine';
import type { CatSkinConfig } from '../../catSkins';
import type { KeyboardLayoutId } from '../../keyboardLayout';
import type { KeyboardOrientation } from '../../tailKeyTypes';
import { catAudio } from '../../audio';
import { invoke } from '@tauri-apps/api/core';
import type { WardrobeSkinAssets, Sprite2DLayerKey } from '../../wardrobeTypes';
import { isOri2d, isOri3d } from '../identity';
import './scene.css';

type Ctx = CanvasRenderingContext2D;
type Pose = (c: Ctx, t: number, turn: number, yell: number, paw: number) => void;
export type ShiftOptions = {
  old: CatSkinConfig;
  next: CatSkinConfig;
  layout: KeyboardLayoutId;
  orientation: KeyboardOrientation;
  white: boolean;
  zh: boolean;
};

function smooth(t: number, a: number, b: number) {
  const u = Math.max(0, Math.min(1, (t-a)/(b-a)));
  return u*u*(3-2*u);
}
function pulse(t: number, start: number, duration: number) {
  const u = (t-start)/duration;
  return smooth(u,0,.29) * (1-smooth(u,.54,1));
}
async function decode(src?: string) {
  if (!src?.startsWith('data:image/')) throw new Error('Missing image in local wardrobe');
  return new Promise<HTMLImageElement>((resolve,reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function detached() {
  const surface = document.createElement('canvas');
  surface.width = 640; surface.height = 640;
  return new KuroCatEngine(surface, { embedded: true });
}

async function actor(skin: CatSkinConfig, valid: () => boolean): Promise<Pose> {
  if (isOri3d(skin.id)) {
    const assets = await invoke<WardrobeSkinAssets>('get_wardrobe_skin_assets', {id:skin.id});
    const url = assets.glb3d?.dataUrl;
    if (!valid() || !url?.startsWith('data:')) throw new Error('Missing local rig');
    const {buildFrames} = await import('./frames');
    const seq = await buildFrames(url, valid);
    return (c,t,turn,yell,paw) => {
      const frame = Math.min(23, Math.round(paw < 0 ? 20 + 3*(1-turn) + 6*paw : 6*turn + 8*paw));
      c.drawImage(seq[frame], -128,-265,256,256);
    };
  }
  if (!isOri2d(skin.id)) {
    const pet = detached();
    pet.setCatAppearance(skin.id, skin);
    return (c,t,turn,yell) => pet.renderShiftCat(c,turn,yell);
  }
  const assets = await invoke<WardrobeSkinAssets>('get_wardrobe_skin_assets', {id:skin.id});
  const keys: Sprite2DLayerKey[] = ['base','blink','leftPaw','rightPaw','tail'];
  const [base, blink, left, right, tail] = await Promise.all(keys.map(key => decode(assets.sprite2d?.layers[key]?.dataUrl)));
  return (c,t,turn,yell,paw) => {
    c.save();
    c.translate(-128,-257);
    c.scale(.25,.25);
    // Tail curls away from the other cat. Pivot each foreleg at its shoulder.
    c.save();
    c.translate(284,812); c.scale(-.59,.59); c.rotate(-.83+.19*Math.sin(t*6));
    c.drawImage(tail, -287,-691,1024,1024);
    c.restore();
    c.save();
    c.translate(512,860);
    c.rotate(turn*.076 + .029*yell);
    c.drawImage(base,-512,-860,1024,1024);
    // The iris and catchlight move together within each photographed eyelid.
    if (turn>.01) {
      for (const [x,y] of [[380,390],[649,396]]) {
        c.save();
        c.beginPath(); c.ellipse(x-512,y-860,47,40,x < 512 ? .08 : -.08,0,Math.PI*2); c.clip();
        c.drawImage(base,x-56,y-44,111,88,x-568+turn*8,y-904,111,88);
        c.restore();
      }
    }
    if ((t > .65 && t < .74) || (t > 2.47 && t < 2.55)) {
      c.drawImage(blink,-512,-860,1024,1024);
    }
    c.restore();
    for (const side of [-1,1]) {
      const px = side<0 ? 255 : 769, py = side<0 ? 631 : 635;
      c.save();
      c.translate(px,py+132);
      c.rotate(side<0 ? -.16 + .06*yell : .14 - 1.62*paw);
      c.drawImage(side<0 ? left : right,-px,-py,1024,1024);
      c.restore();
    }
    c.restore();
  };
}

function bubble(c: Ctx, x: number, t: number, a: number, b: number,
  line: string, right: boolean) {
  const show = smooth(t,a,a+.095) * (1-smooth(t,b-.1,b));
  if (show <= 0) return;
  c.save();
  c.translate(x,61 - 3*Math.cos((t-a)*6));
  c.scale(.86+.14*show,.86+.14*show);
  c.globalAlpha *= show;
  c.font = 'bold 23px "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif';
  const w = Math.max(96,c.measureText(line).width + 39);
  const tip = right ? -18 : 18;
  const path = new Path2D();
  path.moveTo(tip-11,23);
  path.lineTo(-w/2+22,23);
  path.arcTo(-w/2,23,-w/2,0,22);
  path.arcTo(-w/2,-23,0,-23,22);
  path.arcTo(w/2,-23,w/2,0,22);
  path.arcTo(w/2,23,0,23,22);
  path.lineTo(tip+11,23);
  path.lineTo(tip+(right?-10:10),37);
  path.closePath();
  c.lineJoin='round';
  c.fillStyle='#211c2ab0';
  c.translate(0,4); c.fill(path); c.translate(0,-4);
  c.lineWidth=3; c.strokeStyle='#291c23';
  c.fillStyle=right ? '#ffdc85' : '#fffbef';
  c.fill(path); c.stroke(path);
  c.textAlign='center'; c.textBaseline='middle';
  c.fillStyle='#271921'; c.fillText(line,0,1);
  c.restore();
}

function retort(c: Ctx, x: number, y: number, size: number, sign: number) {
  if (size < .01) return;
  c.save(); c.translate(x,y); c.rotate(sign*.24); c.scale(size,size);
  c.lineJoin='round'; c.lineCap='round';
  for (let i=0; i<4; ++i) {
    c.rotate(Math.PI/2);
    c.beginPath(); c.moveTo(3,-14); c.quadraticCurveTo(3,-4,14,-3);
    c.lineWidth=8; c.strokeStyle='#fffaf0'; c.stroke();
    c.lineWidth=4; c.strokeStyle='#f24832'; c.stroke();
  }
  c.restore();
}

export async function prepareShift(opts: ShiftOptions, valid: () => boolean) {
  const [oldCat,newCat] = await Promise.all([actor(opts.old,valid), actor(opts.next,valid)]);
  const desk=detached();
  desk.setKeyboardConfig(opts.layout,opts.orientation,opts.white);
  const lines=opts.zh ? ['该我啦！','还没打完！','喵！','哼！'] : ['My turn!', 'Still typing!', 'MEOW!', 'Hmph!'];
  return (c: Ctx, t: number) => {
    const enter=smooth(t,0,.56), leave=smooth(t,2.32,3.12);
    const meet=smooth(t,.23,.62)*(1-smooth(t,2.30,2.88));
    const oldX=270-107*enter-350*leave;
    const newX=693-316*enter-107*smooth(t,2.61,3.26);
    const a=pulse(t,1.04,.55)+pulse(t,2.1,.36);
    const b=pulse(t,.47,.56)+pulse(t,1.7,.53);
    const one=(p: Pose,x: number,dir: number,voice: number,recoil: number,swat: number)=>{
      const bob=voice*(.66+.34*Math.sin(t*35));
      c.save();
      c.translate(x+dir*(11*voice-10*recoil), 364 - 9*bob - 3*Math.sin(t*5 + dir) - 11*recoil);
      c.scale(dir,1);
      c.beginPath();
      if (c.roundRect) c.roundRect(-136,-326,272,321,[0,0,131,131]);
      else c.rect(-136,-326,272,321);
      c.clip();
      c.rotate(.014*Math.sin(t*5) + .065*bob - .06*recoil);
      const end = dir===1 ? 1.68 : 2.29;
      const rigPhase = t > end - (dir===1 ? .305 : .294) && isOri3d((dir===1 ? opts.old : opts.next).id)
        ? -Math.max(.001, swat) : swat;
      p(c,t,meet,bob,rigPhase);
      c.restore();
    };
    c.save();
    c.beginPath(); c.rect(0,0,540,354); c.clip();
    one(oldCat,oldX,1,a,b,pulse(t,1.02,.66));
    one(newCat,newX,-1,b,a,pulse(t,1.65,.64));
    c.restore();
    desk.renderShiftDesk(c);
    bubble(c,377,t,.32,1.17,lines[0],true);
    bubble(c,161,t,.93,1.90,lines[1],false);
    bubble(c,390,t,1.61,2.35,lines[2],true);
    bubble(c,147,t,2.04,2.58,lines[3],false);
    retort(c,oldX-79,142,pulse(t,.89,.91),-1);
    retort(c,newX+79,142,pulse(t,1.48,.85),1);
    const flash=pulse(t,1.20,.35)+pulse(t,1.84,.36);
    if (flash>.01) {
      c.save();c.translate(270,251);c.scale(flash,flash);
      c.rotate(t<1.61 ? -.4 : .4);
      c.beginPath(); c.moveTo(4,-37);c.lineTo(-17,-1);c.lineTo(-3,0);
      c.lineTo(-9,31); c.lineTo(17,-8); c.lineTo(2,-8); c.closePath();
      c.lineJoin='round'; c.lineWidth=3; c.strokeStyle='#653714';
      c.fillStyle='#ffd252';c.stroke();c.fill();c.restore();
    }
  };
}

export function startShift(stage: HTMLElement, opts: ShiftOptions, valid: () => boolean) {
  let stopped=false, handle=0, played=false;
  const layer=document.createElement('canvas');
  layer.width=1080; layer.height=912;
  layer.className='ori-shift';
  layer.setAttribute('aria-hidden','true');
  const stop=()=>{
    if (stopped) return;
    stopped=true;
    cancelAnimationFrame(handle);
    layer.remove();
    layer.width=layer.height=1;
    stage.classList.remove('ori-squabble');
    window.removeEventListener('pointerdown',stop,true);
    window.clearTimeout(watchdog);
    if (played) catAudio.stopHandoverYowl();
  };
  let watchdog = window.setTimeout(stop, 6000);
  window.addEventListener('pointerdown',stop,true);
  catAudio.prewarmHandoverYowl();
  void prepareShift(opts, () => !stopped && valid()).then(paint=>{
    if (stopped || !valid()) return stop();
    const ctx=layer.getContext('2d');
    if (!ctx) return stop();
    window.clearTimeout(watchdog);
    watchdog=window.setTimeout(stop,4400);
    const begin=performance.now();
    const tick=(now:number)=>{
      const t=Math.max(0,(now-begin)/1000);
      if (stopped || !valid() || t>=3.4) return stop();
      try {
        ctx.setTransform(2,0,0,2,0,0);
        ctx.clearRect(0,0,540,456);
        paint(ctx,t);
        if (!played && t>.46) {
          played=true;
          catAudio.playHandoverSquabble('cat','cat','short');
        }
        handle=requestAnimationFrame(tick);
      } catch { stop(); }
    };
    stage.append(layer);
    stage.classList.add('ori-squabble');
    tick(begin);
  }).catch(() => stop());
  return stop;
}
