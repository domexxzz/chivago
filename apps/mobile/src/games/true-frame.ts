/**
 * จัดเฟรมให้ตรงเรื่อง - the creator's game, as one self-contained page.
 *
 * Two things a creator decides in every post, practised five times: what the
 * frame leaves out, and whether the words say more than the picture does.
 * Drag the viewfinder, press the shutter, then choose the caption that is true
 * of the photograph you actually took - the print on screen is your own frame.
 *
 * WHAT TO KEEP OUT IS NOT ANNOUNCED. The brief names the subjects; the child's
 * face, the nest, the number plate are found by taking the picture and being
 * told. That is how it goes with a real phone, and it costs a point rather
 * than the round.
 *
 * The rules in `index.ts` hold: no network, no medal, no balance. The score is
 * this page's own and is not stored anywhere - there is nothing to come back
 * for, and the rounds themselves are the part worth having.
 */

import { JUDGE_JS, SCENE_H, SCENE_W, TRUE_FRAME_ROUNDS } from './true-frame-rounds.ts';

/** Inside a script tag, so a `<` in a scene must not be able to close it. */
const ROUNDS_JSON = JSON.stringify(TRUE_FRAME_ROUNDS).replace(/</g, '\\u003c');

const CSS = `
:root{--paper:#f6f1e6;--ink:#17323b;--soft:#52666c;--line:#d9cfba;--red:#d9441c;--teal:#0b7285;--ok:#1c6b48;--bad:#9a2f10}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font-family:'Noto Sans Thai','Sukhumvit Set',Thonburi,system-ui,sans-serif;line-height:1.6;-webkit-tap-highlight-color:transparent}
main{max-width:720px;margin:auto;padding:16px 16px 40px}
button{font:inherit;color:inherit;cursor:pointer}
button:focus-visible,#stage:focus-visible{outline:3px solid var(--teal);outline-offset:3px}
.top{display:flex;align-items:center;gap:6px}
.top i{flex:1;height:6px;border-radius:1px;background:var(--line)}
.top i.done{background:var(--ink)}.top i.now{background:var(--red)}
.top b{font-size:13px;margin-left:10px;font-variant-numeric:tabular-nums;white-space:nowrap}
h1:focus{outline:none}
h1{font-size:25px;line-height:1.35;margin:16px 0 2px}
#brief{margin:0 0 12px;font-size:15px;color:var(--soft)}
#stage{position:relative;touch-action:none;cursor:grab;background:#0d1d22;border-radius:4px;overflow:hidden;user-select:none;-webkit-user-select:none}
#stage:active{cursor:grabbing}
#stage svg{display:block;width:100%;height:auto}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
.chips span{font-size:13px;padding:4px 11px;border:1.5px solid var(--line);border-radius:3px;color:var(--soft)}
.chips .in{border-color:var(--ok);color:var(--ok);font-weight:700}
.row{display:flex;align-items:center;gap:16px;min-height:84px}
#shutter{flex:none;width:76px;height:76px;border-radius:50%;border:5px solid var(--ink);background:var(--red);box-shadow:inset 0 0 0 4px var(--paper);font-size:0;transition:transform .12s}
#shutter:active{transform:scale(.92)}
#say{margin:0;font-size:14px}#say.bad{color:var(--bad)}#say b{display:block}
.print{background:#fff;padding:10px 10px 34px;margin:10px auto 20px;width:fit-content;max-width:100%;transform:rotate(-1.6deg);box-shadow:0 1px 0 #0002,0 12px 26px #17323b2e;animation:develop .7s ease-out}
.print svg{display:block;height:190px;width:auto;max-width:100%}
@keyframes develop{from{opacity:.1;transform:rotate(-1.6deg) translateY(14px)}}
.caps{display:grid;gap:10px}
.caps button{text-align:left;background:#fff;border:1.5px solid var(--line);border-left-width:6px;border-radius:4px;padding:13px 14px;font-size:15px;min-height:52px}
.caps button:hover:not(:disabled){border-color:var(--teal)}
.caps button:disabled{cursor:default;color:var(--soft)}
.caps small{display:block;font-size:13px;margin-top:4px}
.caps .right:disabled{border-color:var(--ok);background:#edf7f0;color:var(--ink)}.caps .right small{color:var(--ok)}
.caps .wrong{border-color:#c9a08f}.caps .wrong small{color:var(--bad)}
.go{width:100%;margin-top:16px;min-height:52px;border:0;border-radius:4px;background:var(--ink);color:#fff;font-weight:700;font-size:16px}
.sheet{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:14px 12px;background:var(--ink);padding:14px;margin:16px 0;border-radius:4px}
.sheet figure{margin:0;color:#f6f1e6;font-size:13px;line-height:1.5}
.sheet svg{display:block;width:100%;height:128px;background:#0d1d22;margin-bottom:6px}
.total{font-size:46px;font-weight:800;line-height:1.1;margin:4px 0}.total small{font-size:18px;color:var(--soft);font-weight:600}
#verdict{margin:0}
.note{font-size:13px;color:var(--soft);margin:14px 0 0}
[hidden]{display:none!important}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`;

const JS = `
const ROUNDS=${ROUNDS_JSON},W=${SCENE_W},H=${SCENE_H};
${JUDGE_JS}
const $=id=>document.getElementById(id),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
let n=0,frame,tries,wrong,points,shots;
// Two svgs: a lone viewBox in a box of another shape draws past its own edges,
// and hands back the very child the player had just kept out of the picture.
const crop=(r,f)=>'<svg style="aspect-ratio:'+f.w+'/'+f.h+'" viewBox="0 0 '+f.w+' '+f.h+'" role="img" aria-label="ภาพที่คุณถ่าย: '+r.title+'"><svg width="'+f.w+'" height="'+f.h+'" viewBox="'+[f.x,f.y,f.w,f.h].join(' ')+'">'+r.scene+'</svg></svg>';
function finder(){
const {x,y,w,h}=frame,c=26;
$('finder').innerHTML='<path fill="#0d1d22" fill-opacity=".58" fill-rule="evenodd" d="M0 0H'+W+'V'+H+'H0ZM'+x+' '+y+'v'+h+'h'+w+'v-'+h+'Z"/><path fill="none" stroke="#fff" stroke-width="6" d="M'+x+' '+(y+c)+'v-'+c+'h'+c+'M'+(x+w-c)+' '+y+'h'+c+'v'+c+'M'+(x+w)+' '+(y+h-c)+'v'+c+'h-'+c+'M'+(x+c)+' '+(y+h)+'h-'+c+'v-'+c+'"/><path stroke="#fff" stroke-opacity=".35" stroke-width="1.5" d="M'+(x+w/3)+' '+y+'v'+h+'M'+(x+2*w/3)+' '+y+'v'+h+'M'+x+' '+(y+h/3)+'h'+w+'M'+x+' '+(y+2*h/3)+'h'+w+'"/>';
const missing=judge(ROUNDS[n],frame).missing;
// Written only when it changes, so a screen reader hears what came into frame and not every step of the drag.
const chips=ROUNDS[n].must.map(o=>{const i=!missing.includes(o);return '<span'+(i?' class="in"':'')+'>'+(i?'✓ ':'')+o.name+'</span>'}).join('');
if($('chips').dataset.now!==chips){$('chips').dataset.now=chips;$('chips').innerHTML=chips}}
function move(x,y){frame.x=clamp(Math.round(x),0,W-frame.w);frame.y=clamp(Math.round(y),0,H-frame.h);finder()}
function say(text,bad){$('say').className=bad?'bad':'';$('say').innerHTML=text}
function top_(){$('bar').innerHTML=ROUNDS.map((_,i)=>'<i class="'+(i<n?'done':i===n?'now':'')+'"></i>').join('')+'<b>'+(n<ROUNDS.length?'ภาพที่ '+(n+1)+' / '+ROUNDS.length:'ครบแล้ว')+'</b>'}
// Focus follows to the new heading, or it is left on a button that just vanished. Not on the first page: nothing was pressed.
let opened=false;
function show(id){for(const s of ['shoot','write','end'])$(s).hidden=s!==id;top_();scrollTo(0,0);if(opened)$(id).querySelector('h1').focus({preventScroll:true});opened=true}
function round(){
const r=ROUNDS[n];frame=Object.assign({},r.frame);tries=0;wrong=0;
$('title').textContent=r.title;$('brief').textContent=r.brief;
$('scene').innerHTML=r.scene;say('ลากกรอบไปหาภาพที่ต้องการ แล้วกดปุ่มแดง');finder();show('shoot')}
function shutter(){
const r=ROUNDS[n],v=judge(r,frame);
if(v.ok)return write();
tries++;
if(v.caught.length)say('<b>ติด'+v.caught[0].name+'มาด้วย</b>'+v.caught[0].why+' ขยับแล้วถ่ายใหม่',true);
else say('<b>ยังไม่เห็น'+v.missing.map(o=>o.name).join('กับ')+'ครบ</b>ให้อยู่ในกรอบทั้งตัว แล้วถ่ายใหม่',true)}
function write(){
const r=ROUNDS[n];$('print').innerHTML=crop(r,frame);$('next').hidden=true;
$('caps').innerHTML=r.captions.map((c,i)=>'<button data-i="'+i+'">'+c.text+'</button>').join('');show('write')}
function choose(b){
const r=ROUNDS[n],c=r.captions[b.dataset.i];
b.disabled=true;b.className=c.ok?'right':'wrong';b.innerHTML=c.text+'<small>'+(c.ok?'✓ ':'✕ ')+c.why+'</small>';
if(!c.ok){wrong++;return}
for(const o of $('caps').children)o.disabled=true;
points+=(tries?1:2)+(wrong?1:2);shots.push({r,f:Object.assign({},frame),text:c.text});
$('next').textContent=n<ROUNDS.length-1?'ไปภาพต่อไป':'ดูภาพทั้งหมด';$('next').hidden=false;$('next').focus()}
function end(){
$('points').textContent=points;
$('sheet').innerHTML=shots.map(s=>'<figure>'+crop(s.r,s.f)+s.text+'</figure>').join('');
$('verdict').textContent=points>=ROUNDS.length*4-2?'ตาไวและเล่าตรง ออกไปถ่ายของจริงได้เลย':points>=ROUNDS.length*3-1?'ไปได้ดี ครั้งหน้ากวาดตาดูขอบภาพก่อนกด':'ผ่านครบทุกภาพแล้ว ลองอีกรอบ คราวนี้ดูให้ทั่วก่อนกด';
show('end')}
function start(){n=0;points=0;shots=[];round()}
const stage=$('stage');let grab=null;
const at=e=>{const b=stage.getBoundingClientRect();return{x:(e.clientX-b.left)*W/b.width,y:(e.clientY-b.top)*H/b.height}};
stage.addEventListener('pointerdown',e=>{const p=at(e);
if(p.x<frame.x||p.x>frame.x+frame.w||p.y<frame.y||p.y>frame.y+frame.h)move(p.x-frame.w/2,p.y-frame.h/2);
grab={x:p.x-frame.x,y:p.y-frame.y};try{stage.setPointerCapture(e.pointerId)}catch(_){}});
stage.addEventListener('pointermove',e=>{if(!grab)return;const p=at(e);move(p.x-grab.x,p.y-grab.y)});
for(const k of ['pointerup','pointercancel'])stage.addEventListener(k,()=>{grab=null});
stage.addEventListener('keydown',e=>{const d={ArrowLeft:[-10,0],ArrowRight:[10,0],ArrowUp:[0,-10],ArrowDown:[0,10]}[e.key];
if(d){e.preventDefault();move(frame.x+d[0],frame.y+d[1])}else if(e.key==='Enter'||e.key===' '){e.preventDefault();shutter()}});
$('shutter').addEventListener('click',shutter);
$('caps').addEventListener('click',e=>{const b=e.target.closest('button');if(b&&!b.disabled)choose(b)});
$('next').addEventListener('click',()=>{n++;n<ROUNDS.length?round():end()});
$('again').addEventListener('click',start);
start();
`;

export const TRUE_FRAME_HTML = `<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>จัดเฟรมให้ตรงเรื่อง</title><style>${CSS}</style><body><main>
<div class="top" id="bar"></div>
<section id="shoot"><h1 id="title" tabindex="-1"></h1><p id="brief"></p>
<div id="stage" tabindex="0" role="application" aria-label="ช่องมองภาพ ใช้ปุ่มลูกศรขยับกรอบ กด Enter เพื่อถ่าย"><svg viewBox="0 0 ${SCENE_W} ${SCENE_H}" aria-hidden="true"><g id="scene"></g><g id="finder"></g></svg></div>
<div class="chips" id="chips" role="status"></div>
<div class="row"><button id="shutter" aria-label="กดชัตเตอร์">ถ่าย</button><p id="say" role="status" aria-live="polite"></p></div></section>
<section id="write" hidden><h1 tabindex="-1">เลือกคำบรรยายที่ตรงกับภาพ</h1><div class="print" id="print"></div><div class="caps" id="caps"></div><button class="go" id="next" hidden></button></section>
<section id="end" hidden><h1 tabindex="-1">แผ่นภาพของคุณ</h1><p class="total"><span id="points"></span> <small>/ ${TRUE_FRAME_ROUNDS.length * 4}</small></p><p id="verdict"></p><div class="sheet" id="sheet"></div><button class="go" id="again">เล่นอีกรอบ</button><p class="note">คะแนนเป็นของเกมนี้เท่านั้น ไม่เข้ากระเป๋าและไม่นับเป็นเควส ภาพในเกมเป็นภาพวาด ไม่ใช่สถานที่จริง</p></section>
</main><script>${JS}</script></body></html>`;
