"use strict";
const $=id=>document.getElementById(id),cv=$("c"),g=cv.getContext("2d"),menu=$("m");
const DEBUG=location.search.includes("debug=true"),TAU=Math.PI*2,R=(a,b)=>a+Math.random()*(b-a),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const store={m:{},get(k){try{return JSON.parse(localStorage.getItem(k))??this.m[k]}catch{return this.m[k]}},set(k,v){this.m[k]=v;try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};
/* audio */
let ac,gain,hum;
function audio(){if(ac){if(!ad)ac.resume();return}try{ac=new AudioContext();gain=ac.createGain();gain.connect(ac.destination);
hum=ac.createOscillator();hum.type="sawtooth";hum.frequency.value=48;const v=ac.createGain();v.gain.value=.03;hum.connect(v).connect(gain);hum.start()}catch{ac=null}}
function tone(f,to,d,type="square",vol=.08){if(!ac||ad)return;const o=ac.createOscillator(),v=ac.createGain(),t=ac.currentTime;o.type=type;
o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(to,t+d);v.gain.setValueAtTime(vol,t);v.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(v).connect(gain);o.start(t);o.stop(t+d)}
/* Poki wrapper */
let sdk=null,playing=false,ad=false;const log=[];
const note=s=>{log.push(s);if(DEBUG)console.log("[Poki]",s)};
if(window.PokiSDK)PokiSDK.init().then(()=>{sdk=PokiSDK}).catch(()=>{}).finally(loaded);else loaded();
function loaded(){note("gameLoadingFinished");window.PokiSDK?.gameLoadingFinished()}
function gameplay(on){if(on===playing)return;playing=on;const n=on?"gameplayStart":"gameplayStop";note(n);sdk?.[n]()}
async function adBreak(kind){if(!sdk||ad)return false;gameplay(false);ad=true;note(kind);
const mute=()=>{ac?.suspend();if(DEBUG&&ac)setTimeout(()=>{if(ad&&ac.state==="running")console.error("Audio live during ad")},100)};
try{mute();return await sdk[kind](mute)}catch{return false}finally{ad=false;ac?.resume()}}
/* state */
const pool=n=>Array.from({length:n},()=>({on:false}));
const rocks=pool(90),bolts=pool(120),bits=pool(400),loot=pool(60);
const spawn=(p,o)=>{const e=p.find(e=>!e.on);if(e)Object.assign(e,{on:true,hit:0,boss:false,foe:false},o);return e};
const P={x:0,y:2,tx:0,ty:2,hp:100};let up,state="title",scraps=store.get("scraps")||0,wave,t,combo,comboT,cool,shake,stop,boss,revived,earned;
function reset(){up={rate:0,twin:0,shield:0,magnet:0};wave=1;revived=false;nextWave();P.hp=100}
function nextWave(){t=0;boss=null;combo=1;comboT=cool=shake=stop=earned=0;[rocks,bolts,bits,loot].forEach(p=>p.forEach(e=>e.on=false))}
const maxHp=()=>100+up.shield*35;
/* projection */
const px=(x,z)=>640+(x-P.x*.35)*600/z,py=(y,z)=>300+y*600/z;
function boom(x,y,z,n,c){for(let i=0;i<n;i++)spawn(bits,{x,y,z,vx:R(-5,5),vy:R(-5,5),vz:R(-8,8),life:R(.3,.8),c});spawn(bits,{x,y,z,vx:0,vy:0,vz:0,life:.4,c,ring:1})}
function enemy(foe){const x=R(-6,6),y=R(-.5,3.5);spawn(rocks,{x,y,z:80,r:foe?.7:R(.5,1.4),hp:foe?3:4,foe,vz:R(14,20)+wave*2+(foe?5:0),a:R(0,TAU),spin:R(-2,2),shape:Array.from({length:9},()=>R(.75,1.15))})}
function hurt(n){if(DEBUG&&stress)return;P.hp-=n;shake=18;combo=1;tone(160,40,.3,"sawtooth",.2);if(P.hp<30)tone(900,880,.15);
if(P.hp<=0){P.hp=0;gameplay(false);state="over";overMenu()}}
/* menus */
function show(title,items){menu.hidden=false;menu.innerHTML=`<h2>${title}</h2>`;for(const[label,fn,cls,off]of items){const b=document.createElement("button");b.textContent=label;b.className=cls||"";b.disabled=!!off;b.onclick=()=>{audio();fn()};menu.append(b)}}
function play(){if(ad)return;menu.hidden=true;state="play";keys={};gameplay(true)}
function overMenu(){const items=[["Continue (new run)",async()=>{state="busy";await adBreak("commercialBreak");reset();play()}]];
if(sdk&&!revived)items.push(["🎬 Revive",async()=>{if(await adBreak("rewardedBreak")){revived=true;P.hp=maxHp();rocks.forEach(e=>e.on=false);boss=null;play()}else overMenu()},"ad"]);show("Ship destroyed",items)}
const UP={rate:"Fire rate",twin:"Twin lasers",shield:"Shield",magnet:"Magnet"};
function shop(doubled){state="shop";const items=Object.keys(UP).map(k=>{const max=k==="twin"?1:4,cost=60*(up[k]+1)*(k==="twin"?3:1),full=up[k]>=max;
return[`${UP[k]} ${full?"(max)":"– "+cost}`,()=>{scraps-=cost;up[k]++;if(k==="shield")P.hp+=35;store.set("scraps",scraps);shop(doubled)},"",full||scraps<cost]});
items.push(["Continue to wave "+(wave+1),()=>{wave++;nextWave();play()}]);
if(sdk&&!doubled)items.push(["🎬 2x wave Scraps",async()=>{if(await adBreak("rewardedBreak")){scraps+=earned;store.set("scraps",scraps);shop(true)}else shop(false)},"ad"]);
show(`Wave ${wave} cleared. Scraps: ${scraps}`,items)}
function pause(){if(state!=="play")return;state="pause";gameplay(false);show("Paused",[["Resume",play]])}
/* input */
let keys={},drag=null;
const pos=e=>{const b=cv.getBoundingClientRect();return[(e.clientX-b.left)*1280/b.width,(e.clientY-b.top)*720/b.height]};
function aim(x,y){P.tx=clamp((x-640)/100,-5,5);P.ty=clamp((y-300)/100,-.5,3.2)}
cv.onpointerdown=e=>{audio();const[x,y]=pos(e);if(state==="title"){reset();play()}else if(x>1180&&y<100)return pause();drag=[x,y];if(e.pointerType==="mouse")aim(x,y)};
cv.onpointermove=e=>{const[x,y]=pos(e);if(e.pointerType==="mouse")aim(x,y);else if(drag){P.tx=clamp(P.tx+(x-drag[0])/70,-5,5);P.ty=clamp(P.ty+(y-drag[1])/70,-.5,3.2);drag=[x,y]}};
onpointerup=onpointercancel=()=>drag=null;
onkeydown=e=>{if(/^(Arrow|Space)/.test(e.code))e.preventDefault();if(state==="title"){audio();reset();play()}
if(e.code==="Escape"||e.code==="KeyP")return state==="pause"?play():pause();keys[e.code]=1};
onkeyup=e=>keys[e.code]=0;onblur=pause;document.onvisibilitychange=()=>document.hidden&&pause();
/* update */
let stress=DEBUG,spawnT=0;
function update(dt){t+=dt;const k=(a,b)=>keys[a]||keys[b]?1:0;
P.tx=clamp(P.tx+(k("KeyD","ArrowRight")-k("KeyA","ArrowLeft"))*7*dt,-5,5);P.ty=clamp(P.ty+(k("KeyS","ArrowDown")-k("KeyW","ArrowUp"))*5*dt,-.5,3.2);
P.x+=(P.tx-P.x)*Math.min(1,dt*8);P.y+=(P.ty-P.y)*Math.min(1,dt*8);
if((cool-=dt)<0){cool=.24-up.rate*.035;for(const s of up.twin?[-1.3,-.6,.6,1.3]:[-.9,.9])spawn(bolts,{x:P.x+s,y:P.y,z:6,vx:-s*1.6});tone(880,220,.08,"square",.03)}
if((spawnT-=dt)<0&&t<95){spawnT=Math.max(.3,.9-wave*.08);enemy(t>40&&Math.random()<.4)}
if(t>95&&!boss){boss=spawn(rocks,{x:0,y:1,z:30,r:2.4,hp:60+wave*30,boss:true,foe:true,vz:0,a:0,spin:0,fire:2});tone(700,700,.5)}
for(const b of bolts)if(b.on){b.z+=70*dt;b.x+=b.vx*dt;if(b.z>80)b.on=false;
for(const e of rocks)if(e.on&&Math.abs(e.z-b.z)<1.5&&Math.hypot(e.x-b.x,e.y-b.y)<e.r+.35){b.on=false;e.hit++;boom(b.x,b.y,b.z,2,"#8ef");
if(--e.hp<=0){e.on=false;boom(e.x,e.y,e.z,e.boss?80:18,"#fa5");tone(200,30,.35,"sawtooth",.15);combo=Math.min(8,combo+1);comboT=3;stop=e.boss?.12:.03;shake=e.boss?25:6;
for(let i=0;i<(e.boss?20:2);i++)spawn(loot,{x:e.x+R(-1,1),y:e.y+R(-1,1),z:e.z,v:5*combo});if(e.boss)t=999}break}}
for(const e of rocks)if(e.on){e.a+=e.spin*dt;
if(e.boss){e.x=Math.sin(t)*4;e.z=Math.max(22,e.z-4*dt);if((e.fire-=dt)<0){e.fire=1.3;spawn(rocks,{x:e.x,y:e.y,z:e.z-3,r:.4,hp:1,vz:18,vx:(P.x-e.x)*18/(e.z-9),vy:(P.y-e.y)*18/(e.z-9),a:0,spin:5,shape:[1,.6,1,.6,1,.6]})}continue}
e.z-=e.vz*dt;e.x+=(e.vx||0)*dt;e.y+=(e.vy||0)*dt;if(e.foe)e.x+=Math.sin(t*2+e.a)*2*dt;
if(Math.abs(e.z-6)<.8&&Math.hypot(e.x-P.x,e.y-P.y)<e.r+.6){e.on=false;boom(e.x,e.y,e.z,14,"#f75");hurt(18)}if(e.z<2)e.on=false}
for(const l of loot)if(l.on){l.z-=14*dt;const m=2+up.magnet;if(l.z<20){l.x+=(P.x-l.x)*m*dt;l.y+=(P.y-l.y)*m*dt}
if(l.z<6.5){l.on=false;if(Math.hypot(l.x-P.x,l.y-P.y)<1+up.magnet*.6){scraps+=l.v;earned+=l.v;tone(600,1400,.1,"sine")}}}
for(const b of bits)if(b.on){b.x+=b.vx*dt;b.y+=b.vy*dt;b.z+=b.vz*dt;if((b.life-=dt)<0||b.z<2)b.on=false}
if((comboT-=dt)<0)combo=1;
if(boss&&t>=999&&!loot.some(l=>l.on)&&state==="play"){store.set("scraps",scraps);gameplay(false);shop(false)}}
/* draw */
const stars=Array.from({length:160},()=>({x:R(-30,30),y:R(-18,18),z:R(2,60)}));
const bg=document.createElement("canvas");bg.width=1280;bg.height=720;{const b=bg.getContext("2d");b.fillStyle="#2a1a2c";b.fillRect(0,0,1280,720);
for(let i=0;i<70;i++){const x=R(0,1280),y=R(0,720),r=R(80,300),q=b.createRadialGradient(x,y,0,x,y,r);q.addColorStop(0,["#9a5a7433","#62428833","#b07a5022"][i%3]);q.addColorStop(1,"#0000");b.fillStyle=q;b.fillRect(x-r,y-r,r*2,r*2)}}
function path(p,fill){g.beginPath();p.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.fillStyle=fill;g.fill()}
function glow(x,y,r,c){g.globalCompositeOperation="lighter";const q=g.createRadialGradient(x,y,0,x,y,r);q.addColorStop(0,"#fff");q.addColorStop(.3,c);q.addColorStop(1,"#0000");g.fillStyle=q;g.fillRect(x-r,y-r,2*r,2*r);g.globalCompositeOperation="source-over"}
function ship(x,y,s,roll,c,engine){g.save();g.translate(x,y);g.rotate(roll);g.scale(s,s);
path([[-150,20],[-30,-25],[30,-25],[150,20],[40,18],[-40,18]],c);path([[-22,-55],[22,-55],[42,22],[0,38],[-42,22]],"#667083");path([[-10,-50],[10,-50],[15,-20],[-15,-20]],"#7de3ff");
for(const i of[-75,0,75]){path([[i-17,0],[i+17,0],[i+14,30],[i-14,30]],"#262b38");glow(i,18,engine+Math.random()*5,i?"#27f":"#3af")}g.restore()}
function draw(){g.save();g.drawImage(bg,0,0);if(shake>.5){g.translate(R(-shake,shake),R(-shake,shake));shake*=.88}
g.strokeStyle="#fff8";for(const s of stars){if(state!=="pause"&&(s.z-=.4)<2)s.z=60;g.lineWidth=20/s.z;g.beginPath();g.moveTo(px(s.x,s.z),py(s.y,s.z));g.lineTo(px(s.x,s.z+1),py(s.y,s.z+1));g.stroke()}
for(const e of rocks.filter(e=>e.on).sort((a,b)=>b.z-a.z)){const x=px(e.x,e.z),y=py(e.y,e.z),r=e.r*600/e.z;
if(e.foe)ship(x,y,r/110,Math.sin(e.a)*.3,e.boss?"#a33c55":"#b09a3a",30);else{const q=g.createRadialGradient(x-r*.4,y-r*.4,r*.1,x,y,r*1.2);q.addColorStop(0,"#b39a86");q.addColorStop(1,"#2c211f");
path(e.shape.map((m,i)=>{const a=e.a+i*TAU/e.shape.length;return[x+Math.cos(a)*r*m,y+Math.sin(a)*r*m]}),q);
g.fillStyle="#2a1d1c99";for(const i of[0,2.3,4]){g.beginPath();g.arc(x+Math.cos(e.a+i)*r*.45,y+Math.sin(e.a+i)*r*.45,r*.17,0,TAU);g.fill()}
if(e.hit){g.strokeStyle="#ff9b3d";g.lineWidth=r*.06;g.beginPath();g.moveTo(x-r*.6,y);g.lineTo(x-r*.1,y-r*.2);g.lineTo(x+r*.1,y+r*.3);g.lineTo(x+r*.6,y);g.stroke()}}}
g.globalCompositeOperation="lighter";g.strokeStyle="#4df";for(const b of bolts)if(b.on){g.lineWidth=40/b.z;g.beginPath();g.moveTo(px(b.x,b.z),py(b.y,b.z));g.lineTo(px(b.x,b.z+2),py(b.y,b.z+2));g.stroke()}
for(const b of bits)if(b.on){const x=px(b.x,b.z),y=py(b.y,b.z);if(b.ring){g.strokeStyle=b.c;g.lineWidth=3;g.beginPath();g.arc(x,y,(.4-b.life)*3000/b.z,0,TAU);g.stroke()}else{g.fillStyle=b.c;g.fillRect(x,y,60/b.z,60/b.z)}}
g.globalCompositeOperation="source-over";for(const l of loot)if(l.on)glow(px(l.x,l.z),py(l.y,l.z),180/l.z,"#fb3");
g.strokeStyle="#9ef";g.lineWidth=2;g.beginPath();g.arc(px(P.x,30),py(P.y,30),16,0,TAU);g.stroke();
ship(px(P.x,6),py(P.y,6),1,(P.tx-P.x)*.22,"#48536a",28);g.restore();
g.fillStyle="#fff";g.font="600 26px system-ui";g.textAlign="left";g.fillText(`Scraps: ${scraps}${combo>1?"   x"+combo:""}`,40,48);
const bar=w=>[[440,28],[440+w,28],[426+w,48],[440,48]];path(bar(400),"#3a1018");if(P.hp>0)path(bar(400*Math.min(1,P.hp/maxHp())),"#e0262e");
g.fillStyle="#fff";g.fillRect(1212,26,8,30);g.fillRect(1228,26,8,30);
if(state==="title"){g.textAlign="center";g.font="700 40px system-ui";g.fillText("Click or tap to fly",640,200)}}
let last=performance.now(),fps=60;
function frame(now){const dt=Math.min(.05,(now-last)/1000);fps+=(1000/Math.max(1,now-last)-fps)*.05;last=now;
if(state==="play"&&!ad){if(stop>0)stop-=dt;else update(dt);if(stress&&state==="play"&&rocks.filter(e=>e.on).length<55)enemy(false)}
draw();if(DEBUG){g.font="18px system-ui";g.textAlign="left";g.fillText(`FPS ${fps.toFixed(0)} | rocks ${rocks.filter(e=>e.on).length} | ${log.slice(-3).join(", ")} | press T: stress`,20,705);if(keys.KeyT){stress=!stress;keys.KeyT=0}}
requestAnimationFrame(frame)}
stress=false;P.hp=100;up={shield:0};scraps=+scraps||0;combo=1;shake=0;requestAnimationFrame(frame);
