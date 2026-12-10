(function(){'use strict';const modules={"preview/entry.js":function(require,module,exports){
const { createExperience } = require('../src/experience');
const { createBrowserPlatform } = require('./platform-browser');

const game = createExperience(createBrowserPlatform(document.getElementById('game')));
// 只读观测接口，测试必须通过真实指针操作，不能修改游戏状态。
window.__gameSnapshot = () => game.getSnapshot();
game.start().catch(() => {
  const message = document.createElement('p');
  message.textContent = '暂时无法打开冒险，请刷新后再试。';
  message.className = 'startup-error'; document.body.appendChild(message);
});
window.addEventListener('pagehide', event => {
  // BFCache 会保留此入口；可见性恢复时由平台适配器继续运行。
  if (!event.persisted) game.destroy();
});

},
"src/experience.js":function(require,module,exports){
const AM=require('./adventure-model'),D=require('./adventure-data'),AL=require('./adventure-layout'),{render}=require('./adventure-draw');
const legacyModel=require('./model'),{createGame}=require('./game'),{LEVELS}=require('./levels'),ch=require('./challenges'),story=require('./story-model');
const {heroForState,createHeroSeed,requiredImages}=require('./heroes'),{viewportTransform,toLogical,contains,WIDTH,HEIGHT}=require('./layout'),{PARENT_UI}=require('./parent-panel');
const {createFeedback}=require('./feedback'),{createVoicePicker}=require('./voice-picker'),{setArtwork}=require('./artwork'),{ART_FILES}=require('./art-manifest'),{localDate}=require('./calendar');
const detectiveModel=require('./detective-model'),{createDetective}=require('./detective-game');
const copy=v=>JSON.parse(JSON.stringify(v)),actorRect={x:16,y:255,w:310,h:335};
function createExperience(p){
 let raw;try{raw=p.load();}catch(_){raw=null;}
 let legacy=legacyModel.restore(raw),adventure=null,detective=null,mode='library',bonusStory=false,child=null,childGeneration=0;
 if(legacy.heroSeed===null)legacy={...legacy,heroSeed:createHeroSeed(p.random||Math.random)};
 adventure=AM.restore(raw?.adventure,legacy);
 detective=detectiveModel.restore(raw?.detective,legacy,adventure);
 let started=false,destroyed=false,hidden=false,viewport,frame=null,ready=false,error=false,loading=false,generation=0,pointer=null,panel=null,message='',messageUntil=0,epoch=p.now(),free=null,carry=null,dragObject=null,selected=false,fun=null,lastHighFive=-Infinity,currentVoice=null;
 const images={},requests={},unsub=[],feedback=createFeedback(()=>p.now()),picker=createVoicePicker(p.random||Math.random),today=()=>p.today?p.today():localDate();
 const current=()=>AM.current(adventure),quiet=()=>current()?.phase==='ended';
 const hero=()=>{const r=current(),n=r?r.hero:adventure.counter;const day=Math.floor(n/20),completed=Array(day+1).fill(0);completed[day]=n%20;return heroForState({day,completed,heroSeed:adventure.heroSeed});};
 const audio=()=>p.getAudioState?p.getAudioState():{status:legacy.muted?'muted':'ready'};
 const snapshotState=()=>({...legacy,adventure:copy(adventure),detective:copy(detective),experience:mode==='library'?(bonusStory?'bonus-story':'library'):mode==='detective'?'detective':'adventure'});
 function save(){try{p.save(snapshotState());}catch(_){}}
 function stop(){if(frame!==null)p.cancelFrame(frame);frame=null;}
 function stopSound(){p.stopAudio();if(p.stopEffects)p.stopEffects();feedback.clear();}
 function schedule(){if(frame===null&&!destroyed&&!hidden&&mode==='adventure'&&(!quiet()||panel))frame=p.requestFrame(tick);}
 function tick(){frame=null;if(destroyed||hidden||mode!=='adventure')return;for(const key of feedback.drainSounds())if(!legacy.muted&&!panel&&!quiet())p.playEffect?.(key);draw();schedule();}
 function draw(){if(destroyed||hidden||mode!=='adventure'||!viewport)return;const ctx=p.ctx;setArtwork(ctx,images);ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#b8c1e8';ctx.fillRect(0,0,p.canvas.width,p.canvas.height);ctx.setTransform(viewport.scale*viewport.dpr,0,0,viewport.scale*viewport.dpr,viewport.x*viewport.dpr,viewport.y*viewport.dpr);ctx.save();ctx.beginPath();ctx.rect(viewport.bounds.x,viewport.bounds.y,viewport.bounds.w,viewport.bounds.h);ctx.clip();render(ctx,adventure,legacy,{images,bounds:viewport.bounds,hero:hero(),layout:AL.layout(adventure,free),time:p.now(),characterTime:p.now()-epoch,feedback:feedback.snapshot(),still:!!panel||quiet(),muted:legacy.muted,audio:audio(),panel,loading,error,message:p.now()<messageUntil?message:'',free,carry,dragObject,fun});ctx.restore();}
 function resize(){if(mode!=='adventure')return;pointer=null;carry=null;dragObject=null;viewport=viewportTransform(p.getViewport());p.canvas.width=Math.round(viewport.width*viewport.dpr);p.canvas.height=Math.round(viewport.height*viewport.dpr);draw();}
 function fetchImage(src){const name=src.replace(/^assets\//,'').replace(/\.png$/,'');if(images[name])return Promise.resolve(images[name]);if(requests[name])return requests[name];const promise=Promise.resolve().then(()=>p.loadImage(src)).then(image=>{images[name]=image;delete requests[name];return image;},e=>{delete requests[name];throw e;});requests[name]=promise;return promise;}
 function speak(){if(hidden||destroyed||panel||legacy.muted||quiet()||!ready)return;let key=D.voice(adventure.active,current());if(current()?.phase==='result')key='success-'+hero().id;const base=key;key=key&&picker.next(key);if(key){currentVoice={base,key};p.playAudio(key);}}
 async function load(announce=true){const token=++generation;ready=false;error=false;loading=true;draw();schedule();const h=hero();try{await Promise.all(requiredImages(h,quiet()).map(name=>fetchImage('assets/'+name+'.png')));if(destroyed||token!==generation||mode!=='adventure')return;ready=true;loading=false;epoch=p.now();if(current()?.phase==='result'&&!panel)feedback.add('character',{action:'cheer'},1200);if(announce)speak();for(const name of [h.adventure,h.bedtime,...ART_FILES])fetchImage('assets/'+name+'.png').catch(()=>{});draw();schedule();}catch(_){if(token===generation){error=true;loading=false;draw();}}}
 function dropChild(){childGeneration++;const old=child;child=null;if(old)old.destroy();}
 function setupCustom(announce=true){mode='adventure';stopSound();pointer=null;carry=null;dragObject=null;selected=false;free=null;fun=null;panel=null;message='';messageUntil=0;epoch=p.now();resize();save();const r=current();if(r?.phase==='play'&&D.CHAPTERS[adventure.active].mode==='quiz'){return launchQuiz();}return load(announce);}
 function act(action){const old=current(),next=AM.reduce(adventure,action,legacy,today());if(next===adventure)return false;adventure=next;save();const r=current(),moved=action.type==='open'||action.type==='again'||old?.step!==r?.step||old?.phase!==r?.phase||old?.hero!==r?.hero;if(moved){dropChild();setupCustom(true);}else{if(!legacy.muted&&!panel&&D.CHAPTERS[adventure.active]?.mode!=='park')p.playEffect?.('place');draw();schedule();}return true;}
 function hint(text){message=text;messageUntil=p.now()+2600;draw();schedule();}
 function highFive(){if(quiet()||panel||!ready||p.now()-lastHighFive<700)return;lastHighFive=p.now();p.stopAudio();feedback.add('character',{action:'highfive'},1300);feedback.sound('highfive',280);hint(hero().name+'：击掌！');schedule();}
 function funTap(value=0){fun={value,at:p.now()};if(!legacy.muted)p.playEffect?.('tap');draw();schedule();}
 function home(){dropChild();adventure=AM.reduce(adventure,{type:'home'},legacy);setupCustom(true);}
 function showParent(){dropChild();mode='adventure';stopSound();pointer=null;panel='menu';resize();ready=requiredImages(hero(),quiet()).every(n=>!!images[n]);loading=!ready&&!error;draw();schedule();if(!ready&&!error)load(true);}
 function closeParent(){panel=null;pointer=null;if(current()?.phase==='play'&&D.CHAPTERS[adventure.active].mode==='quiz'){launchQuiz();return;}if(!quiet())speak();draw();schedule();}
 function platformFor(token){return {...p,loadImage:fetchImage,destroy:undefined,save:value=>{if(token!==childGeneration)return;legacy=value;save();},openAdventure:home,openBonusStory:()=>launchLibrary(true)};}
 function launchLibrary(openStory=false){dropChild();stop();stopSound();mode='library';bonusStory=openStory;panel=null;pointer=null;generation++;save();const token=childGeneration,cp=platformFor(token);cp.openAdventure=launchDetective;cp.homeFirst=!openStory;cp.load=()=>openStory?{...copy(legacy),replay:null,storyActive:true,story:legacy.story||story.initial(legacy.heroSeed)}:copy(legacy);if(openStory)cp.save=value=>{if(token!==childGeneration)return;legacy={...legacy,story:value.story,muted:value.muted};save();if(!value.storyActive)launchLibrary();};child=createGame(cp);return child.start().catch(()=>{});}
 function launchDetective(){dropChild();stop();stopSound();mode='detective';bonusStory=false;panel=null;pointer=null;generation++;save();const token=childGeneration;
  child=createDetective({...p,loadImage:fetchImage,destroy:undefined},{load:()=>detective,save:value=>{if(token!==childGeneration)return;detective=value;save();},getMuted:()=>legacy.muted,setMuted:value=>{legacy={...legacy,muted:value};save();},onExit:()=>launchLibrary(),onArchive:()=>{dropChild();setupCustom(false);}});
  return child.start();
 }
 function launchQuiz(){dropChild();stop();stopSound();mode='quiz';panel=null;pointer=null;generation++;const r=current(),l=LEVELS[D.CHAPTERS[adventure.active].quiz[r.step]-1],token=childGeneration;
  const saved=r.puzzle&&ch.valid(l,r.puzzle)?ch.resume(l,r.puzzle):ch.initial(l),scratch={...legacyModel.initialState(),day:l.day,heroSeed:legacy.heroSeed,muted:legacy.muted,completed:LEVELS.filter(x=>x.index===0).map((_,i)=>i<l.day?20:i===l.day?l.index:0),stamps:LEVELS.filter(x=>x.index===0).map((_,i)=>i<l.day?'2026-11-13':null),challenge:saved};
  const cp={...platformFor(token),load:()=>scratch,autoStart:true,heroForState:()=>hero(),heading:D.CHAPTERS[adventure.active].title,subheading:D.CHAPTERS[adventure.active].steps[r.step]+` · ${r.step+1}/${D.CHAPTERS[adventure.active].quiz.length}件小事`,nextLabel:r.step+1===D.CHAPTERS[adventure.active].quiz.length?'看看我们的成果':'一起做下一件',openParent:showParent,onHome:home,onNext:()=>act({type:'quizNext'}),save:value=>{if(token!==childGeneration)return;legacy={...legacy,muted:value.muted};adventure=AM.reduce(adventure,{type:'puzzleSave',value:value.challenge},legacy,today());save();}};
  child=createGame(cp);return child.start().catch(()=>{});
 }
 function parentClick(pt){if(contains(PARENT_UI.close,pt)||panel==='menu'&&contains(PARENT_UI.back,pt)){closeParent();return;}if(panel==='menu'){if(contains(PARENT_UI.story,pt)){launchLibrary();return;}if(contains(PARENT_UI.next,pt)&&AM.canUnlock(adventure,legacy))panel='unlock';else if(contains(PARENT_UI.reset,pt)&&current())panel='restart';}else if(contains(PARENT_UI.cancel,pt))panel='menu';else if(contains(PARENT_UI.confirm,pt)){const action=panel==='unlock'?'unlock':'again';panel=null;act({type:action});if(action==='unlock'){adventure={...adventure,active:null};setupCustom(true);}return;}draw();}
 function toggle(){if(!legacy.muted&&['locked','blocked','error'].includes(audio().status)&&p.unlockAudio){p.unlockAudio();speak();}else{legacy={...legacy,muted:!legacy.muted};save();if(legacy.muted)stopSound();else speak();}draw();schedule();}
 function itemClick(item){const r=current(),modeName=D.CHAPTERS[adventure.active].mode;if(item.kind==='carry'){selected=true;hint('选好啦，再点伙伴或目的地。');return;}if(item.kind==='fly'){funTap();return;}if(item.kind==='mark'&&(modeName==='sea'&&r.step===2||modeName==='snow'&&r.step===1)&&!selected){hint('先点小船或点心，也可以拖过去。');return;}act({type:item.kind,value:item.value});if(modeName==='park')funTap(item.value);}
 function click(pt){const U=AL.AUI;if(panel){parentClick(pt);return;}if(contains(U.parentMenu,pt)){showParent();return;}if(error){if(contains(U.retry,pt))load(true);return;}if(!ready)return;if(contains(U.back,pt)&&current()){home();return;}if(quiet())return;if(contains(U.mute,pt)){toggle();return;}if(contains(actorRect,pt)){highFive();return;}if(contains(U.speaker,pt)&&current()){if(legacy.muted){legacy={...legacy,muted:false};save();}speak();return;}
  const r=current(),m=AL.layout(adventure,free);
  if(!r){if(contains(U.library,pt)){launchLibrary();return;}if(contains(U.story,pt)){launchLibrary(true);return;}if(contains(U.recommend,pt)){if(AM.canUnlock(adventure,legacy)){showParent();return;}const index=adventure.chapters.findIndex((x,i)=>i<=adventure.unlocked&&!x.completedAt);act({type:'open',index:index<0?adventure.unlocked:index});return;}const card=m.cards.find(x=>contains(x,pt));if(card){if(card.day>adventure.unlocked){if(card.day===adventure.unlocked+1&&AM.canUnlock(adventure,legacy))showParent();else hint('先完成前面的冒险，再请家长开启。');}else{act({type:'open',index:card.day});}}return;}
  if(r.phase==='intro'){if(contains(U.start,pt))act({type:'begin'});return;}
  if(r.phase==='result'){if(contains(U.again,pt))act({type:'again'});else if(contains(U.finish,pt))act({type:'end'});else if(contains(U.field,pt))funTap();return;}
  if(contains(U.next,pt)){if(AM.ready(adventure))act({type:'next'});return;}
  const item=[...m.items,...m.targets,...m.palette,...m.colors].find(x=>contains(x,pt));if(item){itemClick(item);return;}
  if(D.CHAPTERS[adventure.active].mode==='garden'&&contains(m.field,pt))act({type:'place',x:pt.x,y:pt.y});
 }
 function tapTarget(pt){const U=AL.AUI,r=current(),m=AL.layout(adventure,free);if(panel)return (panel==='menu'?['close','reset','next','story','back']:['close','cancel','confirm']).map(k=>PARENT_UI[k]).find(x=>contains(x,pt));const areas=[U.parentMenu];if(r)areas.push(U.back);if(error)areas.push(U.retry);else if(ready){if(!quiet())areas.push(U.mute,actorRect);if(!r)areas.push(...m.cards,U.library,U.story,U.recommend);else if(!quiet()){areas.push(U.speaker);if(r.phase==='intro')areas.push(U.start);else if(r.phase==='result')areas.push(U.again,U.finish,U.field);else areas.push(U.next,...m.items,...m.targets,...m.palette,...m.colors,...(D.CHAPTERS[adventure.active].mode==='garden'?[m.field]:[]));}}return areas.find(x=>contains(x,pt));}
 function input(e){if(destroyed||hidden||mode!=='adventure'||!viewport)return;const pt=toLogical(viewport,e.x,e.y);if(e.type==='cancel'){pointer=null;carry=null;dragObject=null;draw();return;}if(e.type==='down'){if(pointer||!pt)return;p.unlockAudio?.();const r=current(),m=AL.layout(adventure,free);pointer={id:e.id,start:pt,last:pt,moved:false,area:null,object:-1,tap:tapTarget(pt)};if(!panel&&ready&&r?.phase==='play'){pointer.area=m.items.find(x=>contains(x,pt)&&['carry','fly'].includes(x.kind));if(D.CHAPTERS[adventure.active].mode==='garden')pointer.object=r.objects.findIndex(o=>Math.hypot(o.x-pt.x,o.y-pt.y)<45);}return;}
  if(!pointer||pointer.id!==e.id)return;if(!pt){pointer.moved=true;pointer.last=null;if(e.type==='up'){pointer=null;carry=null;dragObject=null;draw();}return;}pointer.last=pt;if(Math.hypot(pt.x-pointer.start.x,pt.y-pointer.start.y)*viewport.scale>12)pointer.moved=true;
  if(e.type==='move'&&pointer.moved){if(pointer.area?.kind==='carry')carry=pt;if(pointer.area?.kind==='fly')free={x:Math.max(450,Math.min(1140,pt.x)),y:Math.max(250,Math.min(490,pt.y))};if(pointer.object>=0)dragObject={index:pointer.object,...pt};draw();return;}
  if(e.type==='up'){const old=pointer;pointer=null;if(old.moved){if(old.area?.kind==='carry'){const target=AL.layout(adventure,free).targets.find(x=>contains(x,pt,20));if(target){selected=true;itemClick(target);}}else if(old.area?.kind==='fly')funTap();else if(old.object>=0)act({type:'move',index:old.object,...pt});}else if(old.object>=0)funTap();else{const end=tapTarget(pt);if(old.tap&&end&&['x','y','w','h'].every(k=>old.tap[k]===end[k]))click(pt);}carry=null;dragObject=null;draw();schedule();}
 }
 return {async start(){if(started||destroyed)return;started=true;unsub.push(p.onPointer(input),p.onResize(resize),p.onHide(()=>{hidden=true;stop();pointer=null;stopSound();}),p.onShow(()=>{hidden=false;if(mode==='adventure'){resize();load(false);schedule();}}));save();if(mode==='library')await launchLibrary(bonusStory);else await setupCustom(false);},destroy(){destroyed=true;dropChild();stop();stopSound();generation++;unsub.forEach(f=>f?.());p.destroy?.();},getState:()=>child?child.getState():copy(snapshotState()),getSnapshot(){if(child)return {...child.getSnapshot(),experience:mode,adventure:copy(adventure),savedState:copy(snapshotState())};return {state:copy(snapshotState()),experience:mode,adventure:copy(adventure),run:copy(current()),chapter:adventure.active,layout:copy(AL.layout(adventure,free)),viewport:viewport&&{...viewport},ready,error,loading,hero:{...hero()},parentPanel:panel,parentLayout:copy(PARENT_UI),audio:audio(),voice:currentVoice&&{...currentVoice},message,free,feedback:feedback.snapshot()};}};
}
module.exports={createExperience};

},
"src/adventure-model.js":function(require,module,exports){
const {CHAPTERS}=require('./adventure-data'),{validDate,localDate}=require('./calendar');
const copy=x=>JSON.parse(JSON.stringify(x)),integer=(x,min,max)=>Number.isInteger(x)&&x>=min&&x<=max;
const blank=()=>({completedAt:null,memory:null,run:null});
function initial(legacy={day:0}) {
 const last = CHAPTERS.length - 1;
 const inherited = Number.isInteger(legacy.day) ? Math.max(0, Math.min(last, legacy.day)) : 0;
 return {v:1,inherited,heroSeed:integer(legacy.heroSeed,0,0xffffffff)?legacy.heroSeed:0,unlocked:inherited,counter:0,active:null,chapters:CHAPTERS.map(blank)};
}
function current(s){return s.active===null?null:s.chapters[s.active].run;}
function freshRun(hero){return {phase:'intro',step:0,hero,choices:[null,null,null,null],marks:[[],[],[],[]],objects:[],palette:0,color:0,puzzle:null};}
function validObjects(items){return Array.isArray(items)&&items.length<=8&&items.every(o=>o&&integer(o.kind,0,2)&&integer(o.color,0,2)&&Number.isFinite(o.x)&&o.x>=460&&o.x<=1150&&Number.isFinite(o.y)&&o.y>=280&&o.y<=520);}
function runValid(r,index){return r&&['intro','play','result','ended'].includes(r.phase)&&integer(r.step,0,CHAPTERS[index].steps.length-1)&&integer(r.hero,0,1000000)&&Array.isArray(r.choices)&&r.choices.length===4&&r.choices.every(x=>x===null||integer(x,0,2))&&Array.isArray(r.marks)&&r.marks.length===4&&r.marks.every(a=>Array.isArray(a)&&a.length<=3&&new Set(a).size===a.length&&a.every(x=>integer(x,0,2)))&&validObjects(r.objects)&&integer(r.palette,0,2)&&integer(r.color,0,2);}
function restore(raw,legacy){
 const s=initial(legacy);if(!raw||raw.v!==1||!Array.isArray(raw.chapters)||raw.chapters.length!==9)return s;
 s.inherited=Math.max(s.inherited,integer(raw.inherited,0,8)?raw.inherited:0);s.unlocked=s.inherited;s.heroSeed=integer(raw.heroSeed,0,0xffffffff)?raw.heroSeed:s.heroSeed;
 s.counter=integer(raw.counter,0,999999)?raw.counter:0;
 s.chapters=raw.chapters.map((r,i)=>{const entry=blank();if(!r)return entry;entry.completedAt=validDate(r.completedAt)?r.completedAt:null;if(runValid(r.memory,i))entry.memory=copy(r.memory);if(runValid(r.run,i)){entry.run=copy(r.run);if(['result','ended'].includes(entry.run.phase)&&!entry.completedAt)entry.run=null;}return entry;});
 if(integer(raw.unlocked,s.unlocked,8)){let allowed=s.unlocked;while(allowed<raw.unlocked&&(s.chapters[allowed].completedAt||legacy.completed[allowed]===20))allowed++;s.unlocked=allowed;}
 if(integer(raw.active,0,s.unlocked)&&s.chapters[raw.active].run)s.active=raw.active;
 return s;
}
function canUnlock(s,legacy){return s.unlocked<8&&!!(s.chapters[s.unlocked].completedAt||legacy.completed[s.unlocked]===20);}
function update(s,run){const chapters=s.chapters.slice();chapters[s.active]={...chapters[s.active],run};return {...s,chapters};}
function open(s,index,restart=false){if(!integer(index,0,s.unlocked))return s;let run=s.chapters[index].run,next={...s,active:index};if(run?.phase==='ended')run={...run,phase:'result'};if(!run||restart){run=freshRun(s.counter);next.counter=(s.counter+1)%1000000;if(restart&&CHAPTERS[index].mode==='garden'&&s.chapters[index].memory){run.objects=copy(s.chapters[index].memory.objects);run.phase='play';}}return update(next,run);}
function ready(s){const r=current(s);if(!r||r.phase!=='play')return false;const mode=CHAPTERS[s.active].mode,n=r.marks[r.step].length;
 if(mode==='quiz')return false;if(mode==='garden'||mode==='park')return true;
 if(mode==='space')return r.step===2||n===3;
 if(mode==='sea')return r.step===0?r.choices[0]!==null:r.step===1?n===3:n>0;
 if(mode==='snow')return [0,2].includes(r.step)?r.choices[r.step]!==null:n>0;
 return r.step===0?r.choices[0]!==null:r.step===1?n>0:r.step===2?n===3:true;
}
function finish(s,today=localDate()){const r={...current(s),phase:'result'},next=update(s,r);next.chapters[s.active]={...next.chapters[s.active],completedAt:next.chapters[s.active].completedAt||(validDate(today)?today:localDate()),memory:copy(r)};return next;}
function reduce(s,a,legacy,today=localDate()){
 if(a.type==='open')return open(s,a.index);
 if(a.type==='home')return s.active===null?s:{...s,active:null};
 if(a.type==='unlock')return canUnlock(s,legacy)?{...s,unlocked:s.unlocked+1,inherited:Math.max(s.inherited,s.unlocked+1)}:s;
 const r=current(s);if(!r)return s;
 if(a.type==='again')return open(s,s.active,true);
 if(a.type==='begin'&&r.phase==='intro')return update(s,{...r,phase:'play'});
 if(a.type==='end'&&r.phase==='result')return update(s,{...r,phase:'ended'});
 const mode=CHAPTERS[s.active].mode;if(r.phase!=='play')return s;
 if(a.type==='puzzleSave'&&mode==='quiz')return update(s,{...r,puzzle:copy(a.value)});
 if(a.type==='quizNext'&&mode==='quiz'){
  const ch=require('./challenges'),l=require('./levels').LEVELS[CHAPTERS[s.active].quiz[r.step]-1];
  if(!ch.valid(l,r.puzzle)||!ch.complete(l,r.puzzle))return s;
  return r.step+1===CHAPTERS[s.active].quiz.length?finish(s,today):update(s,{...r,step:r.step+1,puzzle:null});
 }
 if(a.type==='next'&&ready(s))return r.step+1===CHAPTERS[s.active].steps.length?finish(s,today):update(s,{...r,step:r.step+1});
 if(a.type==='choose'&&integer(a.value,0,2)&&((mode==='sea'||mode==='kite')&&r.step===0||mode==='snow'&&[0,2].includes(r.step)&&a.value<(r.step===2?2:3))){const choices=r.choices.slice();choices[r.step]=a.value;return update(s,{...r,choices});}
 if(a.type==='mark'&&integer(a.value,0,2)){
  const valid=mode==='space'&&r.step<2||mode==='sea'&&r.step>0||mode==='snow'&&[1,3].includes(r.step)||mode==='kite'&&[1,2].includes(r.step)||mode==='park';
  if(!valid||((mode==='sea'&&r.step>1||mode==='snow')&&a.value!==0))return s;
  const marks=r.marks.map(x=>x.slice()),arr=marks[r.step];if(arr.includes(a.value)){if(mode==='kite'&&r.step===1||mode==='park'&&a.value===2)arr.splice(arr.indexOf(a.value),1);else return s;}else arr.push(a.value);return update(s,{...r,marks});
 }
 if(mode==='garden'){
  if(a.type==='palette'&&integer(a.value,0,2))return update(s,{...r,palette:a.value});
  if(a.type==='color'&&integer(a.value,0,2))return update(s,{...r,color:a.value});
  if(a.type==='place'&&Number.isFinite(a.x)&&Number.isFinite(a.y)){
   const object={kind:r.palette,color:r.color,x:Math.round(Math.max(460,Math.min(1150,a.x))),y:Math.round(Math.max(280,Math.min(520,a.y)))},objects=r.objects.map(x=>({...x}));
   const index=objects.findIndex(o=>Math.hypot(o.x-object.x,o.y-object.y)<50);if(index>=0)objects[index]=object;else if(objects.length<8)objects.push(object);else return s;
   return update(s,{...r,objects});
  }
  if(a.type==='move'&&integer(a.index,0,r.objects.length-1)&&Number.isFinite(a.x)&&Number.isFinite(a.y)){const objects=r.objects.map(x=>({...x}));objects[a.index].x=Math.round(Math.max(460,Math.min(1150,a.x)));objects[a.index].y=Math.round(Math.max(280,Math.min(520,a.y)));return update(s,{...r,objects});}
 }
 return s;
}
module.exports={initial,restore,current,open,ready,canUnlock,reduce,finish,runValid};

},
"src/adventure-data.js":function(require,module,exports){
const CHAPTERS=[
 {name:'星光森林',kind:'益智闯关',mode:'quiz',icon:'tree',quiz:[1,5,13],title:'一起点亮小营地',intro:'找图、拼搭、发现规律，把营地准备好。',memo:'小铭的星光营地',result:'营地亮起来了！点点小灯，看看我们的成果。',steps:['找齐星星','拼好树屋','装饰营地']},
 {name:'月亮海湾',kind:'互动故事',mode:'sea',icon:'boat',title:'送给小熊的晚安灯',intro:'小熊的小屋有点暗，和伙伴送一盏灯过去吧。',memo:'海湾送灯合影',result:'你选的小灯，已经照亮了小熊的小屋。',steps:['选一盏灯','补好小桥','乘船出发','把灯送到家']},
 {name:'云朵星球',kind:'自由探索',mode:'space',icon:'rocket',title:'修好我们的飞船',intro:'星球、卫星和月亮都可以探索，先去哪儿由你决定。',memo:'小铭修好的飞船',result:'飞船修好啦！点点它，和伙伴飞一小段。',steps:['自由找零件','装好飞船','飞一小段']},
 {name:'彩虹农场',kind:'益智闯关',mode:'quiz',icon:'strawberry',quiz:[61,66,63,64],title:'准备自己的小集市',intro:'找水果、数点心、分给朋友，再装饰好小摊位。',memo:'小铭的农场小集市',result:'小集市开张啦！点点摊位，伙伴来尝点心。',steps:['找水果','准备点心','分享点心','装饰摊位']},
 {name:'雪夜小镇',kind:'互动故事',mode:'snow',icon:'penguin',title:'送小企鹅暖暖回家',intro:'小企鹅想回家，我们给它围上围巾，一起走吧。',memo:'小企鹅的暖暖围巾',result:'围着你选的围巾，小企鹅暖暖地回家啦。',steps:['挑围巾','吃点心','选回家小路','轻轻说晚安']},
 {name:'萤火花园',kind:'自由创造',mode:'garden',icon:'flower',title:'布置小铭的花园',intro:'摆花、放花盆、点小灯。喜欢怎样就怎样，作品会保存。',memo:'小铭设计的花园',result:'这是你布置的花园，喜欢的样子会留在这里。',steps:['自由布置']},
 {name:'积木工坊',kind:'益智闯关',mode:'quiz',icon:'block',quiz:[122,130,134],title:'建好玩具小车站',intro:'拼好城堡、接通道路、准备小车，让玩具车站开起来。',memo:'小铭的玩具车站',result:'车站开动啦！点点小火车，看它跑一跑。',steps:['拼好城堡','接通小路','准备小车']},
 {name:'风筝山坡',kind:'互动故事',mode:'kite',icon:'kite',title:'和伙伴的风筝野餐',intro:'选风筝、带点心、解开线，最后一起放飞。',memo:'风筝野餐合影',result:'你选的风筝飞起来啦，点点它，再飞一次。',steps:['选风筝','准备野餐','解开风筝线','自由放风筝']},
 {name:'月光乐园',kind:'自由探索',mode:'park',icon:'moon',title:'月光下慢慢玩',intro:'转转轮、放小船、点月灯。想先玩哪里都可以，玩好了就晚安。',memo:'月光乐园的晚安合影',result:'今晚玩得很开心，我们和伙伴轻轻说晚安。',steps:['自由游玩']},
];
const COLORS=['#f1cf78','#e8a9bf','#9fc9e5'];
const VOICES={
 'adventure-home':'小铭，选一个想去的地方，和伙伴一起冒险吧。',
 'adventure-result':'我们一起完成啦！点点伙伴，击个掌吧。',
 'adventure-pause':'可以休息一下，下一次再继续。',
 'adventure-sea-0':'小熊的小屋有点暗。选一盏喜欢的小灯，送给它吧。',
 'adventure-sea-1':'小桥缺了三块木板。点点空位，和伙伴一起补好吧。',
 'adventure-sea-2':'小桥修好啦。拖着小船，慢慢划到右边的小屋。',
 'adventure-sea-3':'到小熊家啦。点点窗户，把你选的小灯送进去。',
 'adventure-space-0':'点点星球、卫星和月亮，找找飞船的零件吧。',
 'adventure-space-1':'零件找齐啦。点点飞船的空位，把它们装上去。',
 'adventure-space-2':'飞船修好啦！拖着飞船飞一飞，玩好了就回来休息。',
 'adventure-snow-0':'小企鹅想暖和一点，给它选一条喜欢的围巾吧。',
 'adventure-snow-1':'围巾戴好啦。把小点心拖给企鹅，让它吃一口吧。',
 'adventure-snow-2':'沿着哪条小路回家呢？松树林和灯光街都可以。',
 'adventure-snow-3':'小企鹅到家啦。点点小灯，陪它轻轻说晚安。',
 'adventure-garden-0':'选花朵、花盆或小灯，再点花园摆进去。还可以拖动它们。',
 'adventure-kite-0':'今天带哪只风筝呢？选一只你喜欢的吧。',
 'adventure-kite-1':'野餐想带什么？点点喜欢的点心，放进篮子里。',
 'adventure-kite-2':'风筝线缠住啦。点点三个小结，和伙伴一起解开。',
 'adventure-kite-3':'风筝可以飞啦！用手指拖着它，慢慢飞一飞。',
 'adventure-park-0':'转轮、小船和月灯都可以玩，想先玩哪里都可以。',
};
for(let i=0;i<CHAPTERS.length;i++)VOICES['adventure-intro-'+i]=CHAPTERS[i].intro;
function voice(chapter,run){if(!run)return 'adventure-home';if(run.phase==='intro')return 'adventure-intro-'+chapter;if(['result','ended'].includes(run.phase))return run.phase==='ended'?'goodnight':'adventure-result';const mode=CHAPTERS[chapter].mode;return mode==='quiz'?null:'adventure-'+mode+'-'+run.step;}
module.exports={CHAPTERS,COLORS,VOICES,voice};

},
"src/calendar.js":function(require,module,exports){
function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function validDate(key) {
  if (typeof key !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    y >= 2000 &&
    y <= 9999 &&
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}
module.exports = { localDate, validDate };

},
"src/challenges.js":function(require,module,exports){
const fresh=require('./fresh-play');
const variety=require('./variety-challenges');
function initial(l) {
  if(fresh.handles(l))return fresh.initial(l);
  if(variety.isVariety(l.type))return variety.initial(l);
  if (l.type === "find" || l.type === "spot") return { found: [] };
  if (["bridge","sort","puzzle"].includes(l.type)) return { placed: [] };
  if (l.type === "count" || l.type === "pattern") return { solved: false };
  if (l.type === "maze") return { cell:l.start, trail:[l.start], done:false };
  if (l.type === "memory") return { matched: [], open: [] };
  if (l.type === "sequence") return { step: 0, mode: "demo" };
  if (l.type === "order") return { picked: [] };
  return { step: 0 };
}
function goal(l) {
  if(fresh.handles(l))return fresh.goal(l);
  if(variety.isVariety(l.type))return variety.goal(l);
  if (l.type === "find") return l.items.filter((x) => x === l.target).length;
  if (l.type === "spot") return l.differences.length;
  if (l.type === "puzzle") return l.pieces.length;
  if (["bridge", "sort"].includes(l.type)) return l.items.length;
  if (l.type === "memory") return l.cards.length / 2;
  if (l.type === "sequence") return l.sequence.length;
  if (l.type === "order") return l.sizes.length;
  if (l.type === "care") return 3;
  return 1;
}
function progress(l, c) {
  if(fresh.handles(l))return fresh.progress(l,c);
  if(variety.isVariety(l.type))return variety.progress(l,c);
  if (!c) return 0;
  if (l.type === "find" || l.type === "spot") return c.found.length;
  if (["bridge", "sort", "puzzle"].includes(l.type)) return c.placed.length;
  if (l.type === "maze") return c.done ? 1 : 0;
  if (l.type === "memory") return c.matched.length / 2;
  if (l.type === "sequence" || l.type === "care") return c.step;
  if (l.type === "order") return c.picked.length;
  return c.solved ? 1 : 0;
}
function complete(l, c) {
  return progress(l, c) === goal(l);
}
function update(l, c, a) {
  if(fresh.handles(l))return fresh.update(l,c,a);
  if(variety.isVariety(l.type))return variety.update(l,c,a);
  if (complete(l, c)) return c;
  const index = a.index,
    hasIndex = Number.isInteger(index) && index >= 0;
  if(l.type==='maze'&&a.type==='move'&&hasIndex&&index<l.cols*l.rows&&!l.blocked.includes(index)&&adjacent(l,c.cell,index)){
    const previous=c.trail.indexOf(index),trail=previous>=0?c.trail.slice(0,previous+1):[...c.trail,index];
    return {cell:index,trail,done:index===l.end};
  }
  if(l.type==='puzzle'&&a.type==='place'&&hasIndex&&index<l.pieces.length&&!c.placed.includes(index)&&a.target===l.pieces[index])return {placed:[...c.placed,index]};
  if(l.type==='spot'&&a.type==='pick'&&hasIndex&&l.differences.includes(index)&&!c.found.includes(index))return {found:[...c.found,index]};
  if(l.type==='pattern'&&a.type==='answer'&&a.value===l.answer)return {solved:true};
  if (
    l.type === "find" &&
    a.type === "pick" &&
    hasIndex &&
    l.items[index] === l.target &&
    !c.found.includes(index)
  )
    return { ...c, found: [...c.found, index] };
  if (
    ["bridge", "sort"].includes(l.type) &&
    a.type === "place" &&
    hasIndex &&
    l.items[index] &&
    !c.placed.includes(index)
  ) {
    const target =
      l.type === "bridge" ? l.items[index] : l.items[index].category;
    if (target === a.target) return { ...c, placed: [...c.placed, index] };
  }
  if (l.type === "count" && a.type === "countObject" && hasIndex && index < l.count && !(c.counted || []).includes(index))
    return { ...c, counted: [...(c.counted || []), index] };
  if (l.type === "count" && a.type === "answer" && a.value === l.count)
    return { ...c, solved: true };
  if (l.type === "memory") {
    if (a.type === "close") return c.open.length ? { ...c, open: [] } : c;
    if (a.type === "flip" && hasIndex && index < l.cards.length && !c.matched.includes(index)) {
      if (c.open.length === 2) {
        return { ...c, open: c.open.includes(index) ? [] : [index] };
      }
      if (c.open.includes(index)) return c;
      const open = [...c.open, index];
      if (open.length === 2 && l.cards[open[0]] === l.cards[open[1]])
        return { matched: [...c.matched, ...open], open: [] };
      return { ...c, open };
    }
  }
  if (l.type === "sequence") {
    if (a.type === "replay") return { step: 0, mode: "demo" };
    if (a.type === "demoDone" && c.mode === "demo")
      return { ...c, mode: "input" };
    if (a.type === "color" && c.mode === "input")
      return l.sequence[c.step] === a.value
        ? { ...c, step: c.step + 1 }
        : c;
  }
  if (
    l.type === "order" &&
    a.type === "pick" &&
    hasIndex &&
    !c.picked.includes(index)
  ) {
    const next = [...l.sizes].sort((x, y) => x - y)[c.picked.length];
    if (l.sizes[index] === next) return { picked: [...c.picked, index] };
  }
  if (
    l.type === "care" &&
    a.type === "care" &&
    ["pillow", "blanket", "lamp"][c.step] === a.item
  )
    return { step: c.step + 1 };
  return c;
}
function valid(l, c) {
  if(fresh.handles(l))return fresh.valid(l,c);
  if(variety.isVariety(l.type))return variety.valid(l,c);
  if (!c || typeof c !== "object" || Array.isArray(c)) return false;
  const list = (a, max) =>
    Array.isArray(a) &&
    new Set(a).size === a.length &&
    a.every((i) => Number.isInteger(i) && i >= 0 && i < max);
  if(l.type==='maze')return list(c.trail,l.cols*l.rows)&&c.trail.length>0&&c.trail[0]===l.start&&c.trail[c.trail.length-1]===c.cell&&c.trail.every((cell,i)=>!l.blocked.includes(cell)&&(i===0||adjacent(l,c.trail[i-1],cell)))&&typeof c.done==='boolean'&&c.done===(c.cell===l.end);
  if(l.type==='puzzle')return list(c.placed,l.pieces.length);
  if(l.type==='spot')return list(c.found,l.right.length)&&c.found.every(i=>l.differences.includes(i));
  if(l.type==='pattern')return typeof c.solved==='boolean';
  if (l.type === "find")
    return (
      list(c.found, l.items.length) &&
      c.found.every((i) => l.items[i] === l.target)
    );
  if (["bridge", "sort"].includes(l.type))
    return list(c.placed, l.items.length);
  if (l.type === "count") return typeof c.solved === "boolean" &&
    (c.counted === undefined || list(c.counted, l.count));
  if (l.type === "memory")
    return (
      list(c.matched, l.cards.length) &&
      c.matched.length % 2 === 0 &&
      c.matched.every(
        (i) => c.matched.filter((j) => l.cards[i] === l.cards[j]).length === 2,
      ) &&
      list(c.open, l.cards.length) &&
      c.open.length <= 2 &&
      c.open.every((i) => !c.matched.includes(i))
    );
  if (l.type === "sequence")
    return (
      Number.isInteger(c.step) &&
      c.step >= 0 &&
      c.step <= l.sequence.length &&
      ["demo", "input"].includes(c.mode) &&
      (c.mode !== "demo" || c.step === 0)
    );
  if (l.type === "order")
    return (
      list(c.picked, l.sizes.length) &&
      c.picked.every(
        (v, i) => l.sizes[v] === [...l.sizes].sort((a, b) => a - b)[i],
      )
    );
  return Number.isInteger(c.step) && c.step >= 0 && c.step <= 3;
}
function resume(l, c) {
  if(variety.isVariety(l.type))return variety.resume(l,c);
  if (!valid(l, c)) return initial(l);
  const copy = JSON.parse(JSON.stringify(c));
  if (l.type === "memory") copy.open = [];
  return copy;
}
function instruction(l, c) {
  if(l.opening==='torch'&&!complete(l,c))return '按住暗处移动手电，找找星星藏在哪里。';
  if(fresh.handles(l))return fresh.instruction(l,c);
  if(variety.isVariety(l.type))return variety.instruction(l,c);
  if (complete(l, c))
    return l.type === "care"
      ? "伙伴睡着啦，本组的冒险完成了！"
      : "完成啦！一起去下一关吧。";
  if (l.type === 'memory' && c.open.length === 2) return '看看这两个图案，准备好就点下一张。';
  const texts = {
    find: "找到和上面图案一样的所有图形吧！",
    bridge: "把桥板放到相同图案的位置吧！",
    count: "可以点一点图案数数，再选一样多的圆点吧！",
    sort: "把物件送回同一类的篮子吧！",
    memory: "翻开卡片，找到相同的两个图案吧！",
    sequence:
      c.mode === "demo"
        ? "先点看示范，看清伙伴怎样点灯。"
        : l.guidedSequence===false?"按刚才的顺序点灯，忘了可以重看示范。":"轮到小铭啦，照着顺序条点亮大灯。",
    order: "找一找，从最小的开始依次点一下吧！",
  };
  if(l.type==='spot')return l.brief && !l.brief.includes('点右边') ? l.brief : '找出图案不同的一对，左边、右边都可以点。';
  if(['maze','puzzle','pattern'].includes(l.type))return l.brief;
  return l.type === "care"
    ? [
        "先把枕头放到伙伴头下吧！",
        "再给伙伴盖上柔软的小被子吧！",
        "最后，轻轻关掉小灯吧！",
      ][c.step]
    : texts[l.type];
}
function adjacent(l,a,b){return Math.abs(a%l.cols-b%l.cols)+Math.abs(Math.floor(a/l.cols)-Math.floor(b/l.cols))===1;}
function mazeHint(l,c){
  const queue=[[c.cell]],seen=new Set([c.cell]);
  while(queue.length){const route=queue.shift(),cell=route[route.length-1];if(cell===l.end)return route[1]??cell;for(const next of [cell-1,cell+1,cell-l.cols,cell+l.cols]){if(next<0||next>=l.cols*l.rows||l.blocked.includes(next)||seen.has(next)||!adjacent(l,cell,next))continue;seen.add(next);queue.push([...route,next]);}}
  return c.cell;
}
module.exports = {
  initial,
  goal,
  progress,
  complete,
  update,
  valid,
  resume,
  instruction,
  mazeHint,
};

},
"src/fresh-play.js":function(require,module,exports){
const stampPrint = require('./stamp-print');
const iceGlide = require('./ice-glide');
const photoFrame = require('./frame-photo');
const dominoChain = require('./domino-chain');
const ringTower = require('./ring-tower');
const ribbonCut = require('./ribbon-cut');
const shadowStage = require('./shadow-stage');
const moonFerry = require('./moon-ferry');
const paperFold = require('./paper-fold');
const seedSow = require('./seed-sow');
const windowSlide = require('./window-slide');
const moonMagnet = require('./moon-magnet');
const gearTrain = require('./gear-train');
const bubbleMerge = require('./bubble-merge');
const pegHop = require('./peg-hop');
const shellSieve = require('./shell-sieve');
const cakeFlip = require('./cake-flip');
const flowerBeds = require('./flower-beds');
const colorBay = require('./color-bay');
const starRoute = require('./star-route');
const lampToggle = require('./lamp-toggle');
const beadDrop = require('./bead-drop');
const lightBend = require('./light-bend');
const cupChase = require('./cup-chase');
const kiteUntangle = require('./kite-untangle');
const queueBus = require('./queue-bus');
const carJam = require('./car-jam');
const islandLamp = require('./island-lamp');
const bearLever = require('./bear-lever');
const sweetClear = require('./sweet-clear');
const starCube = require('./star-cube');
const skyBlocks = require('./sky-blocks');
const canalLock = require('./canal-lock');
const flowerClock = require('./flower-clock');
const waterPour = require('./water-pour');
const mailrail = require('./mailrail');
const TYPES=['mirror','gates','packing','layers','commands','links','push','mailrail','pour','printmask','glide','framephoto','domino','ringtower','ribboncut','shadowstage','moonferry','paperfold','seedsow','windowslide','moonmagnet','geartrain','bubblemerge','peghop','shellsieve','cakeflip','flowerbeds','colorbay','starroute','lamptoggle','beaddrop','lightbend','cupchase','kiteuntangle','queuebus','carjam','islandlamp','bearlever','sweetclear','starcube','skyblocks','lockboat','flowerclock'];
const VOICES={
 'fresh-mirror':'点镜子右边，补上对应的星星。',
 'fresh-gates':'点开关，让水流到小花那里。',
 'fresh-packing':'点行李再点空位，装好箱子。',
 'fresh-layers':'照着小图，从后往前叠好。',
 'fresh-commands':'排好方向，再让小车出发。',
 'fresh-links':'连好两条风筝线，别碰在一起。',
 'fresh-push':'走到礼物后面，把它推到星星。',
};
const SPECS=[
 [51,'mirror','补全星球镜像',{cols:3,rows:2,sourceCells:[0,5]}],
 [68,'gates','风车水闸开关',{startGates:[false,true],switches:[[0,1],[1]]}],
 [95,'packing','雪橇行李装箱',{cols:3,rows:2,pieces:['coral','blue','yellow']}],
 [108,'layers','花园前后叠画',{elements:['tree','rabbit','flower'],targetOrder:[1,0,2]}],
 [124,'commands','小车指令出发',{cols:3,rows:2,start:3,end:2,blocked:[1],maxCommands:3,initialCommands:['right']}],
 [157,'links','风筝线不打结',{cols:3,rows:3,blocked:[1],endpoints:[[0,2],[6,8]]}],
 [176,'push','推礼物到星星',{cols:3,rows:3,walls:[5],start:4,startBox:1,target:2}],
];
const handles=l=>!!l&&TYPES.includes(l.type);
const number=(n,max)=>Number.isInteger(n)&&n>=0&&n<max;
const record=(c,keys)=>!!c&&typeof c==='object'&&!Array.isArray(c)&&Object.keys(c).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(c,k));
const dense=a=>Array.isArray(a)&&Array.from(a).every((_,i)=>Object.prototype.hasOwnProperty.call(a,i));
const equal=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
const unique=(a,max)=>dense(a)&&a.length<=max&&new Set(a).size===a.length&&a.every(n=>number(n,max));
const adjacent=(l,a,b)=>Math.abs(a%l.cols-b%l.cols)+Math.abs(Math.floor(a/l.cols)-Math.floor(b/l.cols))===1;
const mirrored=(l,i)=>Math.floor(i/l.cols)*l.cols+l.cols-1-i%l.cols;
const directions={up:[0,-1],down:[0,1],left:[-1,0],right:[1,0]};
const direction=value=>typeof value==='string'&&Object.prototype.hasOwnProperty.call(directions,value);
function upgradeLevels(levels){
 for(const [id,type,title,spec]of SPECS){
  const index=levels.findIndex(l=>l.id===id);if(index<0)continue;
  const old=levels[index],l={};for(const key of ['id','day','index','theme','stationIndex','station'])if(Object.prototype.hasOwnProperty.call(old,key))l[key]=old[key];
  levels[index]={...l,type,title,voice:`fresh-${type}`,brief:VOICES[`fresh-${type}`],...JSON.parse(JSON.stringify(spec))};
 }
 return levels;
}
function initial(l){
 if (l.type === 'printmask') return stampPrint.initial(l);
 if (l.type === 'glide') return iceGlide.initial(l);
 if (l.type === 'framephoto') return photoFrame.initial(l);
 if (l.type === 'domino') return dominoChain.initial(l);
 if (l.type === 'ringtower') return ringTower.initial(l);
 if (l.type === 'ribboncut') return ribbonCut.initial(l);
 if (l.type === 'shadowstage') return shadowStage.initial(l);
 if (l.type === 'moonferry') return moonFerry.initial(l);
 if (l.type === 'paperfold') return paperFold.initial(l);
 if (l.type === 'seedsow') return seedSow.initial(l);
 if (l.type === 'windowslide') return windowSlide.initial(l);
 if (l.type === 'moonmagnet') return moonMagnet.initial(l);
 if (l.type === 'geartrain') return gearTrain.initial(l);
 if (l.type === 'bubblemerge') return bubbleMerge.initial(l);
 if (l.type === 'peghop') return pegHop.initial(l);
 if (l.type === 'shellsieve') return shellSieve.initial(l);
 if (l.type === 'cakeflip') return cakeFlip.initial(l);
 if (l.type === 'flowerbeds') return flowerBeds.initial(l);
 if (l.type === 'colorbay') return colorBay.initial(l);
 if (l.type === 'starroute') return starRoute.initial(l);
 if (l.type === 'lamptoggle') return lampToggle.initial(l);
 if (l.type === 'beaddrop') return beadDrop.initial(l);
 if (l.type === 'lightbend') return lightBend.initial(l);
 if (l.type === 'cupchase') return cupChase.initial(l);
 if (l.type === 'kiteuntangle') return kiteUntangle.initial(l);
 if (l.type === 'queuebus') return queueBus.initial(l);
 if (l.type === 'carjam') return carJam.initial(l);
 if (l.type === 'islandlamp') return islandLamp.initial(l);
 if (l.type === 'bearlever') return bearLever.initial(l);
 if (l.type === 'sweetclear') return sweetClear.initial(l);
 if (l.type === 'starcube') return starCube.initial(l);
 if (l.type === 'skyblocks') return skyBlocks.initial(l);
 if (l.type === 'lockboat') return canalLock.initial(l);
 if (l.type === 'flowerclock') return flowerClock.initial(l);
 if (l.type === 'pour') return waterPour.initial(l);
 if (l.type === 'mailrail') return mailrail.initial(l);

 if(l.type==='mirror')return {filled:[]};
 if(l.type==='gates')return {gates:l.startGates.slice(),solved:false};
 if(l.type==='packing')return {placements:[],selected:null,turn:0};
 if(l.type==='layers')return {order:[],solved:false};
 if(l.type==='commands')return {commands:l.initialCommands.slice(),path:[l.start],crashed:false,solved:false};
 if(l.type==='links')return {paths:l.endpoints.map(pair=>[pair[0]]),selected:0};
 if(l.type==='push')return {player:l.start,box:l.startBox,history:[]};
 return null;
}
function goal(l){
 if (l.type === 'printmask') return stampPrint.goal(l);
 if (l.type === 'glide') return iceGlide.goal(l);
 if (l.type === 'framephoto') return photoFrame.goal(l);
 if (l.type === 'domino') return dominoChain.goal(l);
 if (l.type === 'ringtower') return ringTower.goal(l);
 if (l.type === 'ribboncut') return ribbonCut.goal(l);
 if (l.type === 'shadowstage') return shadowStage.goal(l);
 if (l.type === 'moonferry') return moonFerry.goal(l);
 if (l.type === 'paperfold') return paperFold.goal(l);
 if (l.type === 'seedsow') return seedSow.goal(l);
 if (l.type === 'windowslide') return windowSlide.goal(l);
 if (l.type === 'moonmagnet') return moonMagnet.goal(l);
 if (l.type === 'geartrain') return gearTrain.goal(l);
 if (l.type === 'bubblemerge') return bubbleMerge.goal(l);
 if (l.type === 'peghop') return pegHop.goal(l);
 if (l.type === 'shellsieve') return shellSieve.goal(l);
 if (l.type === 'cakeflip') return cakeFlip.goal(l);
 if (l.type === 'flowerbeds') return flowerBeds.goal(l);
 if (l.type === 'colorbay') return colorBay.goal(l);
 if (l.type === 'starroute') return starRoute.goal(l);
 if (l.type === 'lamptoggle') return lampToggle.goal(l);
 if (l.type === 'beaddrop') return beadDrop.goal(l);
 if (l.type === 'lightbend') return lightBend.goal(l);
 if (l.type === 'cupchase') return cupChase.goal(l);
 if (l.type === 'kiteuntangle') return kiteUntangle.goal(l);
 if (l.type === 'queuebus') return queueBus.goal(l);
 if (l.type === 'carjam') return carJam.goal(l);
 if (l.type === 'islandlamp') return islandLamp.goal(l);
 if (l.type === 'bearlever') return bearLever.goal(l);
 if (l.type === 'sweetclear') return sweetClear.goal(l);
 if (l.type === 'starcube') return starCube.goal(l);
 if (l.type === 'skyblocks') return skyBlocks.goal(l);
 if (l.type === 'lockboat') return canalLock.goal(l);
 if (l.type === 'flowerclock') return flowerClock.goal(l);
 if (l.type === 'pour') return l.capacities.length;
 if (l.type === 'mailrail') return l.letters.length;
 return l.type==='mirror'?l.sourceCells.length:l.type==='packing'?l.pieces.length:l.type==='links'?l.endpoints.length:handles(l)?1:0;}
function count(l,c){
 if (l.type === 'printmask') return stampPrint.count(l,c);
 if (l.type === 'glide') return iceGlide.count(l,c);
 if (l.type === 'framephoto') return photoFrame.count(l,c);
 if (l.type === 'domino') return dominoChain.count(l,c);
 if (l.type === 'ringtower') return ringTower.count(l,c);
 if (l.type === 'ribboncut') return ribbonCut.count(l,c);
 if (l.type === 'shadowstage') return shadowStage.count(l,c);
 if (l.type === 'moonferry') return moonFerry.count(l,c);
 if (l.type === 'paperfold') return paperFold.count(l,c);
 if (l.type === 'seedsow') return seedSow.count(l,c);
 if (l.type === 'windowslide') return windowSlide.count(l,c);
 if (l.type === 'moonmagnet') return moonMagnet.count(l,c);
 if (l.type === 'geartrain') return gearTrain.count(l,c);
 if (l.type === 'bubblemerge') return bubbleMerge.count(l,c);
 if (l.type === 'peghop') return pegHop.count(l,c);
 if (l.type === 'shellsieve') return shellSieve.count(l,c);
 if (l.type === 'cakeflip') return cakeFlip.count(l,c);
 if (l.type === 'flowerbeds') return flowerBeds.count(l,c);
 if (l.type === 'colorbay') return colorBay.count(l,c);
 if (l.type === 'starroute') return starRoute.count(l,c);
 if (l.type === 'lamptoggle') return lampToggle.count(l,c);
 if (l.type === 'beaddrop') return beadDrop.count(l,c);
 if (l.type === 'lightbend') return lightBend.count(l,c);
 if (l.type === 'cupchase') return cupChase.count(l,c);
 if (l.type === 'kiteuntangle') return kiteUntangle.count(l,c);
 if (l.type === 'queuebus') return queueBus.count(l,c);
 if (l.type === 'carjam') return carJam.count(l,c);
 if (l.type === 'islandlamp') return islandLamp.count(l,c);
 if (l.type === 'bearlever') return bearLever.count(l,c);
 if (l.type === 'sweetclear') return sweetClear.count(l,c);
 if (l.type === 'starcube') return starCube.count(l,c);
 if (l.type === 'skyblocks') return skyBlocks.count(l,c);
 if (l.type === 'lockboat') return canalLock.count(l,c);
 if (l.type === 'flowerclock') return flowerClock.count(l,c);
 if (l.type === 'pour') return waterPour.count(l,c);
 if (l.type === 'mailrail') return c.delivered;

 if(l.type==='mirror')return c.filled.length;
 if(l.type==='packing')return c.placements.length;
 if(l.type==='links')return c.paths.filter((p,i)=>p[p.length-1]===l.endpoints[i][1]).length;
 if(l.type==='push')return Number(c.box===l.target);
 return Number(c.solved);
}
function progress(l,c){return valid(l,c)?count(l,c):0;}
function complete(l,c){return valid(l,c)&&count(l,c)===goal(l);}
function occupied(l,p){
 if(!record(p,['piece','anchor','turn'])||!number(p.piece,l.pieces.length)||!number(p.anchor,l.cols*l.rows)||!number(p.turn,2))return null;
 const next=p.anchor+(p.turn?l.cols:1);
 return next<l.cols*l.rows&&adjacent(l,p.anchor,next)?[p.anchor,next]:null;
}
function packingPlacement(l,c,piece,anchor){
 if(l.type!=='packing'||!valid(l,c)||!number(piece,l.pieces.length))return null;
 const old=c.placements.find(p=>p.piece===piece),turn=old?old.turn:c.selected===piece?c.turn:0;
 const next={piece,anchor,turn},cells=occupied(l,next);
 return cells&&c.placements.filter(p=>p.piece!==piece).every(p=>occupied(l,p).every(n=>!cells.includes(n)))?next:null;
}
function packingStart(l,c,m,point){
 if(l.type!=='packing'||!valid(l,c)||complete(l,c))return null;
 const hit=r=>point&&point.x>=r.x&&point.x<=r.x+r.w&&point.y>=r.y&&point.y<=r.y+r.h;
 const tray=m.pieces.find(hit);
 if(tray){const piece=tray.action.index,old=c.placements.find(p=>p.piece===piece);return {piece,turn:old?old.turn:c.selected===piece?c.turn:0,offset:0,source:'tray'};}
 const cell=m.cells.find(hit),old=cell&&c.placements.find(p=>occupied(l,p).includes(cell.index));
 return old?{piece:old.piece,turn:old.turn,offset:cell.index-old.anchor,source:'board'}:null;
}
function packingAnchor(m,point,offset=0){
 if(!point)return null;
 const cell=m.cells.find(r=>point.x>=r.x&&point.x<=r.x+r.w&&point.y>=r.y&&point.y<=r.y+r.h);
 return cell?cell.index-offset:null;
}
function execute(l,commands){
 const path=[l.start];let crashed=false;
 for(const command of commands){
  const [dx,dy]=directions[command],cell=path[path.length-1],x=cell%l.cols+dx,y=Math.floor(cell/l.cols)+dy,next=y*l.cols+x;
  if(x<0||x>=l.cols||y<0||y>=l.rows||l.blocked.includes(next)){crashed=true;break;}
  path.push(next);
 }
 return {path,crashed,solved:!crashed&&path[path.length-1]===l.end};
}
function pushStep(l,c,index){
 if(!number(index,l.cols*l.rows)||l.walls.includes(index)||!adjacent(l,c.player,index))return null;
 let box=c.box;
 if(index===box){const next=box+(box-c.player);if(!number(next,l.cols*l.rows)||!adjacent(l,box,next)||l.walls.includes(next))return null;box=next;}
 return {player:index,box};
}
const pushReachable=new WeakMap();
function reachable(l){
 if(pushReachable.has(l))return pushReachable.get(l);
 const queue=[{player:l.start,box:l.startBox}],seen=new Set([`${l.start},${l.startBox}`]);
 for(let i=0;i<queue.length;i++)for(const index of [queue[i].player-1,queue[i].player+1,queue[i].player-l.cols,queue[i].player+l.cols]){
  const next=pushStep(l,queue[i],index);if(!next)continue;const key=`${next.player},${next.box}`;if(!seen.has(key)){seen.add(key);queue.push(next);}
 }
 pushReachable.set(l,seen);return seen;
}
function valid(l,c){
 if(!handles(l)||!c)return false;
 if (l.type === 'mailrail') return mailrail.valid(l,c);
 if (l.type === 'printmask') return stampPrint.valid(l,c);
 if (l.type === 'glide') return iceGlide.valid(l,c);
 if (l.type === 'framephoto') return photoFrame.valid(l,c);
 if (l.type === 'domino') return dominoChain.valid(l,c);
 if (l.type === 'ringtower') return ringTower.valid(l,c);
 if (l.type === 'ribboncut') return ribbonCut.valid(l,c);
 if (l.type === 'shadowstage') return shadowStage.valid(l,c);
 if (l.type === 'moonferry') return moonFerry.valid(l,c);
 if (l.type === 'paperfold') return paperFold.valid(l,c);
 if (l.type === 'seedsow') return seedSow.valid(l,c);
 if (l.type === 'windowslide') return windowSlide.valid(l,c);
 if (l.type === 'moonmagnet') return moonMagnet.valid(l,c);
 if (l.type === 'geartrain') return gearTrain.valid(l,c);
 if (l.type === 'bubblemerge') return bubbleMerge.valid(l,c);
 if (l.type === 'peghop') return pegHop.valid(l,c);
 if (l.type === 'shellsieve') return shellSieve.valid(l,c);
 if (l.type === 'cakeflip') return cakeFlip.valid(l,c);
 if (l.type === 'flowerbeds') return flowerBeds.valid(l,c);
 if (l.type === 'colorbay') return colorBay.valid(l,c);
 if (l.type === 'starroute') return starRoute.valid(l,c);
 if (l.type === 'lamptoggle') return lampToggle.valid(l,c);
 if (l.type === 'beaddrop') return beadDrop.valid(l,c);
 if (l.type === 'lightbend') return lightBend.valid(l,c);
 if (l.type === 'cupchase') return cupChase.valid(l,c);
 if (l.type === 'kiteuntangle') return kiteUntangle.valid(l,c);
 if (l.type === 'queuebus') return queueBus.valid(l,c);
 if (l.type === 'carjam') return carJam.valid(l,c);
 if (l.type === 'islandlamp') return islandLamp.valid(l,c);
 if (l.type === 'bearlever') return bearLever.valid(l,c);
 if (l.type === 'sweetclear') return sweetClear.valid(l,c);
 if (l.type === 'starcube') return starCube.valid(l,c);
 if (l.type === 'skyblocks') return skyBlocks.valid(l,c);
 if (l.type === 'lockboat') return canalLock.valid(l,c);
 if (l.type === 'flowerclock') return flowerClock.valid(l,c);
 if (l.type === 'pour') return waterPour.valid(l,c);

 if(l.type==='mirror')return record(c,['filled'])&&unique(c.filled,l.cols*l.rows)&&c.filled.length<=l.sourceCells.length&&c.filled.every(n=>l.sourceCells.some(source=>n===mirrored(l,source)));
 if(l.type==='gates')return record(c,['gates','solved'])&&dense(c.gates)&&c.gates.length===l.startGates.length&&c.gates.every(v=>typeof v==='boolean')&&typeof c.solved==='boolean'&&(!c.solved||c.gates.every(Boolean));
 if(l.type==='packing'){

  if(!record(c,['placements','selected','turn'])||!Array.isArray(c.placements)||c.placements.length>l.pieces.length||!number(c.turn,2)||!(c.selected===null||number(c.selected,l.pieces.length)))return false;
  const pieces=new Set(),cells=new Set();
  for(const p of c.placements){const slots=occupied(l,p);if(!slots||pieces.has(p.piece)||p.piece===c.selected||slots.some(n=>cells.has(n)))return false;pieces.add(p.piece);slots.forEach(n=>cells.add(n));}
  return c.selected!==null||c.turn===0;
 }
 if(l.type==='layers')return record(c,['order','solved'])&&unique(c.order,l.elements.length)&&typeof c.solved==='boolean'&&(!c.solved||equal(c.order,l.targetOrder));
 if(l.type==='commands'){
  if(!record(c,['commands','path','crashed','solved'])||!dense(c.commands)||c.commands.length>l.maxCommands||!c.commands.every(direction)||!dense(c.path)||typeof c.crashed!=='boolean'||typeof c.solved!=='boolean')return false;
  if(!c.crashed&&!c.solved&&equal(c.path,[l.start]))return true;
  const result=execute(l,c.commands);return equal(c.path,result.path)&&c.crashed===result.crashed&&c.solved===result.solved;
 }
 if(l.type==='links'){
  if(!record(c,['paths','selected'])||!dense(c.paths)||c.paths.length!==l.endpoints.length||!number(c.selected,l.endpoints.length))return false;
  const seen=new Set();
  return c.paths.every((path,i)=>unique(path,l.cols*l.rows)&&path[0]===l.endpoints[i][0]&&path.every((cell,n)=>{
   if(seen.has(cell)||l.blocked.includes(cell)||l.endpoints.some((pair,j)=>j!==i&&pair.includes(cell))||n>0&&!adjacent(l,path[n-1],cell)||cell===l.endpoints[i][1]&&n!==path.length-1)return false;seen.add(cell);return true;
  }));
 }
 if(!record(c,['player','box','history'])||!Array.isArray(c.history)||c.history.length>30)return false;
 const history=[...c.history,{player:c.player,box:c.box}],seen=reachable(l);
 return history.every((s,i)=>record(s,['player','box'])&&number(s.player,l.cols*l.rows)&&number(s.box,l.cols*l.rows)&&s.player!==s.box&&!l.walls.includes(s.player)&&!l.walls.includes(s.box)&&seen.has(`${s.player},${s.box}`)&&(!i||(()=>{const next=pushStep(l,history[i-1],s.player);return !!next&&next.box===s.box;})()));
}
function update(l,c,a){
 if(!valid(l,c)||!a||typeof a!=='object'||typeof a.type!=='string'||c.solved)return c;
 if (l.type === 'mailrail') return mailrail.update(l,c,a);
 if (l.type === 'printmask') return stampPrint.update(l,c,a);
 if (l.type === 'glide') return iceGlide.update(l,c,a);
 if (l.type === 'framephoto') return photoFrame.update(l,c,a);
 if (l.type === 'domino') return dominoChain.update(l,c,a);
 if (l.type === 'ringtower') return ringTower.update(l,c,a);
 if (l.type === 'ribboncut') return ribbonCut.update(l,c,a);
 if (l.type === 'shadowstage') return shadowStage.update(l,c,a);
 if (l.type === 'moonferry') return moonFerry.update(l,c,a);
 if (l.type === 'paperfold') return paperFold.update(l,c,a);
 if (l.type === 'seedsow') return seedSow.update(l,c,a);
 if (l.type === 'windowslide') return windowSlide.update(l,c,a);
 if (l.type === 'moonmagnet') return moonMagnet.update(l,c,a);
 if (l.type === 'geartrain') return gearTrain.update(l,c,a);
 if (l.type === 'bubblemerge') return bubbleMerge.update(l,c,a);
 if (l.type === 'peghop') return pegHop.update(l,c,a);
 if (l.type === 'shellsieve') return shellSieve.update(l,c,a);
 if (l.type === 'cakeflip') return cakeFlip.update(l,c,a);
 if (l.type === 'flowerbeds') return flowerBeds.update(l,c,a);
 if (l.type === 'colorbay') return colorBay.update(l,c,a);
 if (l.type === 'starroute') return starRoute.update(l,c,a);
 if (l.type === 'lamptoggle') return lampToggle.update(l,c,a);
 if (l.type === 'beaddrop') return beadDrop.update(l,c,a);
 if (l.type === 'lightbend') return lightBend.update(l,c,a);
 if (l.type === 'cupchase') return cupChase.update(l,c,a);
 if (l.type === 'kiteuntangle') return kiteUntangle.update(l,c,a);
 if (l.type === 'queuebus') return queueBus.update(l,c,a);
 if (l.type === 'carjam') return carJam.update(l,c,a);
 if (l.type === 'islandlamp') return islandLamp.update(l,c,a);
 if (l.type === 'bearlever') return bearLever.update(l,c,a);
 if (l.type === 'sweetclear') return sweetClear.update(l,c,a);
 if (l.type === 'starcube') return starCube.update(l,c,a);
 if (l.type === 'skyblocks') return skyBlocks.update(l,c,a);
 if (l.type === 'lockboat') return canalLock.update(l,c,a);
 if (l.type === 'flowerclock') return flowerClock.update(l,c,a);
 if (l.type === 'pour') return waterPour.update(l,c,a);

 const index=a.index;
 if(l.type==='mirror'&&a.type==='cell'&&number(index,l.cols*l.rows)&&!c.filled.includes(index)&&l.sourceCells.some(source=>index===mirrored(l,source)))return {filled:[...c.filled,index]};
 if(l.type==='gates'){
  if(a.type==='toggle'&&number(index,l.switches.length))return {gates:c.gates.map((open,i)=>l.switches[index].includes(i)?!open:open),solved:false};
  if(a.type==='go'&&c.gates.every(Boolean))return {...c,solved:true};
 }
 if(l.type==='packing'){
  if(a.type==='drop'){
   const p=packingPlacement(l,c,a.piece,index);if(!p)return c;
   const old=c.placements.find(v=>v.piece===p.piece);
   if(old&&old.anchor===p.anchor&&old.turn===p.turn&&c.selected===null)return c;
   return {placements:[...c.placements.filter(v=>v.piece!==p.piece),p],selected:null,turn:0};
  }
  if(a.type==='select'&&number(index,l.pieces.length)){
   if(index===c.selected)return c;const previous=c.placements.find(p=>p.piece===index);return {placements:c.placements.filter(p=>p.piece!==index),selected:index,turn:previous?previous.turn:0};
  }
  if(a.type==='turn'&&c.selected!==null)return {...c,turn:1-c.turn};
  if(a.type==='place'&&c.selected!==null){const p={piece:c.selected,anchor:index,turn:c.turn},cells=occupied(l,p);if(cells&&c.placements.every(other=>occupied(l,other).every(n=>!cells.includes(n))))return {placements:[...c.placements,p],selected:null,turn:0};}
  if(a.type==='undo'&&c.placements.length){const last=c.placements[c.placements.length-1];return {placements:c.placements.slice(0,-1),selected:last.piece,turn:last.turn};}
 }
 if(l.type==='layers'){
  if(a.type==='pick'&&number(index,l.elements.length)&&!c.order.includes(index))return {order:[...c.order,index],solved:false};
  if(a.type==='undo'&&c.order.length)return {order:c.order.slice(0,-1),solved:false};
  if(a.type==='check'&&equal(c.order,l.targetOrder))return {...c,solved:true};
 }
 if(l.type==='commands'){
  let commands;
  if(a.type==='append'&&direction(a.value)&&c.commands.length<l.maxCommands)commands=[...c.commands,a.value];
  if(a.type==='remove'&&number(index,c.commands.length))commands=c.commands.filter((_,slot)=>slot!==index);
  if(a.type==='undo'&&c.commands.length)commands=c.commands.slice(0,-1);
  if(a.type==='clear'&&(c.commands.length||c.crashed))commands=[];
  if(commands)return {commands,path:[l.start],crashed:false,solved:false};
  if(a.type==='run'){const result=execute(l,c.commands);return equal(c.path,result.path)&&c.crashed===result.crashed&&c.solved===result.solved?c:{commands:c.commands.slice(),...result};}
 }
 if(l.type==='links'){
  if(a.type==='select'&&number(index,l.endpoints.length))return index===c.selected?c:{...c,selected:index};
  const path=c.paths[c.selected],last=path[path.length-1];let next;
  if(a.type==='undo'&&path.length>1)next=path.slice(0,-1);
  if(a.type==='cell'&&number(index,l.cols*l.rows)){
   const previous=path.indexOf(index);if(previous>=0&&previous<path.length-1)next=path.slice(0,previous+1);
   else if(previous<0&&last!==l.endpoints[c.selected][1]&&adjacent(l,last,index)&&!l.blocked.includes(index)&&!c.paths.some((p,i)=>i!==c.selected&&(p.includes(index)||l.endpoints[i].includes(index))))next=[...path,index];
  }
  if(next)return {paths:c.paths.map((p,i)=>i===c.selected?next:p.slice()),selected:c.selected};
 }
 if(l.type==='push'){
  if(a.type==='undo'&&c.history.length)return {...c.history[c.history.length-1],history:c.history.slice(0,-1)};
  if(a.type==='cell'){const next=pushStep(l,c,index);if(next)return {...next,history:[...c.history,{player:c.player,box:c.box}].slice(-30)};}
 }
 return c;
}
function instruction(l,c){
 if(complete(l,c))return '完成啦！一起去下一关吧。';
 if (l.type === 'mailrail') return mailrail.instruction(c);
 if (l.type === 'printmask') return stampPrint.instruction(l,c);
 if (l.type === 'glide') return iceGlide.instruction(l,c);
 if (l.type === 'framephoto') return photoFrame.instruction(l,c);
 if (l.type === 'domino') return dominoChain.instruction(l,c);
 if (l.type === 'ringtower') return ringTower.instruction(l,c);
 if (l.type === 'ribboncut') return ribbonCut.instruction(l,c);
 if (l.type === 'shadowstage') return shadowStage.instruction(l,c);
 if (l.type === 'moonferry') return moonFerry.instruction(l,c);
 if (l.type === 'paperfold') return paperFold.instruction(l,c);
 if (l.type === 'seedsow') return seedSow.instruction(l,c);
 if (l.type === 'windowslide') return windowSlide.instruction(l,c);
 if (l.type === 'moonmagnet') return moonMagnet.instruction(l,c);
 if (l.type === 'geartrain') return gearTrain.instruction(l,c);
 if (l.type === 'bubblemerge') return bubbleMerge.instruction(l,c);
 if (l.type === 'peghop') return pegHop.instruction(l,c);
 if (l.type === 'shellsieve') return shellSieve.instruction(l,c);
 if (l.type === 'cakeflip') return cakeFlip.instruction(l,c);
 if (l.type === 'flowerbeds') return flowerBeds.instruction(l,c);
 if (l.type === 'colorbay') return colorBay.instruction(l,c);
 if (l.type === 'starroute') return starRoute.instruction(l,c);
 if (l.type === 'lamptoggle') return lampToggle.instruction(l,c);
 if (l.type === 'beaddrop') return beadDrop.instruction(l,c);
 if (l.type === 'lightbend') return lightBend.instruction(l,c);
 if (l.type === 'cupchase') return cupChase.instruction(l,c);
 if (l.type === 'kiteuntangle') return kiteUntangle.instruction(l,c);
 if (l.type === 'queuebus') return queueBus.instruction(l,c);
 if (l.type === 'carjam') return carJam.instruction(l,c);
 if (l.type === 'islandlamp') return islandLamp.instruction(l,c);
 if (l.type === 'bearlever') return bearLever.instruction(l,c);
 if (l.type === 'sweetclear') return sweetClear.instruction(l,c);
 if (l.type === 'starcube') return starCube.instruction(l,c);
 if (l.type === 'skyblocks') return skyBlocks.instruction(l,c);
 if (l.type === 'lockboat') return canalLock.instruction(l,c);
 if (l.type === 'flowerclock') return flowerClock.instruction(l,c);
 if (l.type === 'pour') return waterPour.instruction(c);

 if(l.type==='mirror')return '观察左边，在右边补上对应的星星，先补哪颗都可以。';
 if(l.type==='gates')return c.gates.every(Boolean)?'两道水闸都打开啦，点放水吧！':'点两个开关试一试，让两道水闸都打开。';
 if(l.type==='packing')return c.selected===null?'把行李拖进箱子；也可以先点行李，再点空格。':'拖动或点空格放下；放不下可以转一转。';
 if(l.type==='layers')return c.order.length===l.elements.length?'叠好啦，点检查；想换顺序可以撤回。':'照着左边小图，从最后面的图案开始点。';
 if(l.type==='commands')return c.crashed?'小车被挡住啦，改一改方向，再出发。':'补好方向，点出发，让小车走到星星。';
 if(l.type==='links')return '选好颜色，从线头继续连；两条线不能碰。';
 return '点相邻空格，走到礼物后面，把它推到星星。';
}
function grid(cols,rows,x,y,size,gap=10,type){return Array.from({length:cols*rows},(_,index)=>({x:x+index%cols*(size+gap),y:y+Math.floor(index/cols)*(size+gap),w:size,h:size,index,...(type?{action:{type,index}}:{})}));}
const button=(x,y,w,h,label,type,index)=>({x,y,w,h,label,action:{type,...(index===undefined?{}:{index})}});
function layout(l,c){
 if (l.type === 'printmask') return stampPrint.layout(l);
 if (l.type === 'glide') return iceGlide.layout(l);
 if (l.type === 'framephoto') return photoFrame.layout(l);
 if (l.type === 'domino') return dominoChain.layout(l);
 if (l.type === 'ringtower') return ringTower.layout(l);
 if (l.type === 'ribboncut') return ribbonCut.layout(l);
 if (l.type === 'shadowstage') return shadowStage.layout(l);
 if (l.type === 'moonferry') return moonFerry.layout(l);
 if (l.type === 'paperfold') return paperFold.layout(l);
 if (l.type === 'seedsow') return seedSow.layout(l);
 if (l.type === 'windowslide') return windowSlide.layout(l);
 if (l.type === 'moonmagnet') return moonMagnet.layout(l);
 if (l.type === 'geartrain') return gearTrain.layout(l);
 if (l.type === 'bubblemerge') return bubbleMerge.layout(l,c);
 if (l.type === 'peghop') return pegHop.layout(l);
 if (l.type === 'shellsieve') return shellSieve.layout(l);
 if (l.type === 'cakeflip') return cakeFlip.layout(l);
 if (l.type === 'flowerbeds') return flowerBeds.layout(l);
 if (l.type === 'colorbay') return colorBay.layout(l);
 if (l.type === 'starroute') return starRoute.layout(l);
 if (l.type === 'lamptoggle') return lampToggle.layout(l);
 if (l.type === 'beaddrop') return beadDrop.layout(l);
 if (l.type === 'lightbend') return lightBend.layout(l);
 if (l.type === 'cupchase') return cupChase.layout(l,c);
 if (l.type === 'kiteuntangle') return kiteUntangle.layout(l);
 if (l.type === 'queuebus') return queueBus.layout(l);
 if (l.type === 'carjam') return carJam.layout(l);
 if (l.type === 'islandlamp') return islandLamp.layout(l);
 if (l.type === 'bearlever') return bearLever.layout(l);
 if (l.type === 'sweetclear') return sweetClear.layout(l,c);
 if (l.type === 'starcube') return starCube.layout(l);
 if (l.type === 'skyblocks') return skyBlocks.layout(l);
 if (l.type === 'lockboat') return canalLock.layout(l);
 if (l.type === 'flowerclock') return flowerClock.layout(l);
 if (l.type === 'pour') return waterPour.layout(l);
 if (l.type === 'mailrail') return mailrail.layout(l);

 const m={items:[],targets:[],controls:[]};
 if(l.type==='mirror'){
  m.left=grid(3,2,440,260,100,12);m.cells=grid(3,2,855,260,100,12,'cell');m.items=m.cells;
 }
 if(l.type==='gates'){
  m.gates=[{x:610,y:260,w:120,h:135,index:0},{x:885,y:260,w:120,h:135,index:1}];
  m.switches=[button(445,445,200,100,'开关一','toggle',0),button(675,445,200,100,'开关二','toggle',1)].map((r,i)=>({...r,index:100+i}));m.items=m.switches;
  m.controls=[button(965,445,220,100,'放水','go')];
 }
 if(l.type==='packing'){
  m.cells=grid(3,2,430,225,140,8,'place');m.pieces=l.pieces.map((value,i)=>({...button(955,220+i*92,230,78,'行李','select',i),index:100+i,value}));
  m.items=[...m.cells,...m.pieces];m.controls=[button(945,500,110,80,'转一转','turn'),button(1070,500,110,80,'撤回','undo')];
 }
 if(l.type==='layers'){
  m.reference={x:440,y:240,w:250,h:210};m.board={x:750,y:225,w:410,h:240};
  m.pieces=l.elements.map((value,i)=>({...button(440+i*150,490,130,90,'','pick',i),index:100+i,value}));m.items=m.pieces;
  m.controls=[button(900,490,120,90,'撤回','undo'),button(1040,490,140,90,'检查','check')];
 }
 if(l.type==='commands'){
  m.cells=grid(l.cols,l.rows,435,220,120);m.arrows=['up','down','left','right'].map((value,i)=>({x:850+i%2*170,y:220+Math.floor(i/2)*90,w:150,h:76,index:100+i,value,action:{type:'append',value}}));m.items=m.arrows;
  m.queue=Array.from({length:l.maxCommands},(_,index)=>({x:455+index*116,y:495,w:100,h:76,index,action:{type:'remove',index}}));
  m.items=[...m.arrows,...m.queue];
  m.controls=[button(850,410,150,76,'撤回','undo'),button(1020,410,150,76,'清空','clear'),button(910,505,260,76,'出发','run')];
 }
 if(l.type==='links'){
  m.cells=grid(3,3,515,220,110,8,'cell');m.colors=['coral','blue'].map((value,i)=>({...button(925,245+i*115,240,90,i?'蓝线':'红线','select',i),index:100+i,value}));m.items=[...m.cells,...m.colors];
  m.controls=[button(925,485,240,80,'撤回一格','undo')];
 }
 if(l.type==='push'){m.cells=grid(3,3,525,220,110,8,'cell');m.items=m.cells;m.controls=[button(950,455,220,90,'撤回一步','undo')];}
 return m;
}
function actionAt(l,c,map,point){
 if(!valid(l,c)||!point||!Number.isFinite(point.x)||!Number.isFinite(point.y)||complete(l,c))return null;
 const r=[...map.controls,...map.items].find(r=>point.x>=r.x&&point.y>=r.y&&point.x<=r.x+r.w&&point.y<=r.y+r.h);
 if(r?.action?.type==='remove'&&r.action.index>=c.commands.length)return null;
 return r?{...r.action}:null;
}
module.exports={TYPES,VOICES,handles,upgradeLevels,initial,goal,progress,complete,update,valid,instruction,layout,actionAt,packingPlacement,packingStart,packingAnchor};

},
"src/stamp-print.js":function(require,module,exports){
const p = require('./paint');
const fx = require('./feedback-draw');

const INK = '#277c82';
const PAPER = '#fff7dc';
const PENCIL = '#8799a2';

function initial() {
  return {selected: [], proof: 'draft'};
}

function union(level, selected) {
  return new Set(selected.flatMap(i => level.plates[i]));
}

function matches(level, selected) {
  const filled = union(level, selected);
  return filled.size === level.targetCells.length && level.targetCells.every(n => filled.has(n));
}

function valid(level, state) {
  if (!state || !Array.isArray(state.selected) || Object.keys(state).length !== 2) return false;
  const {selected, proof} = state;
  if (new Set(selected).size !== selected.length ||
      !Array.from(selected).every(i => Number.isInteger(i) && i >= 0 && i < level.plates.length)) return false;
  if (proof === 'draft') return true;
  if (proof === 'done') return matches(level, selected);
  return proof === 'missed' && selected.length > 0 && !matches(level, selected);
}

function goal() {
  return 1;
}

function count(level, state) {
  return Number(state.proof === 'done');
}

function update(level, state, action) {
  if (state.proof === 'done') return state;
  if (action.type === 'plate' && Number.isInteger(action.index) && action.index >= 0 && action.index < level.plates.length) {
    const i = action.index;
    const selected = state.selected.includes(i) ? state.selected.filter(id => id !== i) : [...state.selected, i];
    return {selected, proof:'draft'};
  }
  if (action.type !== 'print' || !state.selected.length) return state;
  const proof = matches(level, state.selected) ? 'done' : 'missed';
  return proof === state.proof ? state : {...state, proof};
}

function instruction(level, state) {
  if (state.proof === 'done') return '花纹印好啦！';
  if (state.proof === 'missed') return '比比两张图，再点一下印章可以拿走它。';
  return '看看小样，选几枚印章合在一起，再印一印。';
}

function layout(level) {
  const count = level.plates.length;
  const gap = 16;
  const width = Math.min(178, Math.floor((744 - (count - 1) * gap) / count));
  const left = 810 - (count * width + (count - 1) * gap) / 2;
  const items = level.plates.map((_, i) => ({
    x:left + i * (width + gap), y:430, w:width, h:148, index:i, action:{type:'plate',index:i},
  }));
  return {items, targets:[], controls:[{x:983, y:284, w:201, h:92, index:100, label:'印一印', action:{type:'print'}}]};
}

// 透明孔的相对位置在手柄、小样和叠印台上一致，孩子可以直接逐格比较。
function grid(ctx, level, cells, cx, cy, unit, style, target) {
  const size = unit - Math.max(2, unit * .10);
  const left = cx - (level.cols * unit) / 2;
  const top = cy - (level.rows * unit) / 2;
  for (let i = 0; i < level.cols * level.rows; i++) {
    const x = left + (i % level.cols) * unit, y = top + Math.floor(i / level.cols) * unit;
    const marked = cells.has(i);
    const extra = target && marked && !target.has(i);
    p.round(ctx, x, y, size, size, size * .16, marked ? style : '#ece9d9', extra ? '#9e604f' : null);
    if (target && !marked && target.has(i)) {
      ctx.save(); ctx.strokeStyle = '#af8551'; ctx.lineWidth = 3; ctx.setLineDash([5,4]);
      ctx.strokeRect(x + 2, y + 2, size - 4, size - 4); ctx.restore();
    }
    if (extra) p.text(ctx, '×', x + size / 2, y + size / 2, size * .76, '#fff8e8');
  }
}

function paper(ctx, level, cx, cells, label, target) {
  p.round(ctx, cx-118, 230, 236, 170, 10, '#cbb89d');
  p.round(ctx, cx-118, 225, 236, 170, 10, PAPER);
  p.text(ctx,label,cx,246,22,PENCIL);
  grid(ctx,level,cells,cx,328,Math.min(47,114/level.rows),INK,target);
}

function plate(ctx, level, rect, active) {
  const cx=rect.x+rect.w/2, y=rect.y;
  p.round(ctx,rect.x,y+4,rect.w,rect.h,16,'#b2a088');
  p.round(ctx,rect.x,y,rect.w,rect.h,16,active?'#f6dfa1':'#e4c59c',active?'#9a8050':'#bc9d78');
  p.round(ctx,cx-22,y+8,44,17,8,'#ba8e66');
  const faceWidth = Math.min(rect.w-20, 116);
  p.round(ctx,cx-faceWidth/2,y+28,faceWidth,105,9,'#fdf1cc');
  const unit=Math.min(36, (faceWidth-10)/level.cols, 92/level.rows);
  grid(ctx,level,new Set(level.plates[rect.index]),cx,y+80,unit,INK);
  if(active){p.oval(ctx,rect.x+rect.w-14,y+15,14,14,'#699878');p.text(ctx,'✓',rect.x+rect.w-14,y+15,18,'#fffdf1');}
}

function draw(ctx, level, state, map, ui) {
  const done = state.proof === 'done';
  const targets = new Set(level.targetCells);
  const ink = union(level,state.selected);
  ctx.save();
  p.round(ctx,415,205,796,386,22,'#e8dcbd');
  paper(ctx,level,552,targets,'花纹小样');
  paper(ctx,level,816,ink,done?'印好的画':'叠印台',state.proof==='missed'?targets:null);
  const event = fx.latest(ui,'printProof');
  if (!ui.still && event && event.proof === state.proof &&
      event.selected.length === state.selected.length && event.selected.every(i => state.selected.includes(i))) {
    const opacity = (1 - event.progress) * .5;
    ctx.save();
    ctx.globalAlpha *= opacity;
    p.round(ctx,698,225,236,170,10,state.proof==='done'?'#e1f5be':'#edd3a6');
    ctx.restore();
  }
  if(!done) {
    p.button(ctx,map.controls[0],'印一印',29);
    map.items.forEach(rect=>plate(ctx,level,rect,state.selected.includes(rect.index)));
  } else {
    // 印纹留在纸面；完成后把成品挂成有边框的小画。
    p.round(ctx,675,425,280,137,9,'#c3a07d','#997558');
    p.round(ctx,687,435,256,116,6,PAPER);
    grid(ctx,level,ink,815,493,Math.min(32,98/level.rows),INK);
  }
  ctx.restore();
}

module.exports = {initial,valid,goal,count,update,instruction,layout,draw};

},
"src/paint.js":function(require,module,exports){
const C = { ink: '#31528e', cream: '#fff5dd', blue: '#7db9f6', gold: '#ffd560', coral: '#ffb39e', mint: '#c3e8cf', line: '#caa98b' };
function round(ctx, x, y, w, h, r, fill, stroke) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
}
function oval(ctx, x, y, rx, ry, color) {
  ctx.save(); ctx.translate(x, y); ctx.scale(rx, ry); ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill(); ctx.restore();
}
function text(ctx, value, x, y, size = 28, color = C.ink, align = 'center', weight = 600) {
  ctx.fillStyle = color; ctx.font = `${weight} ${size}px "PingFang SC", "Microsoft YaHei", sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(value, x, y);
}
function moon(ctx, x, y, r, background) {
  oval(ctx, x, y, r, r, C.cream); oval(ctx, x - r * 0.37, y - r * 0.3, r * 0.93, r * 0.93, background);
}
function star(ctx, x, y, r, color = C.gold, glow = false) {
  ctx.save(); if (glow) { ctx.shadowColor = '#ffdc79'; ctx.shadowBlur = 22; }
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, radius = i % 2 ? r * 0.5 : r; const px = x + Math.cos(a) * radius, py = y + Math.sin(a) * radius; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
  ctx.closePath(); ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#f2b94d'; ctx.stroke(); ctx.restore();
}
function button(ctx, rect, label, size = 29, active = false) {
  round(ctx, rect.x, rect.y + 5, rect.w, rect.h, 26, '#c1bedf');
  round(ctx, rect.x, rect.y, rect.w, rect.h, 26, active ? '#ffe6a6' : C.cream);
  text(ctx, label, rect.x + rect.w / 2, rect.y + rect.h / 2, size);
}
function speaker(ctx, x, y, muted) {
  ctx.save(); ctx.strokeStyle = C.ink; ctx.fillStyle = C.ink; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - 17, y - 8); ctx.lineTo(x - 7, y - 8); ctx.lineTo(x + 5, y - 20); ctx.lineTo(x + 5, y + 20); ctx.lineTo(x - 7, y + 8); ctx.lineTo(x - 17, y + 8); ctx.closePath(); ctx.fill();
  if (muted) { ctx.beginPath(); ctx.moveTo(x + 13, y - 9); ctx.lineTo(x + 28, y + 9); ctx.moveTo(x + 28, y - 9); ctx.lineTo(x + 13, y + 9); ctx.stroke(); }
  else { [16, 26].forEach(r => { ctx.beginPath(); ctx.arc(x + 1, y, r, -0.75, 0.75); ctx.stroke(); }); }
  ctx.restore();
}
function shape(ctx, kind, x, y, size, alpha = 1) {
  ctx.save(); ctx.globalAlpha = alpha;
  if (kind === 'circle') oval(ctx, x, y, size * 0.48, size * 0.48, '#70b4fa');
  if (kind === 'square') round(ctx, x - size * 0.45, y - size * 0.45, size * 0.9, size * 0.9, 13, '#ffd15a');
  if (kind === 'triangle') { ctx.fillStyle = '#ffa68f'; ctx.beginPath(); ctx.moveTo(x, y - size * 0.53); ctx.lineTo(x + size * 0.52, y + size * 0.43); ctx.lineTo(x - size * 0.52, y + size * 0.43); ctx.closePath(); ctx.fill(); }
  ctx.restore();
}
function duo(ctx, image, rect) {
  if (!image || !image.width || !image.height) return;
  const s = Math.min(rect.w / image.width, rect.h / image.height);
  const w = image.width * s, h = image.height * s;
  ctx.drawImage(image, rect.x + (rect.w - w) / 2, rect.y + rect.h - h, w, h);
}
function rabbit(ctx, x, y, scale = 1, sleeping = false) {
  ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale);
  oval(ctx, 0, 40, 36, 44, '#95c7ee');
  oval(ctx, -16, -43, 12, 36, '#fffaf2'); oval(ctx, 17, -43, 12, 36, '#fffaf2');
  oval(ctx, -16, -45, 5, 24, '#f9c0cc'); oval(ctx, 17, -45, 5, 24, '#f9c0cc');
  oval(ctx, 0, 0, 43, 37, '#fffaf2');
  oval(ctx, -28, 10, 8, 5, '#f6b5b7'); oval(ctx, 28, 10, 8, 5, '#f6b5b7');
  if (sleeping) {
    ctx.strokeStyle = '#735c63'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-22, -2); ctx.quadraticCurveTo(-16, 4, -10, -2); ctx.moveTo(10, -2); ctx.quadraticCurveTo(16, 4, 22, -2); ctx.stroke();
  } else { oval(ctx, -16, -3, 3.5, 5, '#735c63'); oval(ctx, 16, -3, 3.5, 5, '#735c63'); }
  oval(ctx, 0, 7, 4, 3, '#d8929b'); ctx.strokeStyle = '#c28e97'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 12, 6, 0.2, Math.PI - 0.2); ctx.stroke();
  ctx.restore();
}
function pillow(ctx, rect, active = false) {
  ctx.save(); if (active) { ctx.shadowColor = '#ffd66e'; ctx.shadowBlur = 18; }
  round(ctx, rect.x, rect.y, rect.w, rect.h, 32, '#fffaec', '#e8d6bb'); ctx.restore();
  round(ctx, rect.x + 10, rect.y + 10, rect.w - 20, rect.h - 20, 26, null, '#f1e6d1');
}
function blanket(ctx, rect, active = false) {
  ctx.save(); if (active) { ctx.shadowColor = '#ffd66e'; ctx.shadowBlur = 18; }
  round(ctx, rect.x, rect.y, rect.w, rect.h, 25, '#98c7f2', '#73a9dd'); ctx.restore();
  round(ctx, rect.x + 7, rect.y + rect.h - 22, rect.w - 14, 16, 7, '#b1d8fa');
  moon(ctx, rect.x + rect.w * 0.55, rect.y + rect.h * 0.39, Math.min(25, rect.h * 0.26), '#98c7f2');
}
module.exports = { C, round, oval, text, moon, star, button, speaker, shape, duo, rabbit, pillow, blanket };

},
"src/feedback-draw.js":function(require,module,exports){
const p = require("./paint");
const { icon } = require("./icons");
const {poseAt,drawCharacter}=require('./character-motion');
const {tile}=require('./scene-art');
const companion=require('./companion');
const highFive=require('./high-five');
const center = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const ease = (t) => 1 - Math.pow(1 - t, 3);
const lerp = (a, b, t) => a + (b - a) * t;
function events(ui) {
  return ui.feedback ? ui.feedback.events : [];
}
function latest(ui, kind, index) {
  return [...events(ui)]
    .reverse()
    .find((e) => e.kind === kind && (index == null || e.index === index));
}
function moving(ui, index) {
  return [...events(ui)]
    .reverse()
    .find((e) => ["flight", "return"].includes(e.kind) && e.index === index);
}
function withItem(ctx, ui, index, rect, draw) {
  const shake = latest(ui, "shake", index),
    pulse = latest(ui, "pulse", index),
    c = center(rect);
  const dx = shake
    ? Math.sin(shake.progress * Math.PI * 6) * (1 - shake.progress) * 7
    : 0;
  const scale = pulse ? 1 + Math.sin(pulse.progress * Math.PI) * 0.08 : 1;
  ctx.save();
  ctx.translate(c.x + dx, c.y);
  ctx.scale(scale, scale);
  ctx.translate(-c.x, -c.y);
  draw();
  ctx.restore();
}
function withTarget(ctx, ui, value, rect, draw) {
  const event = [...events(ui)]
      .reverse()
      .find((e) => e.kind === "target" && e.value === value),
    c = center(rect);
  const scale = event ? 1 + Math.sin(event.progress * Math.PI) * 0.045 : 1;
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.scale(scale, scale);
  ctx.translate(-c.x, -c.y);
  draw();
  ctx.restore();
}
function drawDuo(ctx, image, rect, ui, variant='adventure') {
  if(ui.hero&&ui.hero.single){companion.drawPair(ctx,ui.images,rect,ui,ui.hero,!!ui.night);return;}
  const e=latest(ui,'character')||latest(ui,'celebrate');
  const pose=poseAt({elapsed:ui.characterTime==null?ui.time:ui.characterTime,action:e?(e.action||'cheer'):null,progress:e?e.progress:0,still:ui.still||ui.companionQuiet});
  drawCharacter(ctx,image,rect,pose,variant);
  if(ui.highFiveReady&&!ui.still&&!ui.companionQuiet&&!pose.highFive)highFive.cue(ctx,rect.x+rect.w*.82,rect.y+rect.h*.25,ui.time);
}
function tint(a, b, t) {
  const parse = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  const aa = parse(a),
    bb = parse(b);
  return (
    "#" +
    aa
      .map((n, i) =>
        Math.round(lerp(n, bb[i], t))
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}
function particles(ctx, x, y, t, count = 6) {
  ctx.save();
  ctx.globalAlpha *= Math.sin(Math.PI * t) * 0.75;
  for (let i = 0; i < count; i++) {
    const a = (i * Math.PI * 2) / count,
      d = 12 + 44 * t;
    p.oval(
      ctx,
      x + Math.cos(a) * d,
      y + Math.sin(a) * d - 15 * t,
      2.5,
      2.5,
      i % 2 ? "#fff5cf" : "#f7d775",
    );
  }
  ctx.restore();
}
function movingItem(ctx, e) {
  const t = ease(e.progress),
    a = center(e.from),
    b = center(e.to);
  const arc = e.style === "collect" ? 65 : e.kind === "return" ? 22 : 18;
  const c = {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t) - Math.sin(Math.PI * e.progress) * arc,
  };
  const r = {
    x: c.x - lerp(e.from.w, e.to.w, t) / 2,
    y: c.y - lerp(e.from.h, e.to.h, t) / 2,
    w: lerp(e.from.w, e.to.w, t),
    h: lerp(e.from.h, e.to.h, t),
  };
  ctx.save();
  if(e.style==='story-food'){
    icon(ctx,e.sprite,c.x,c.y,lerp(70,48,t));ctx.restore();return;
  }
  if (e.style === "collect") {
    ctx.translate(c.x, c.y);
    ctx.rotate(Math.sin(e.progress * Math.PI) * 0.22);
    icon(ctx, e.sprite, 0, 0, lerp(e.spriteSize || 84, 30, t));
    ctx.restore();
    particles(ctx, c.x, c.y, e.progress, 5);
    return;
  }
  ctx.shadowColor = "#9da8c4";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 4;
  if (e.style === "pillow" || e.style === "blanket") p[e.style](ctx, r);
  else {
    p.round(ctx, r.x, r.y, r.w, r.h, Math.min(22, r.h / 4), "#fff0cc");
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    icon(ctx, e.sprite, c.x, c.y, Math.min(70, r.h * 0.66));
  }
  ctx.restore();
}
function drawOverlay(ctx, ui, scene) {
  for (const e of events(ui)) {
    if(e.kind==='puzzleMove'){
      const t=ease(e.progress),r={x:lerp(e.from.x,e.to.x,t),y:lerp(e.from.y,e.to.y,t)-Math.sin(Math.PI*t)*12,w:lerp(e.from.w,e.to.w,t),h:lerp(e.from.h,e.to.h,t)};
      tile(ctx,e,e.piece,r);
    }
    if (e.kind === "flight" || e.kind === "return") movingItem(ctx, e);
    if (e.kind === "pulse") {
      const c = center(e.rect);
      particles(ctx, c.x, c.y, e.progress);
    }
    if (e.kind === "match") {
      const [a, b] = e.rects.map(center);
      ctx.save();
      ctx.globalAlpha *= Math.sin(e.progress * Math.PI) * 0.7;
      ctx.strokeStyle = "#fff3b9";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 - 45, b.x, b.y);
      ctx.stroke();
      icon(
        ctx,
        "heart",
        (a.x + b.x) / 2,
        (a.y + b.y) / 2 - 25 - e.progress * 18,
        27,
      );
      ctx.restore();
      e.rects.forEach((r) => {
        const c = center(r);
        particles(ctx, c.x, c.y, e.progress, 5);
      });
    }
    if ((e.kind === "celebrate" && scene === "play") || (e.kind === 'greet' && ['home','play'].includes(scene))) {
      const alpha = Math.min(1, e.progress * 6, (1 - e.progress) * 5);
      const top=scene==='home'?175:205;
      ctx.save();
      ctx.globalAlpha *= alpha;
      p.round(
        ctx,
        35,
        top - Math.sin(e.progress * Math.PI) * 7,
        280,
        50,
        21,
        "#fff6de",
      );
      p.text(ctx, e.text, 175, top+25 - Math.sin(e.progress * Math.PI) * 7, 23);
      ctx.restore();
      particles(ctx, 175, 310, e.progress, 7);
    }
    if (e.kind === "stamp") {
      const x = scene === "goodnight" ? 1090 : 1000,
        y = scene === "goodnight" ? 338 : 205;
      const t = Math.min(1, e.progress / 0.45),
        scale = 1.3 - 0.3 * ease(t) + Math.sin(t * Math.PI) * 0.04;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      ctx.rotate(-0.06 * (1 - t));
      ctx.globalAlpha *= Math.min(1, e.progress * 5);
      ctx.lineWidth = 3;
      p.round(ctx, -85, -34, 170, 68, 20, "#e8f2dc", "#83b498");
      p.text(ctx, "✓ 已打卡", 0, 0, 29, "#558568");
      ctx.restore();
    }
  }
}
module.exports = {
  events,
  latest,
  moving,
  withItem,
  withTarget,
  drawDuo,
  drawOverlay,
  tint,
  ease,
};

},
"src/icons.js":function(require,module,exports){
const p = require("./paint");
const {drawArtwork}=require('./artwork');
const COLORS = {
  blue: "#6aaaf3",
  coral: "#f7a38e",
  yellow: "#f4ce58",
  green: "#89c99e",
};
function icon(ctx, kind, x, y, size) {
  if(drawArtwork(ctx,kind,x,y,size))return;
  const r = size / 2;
  ctx.save();
  ctx.translate(x, y);
  if (kind === "star") p.star(ctx, 0, 0, r, "#ffd560");
  else if (["circle", "triangle", "square"].includes(kind))
    p.shape(ctx, kind, 0, 0, size);
  else if (kind === 'springdrop') {
    ctx.fillStyle = '#77b9cc';
    ctx.strokeStyle = '#548d9f';
    ctx.lineWidth = Math.max(1, r * .065);
    ctx.beginPath();
    ctx.moveTo(0, -r * .94);
    ctx.bezierCurveTo(-r * .18, -r * .55, -r * .7, -r * .12, -r * .7, r * .23);
    ctx.bezierCurveTo(-r * .7, r * 1.05, r * .7, r * 1.05, r * .7, r * .23);
    ctx.bezierCurveTo(r * .7, -r * .12, r * .2, -r * .54, 0, -r * .94);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    p.oval(ctx, -r * .3, r * .1, r * .11, r * .22, '#d9f1ee');
  } else if (kind === 'postbox') {
    p.round(ctx,-r*.13,r*.48,r*.26,r*.46,r*.07,'#a58d7b');
    p.round(ctx,-r*.65,-r*.9,r*1.3,r*1.51,r*.33,'#71a799');
    p.round(ctx,-r*.45,-r*.59,r*.90,r*.13,r*.06,'#405e61');
    p.round(ctx,-r*.38,-r*.21,r*.76,r*.48,r*.06,'#fff0ce');
    ctx.strokeStyle='#af8f72';ctx.lineWidth=Math.max(1,r*.045);ctx.beginPath();
    ctx.moveTo(-r*.36,-r*.17);ctx.lineTo(0,r*.07);ctx.lineTo(r*.36,-r*.17);ctx.stroke();
  } else if (kind === "moon") {
    ctx.fillStyle = "#8d99df";
    ctx.beginPath();
    ctx.moveTo(r * 0.6, -r * 0.85);
    ctx.bezierCurveTo(-r * 1.4, -r, -r * 1.4, r, r * 0.65, r * 0.8);
    ctx.bezierCurveTo(
      -r * 0.3,
      r * 0.45,
      -r * 0.3,
      -r * 0.5,
      r * 0.6,
      -r * 0.85,
    );
    ctx.fill();
  } else if (kind === "heart") {
    ctx.fillStyle = "#f5a4bd";
    ctx.beginPath();
    ctx.moveTo(0, r * 0.85);
    ctx.bezierCurveTo(-r * 1.6, -r * 0.2, -r * 0.7, -r * 1.5, 0, -r * 0.45);
    ctx.bezierCurveTo(r * 0.7, -r * 1.5, r * 1.6, -r * 0.2, 0, r * 0.85);
    ctx.fill();
  } else if (['rabbit','bear','dino','turtle','penguin','cat','dog','duck'].includes(kind)) {
    animal(ctx,kind,0,0,size/120);
  } else if (kind==='pillow') {
    p.pillow(ctx,{x:-r,y:-r*.65,w:size,h:size*.65});
  } else if (kind==='tree') {
    p.round(ctx,-r*.12,-r*.1,r*.24,r*.95,5,'#b28c67');p.oval(ctx,0,-r*.35,r*.75,r*.67,'#8fbb8b');p.oval(ctx,-r*.32,-r*.08,r*.52,r*.4,'#a7ce98');
  } else if(kind==='flower') {
    p.round(ctx,-3,0,6,r*.9,3,'#81b48d');
    for(let i=0;i<5;i++){const a=i*Math.PI*2/5;p.oval(ctx,Math.cos(a)*r*.42,Math.sin(a)*r*.42-r*.2,r*.34,r*.34,'#f0a9bf');}
    p.oval(ctx,0,-r*.2,r*.26,r*.26,'#f5d37a');
  } else if(kind==='leaf') {
    ctx.fillStyle='#8cbe93';ctx.beginPath();ctx.moveTo(-r*.75,r*.65);ctx.quadraticCurveTo(-r*.9,-r*.8,r*.85,-r*.7);ctx.quadraticCurveTo(r*.7,r*.8,-r*.75,r*.65);ctx.fill();
    ctx.strokeStyle='#548e77';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(-r*.6,r*.5);ctx.lineTo(r*.55,-r*.4);ctx.stroke();
  } else if(kind==='mushroom') {
    p.round(ctx,-r*.22,-r*.1,r*.44,r*.95,9,'#f3ddbc');ctx.fillStyle='#e8a3a7';ctx.beginPath();ctx.arc(0,0,r*.85,Math.PI,0);ctx.closePath();ctx.fill();p.oval(ctx,-r*.3,-r*.35,r*.13,r*.1,'#fff4dd');p.oval(ctx,r*.28,-r*.45,r*.12,r*.1,'#fff4dd');
  } else if(kind==='shell') {
    ctx.fillStyle='#eeb9c8';ctx.beginPath();ctx.moveTo(0,r*.7);ctx.bezierCurveTo(-r*1.25,r*.1,-r*.9,-r*.9,0,-r*.8);ctx.bezierCurveTo(r*.9,-r*.9,r*1.25,r*.1,0,r*.7);ctx.fill();
    ctx.strokeStyle='#d18fa9';ctx.lineWidth=2;for(let i=-2;i<=2;i++){ctx.beginPath();ctx.moveTo(0,r*.6);ctx.lineTo(i*r*.27,-r*.5);ctx.stroke();}
  } else if(kind==='fish') {
    ctx.fillStyle='#edb37e';ctx.beginPath();ctx.moveTo(-r*.45,0);ctx.lineTo(-r*.95,-r*.55);ctx.lineTo(-r*.95,r*.55);ctx.closePath();ctx.fill();p.oval(ctx,0,0,r*.7,r*.48,'#f2be87');p.oval(ctx,r*.36,-r*.1,r*.06,r*.07,'#55708d');
  } else if(kind==='starfish') {
    p.star(ctx,0,0,r*.9,'#f0b0a1');p.oval(ctx,-r*.18,-r*.05,3,4,'#856b77');p.oval(ctx,r*.18,-r*.05,3,4,'#856b77');
  } else if(kind==='boat') {
    ctx.fillStyle='#e6a2a4';ctx.beginPath();ctx.moveTo(-r,-r*.05);ctx.lineTo(r,-r*.05);ctx.lineTo(r*.6,r*.55);ctx.lineTo(-r*.55,r*.55);ctx.closePath();ctx.fill();p.round(ctx,-3,-r*.95,6,r*.9,2,'#af977e');ctx.fillStyle='#fff4d4';ctx.beginPath();ctx.moveTo(r*.08,-r*.9);ctx.lineTo(r*.8,-r*.18);ctx.lineTo(r*.08,-r*.18);ctx.fill();
  } else if(kind==='lighthouse') {
    ctx.fillStyle='#faf1dc';ctx.beginPath();ctx.moveTo(-r*.3,-r*.6);ctx.lineTo(r*.3,-r*.6);ctx.lineTo(r*.48,r*.8);ctx.lineTo(-r*.48,r*.8);ctx.closePath();ctx.fill();p.round(ctx,-r*.34,-r*.1,r*.68,r*.23,2,'#92b5d9');p.round(ctx,-r*.4,r*.42,r*.8,r*.2,2,'#92b5d9');p.round(ctx,-r*.3,-r*.7,r*.6,r*.35,3,'#f7d67f');ctx.fillStyle='#db929d';ctx.beginPath();ctx.moveTo(-r*.45,-r*.7);ctx.lineTo(0,-r);ctx.lineTo(r*.45,-r*.7);ctx.fill();
  } else if(kind==='planet') {
    p.oval(ctx,0,0,r*.66,r*.66,'#ad9cda');ctx.save();ctx.rotate(-.35);ctx.strokeStyle='#edce83';ctx.lineWidth=r*.16;ctx.scale(1,.27);ctx.beginPath();ctx.arc(0,0,r*.98,0,Math.PI*2);ctx.stroke();ctx.restore();p.oval(ctx,-r*.2,-r*.25,r*.13,r*.1,'#c4b6ea');
  } else if(kind==='rocket') {
    ctx.fillStyle='#f0a1a3';ctx.beginPath();ctx.moveTo(-r*.25,r*.1);ctx.lineTo(-r*.7,r*.75);ctx.lineTo(-r*.3,r*.6);ctx.moveTo(r*.25,r*.1);ctx.lineTo(r*.7,r*.75);ctx.lineTo(r*.3,r*.6);ctx.fill();p.oval(ctx,0,-r*.05,r*.36,r*.86,'#dce9f2');ctx.fillStyle='#eea6a6';ctx.beginPath();ctx.moveTo(-r*.27,-r*.6);ctx.lineTo(0,-r);ctx.lineTo(r*.27,-r*.6);ctx.fill();p.oval(ctx,0,-r*.16,r*.2,r*.2,'#8cbbe7');p.oval(ctx,0,r*.82,r*.17,r*.2,'#f4d27a');
  } else if(kind==='satellite') {
    p.round(ctx,-r*.3,-r*.36,r*.6,r*.72,7,'#f0d07a');p.round(ctx,-r,-r*.5,r*.55,r,4,'#8fb5da');p.round(ctx,r*.45,-r*.5,r*.55,r,4,'#8fb5da');ctx.strokeStyle='#fff3d3';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-r,-r*.05);ctx.lineTo(r,-r*.05);ctx.stroke();
  } else if (kind==='strawberry') {
    ctx.fillStyle='#e9868b';ctx.beginPath();ctx.moveTo(0,r*.86);ctx.bezierCurveTo(-r*1.3,-r*.04,-r*.84,-r*.8,0,-r*.58);ctx.bezierCurveTo(r*.84,-r*.8,r*1.3,-r*.04,0,r*.86);ctx.fill();
    ctx.fillStyle='#83b88b';ctx.beginPath();ctx.moveTo(-r*.65,-r*.58);ctx.lineTo(-r*.16,-r*.47);ctx.lineTo(0,-r*.9);ctx.lineTo(r*.2,-r*.45);ctx.lineTo(r*.65,-r*.57);ctx.lineTo(0,-r*.3);ctx.closePath();ctx.fill();
    for(const [a,b] of [[-.3,-.1],[.3,-.1],[0,.2],[-.2,.4],[.2,.4]])p.oval(ctx,r*a,r*b,r*.045,r*.07,'#ffe6a5');
  } else if(kind==='orange') {
    p.oval(ctx,0,r*.08,r*.78,r*.77,'#efba6a');p.oval(ctx,-r*.27,-r*.2,r*.2,r*.29,'#f6ce8b');
    p.round(ctx,-2,-r*.82,5,r*.25,2,'#9e825d');ctx.save();ctx.rotate(-.25);p.oval(ctx,r*.3,-r*.65,r*.35,r*.14,'#83b58a');ctx.restore();
  } else if(kind==='carrot') {
    ctx.fillStyle='#efad70';ctx.beginPath();ctx.moveTo(-r*.4,-r*.46);ctx.quadraticCurveTo(r*.45,-r*.65,r*.5,-r*.15);ctx.lineTo(-r*.35,r*.93);ctx.quadraticCurveTo(-r*.65,r*.1,-r*.4,-r*.46);ctx.fill();
    ctx.strokeStyle='#7fb18b';ctx.lineWidth=r*.14;ctx.lineCap='round';for(const end of [[-.2,-.94],[.2,-1],[.59,-.78]]){ctx.beginPath();ctx.moveTo(r*.08,-r*.37);ctx.lineTo(r*end[0],r*end[1]);ctx.stroke();}
    ctx.strokeStyle='#ce8b5b';ctx.lineWidth=2;for(let i=0;i<3;i++){ctx.beginPath();ctx.moveTo(-r*.3,r*(-.12+i*.24));ctx.lineTo(r*(.1-i*.07),r*(-.05+i*.24));ctx.stroke();}
  } else if(kind==='sandwich') {
    ctx.fillStyle='#d1aa7f';ctx.beginPath();ctx.moveTo(-r*.92,r*.7);ctx.lineTo(r*.9,r*.7);ctx.lineTo(-r*.76,-r*.8);ctx.closePath();ctx.fill();
    ctx.fillStyle='#fff0d3';ctx.beginPath();ctx.moveTo(-r*.7,r*.5);ctx.lineTo(r*.55,r*.5);ctx.lineTo(-r*.62,-r*.48);ctx.closePath();ctx.fill();
    ctx.strokeStyle='#8ebc82';ctx.lineWidth=r*.12;ctx.beginPath();ctx.moveTo(-r*.8,r*.62);ctx.lineTo(r*.72,r*.62);ctx.stroke();
    ctx.strokeStyle='#e6a09a';ctx.lineWidth=r*.1;ctx.beginPath();ctx.moveTo(-r*.77,r*.78);ctx.lineTo(r*.73,r*.78);ctx.stroke();
  } else if(kind==='cupcake') {
    ctx.fillStyle='#d5b0d9';ctx.beginPath();ctx.moveTo(-r*.65,-r*.02);ctx.lineTo(r*.65,-r*.02);ctx.lineTo(r*.47,r*.84);ctx.lineTo(-r*.47,r*.84);ctx.closePath();ctx.fill();
    ctx.strokeStyle='#b792bd';ctx.lineWidth=2;for(let i=-1;i<=1;i++){ctx.beginPath();ctx.moveTo(i*r*.3,r*.1);ctx.lineTo(i*r*.24,r*.72);ctx.stroke();}
    p.oval(ctx,0,-r*.12,r*.76,r*.3,'#f3bdd0');p.oval(ctx,0,-r*.38,r*.53,r*.3,'#f8cbd9');p.oval(ctx,0,-r*.65,r*.3,r*.2,'#f8d9e2');p.oval(ctx,r*.06,-r*.86,r*.15,r*.15,'#df939b');
  } else if(kind==='train') {
    p.round(ctx,-r*.9,-r*.08,r*1.8,r*.65,8,'#8db6dd');p.round(ctx,r*.12,-r*.73,r*.62,r*.8,8,'#8db6dd');p.round(ctx,r*.24,-r*.58,r*.36,r*.3,4,'#e4f1f6');
    p.round(ctx,-r*.79,-r*.37,r*.66,r*.34,7,'#e8b175');p.round(ctx,-r*.59,-r*.72,r*.17,r*.38,3,'#a4b6ca');p.round(ctx,-r*.66,-r*.8,r*.31,r*.12,3,'#8ea3bd');
    for(const a of [-.6,0,.6]){p.oval(ctx,r*a,r*.65,r*.23,r*.23,'#71849e');p.oval(ctx,r*a,r*.65,r*.1,r*.1,'#e2e4e5');}
  } else if(kind==='kite') {
    ctx.fillStyle='#e8abbd';ctx.beginPath();ctx.moveTo(0,-r*.95);ctx.lineTo(r*.62,-r*.22);ctx.lineTo(0,r*.43);ctx.lineTo(-r*.62,-r*.22);ctx.closePath();ctx.fill();
    ctx.fillStyle='#f1d07f';ctx.beginPath();ctx.moveTo(0,-r*.95);ctx.lineTo(r*.62,-r*.22);ctx.lineTo(0,-r*.22);ctx.closePath();ctx.fill();
    ctx.fillStyle='#91b7da';ctx.beginPath();ctx.moveTo(-r*.62,-r*.22);ctx.lineTo(0,-r*.22);ctx.lineTo(0,r*.43);ctx.closePath();ctx.fill();
    ctx.strokeStyle='#9c8ca9';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(0,r*.43);ctx.bezierCurveTo(r*.4,r*.58,-r*.3,r*.8,r*.12,r*.98);ctx.stroke();
    for(const [a,b] of [[.08,.6],[-.02,.82]]){ctx.fillStyle='#a7c99d';ctx.beginPath();ctx.moveTo(r*a,r*b);ctx.lineTo(r*(a-.15),r*(b-.08));ctx.lineTo(r*(a-.15),r*(b+.08));ctx.moveTo(r*a,r*b);ctx.lineTo(r*(a+.15),r*(b-.08));ctx.lineTo(r*(a+.15),r*(b+.08));ctx.fill();}
  } else if(kind==='octopus') {
    for(let i=0;i<5;i++)p.oval(ctx,r*(-.66+i*.33),r*.55,r*.19,r*.35,'#baa4d6');p.oval(ctx,0,-r*.1,r*.75,r*.68,'#baa4d6');
    p.oval(ctx,-r*.23,-r*.04,r*.055,r*.075,'#65718e');p.oval(ctx,r*.23,-r*.04,r*.055,r*.075,'#65718e');ctx.strokeStyle='#806d99';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,r*.17,r*.13,0,Math.PI);ctx.stroke();
  } else if (kind === "apple" || kind === "pear") {
    p.oval(
      ctx,
      0,
      r * 0.15,
      r * 0.75,
      r * (kind === "pear" ? 0.85 : 0.7),
      kind === "apple" ? "#f29b91" : "#b7cc79",
    );
    if (kind === "pear")
      p.oval(ctx, 0, -r * 0.35, r * 0.4, r * 0.55, "#b7cc79");
    p.round(ctx, -2, -r * 0.8, 5, r * 0.35, 2, "#967957");
    p.oval(ctx, r * 0.25, -r * 0.7, r * 0.3, r * 0.13, "#8ab788");
  } else if (kind === "banana") {
    ctx.strokeStyle = "#f5d369";
    ctx.lineWidth = r * 0.43;
    ctx.beginPath();
    ctx.moveTo(-r * 0.7, -r * 0.6);
    ctx.quadraticCurveTo(-r * 0.4, r * 1.1, r * 0.8, r * 0.3);
    ctx.stroke();
  } else if (kind === "ball") {
    p.oval(ctx, 0, 0, r * 0.8, r * 0.8, "#91b9f0");
    ctx.strokeStyle = "#fff5dd";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-r * 0.7, -r * 0.3);
    ctx.quadraticCurveTo(0, r * 0.1, r * 0.6, r * 0.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.75);
    ctx.quadraticCurveTo(-r * 0.3, 0, r * 0.2, r * 0.75);
    ctx.stroke();
  } else if (kind === "block") {
    p.round(ctx, -r * 0.75, -r * 0.75, r * 1.5, r * 1.5, 10, "#f2c96b");
    p.shape(ctx, "triangle", 0, 0, r);
  } else if (kind === "car") {
    p.round(ctx, -r * 0.9, -r * 0.2, r * 1.8, r * 0.75, 8, "#eda38c");
    p.round(ctx, -r * 0.5, -r * 0.65, r, r * 0.7, 10, "#eda38c");
    p.round(ctx, -r * 0.35, -r * 0.5, r * 0.7, r * 0.4, 3, "#d4edfa");
    [-0.55, 0.55].forEach((a) =>
      p.oval(ctx, r * a, r * 0.6, r * 0.21, r * 0.21, "#7186a9"),
    );
  } else if (kind === "shirt") {
    ctx.fillStyle = "#a7baf1";
    ctx.beginPath();
    ctx.moveTo(-r * 0.35, -r * 0.7);
    ctx.lineTo(-r * 0.9, -r * 0.35);
    ctx.lineTo(-r * 0.55, r * 0.05);
    ctx.lineTo(-r * 0.42, -r * 0.05);
    ctx.lineTo(-r * 0.42, r * 0.8);
    ctx.lineTo(r * 0.42, r * 0.8);
    ctx.lineTo(r * 0.42, -r * 0.05);
    ctx.lineTo(r * 0.55, r * 0.05);
    ctx.lineTo(r * 0.9, -r * 0.35);
    ctx.lineTo(r * 0.35, -r * 0.7);
    ctx.quadraticCurveTo(0, -r * 0.3, -r * 0.35, -r * 0.7);
    ctx.fill();
  } else if (kind === "sock") {
    p.round(ctx, -r * 0.2, -r * 0.8, r * 0.55, r * 1.4, 8, "#e9adc7");
    p.round(ctx, -r * 0.65, r * 0.2, r * 0.95, r * 0.55, 10, "#e9adc7");
  } else if (kind === "hat") {
    p.oval(ctx, 0, r * 0.4, r * 0.9, r * 0.2, "#a8cba9");
    p.round(ctx, -r * 0.55, -r * 0.65, r * 1.1, r * 1.1, 20, "#a8cba9");
  }
  ctx.restore();
}
function animal(ctx, kind, x, y, scale = 1, sleeping = false) {
  if(['turtle','penguin','cat','dog','duck'].includes(kind)){
    ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
    if(kind==='turtle'){
      for(const a of [-32,32])p.oval(ctx,a,62,15,10,'#9bc4a1');
      p.oval(ctx,0,40,42,36,'#7da48b');p.oval(ctx,0,35,33,27,'#aec891');
      ctx.strokeStyle='#7b9f7e';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(-17,24);ctx.lineTo(0,13);ctx.lineTo(18,24);ctx.lineTo(18,44);ctx.lineTo(0,55);ctx.lineTo(-17,44);ctx.closePath();ctx.stroke();
      p.oval(ctx,0,-3,30,28,'#abd2a8');smallEyes(ctx,sleeping,-7,11);
      ctx.strokeStyle='#779f83';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,6,7,.1,Math.PI-.1);ctx.stroke();
    }else if(kind==='penguin'){
      for(const a of [-21,21])p.oval(ctx,a,80,19,9,'#e6b16d');
      p.oval(ctx,0,29,40,56,'#7a879e');p.oval(ctx,0,42,28,36,'#fff4e2');
      for(const side of [-1,1]){ctx.save();ctx.translate(side*37,28);ctx.rotate(-side*.3);p.oval(ctx,0,0,10,32,'#7a879e');ctx.restore();}
      p.oval(ctx,0,-20,35,35,'#7a879e');p.oval(ctx,0,-13,27,25,'#fff4e2');smallEyes(ctx,sleeping,-19,12);
      ctx.fillStyle='#e7b271';ctx.beginPath();ctx.moveTo(-9,-8);ctx.lineTo(9,-8);ctx.lineTo(0,1);ctx.closePath();ctx.fill();
    }else{
      const color=kind==='cat'?'#e5b48d':kind==='dog'?'#d5b28f':'#eed27f';
      p.oval(ctx,0,44,33,38,color);
      for(const side of [-1,1])p.oval(ctx,side*23,76,18,9,kind==='duck'?'#e9ac6c':color);
      if(kind==='cat'){
        ctx.fillStyle=color;for(const side of [-1,1]){ctx.beginPath();ctx.moveTo(side*30,-12);ctx.lineTo(side*28,-47);ctx.lineTo(side*5,-25);ctx.fill();}
        ctx.strokeStyle='#c99677';ctx.lineWidth=12;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(24,59);ctx.quadraticCurveTo(56,53,42,23);ctx.stroke();
      }else if(kind==='dog')for(const side of [-1,1])p.oval(ctx,side*29,-2,14,29,'#b88e70');
      p.oval(ctx,0,-1,35,30,color);smallEyes(ctx,sleeping,-7,12);
      if(kind==='duck'){p.oval(ctx,0,12,21,10,'#e6a96a');p.oval(ctx,17,36,22,15,'#e2c36c');}
      else{
        p.oval(ctx,0,12,19,14,'#fff0d6');p.oval(ctx,0,5,5,4,'#96797c');
        ctx.strokeStyle='#ad8882';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,13,5,.1,Math.PI-.1);ctx.stroke();
        if(kind==='cat')for(const side of [-1,1])for(const dy of [0,7]){ctx.beginPath();ctx.moveTo(side*21,8);ctx.lineTo(side*40,dy);ctx.stroke();}
      }
    }
    ctx.restore();return;
  }
  if (kind === "rabbit") {
    p.rabbit(ctx, x, y, scale, sleeping);
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  const color = kind === "bear" ? "#d5b18d" : "#a5cbb1";
  p.oval(ctx, 0, 40, 36, 44, "#9dc4ef");
  if (kind === "bear") {
    p.oval(ctx, -28, -28, 17, 17, color);
    p.oval(ctx, 28, -28, 17, 17, color);
  } else {
    ctx.fillStyle = "#92b59a";
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(-25 + i * 20, -24);
      ctx.lineTo(-17 + i * 20, -53);
      ctx.lineTo(-4 + i * 20, -24);
      ctx.fill();
    }
  }
  p.oval(ctx, 0, 0, 43, 37, color);
  p.oval(ctx, 0, 14, 23, 16, "#fff3dc");
  if (sleeping) {
    ctx.strokeStyle = "#756568";
    ctx.lineWidth = 3;
    [-16, 16].forEach((a) => {
      ctx.beginPath();
      ctx.moveTo(a - 6, -3);
      ctx.quadraticCurveTo(a, 3, a + 6, -3);
      ctx.stroke();
    });
  } else {
    p.oval(ctx, -16, -3, 3.5, 5, "#756568");
    p.oval(ctx, 16, -3, 3.5, 5, "#756568");
  }
  p.oval(ctx, 0, 8, 4, 3, "#a97e78");
  ctx.restore();
}
function smallEyes(ctx,sleeping,y,gap){
 if(sleeping){ctx.strokeStyle='#626d80';ctx.lineWidth=3;for(const x of [-gap,gap]){ctx.beginPath();ctx.moveTo(x-5,y-1);ctx.quadraticCurveTo(x,y+4,x+5,y-1);ctx.stroke();}}
 else{p.oval(ctx,-gap,y,3,4.5,'#626d80');p.oval(ctx,gap,y,3,4.5,'#626d80');}
}
function dots(ctx, count, x, y, size = 12) {
  for (let i = 0; i < count; i++) {
    const cols = Math.min(3, count),
      row = Math.floor(i / 3),
      col = i % 3;
    p.oval(
      ctx,
      x + (col - (cols - 1) / 2) * size * 2.7,
      y + (row - (count > 3 ? 0.5 : 0)) * size * 2.7,
      size,
      size,
      "#4777b0",
    );
  }
}
module.exports = { icon, animal, dots, COLORS };

},
"src/artwork.js":function(require,module,exports){
const {ART_FRAMES}=require('./art-manifest');
const artworkByContext=new WeakMap();
function setArtwork(ctx,images){
 if(images&&typeof images==='object')artworkByContext.set(ctx,images);
 else artworkByContext.delete(ctx);
}
function drawArtwork(ctx,kind,x,y,size){
 const frame=ART_FRAMES[kind],images=artworkByContext.get(ctx),image=frame&&images&&images[frame.atlas];
 if(!image||!Number.isFinite(image.width)||!Number.isFinite(image.height)||image.width<=0||image.height<=0||!Number.isFinite(size)||size<=0)return false;
 const r=frame.rect;
 if(!Array.isArray(r)||r.length!==4||!r.every(Number.isFinite)||r[0]<0||r[1]<0||r[2]<=0||r[3]<=0||r[0]+r[2]>1.000001||r[1]+r[3]>1.000001)return false;
 const sx=r[0]*image.width,sy=r[1]*image.height,sw=r[2]*image.width,sh=r[3]*image.height;
 const scale=Math.min(size/sw,size/sh),w=sw*scale,h=sh*scale;
 ctx.drawImage(image,sx,sy,sw,sh,x-w/2,y-h/2,w,h);
 return true;
}
module.exports={setArtwork,drawArtwork};

},
"src/art-manifest.js":function(require,module,exports){
const ART_FILES=["art-food", "art-animals", "art-toys", "art-sea-space"];
const ART_FRAMES={
  "apple": {
    "atlas": "art-food",
    "rect": [
      0.033203125,
      0.033203125,
      0.1962890625,
      0.43359375
    ]
  },
  "pear": {
    "atlas": "art-food",
    "rect": [
      0.291015625,
      0.021484375,
      0.1669921875,
      0.455078125
    ]
  },
  "banana": {
    "atlas": "art-food",
    "rect": [
      0.5078125,
      0.033203125,
      0.23046875,
      0.43359375
    ]
  },
  "strawberry": {
    "atlas": "art-food",
    "rect": [
      0.7880859375,
      0.029296875,
      0.177734375,
      0.44921875
    ]
  },
  "orange": {
    "atlas": "art-food",
    "rect": [
      0.0302734375,
      0.54296875,
      0.1953125,
      0.4296875
    ]
  },
  "carrot": {
    "atlas": "art-food",
    "rect": [
      0.2939453125,
      0.517578125,
      0.171875,
      0.4609375
    ]
  },
  "sandwich": {
    "atlas": "art-food",
    "rect": [
      0.5068359375,
      0.564453125,
      0.23046875,
      0.3828125
    ]
  },
  "cupcake": {
    "atlas": "art-food",
    "rect": [
      0.7900390625,
      0.515625,
      0.171875,
      0.4609375
    ]
  },
  "rabbit": {
    "atlas": "art-animals",
    "rect": [
      0.046875,
      0.0078125,
      0.1650390625,
      0.486328125
    ]
  },
  "bear": {
    "atlas": "art-animals",
    "rect": [
      0.2841796875,
      0.01953125,
      0.1904296875,
      0.46875
    ]
  },
  "dino": {
    "atlas": "art-animals",
    "rect": [
      0.5224609375,
      0.013671875,
      0.2109375,
      0.4765625
    ]
  },
  "cat": {
    "atlas": "art-animals",
    "rect": [
      0.775390625,
      0.005859375,
      0.1904296875,
      0.482421875
    ]
  },
  "dog": {
    "atlas": "art-animals",
    "rect": [
      0.029296875,
      0.521484375,
      0.2099609375,
      0.462890625
    ]
  },
  "duck": {
    "atlas": "art-animals",
    "rect": [
      0.2880859375,
      0.505859375,
      0.171875,
      0.48046875
    ]
  },
  "turtle": {
    "atlas": "art-animals",
    "rect": [
      0.505859375,
      0.56640625,
      0.2333984375,
      0.376953125
    ]
  },
  "penguin": {
    "atlas": "art-animals",
    "rect": [
      0.783203125,
      0.515625,
      0.1884765625,
      0.46484375
    ]
  },
  "ball": {
    "atlas": "art-toys",
    "rect": [
      0.0234375,
      0.05078125,
      0.2021484375,
      0.40625
    ]
  },
  "car": {
    "atlas": "art-toys",
    "rect": [
      0.2587890625,
      0.083984375,
      0.232421875,
      0.359375
    ]
  },
  "train": {
    "atlas": "art-toys",
    "rect": [
      0.5107421875,
      0.05859375,
      0.22265625,
      0.390625
    ]
  },
  "block": {
    "atlas": "art-toys",
    "rect": [
      0.765625,
      0.052734375,
      0.216796875,
      0.41015625
    ]
  },
  "kite": {
    "atlas": "art-toys",
    "rect": [
      0.0380859375,
      0.509765625,
      0.169921875,
      0.462890625
    ]
  },
  "tree": {
    "atlas": "art-toys",
    "rect": [
      0.2685546875,
      0.51953125,
      0.2119140625,
      0.44140625
    ]
  },
  "mushroom": {
    "atlas": "art-toys",
    "rect": [
      0.51953125,
      0.533203125,
      0.20703125,
      0.42578125
    ]
  },
  "boat": {
    "atlas": "art-toys",
    "rect": [
      0.767578125,
      0.52734375,
      0.2109375,
      0.43359375
    ]
  },
  "fish": {
    "atlas": "art-sea-space",
    "rect": [
      0.01953125,
      0.05859375,
      0.220703125,
      0.373046875
    ]
  },
  "shell": {
    "atlas": "art-sea-space",
    "rect": [
      0.267578125,
      0.0546875,
      0.212890625,
      0.388671875
    ]
  },
  "starfish": {
    "atlas": "art-sea-space",
    "rect": [
      0.513671875,
      0.03125,
      0.216796875,
      0.412109375
    ]
  },
  "octopus": {
    "atlas": "art-sea-space",
    "rect": [
      0.7666015625,
      0.05078125,
      0.21875,
      0.400390625
    ]
  },
  "rocket": {
    "atlas": "art-sea-space",
    "rect": [
      0.0341796875,
      0.515625,
      0.1689453125,
      0.447265625
    ]
  },
  "planet": {
    "atlas": "art-sea-space",
    "rect": [
      0.255859375,
      0.572265625,
      0.23828125,
      0.333984375
    ]
  },
  "satellite": {
    "atlas": "art-sea-space",
    "rect": [
      0.5048828125,
      0.546875,
      0.232421875,
      0.35546875
    ]
  },
  "lighthouse": {
    "atlas": "art-sea-space",
    "rect": [
      0.8017578125,
      0.513671875,
      0.1455078125,
      0.455078125
    ]
  }
};
module.exports={ART_FILES,ART_FRAMES};

},
"src/character-motion.js":function(require,module,exports){
const highFive=require('./high-five');
// 坐标来自已确认的两张透明角色图；只在绘制时移动前臂，不修改原图片。
const RIGS={
 adventure:{width:1201,height:1309,bones:[
  {name:'zeroArm',pivot:[874,393],radius:26,points:[[850,357],[919,308],[1048,293],[1070,323],[1065,435],[955,454],[873,439],[839,420]]},
  {name:'childArm',pivot:[943,753],radius:30,points:[[984,540],[1160,540],[1160,745],[1030,802],[944,806],[920,768],[936,721],[968,676],[984,642]]}
 ]},
 bedtime:{width:1312,height:1199,bones:[]}
};
// 新伙伴保留同一套小铭构图，按各自原图比例使用相同的前臂区域。
RIGS['adventure-tiga'] = {...RIGS.adventure};
RIGS['adventure-trigger'] = {...RIGS.adventure};
RIGS['bedtime-tiga'] = {...RIGS.bedtime};
RIGS['bedtime-trigger'] = {...RIGS.bedtime};

function poseAt({elapsed=0,action=null,progress=0,still=false}={}){
 if(still)return {zeroArm:0,childArm:0,jump:0,lean:0,breathe:0};
 const cycle=((elapsed%6500)+6500)%6500;
 const waving=action==='wave'||(!action&&cycle<2200);
 const t=action==='wave'?progress:cycle/2200;
 const envelope=waving?Math.sin(Math.PI*Math.max(0,Math.min(1,t))):0;
 const wave=waving?Math.sin(t*Math.PI*4)*envelope:0;
 const cheer=action==='cheer'?Math.sin(Math.PI*progress):0;
 const reach=action==='highfive'?highFive.reach(progress):0;
 return {
  zeroArm:wave*0.38-cheer*0.30-reach*.22,
  childArm:-Math.abs(wave)*0.60-cheer*0.45-reach*.32,
  jump:action==='cheer'?-Math.abs(Math.sin(progress*Math.PI*2))*25:0,
  lean:wave*0.012,
  breathe:Math.sin(elapsed/1200)*2,
  ...(action==='highfive'?{highFive:reach,contact:progress}:{}),
 };
}
function characterRect(scene){
 if(scene==='home')return {x:35,y:230,w:325,h:380};
 if(scene==='goodnight'||scene==='ended')return {x:390,y:210,w:500,h:365};
 return {x:16,y:260,w:310,h:335};
}
function area(points){return points.reduce((sum,a,i)=>{const b=points[(i+1)%points.length];return sum+a[0]*b[1]-b[0]*a[1];},0);}
function trace(ctx,points,hole=false){
 const list=hole&&area(points)>0?points.slice().reverse():points;
 ctx.moveTo(list[0][0],list[0][1]);for(let i=1;i<list.length;i++)ctx.lineTo(list[i][0],list[i][1]);ctx.closePath();
}
function drawCharacter(ctx,image,rect,pose,variant='adventure'){
 if(!image||!image.width||!image.height)return;
 const rig=RIGS[variant]||RIGS.adventure;
 const scale=Math.min(rect.w/rig.width,rect.h/rig.height);
 const x=rect.x+(rect.w-rig.width*scale)/2,y=rect.y+rect.h-rig.height*scale+pose.jump+pose.breathe;
 ctx.save();ctx.translate(x+rig.width*scale/2,y+rig.height*scale);ctx.rotate(pose.lean);ctx.translate(-rig.width*scale/2,-rig.height*scale);ctx.scale(scale,scale);
 const active=rig.bones.filter(b=>Math.abs(pose[b.name])>0.001);
 if(!active.length){ctx.drawImage(image,0,0,rig.width,rig.height);ctx.restore();return;}
 ctx.save();ctx.beginPath();ctx.rect(0,0,rig.width,rig.height);active.forEach(b=>trace(ctx,b.points,true));ctx.clip();ctx.drawImage(image,0,0,rig.width,rig.height);ctx.restore();
 for(const bone of active){
  const [px,py]=bone.pivot;
  // 固定的小关节覆盖接缝，使用同一原图纹理。
  ctx.save();ctx.beginPath();ctx.arc(px,py,bone.radius,0,Math.PI*2);ctx.clip();ctx.drawImage(image,0,0,rig.width,rig.height);ctx.restore();
  ctx.save();ctx.translate(px,py);ctx.rotate(pose[bone.name]);ctx.translate(-px,-py);ctx.save();ctx.beginPath();trace(ctx,bone.points);ctx.clip();
  if(pose.highFive&&bone.name==='zeroArm'){ctx.beginPath();ctx.rect(0,0,rig.width,rig.height);trace(ctx,[[978,275],[1110,275],[1110,457],[978,457]],true);ctx.clip();}
  ctx.drawImage(image,0,0,rig.width,rig.height);ctx.restore();
  if(pose.highFive&&bone.name==='zeroArm'){highFive.palm(ctx,1020,340,125+30*pose.highFive,variant.includes('tiga')?'#b8bed1':variant.includes('trigger')?'#c4c8d2':'#3479df');highFive.burst(ctx,1020,315,140,pose.contact);}
  ctx.restore();
 }
 ctx.restore();
}
module.exports={poseAt,drawCharacter,characterRect,RIGS};

},
"src/high-five.js":function(require,module,exports){
const p=require('./paint');
function reach(t){return t<.22?Math.sin(Math.max(0,t)/.22*Math.PI/2):t<.55?1:Math.max(0,Math.cos((t-.55)/.45*Math.PI/2));}
function palm(ctx,x,y,size,color){ctx.save();ctx.translate(x,y);ctx.scale(size/100,size/100);p.round(ctx,-15,38,32,35,10,color);for(const [x,h]of [[-25,48],[-8,62],[10,58],[27,44]])p.round(ctx,x-8,-h,17,h+48,9,color);ctx.save();ctx.translate(-32,17);ctx.rotate(-.65);p.round(ctx,-9,-37,19,58,10,color);ctx.restore();p.round(ctx,-33,-8,69,64,24,color);ctx.globalAlpha*=.17;p.oval(ctx,-7,17,20,25,'#ffffff');ctx.restore();}
function burst(ctx,x,y,size,t){if(t<.15||t>.6)return;const u=(t-.15)/.45;ctx.save();ctx.globalAlpha*=Math.sin(u*Math.PI);for(let i=0;i<5;i++){const a=i*Math.PI*2/5;p.star(ctx,x+Math.cos(a)*size*(.4+u),y+Math.sin(a)*size*(.4+u),size*.12,'#f5d67d');}ctx.restore();}
function cue(ctx,x,y,time=0){ctx.save();ctx.globalAlpha*=.8+.2*Math.sin(time/750);p.oval(ctx,x,y,22,22,'#fff0c8');palm(ctx,x,y,24,'#d4a87b');ctx.restore();p.text(ctx,'击掌',x,y+35,19,'#6a7d98');}
module.exports={reach,palm,burst,cue};

},
"src/scene-art.js":function(require,module,exports){
const p=require('./paint');
const {icon,animal}=require('./icons');
const PALETTES=[['#c4cef4','#cce7cc'],['#c2ddec','#bfe0e4'],['#cec8ed','#e0e7f5'],['#d9e2c9','#d6e6bb'],['#ccd9ec','#edf3f5'],['#bfd1d3','#cbdcbf'],['#e3d5ca','#dce4ca'],['#cfdfdf','#dce7bd'],['#c6cbe5','#d8d9c9'],['#c5d2e2','#cedecb'],['#c6dedf','#d7e4ca'],['#edd7c9','#d9dfc7'],['#c2dfef','#d7ebea'],['#dbdcee','#d0e2d7'],['#e9d6c1','#d6ddd1'],['#dbdcee','#d0e2d7'],['#e9d6c1','#d6ddd1'],['#d4cddd','#dbcfd4'],['#d2e2ef','#d3e7db'],['#ead7d1','#e3dfc8'],['#d7e3cb','#ddd5bc'],['#e4d6d0','#dce1ce'],['#d2deeb','#dadde4'],['#e0e6c5','#dddeba'],['#d0e7ee','#c8e1e1'],['#c4dfcd','#cde4e1'],['#e2e7dc','#efe0c7'],['#efdbc7','#e2d7c2'],['#d4dfc8','#e8dfcb'],['#c9e3dc','#d5e5ec'],['#dfd8ea','#caddee'],['#dad8ea','#e7dfc5'],['#e9dcc8','#e4d5de'],['#d9d9ef','#ccdedd'],['#f1e0d6','#e1d2c4'],['#d8e9f3','#dfebd3'],['#e9dece','#cbdcde'],['#e8e0c9','#d3e3ce'],['#c8deea','#bbd9de'],['#dce8d5','#eedec0'],['#f4deda','#e2dce9'],['#cce5e3','#dfedd5'],['#d8e1ee','#dacdc1'],['#bee8ef','#cee3db'],['#f7e7ce','#cae8c5']];
function fillBackdrop(ctx,color,bounds={x:0,y:0,w:1280,h:720},fromY){
 const top=fromY==null?bounds.y:fromY;
 ctx.fillStyle=color;ctx.fillRect(bounds.x,top,bounds.w,bounds.y+bounds.h-top);
}
function backdrop(ctx,day=0,station=0,excludeIcon=null,bounds={x:0,y:0,w:1280,h:720}){
 const sceneIcon=(ctx,kind,...args)=>{if(kind!==excludeIcon)icon(ctx,kind,...args);};
 const [sky,ground]=PALETTES[day]||PALETTES[0];ctx.save();fillBackdrop(ctx,sky,bounds);
 p.moon(ctx,1118,195,28,sky);ctx.fillStyle=ground;ctx.beginPath();ctx.moveTo(bounds.x,385);ctx.lineTo(0,385);ctx.quadraticCurveTo(650,285,1280,345);ctx.lineTo(bounds.x+bounds.w,345);ctx.lineTo(bounds.x+bounds.w,bounds.y+bounds.h);ctx.lineTo(bounds.x,bounds.y+bounds.h);ctx.fill();
 ctx.strokeStyle='#fff1d9';ctx.lineWidth=64;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(90,710);ctx.bezierCurveTo(150,540,1120,535,1100,305);ctx.stroke();ctx.lineWidth=2;
 if(day===0){
  sceneIcon(ctx,'tree',32,330,110);sceneIcon(ctx,'tree',1240,350,105);
  if(station===0){ctx.fillStyle='#e6b6a2';ctx.beginPath();ctx.moveTo(322,395);ctx.lineTo(367,315);ctx.lineTo(410,395);ctx.fill();ctx.fillStyle='#f9edcf';ctx.beginPath();ctx.moveTo(349,395);ctx.lineTo(367,345);ctx.lineTo(386,395);ctx.fill();}
  if(station===1){ctx.fillStyle='#a7d9e5';ctx.beginPath();ctx.moveTo(355,440);ctx.bezierCurveTo(400,560,960,570,1280,610);ctx.lineTo(1280,643);ctx.bezierCurveTo(900,600,390,610,333,450);ctx.fill();sceneIcon(ctx,'mushroom',362,420,58);}
  if(station===2){sceneIcon(ctx,'flower',360,420,60);sceneIcon(ctx,'flower',1237,575,75);sceneIcon(ctx,'leaf',350,570,45);}
  if(station===3){smallHouse(ctx,1190,230,1,'#efbdce');sceneIcon(ctx,'flower',355,520,60);}
 }else if(day===1){
  ctx.strokeStyle='#93cbd9';ctx.lineWidth=5;for(let i=0;i<3;i++){ctx.beginPath();ctx.moveTo(20+i*15,460+i*55);ctx.quadraticCurveTo(130,480+i*55,230,455+i*55);ctx.stroke();ctx.beginPath();ctx.moveTo(1215,440+i*75);ctx.quadraticCurveTo(1250,454+i*75,1280,440+i*75);ctx.stroke();}
  sceneIcon(ctx,station===2?'lighthouse':'boat',1238,300,100);sceneIcon(ctx,station===0?'shell':station===1?'boat':station===2?'starfish':'shell',360,435,65);
  if(station===3)smallHouse(ctx,1180,200,.8,'#b5d0e6');
 }else if(day===2){
  [[30,350,70],[1230,390,70],[370,570,42]].forEach(([x,y,r])=>{p.oval(ctx,x-r*.45,y,r*.7,r*.38,'#f1effc');p.oval(ctx,x+r*.35,y,r*.8,r*.48,'#f1effc');});
  sceneIcon(ctx,station===0?'planet':station===1?'satellite':station===2?'rocket':'moon',360,295,65);sceneIcon(ctx,station===3?'rocket':'planet',1240,555,85);
  if(station===3)smallHouse(ctx,1190,225,.85,'#c9bce9');
 }else if(day===3){
  if(station===0){windmill(ctx,1238,310,.65);sceneIcon(ctx,'carrot',355,460,60);}
  if(station===1){orchardTree(ctx,354,414,.6);sceneIcon(ctx,'strawberry',1244,544,60);}
  if(station===2){marketStall(ctx,1236,310,.62);sceneIcon(ctx,'cupcake',355,450,62);}
  if(station===3){barn(ctx,1234,320,.65);sceneIcon(ctx,'rabbit',354,450,67);}
  for(const x of [22,1252]){sceneIcon(ctx,'flower',x,600,37);sceneIcon(ctx,'leaf',x+10,560,32);}
 }else if(day===4){
  p.oval(ctx,350,590,57,13,'#f9fcf9');p.oval(ctx,1245,580,53,12,'#f9fcf9');
  if(station===0){snowHouse(ctx,1237,310,.65);sceneIcon(ctx,'train',355,447,76);}
  if(station===1){pine(ctx,352,426,.65);pine(ctx,1244,570,.67);}
  if(station===2){lampPost(ctx,1245,350,.8);sceneIcon(ctx,'cupcake',355,445,60);}
  if(station===3){snowHouse(ctx,1236,310,.65);sceneIcon(ctx,'penguin',355,445,68);}
  for(const [x,y]of [[35,215],[341,191],[1235,425],[44,545]])snowflake(ctx,x,y,7);
 }else if(day===5){
  sceneIcon(ctx,'tree',28,350,100);
  if(station===0){smallHouse(ctx,1228,285,.85,'#d5c6b4');sceneIcon(ctx,'leaf',355,420,60);}
  if(station===1){sceneIcon(ctx,'mushroom',355,410,66);sceneIcon(ctx,'flower',1238,540,65);}
  if(station===2){p.oval(ctx,1219,493,65,32,'#a9d5dc');sceneIcon(ctx,'leaf',1215,487,33);sceneIcon(ctx,'flower',355,420,60);}
  if(station===3){smallHouse(ctx,1225,280,.9,'#c9b6d4');sceneIcon(ctx,'rabbit',355,452,68);}
  for(const [x,y]of [[30,235],[1220,214],[360,570],[1235,610]]){p.oval(ctx,x,y,7,7,'#e6e7b1');p.oval(ctx,x,y,2,2,'#fff4b6');}
 }else if(day===6){
  if(station===0)blockCastle(ctx,1235,335,.48);
  if(station===1){for(let i=0;i<3;i++){p.round(ctx,1194,270+i*37,83,8,4,'#c3a98d');p.round(ctx,1204+i*7,246+i*37,25,24,4,['#a7c7d6','#ddb3ad','#dac789'][i]);}}
  if(station===2){smallHouse(ctx,1237,301,.65,'#b3c6d4');ctx.strokeStyle='#baa58e';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(1198,390);ctx.lineTo(1275,390);ctx.stroke();}
  if(station===3){smallHouse(ctx,1235,310,.7,'#d9b6ae');lampPost(ctx,356,435,.5);}
  for(const [x,y,color]of [[20,560,'#d5b2ad'],[1237,584,'#b8c8d4']])p.round(ctx,x,y,33,30,5,color);
 }else if(day===7){
  if(station===0){sceneIcon(ctx,'kite',1240,300,80);sceneIcon(ctx,'flower',350,470,48);}
  if(station===1){p.round(ctx,1203,323,66,8,4,'#c4aa8a');sceneIcon(ctx,'ball',1236,298,52);sceneIcon(ctx,'leaf',350,453,46);}
  if(station===2){picnic(ctx,1236,345,.55);sceneIcon(ctx,'tree',348,420,86);}
  if(station===3){smallHouse(ctx,1235,315,.7,'#dbb7b2');sceneIcon(ctx,'kite',350,460,65);}
 }else if(day===8){
  if(station===0){p.round(ctx,1203,258,65,101,26,'#b6bacd');p.moon(ctx,1236,284,19,'#b6bacd');sceneIcon(ctx,'star',353,460,43);}
  if(station===1){moonWheel(ctx,1238,340,.45);sceneIcon(ctx,'ball',350,447,52);}
  if(station===2){p.oval(ctx,1236,440,63,31,'#afc9d8');lampPost(ctx,1237,355,.6);sceneIcon(ctx,'boat',350,450,62);}
  if(station===3){smallHouse(ctx,1236,310,.7,'#b8b4d0');lampPost(ctx,350,450,.5);}
 }else if(day===9){
  sceneIcon(ctx,'postbox',1237,432,68);
  if(station===0)sceneIcon(ctx,'train',355,443,74);
  if(station===1)sceneIcon(ctx,'leaf',353,445,54);
  if(station===2)lampPost(ctx,355,430,.55);
  if(station===3)smallHouse(ctx,355,435,.58,'#d7b4a7');
 }else if(day===10){
  p.oval(ctx,1240,478,57,23,'#a4cdcf');
  p.oval(ctx,1236,477,36,11,'#bfdedb');
  if(station===0){p.oval(ctx,1239,463,18,9,'#99b9b3');sceneIcon(ctx,'springdrop',354,428,54);}
  if(station===1){sceneIcon(ctx,'leaf',1225,469,36);sceneIcon(ctx,'duck',352,446,60);}
  if(station===2){smallHouse(ctx,1228,347,.55,'#c7ac81');waterWheel(ctx,1222,382,27);}
  if(station===3){lampPost(ctx,1236,390,.6);sceneIcon(ctx,'shell',354,453,53);}
 }else if(day===11){
  p.round(ctx,1204,322,62,82,8,'#dcae93'); sceneIcon(ctx,['flower','leaf','star','heart'][station],1235,352,39);
 }else if(day===12){
  p.oval(ctx,1241,400,60,25,'#a1c6d8'); sceneIcon(ctx,['shell','fish','penguin','moon'][station],1233,365,62);
 }else if(day===13){
  p.round(ctx,1205,320,58,43,6,'#8296ab'); p.oval(ctx,1234,341,16,16,'#dfe8d5'); sceneIcon(ctx,['leaf','rabbit','flower','moon'][station],350,432,46);
 }else if(day===14){
  p.round(ctx,1215,364,42,77,8,'#d5b687'); p.oval(ctx,1236,384,7,7,'#846a66'); p.oval(ctx,1236,418,7,7,'#846a66'); sceneIcon(ctx,['block','star','heart','moon'][station],350,438,50);
 }else if(day===15){
  p.round(ctx,1230,303,12,79,5,'#cba585'); for(let i=0;i<3;i++)p.oval(ctx,1236,375-13*i,36-i*6,8,['#a7c8b0','#e4b18e','#ddd09a'][i]); sceneIcon(ctx,['flower','leaf','star','heart'][station],350,432,48);
 }else if(day===16){
  p.oval(ctx,1237,364,28,34,'#eac0b2'); p.oval(ctx,1237,364,11,13,'#f8eed6'); p.round(ctx,1229,389,19,33,3,'#e6ab9f'); sceneIcon(ctx,['kite','flower','heart','moon'][station],350,438,48);
 }else if(day===17){
  p.round(ctx,1211,318,52,58,6,'#f4e7c4'); sceneIcon(ctx,'star',1237,347,31); sceneIcon(ctx,'flower',350,432,48);
 }else if(day===18){
  p.oval(ctx,1229,388,35,7,'#b1d2d9'); sceneIcon(ctx,'boat',1229,364,55); sceneIcon(ctx,'leaf',350,436,45);
 }else if(day===19){
  p.round(ctx,1215,323,46,46,6,'#d59e93'); sceneIcon(ctx,'flower',1238,346,35); sceneIcon(ctx,'leaf',350,433,40);
 }else if(day===20){
  p.oval(ctx,1236,381,34,10,'#b79c7e'); sceneIcon(ctx,'leaf',1237,363,42); sceneIcon(ctx,'flower',350,436,44);
 }else if(day===21){
  p.round(ctx,1215,316,51,52,6,'#bb9f83'); sceneIcon(ctx,'flower',1240,342,33); sceneIcon(ctx,'leaf',352,433,37);
 }else if(day===22){
  p.round(ctx,1209,374,65,7,3,'#a4a9bc'); sceneIcon(ctx,'moon',1241,347,44); sceneIcon(ctx,'star',352,429,35);
 }else if(day===23){
  p.round(ctx,1215,316,51,52,6,'#bb9f83'); sceneIcon(ctx,'flower',1240,342,33); sceneIcon(ctx,'leaf',352,433,37);
 }else if(day===24){
  p.round(ctx,1209,374,65,7,3,'#a4a9bc'); sceneIcon(ctx,'springdrop',1241,347,44); sceneIcon(ctx,'shell',352,429,35);
 }else if(day===25){
  p.round(ctx,1215,316,51,52,6,'#bb9f83'); sceneIcon(ctx,'flower',1240,342,33); sceneIcon(ctx,'leaf',352,433,37);
 }else if(day===26){
  p.round(ctx,1209,374,65,7,3,'#a4a9bc'); sceneIcon(ctx,'springdrop',1241,347,44); sceneIcon(ctx,'shell',352,429,35);
 }else if(day===27){
  p.round(ctx,1215,316,51,52,6,'#bb9f83'); sceneIcon(ctx,'flower',1240,342,33); sceneIcon(ctx,'leaf',352,433,37);
 }else if(day===28){
  p.round(ctx,1209,374,65,7,3,'#a4a9bc'); sceneIcon(ctx,'flower',1241,347,44); sceneIcon(ctx,'leaf',352,429,35);
 }else if(day===29){
  p.round(ctx,1215,316,51,52,6,'#bb9f83'); sceneIcon(ctx,'springdrop',1240,342,33); sceneIcon(ctx,'leaf',352,433,37);
 }else if(day===30){
  p.round(ctx,1209,374,65,7,3,'#a4a9bc'); sceneIcon(ctx,'star',1241,347,44); sceneIcon(ctx,'leaf',352,429,35);
 }else if(day===31){
  p.round(ctx,1215,316,51,52,6,'#bb9f83'); sceneIcon(ctx,'star',1240,342,33); sceneIcon(ctx,'leaf',352,433,37);
 }else if(day===32){
  p.round(ctx,1209,374,65,7,3,'#a4a9bc'); sceneIcon(ctx,'heart',1241,347,44); sceneIcon(ctx,'leaf',352,429,35);
 }else if(day===33){
  p.round(ctx,1215,316,51,52,6,'#bb9f83'); sceneIcon(ctx,'star',1240,342,33); sceneIcon(ctx,'leaf',352,433,37);
 }else if(day===34){
  p.round(ctx,1209,374,65,7,3,'#a4a9bc'); sceneIcon(ctx,'moon',1241,347,44); sceneIcon(ctx,'leaf',352,429,35);
 }else if(day===35){
  p.round(ctx,1215,316,51,52,6,'#bb9f83'); sceneIcon(ctx,'kite',1240,342,33); sceneIcon(ctx,'leaf',352,433,37);
 }else if(day===36){
  p.round(ctx,1209,374,65,7,3,'#a4a9bc'); sceneIcon(ctx,'train',1241,347,44); sceneIcon(ctx,'leaf',352,429,35);
 }else if(day===37){
  p.round(ctx,1215,316,51,52,6,'#bb9f83'); sceneIcon(ctx,'car',1240,342,33); sceneIcon(ctx,'leaf',352,433,37);
 }else if(day===38){
  p.round(ctx,1209,374,65,7,3,'#a4a9bc'); sceneIcon(ctx,'lighthouse',1241,347,44); sceneIcon(ctx,'leaf',352,429,35);
 }else if(day===39){
  p.round(ctx,1215,316,51,52,6,'#bb9f83'); sceneIcon(ctx,'bear',1240,342,33); sceneIcon(ctx,'leaf',352,433,37);
 }else if(day===40){
  p.round(ctx,1209,374,65,7,3,'#a4a9bc'); sceneIcon(ctx,'strawberry',1241,347,44); sceneIcon(ctx,'leaf',352,429,35);
 }else if(day===41){
  p.round(ctx,1215,316,51,52,6,'#bb9f83'); sceneIcon(ctx,'star',1240,342,33); sceneIcon(ctx,'leaf',352,433,37);
 }else if(day===42){
  p.round(ctx,1209,374,65,7,3,'#a4a9bc'); sceneIcon(ctx,'block',1241,347,44); sceneIcon(ctx,'leaf',352,429,35);
 }else if(day===43){
  p.round(ctx,1207,376,68,8,4,'#80bacb'); sceneIcon(ctx,'boat',1241,347,52); sceneIcon(ctx,'leaf',352,433,37);
 }else if(day===44){
  sceneIcon(ctx,'flower',1241,347,49); sceneIcon(ctx,'leaf',352,429,35);
 }
 ctx.restore();
}
function waterWheel(ctx, x, y, radius) {
 ctx.save();
 ctx.translate(x, y);
 ctx.strokeStyle = '#a77e5f';
 ctx.lineWidth = radius * .13;
 ctx.beginPath();
 ctx.arc(0, 0, radius * .82, 0, Math.PI * 2);
 ctx.stroke();
 for (let spoke = 0; spoke < 8; spoke++) {
  ctx.rotate(Math.PI / 4);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -radius * .94);
  ctx.stroke();
  p.round(ctx, -radius * .22, -radius, radius * .44, radius * .16, 3, '#be946e');
 }
 p.oval(ctx, 0, 0, radius * .18, radius * .18, '#d8b18a');
 ctx.restore();
}
function picnic(ctx,x,y,s){ctx.save();ctx.translate(x,y);ctx.scale(s,s);p.round(ctx,-68,-25,136,64,8,'#dec3ad');for(const a of [-48,42])p.round(ctx,a,30,10,36,4,'#b39b81');for(const [kind,a]of [['orange',-38],['sandwich',12],['pear',46]])icon(ctx,kind,a,-8,39);ctx.restore();}
function moonWheel(ctx,x,y,s){ctx.save();ctx.translate(x,y);ctx.scale(s,s);ctx.strokeStyle='#a0acc9';ctx.lineWidth=7;ctx.beginPath();ctx.ellipse(0,-30,85,85,0,0,Math.PI*2);ctx.stroke();for(let i=0;i<6;i++){const a=i*Math.PI/3,xx=Math.cos(a)*85,yy=Math.sin(a)*85-30;ctx.beginPath();ctx.moveTo(0,-30);ctx.lineTo(xx,yy);ctx.stroke();p.round(ctx,xx-18,yy-5,36,30,10,['#e2b6b3','#dfd09f','#b1cbb6'][i%3]);}p.moon(ctx,0,-30,20,'#c6cbe5');ctx.beginPath();ctx.moveTo(-45,105);ctx.lineTo(0,-30);ctx.lineTo(45,105);ctx.stroke();ctx.restore();}
function smallHouse(ctx,x,y,s,color){ctx.save();ctx.translate(x,y);ctx.scale(s,s);p.round(ctx,-42,-30,84,70,16,'#fff0d7');ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(-50,-25);ctx.lineTo(0,-70);ctx.lineTo(50,-25);ctx.fill();p.round(ctx,-14,0,28,40,12,'#c6aa8e');p.oval(ctx,25,-5,9,11,'#f5d57b');ctx.restore();}
function orchardTree(ctx,x,y,s){
 ctx.save();ctx.translate(x,y);ctx.scale(s,s);p.round(ctx,-9,-47,18,96,6,'#b38e68');
 p.oval(ctx,0,-71,52,49,'#9bbf89');p.oval(ctx,-30,-53,37,30,'#aace92');p.oval(ctx,31,-47,36,29,'#a1c58b');
 for(const [a,b]of [[-28,-70],[20,-85],[32,-47],[-5,-43]])icon(ctx,'apple',a,b,25);
 ctx.restore();
}
function windmill(ctx,x,y,s){
 ctx.save();ctx.translate(x,y);ctx.scale(s,s);ctx.fillStyle='#f4e7ca';ctx.beginPath();ctx.moveTo(-22,-50);ctx.lineTo(22,-50);ctx.lineTo(39,70);ctx.lineTo(-39,70);ctx.closePath();ctx.fill();
 ctx.fillStyle='#d9a4a1';ctx.beginPath();ctx.moveTo(-34,-46);ctx.lineTo(0,-84);ctx.lineTo(34,-46);ctx.closePath();ctx.fill();
 p.round(ctx,-12,30,24,40,8,'#b69879');p.round(ctx,-8,-12,16,20,3,'#a4c3dc');
 ctx.translate(0,-42);ctx.rotate(.22);for(let i=0;i<4;i++){ctx.save();ctx.rotate(i*Math.PI/2);ctx.strokeStyle='#c4a782';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(0,-68);ctx.stroke();p.round(ctx,-14,-71,28,47,4,'#fff4d8','#cfb38e');ctx.restore();}p.oval(ctx,0,0,9,9,'#c6aa7b');ctx.restore();
}
function barn(ctx,x,y,s){
 ctx.save();ctx.translate(x,y);ctx.scale(s,s);p.round(ctx,-52,-31,104,91,5,'#d99e91');
 ctx.fillStyle='#a3b6c8';ctx.beginPath();ctx.moveTo(-65,-29);ctx.lineTo(0,-80);ctx.lineTo(65,-29);ctx.closePath();ctx.fill();
 p.round(ctx,-25,3,50,57,3,'#f4e1be');ctx.strokeStyle='#b79e7b';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(-20,11);ctx.lineTo(20,53);ctx.moveTo(20,11);ctx.lineTo(-20,53);ctx.stroke();
 p.oval(ctx,0,-31,12,12,'#f2d381');p.round(ctx,-56,45,26,15,4,'#ead18e');ctx.restore();
}
function marketStall(ctx,x,y,s){
 ctx.save();ctx.translate(x,y);ctx.scale(s,s);p.round(ctx,-52,-8,104,65,6,'#dec09a');
 for(const x of [-45,40])p.round(ctx,x,-70,6,78,2,'#b99a75');
 p.round(ctx,-63,-74,126,24,4,'#fff1d2');for(let i=0;i<4;i++)p.round(ctx,-62+i*31,-74,17,31,6,'#d9a2ae');
 for(const [kind,x]of [['apple',-30],['pear',0],['carrot',30]])icon(ctx,kind,x,-14,33);ctx.restore();
}
function pine(ctx,x,y,s){
 ctx.save();ctx.translate(x,y);ctx.scale(s,s);p.round(ctx,-7,15,14,46,4,'#b3987c');
 for(const [top,width,bottom]of [[-85,29,-30],[-55,40,4],[-22,51,40]]){ctx.fillStyle='#9bbdb3';ctx.beginPath();ctx.moveTo(0,top);ctx.lineTo(width,bottom);ctx.lineTo(-width,bottom);ctx.closePath();ctx.fill();ctx.fillStyle='#f1f6ef';ctx.beginPath();ctx.moveTo(0,top);ctx.lineTo(width*.45,top+(bottom-top)*.45);ctx.lineTo(0,top+(bottom-top)*.34);ctx.lineTo(-width*.45,top+(bottom-top)*.45);ctx.closePath();ctx.fill();}
 ctx.restore();
}
function snowHouse(ctx,x,y,s){
 ctx.save();ctx.translate(x,y);ctx.scale(s,s);p.round(ctx,-52,-24,104,83,10,'#d8c5ba');
 ctx.fillStyle='#a3b6ce';ctx.beginPath();ctx.moveTo(-66,-22);ctx.lineTo(0,-79);ctx.lineTo(66,-22);ctx.closePath();ctx.fill();
 ctx.strokeStyle='#f7faf5';ctx.lineWidth=10;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(-62,-26);ctx.lineTo(0,-79);ctx.lineTo(62,-26);ctx.stroke();
 p.round(ctx,-15,15,30,44,8,'#a79289');for(const a of [-31,31])p.round(ctx,a-10,-7,20,25,5,'#f2d68a');p.round(ctx,-57,54,114,12,6,'#f6faf5');ctx.restore();
}
function lampPost(ctx,x,y,s){
 ctx.save();ctx.translate(x,y);ctx.scale(s,s);p.round(ctx,-4,-35,8,95,3,'#9aaabd');p.round(ctx,-15,57,30,8,4,'#9aaabd');
 p.oval(ctx,0,-55,30,35,'#f7edcf');p.round(ctx,-17,-77,34,44,7,'#f5d58c','#b8a993');p.round(ctx,-23,-82,46,8,4,'#a5b3c2');ctx.restore();
}
function snowflake(ctx,x,y,r){ctx.save();ctx.strokeStyle='#f8fbf8';ctx.lineWidth=2;for(let i=0;i<3;i++){const a=i*Math.PI/3;ctx.beginPath();ctx.moveTo(x-Math.cos(a)*r,y-Math.sin(a)*r);ctx.lineTo(x+Math.cos(a)*r,y+Math.sin(a)*r);ctx.stroke();}ctx.restore();}
function blockCastle(ctx,x,y,s){
 ctx.save();ctx.translate(x,y);ctx.scale(s,s);
 const colors=['#97b9cd','#d7a7a5','#d9c58d'];
 for(const [j,left]of [[0,-68],[1,28]]){for(let i=0;i<3;i++)p.round(ctx,left,-70+i*40,40,37,3,colors[(i+j)%3]);ctx.fillStyle=j?'#c6b1d1':'#a7c29d';ctx.beginPath();ctx.moveTo(left-3,-73);ctx.lineTo(left+20,-110);ctx.lineTo(left+43,-73);ctx.closePath();ctx.fill();p.round(ctx,left+12,-54,16,22,6,'#fff1d2');}
 p.round(ctx,-27,-30,54,80,4,'#c9d8b6');p.round(ctx,-13,12,26,38,12,'#b79e88');
 ctx.strokeStyle='#aa9989';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(0,-30);ctx.lineTo(0,-89);ctx.stroke();ctx.fillStyle='#d9aaa9';ctx.beginPath();ctx.moveTo(2,-89);ctx.lineTo(30,-77);ctx.lineTo(2,-65);ctx.closePath();ctx.fill();ctx.restore();
}
function picture(ctx,kind,rect){
 ctx.save();ctx.translate(rect.x,rect.y);ctx.scale(rect.w/400,rect.h/340);ctx.fillStyle='#d5e7f5';ctx.fillRect(0,0,400,340);
 p.oval(ctx,325,64,31,31,'#ffe49d');p.oval(ctx,80,65,65,23,'#fff7e7');p.oval(ctx,115,50,40,28,'#fff7e7');
 if(kind==='treehouse'){
  ctx.fillStyle='#c9e1ae';ctx.fillRect(0,225,400,115);icon(ctx,'tree',100,183,255);smallHouse(ctx,235,205,1.8,'#dca5ae');animal(ctx,'rabbit',230,270,.55);icon(ctx,'flower',54,293,40);
 }else if(kind==='spring-wheel'){
  ctx.fillStyle='#d2e2b6';ctx.fillRect(0,205,400,135);
  ctx.fillStyle='#91c5ce';ctx.beginPath();ctx.moveTo(0,258);ctx.bezierCurveTo(100,215,232,299,400,221);
  ctx.lineTo(400,340);ctx.lineTo(0,340);ctx.closePath();ctx.fill();
  smallHouse(ctx,141,169,1.7,'#d4b68b');
  waterWheel(ctx,206,213,68);
  icon(ctx,'tree',48,161,126);icon(ctx,'duck',318,259,73);icon(ctx,'leaf',64,298,48);
 }else if(kind==='postcard'){
  ctx.fillStyle='#c9debb';ctx.fillRect(0,215,400,125);
  smallHouse(ctx,231,193,1.75,'#b0929d');
  icon(ctx,'tree',63,181,158);
  icon(ctx,'postbox',131,234,105);
  icon(ctx,'rabbit',310,263,83);
  p.round(ctx,18,14,364,312,9,null,'#f9eacb');
 }else if(kind==='boat'){
  ctx.fillStyle='#99cfdf';ctx.fillRect(0,230,400,110);icon(ctx,'boat',205,200,265);ctx.strokeStyle='#e3f2f6';ctx.lineWidth=7;for(let i=0;i<3;i++){ctx.beginPath();ctx.moveTo(20+i*120,290);ctx.quadraticCurveTo(65+i*120,310,110+i*120,288);ctx.stroke();}
 }else if(kind==='lighthouse'){
  ctx.fillStyle='#a8d4df';ctx.fillRect(0,240,400,100);ctx.fillStyle='#e9d9b6';ctx.beginPath();ctx.moveTo(90,295);ctx.quadraticCurveTo(200,230,330,295);ctx.fill();icon(ctx,'lighthouse',220,180,260);icon(ctx,'shell',70,286,55);
 }else if(kind==='farm'){
  ctx.fillStyle='#d7e6b8';ctx.fillRect(0,214,400,126);ctx.strokeStyle='#eee2b7';ctx.lineWidth=25;ctx.beginPath();ctx.moveTo(195,340);ctx.quadraticCurveTo(214,275,270,238);ctx.stroke();
  windmill(ctx,91,155,1.14);barn(ctx,267,211,1.1);orchardTree(ctx,361,211,.65);icon(ctx,'duck',69,277,69);icon(ctx,'carrot',333,300,40);icon(ctx,'flower',130,302,37);
 }else if(kind==='snow'){
  ctx.fillStyle='#c7d7ec';ctx.fillRect(0,0,400,340);p.moon(ctx,334,59,25,'#c7d7ec');ctx.fillStyle='#edf4f5';ctx.fillRect(0,235,400,105);
  pine(ctx,60,203,.95);snowHouse(ctx,253,196,1.2);lampPost(ctx,365,230,.65);icon(ctx,'train',160,280,130);icon(ctx,'penguin',325,291,70);
  for(const [a,b]of [[39,57],[130,98],[208,63]])snowflake(ctx,a,b,6);
 }else if(kind==='garden'){
  ctx.fillStyle='#bfd3d5';ctx.fillRect(0,0,400,340);p.moon(ctx,338,58,23,'#bfd3d5');ctx.fillStyle='#d1e2bf';ctx.fillRect(0,220,400,120);
  icon(ctx,'tree',75,170,190);smallHouse(ctx,275,208,1.6,'#c8b4d1');icon(ctx,'rabbit',218,282,80);icon(ctx,'flower',67,290,50);icon(ctx,'mushroom',354,285,51);
  for(const [x,y]of [[33,78],[172,68],[342,155],[152,261]]){p.oval(ctx,x,y,8,8,'#e6e7b1');p.oval(ctx,x,y,3,3,'#fff4b6');}
 }else if(kind==='block-castle'){
  ctx.fillStyle='#e9ddc7';ctx.fillRect(0,228,400,112);blockCastle(ctx,213,232,1.65);icon(ctx,'ball',63,281,67);icon(ctx,'block',349,287,66);
 }else if(kind==='toy-station'){
  ctx.fillStyle='#e8ddc7';ctx.fillRect(0,231,400,109);smallHouse(ctx,278,177,1.65,'#b6c7d8');p.round(ctx,216,199,123,29,5,'#d1b69b');
  ctx.strokeStyle='#af9f8d';ctx.lineWidth=5;for(const y of [290,312]){ctx.beginPath();ctx.moveTo(24,y);ctx.lineTo(380,y);ctx.stroke();}for(let x=35;x<380;x+=36){ctx.beginPath();ctx.moveTo(x,286);ctx.lineTo(x,316);ctx.stroke();}
  icon(ctx,'train',145,260,193);p.round(ctx,44,156,7,74,3,'#b59f88');p.round(ctx,25,133,46,37,6,'#e4c48f');
 }else if(kind==='kite-hill'){
  ctx.fillStyle='#dce7bd';ctx.fillRect(0,221,400,119);icon(ctx,'tree',55,209,150);icon(ctx,'kite',219,126,164);icon(ctx,'kite',338,77,77);icon(ctx,'rabbit',195,280,90);icon(ctx,'flower',340,288,46);
 }else if(kind==='picnic'){
  ctx.fillStyle='#dce7bd';ctx.fillRect(0,220,400,120);icon(ctx,'tree',70,162,190);picnic(ctx,240,238,1.65);icon(ctx,'kite',324,93,95);icon(ctx,'ball',66,291,60);
 }else if(kind==='moon-wheel'){
  ctx.fillStyle='#c6cbe5';ctx.fillRect(0,0,400,340);ctx.fillStyle='#dcddce';ctx.fillRect(0,251,400,89);moonWheel(ctx,230,159,1.45);icon(ctx,'star',61,65,46);icon(ctx,'bear',60,286,85);
 }else if(kind==='lamp-bridge'){
  ctx.fillStyle='#c6cbe5';ctx.fillRect(0,0,400,340);p.moon(ctx,320,61,27,'#c6cbe5');ctx.fillStyle='#afc9d8';ctx.fillRect(0,247,400,93);p.round(ctx,35,228,330,29,8,'#d9bb99');for(const x of [54,345])lampPost(ctx,x,226,.83);smallHouse(ctx,208,178,1.3,'#b8b4d0');icon(ctx,'boat',267,292,98);
 }else{
  ctx.fillStyle='#b4b3df';ctx.fillRect(0,0,400,340);icon(ctx,'planet',79,83,100);icon(ctx,'rocket',245,174,255);icon(ctx,'star',67,270,48);icon(ctx,'star',342,70,38);
 }
 ctx.restore();
}
function tile(ctx,l,piece,rect){
 ctx.save();ctx.beginPath();ctx.rect(rect.x,rect.y,rect.w,rect.h);ctx.clip();
 picture(ctx,l.picture,{x:rect.x-(piece%l.cols)*rect.w,y:rect.y-Math.floor(piece/l.cols)*rect.h,w:rect.w*l.cols,h:rect.h*l.rows});ctx.restore();
 ctx.save();ctx.lineWidth=2;p.round(ctx,rect.x,rect.y,rect.w,rect.h,2,null,'#fff8e4');ctx.restore();
}
module.exports={backdrop,fillBackdrop,picture,tile};

},
"src/companion.js":function(require,module,exports){
const {poseAt}=require('./character-motion'),highFive=require('./high-five');
const RIGS={
 youyou:{bounds:[29,10,171,347],pivot:[.725,.383],palm:[.75,.305],side:-1,arm:[[.67,.355],[.665,.309],[.682,.262],[.733,.245],[.814,.255],[.848,.293],[.807,.352],[.771,.396],[.715,.409],[.679,.390]]},
 robot:{bounds:[14,11,266,396],pivot:[.34,.51],palm:[.17,.38],side:1,arm:[[.035,.285],[.205,.274],[.282,.345],[.27,.438],[.43,.48],[.43,.555],[.29,.56],[.14,.50],[.035,.43]]},
 pixiaonao:{bounds:[46,7,249,400],pivot:[.40,.55],palm:[.235,.43],side:1,arm:[[.125,.365],[.29,.35],[.35,.414],[.32,.49],[.46,.54],[.45,.61],[.32,.61],[.21,.545],[.125,.48]]},
};
function layout(r,hero={id:'youyou'}){return {friend:{x:r.x+3,y:r.y+r.h-r.h*(hero.id==='youyou'?.72:.84),w:r.w*.53,h:r.h*(hero.id==='youyou'?.72:.84)},child:{x:r.x+r.w*.47,y:r.y+r.h-r.h*.73,w:r.w*.53,h:r.h*.73}};}
function pose(ui,quiet=false){const e=ui.feedback&&[...ui.feedback.events].reverse().find(e=>e.kind==='character'||e.kind==='celebrate');return poseAt({elapsed:ui.characterTime==null?ui.time:ui.characterTime,action:e?(e.action||'cheer'):null,progress:e?e.progress:0,still:quiet||ui.still||ui.companionQuiet});}
function trace(ctx,points,reverse=false){const ps=reverse?points.slice().reverse():points;ctx.moveTo(...ps[0]);for(const a of ps.slice(1))ctx.lineTo(...a);ctx.closePath();}
function drawFriend(ctx,image,r,ui,hero,quiet){
 if(!image)return;const rig=RIGS[hero.id],q=pose(ui,quiet),[bx,by,bw,bh]=rig.bounds,scale=Math.min(r.w/bw,r.h/bh),w=image.width,h=image.height,arm=rig.arm.map(([x,y])=>[x*w,y*h]),pivot=[rig.pivot[0]*w,rig.pivot[1]*h],hand=[rig.palm[0]*w,rig.palm[1]*h];
 ctx.save();ctx.translate(r.x+(r.w-bw*scale)/2,r.y+r.h-bh*scale+q.jump*.65+q.breathe*.5);ctx.scale(scale,scale);ctx.translate(-bx,-by);
 const angle=rig.side*(q.highFive?-.12*q.highFive:q.childArm*.3),stretch=1+(q.highFive||0)*.16;
 if(Math.abs(angle)<.001)ctx.drawImage(image,0,0);
 else{
  ctx.save();ctx.beginPath();ctx.rect(0,0,w,h);trace(ctx,arm,true);ctx.clip();ctx.drawImage(image,0,0);ctx.restore();
  ctx.save();ctx.beginPath();ctx.arc(pivot[0],pivot[1],w*.035,0,Math.PI*2);ctx.clip();ctx.drawImage(image,0,0);ctx.restore();
  ctx.save();ctx.translate(...pivot);ctx.rotate(angle);ctx.scale(stretch,stretch);ctx.translate(-pivot[0],-pivot[1]);ctx.save();ctx.beginPath();trace(ctx,arm);ctx.clip();ctx.drawImage(image,0,0);ctx.restore();if(q.highFive)highFive.burst(ctx,hand[0],hand[1],w*.18,q.contact);ctx.restore();
 }
 if(ui.highFiveReady&&!quiet&&!ui.still&&!q.highFive){ctx.save();ctx.translate(...hand);ctx.scale(1/scale,1/scale);highFive.cue(ctx,0,0,ui.time);ctx.restore();}
 ctx.restore();
}
function drawPair(ctx,images,r,ui,hero,night=false){
 const m=layout(r,hero),q=pose(ui,night),image=images['xiaoming-sprites'],frame=night?[470,10,184,357]:[105,12,208,360];
 drawFriend(ctx,images[hero.adventure],m.friend,ui,hero,night||ui.companionQuiet);
 if(image){const [sx,sy,sw,sh]=frame,k=Math.min(m.child.w/sw,m.child.h/sh);ctx.save();ctx.translate(m.child.x+(m.child.w-sw*k)/2,m.child.y+m.child.h-sh*k+q.jump*.65+q.breathe*.5);ctx.drawImage(image,sx,sy,sw,sh,0,0,sw*k,sh*k);ctx.restore();}
}
module.exports={layout,pose,drawPair};

},
"src/ice-glide.js":function(require,module,exports){
const paint = require('./paint');
const {icon} = require('./icons');
const fx = require('./feedback-draw');

const DIRS = {up:[0,-1], left:[-1,0], right:[1,0], down:[0,1]};
const ARROWS = {up:'↑', left:'←', right:'→', down:'↓'};
const reachability = new WeakMap();
const HISTORY_LIMIT = 24;

function initial(level) { return {cell:level.start, history:[]}; }
function stopAt(level, cell, direction) {
  const [dx, dy] = DIRS[direction];
  let x = cell % level.cols, y = Math.floor(cell / level.cols);
  while (true) {
    const nextX = x+dx, nextY = y+dy;
    if (nextX<0 || nextX>=level.cols || nextY<0 || nextY>=level.rows
        || level.rocks.includes(nextY*level.cols+nextX)) return y*level.cols+x;
    x = nextX; y = nextY;
  }
}

function graph(level) {
  if (reachability.has(level)) return reachability.get(level);
  const links = new Map(), queue = [level.start];
  for (const cell of queue) {
    if (links.has(cell)) continue;
    const next = new Map();
    links.set(cell, next);
    if (cell === level.end) continue;
    for (const direction of Object.keys(DIRS)) {
      const dest = stopAt(level, cell, direction);
      if (dest === cell) continue;
      next.set(direction, dest);
      if (!links.has(dest)) queue.push(dest);
    }
  }
  reachability.set(level, links);
  return links;
}

function valid(level, state) {
  if (!state || Object.keys(state).length!==2 || !Array.isArray(state.history)
      || state.history.length>HISTORY_LIMIT) return false;
  const links = graph(level);
  let previous = null;
  for (const cell of [...state.history, state.cell]) {
    if (!links.has(cell) || previous!==null && !Array.from(links.get(previous).values()).includes(cell)) return false;
    previous = cell;
  }
  return true;
}

function goal() { return 1; }
function count(level, state) { return Number(state.cell===level.end); }
function update(level, state, action) {
  if (!action || count(level,state)) return state;
  if (action.type==='reset') return state.cell!==level.start || state.history.length ? initial(level) : state;
  if (action.type==='undo' && state.history.length) {
    return {cell:state.history[state.history.length-1], history:state.history.slice(0,-1)};
  }
  if (action.type!=='slide' || !Object.prototype.hasOwnProperty.call(DIRS,action.value)) return state;
  const next = stopAt(level, state.cell, action.value);
  if (next===state.cell) return state;
  return {cell:next, history:[...state.history,state.cell].slice(-HISTORY_LIMIT)};
}

function instruction() { return '点箭头，小企鹅会滑到冰岸或石头前。要停在星星上哦。'; }

function layout(level) {
  const pitch = Math.min(105, Math.floor(430/level.cols), Math.floor(315/level.rows));
  const board = {x:648-level.cols*pitch/2, y:393-level.rows*pitch/2, w:pitch*level.cols, h:pitch*level.rows,pitch};
  const positions = [[1020,226], [890,320], [1100,320], [1020,414]];
  const items = Object.keys(DIRS).map((value,index)=>({
    x:positions[index][0]-10,y:positions[index][1],w:110,h:76,index,label:ARROWS[value],action:{type:'slide',value}
  }));
  return {board,items,targets:[],controls:[
    {x:885,y:520,w:153,h:65,index:90,label:'退一步',action:{type:'undo'}},
    {x:1050,y:520,w:153,h:65,index:91,label:'回起点',action:{type:'reset'}}
  ]};
}
function center(board, level, cell) {
  return {x:board.x+(cell%level.cols+.5)*board.pitch,y:board.y+(Math.floor(cell/level.cols)+.5)*board.pitch};
}
function draw(ctx,level,state,map,ui={}) {
  const {board} = map, size=board.pitch;
  ctx.save();
  paint.round(ctx,board.x-8,board.y-8,board.w+16,board.h+16,18,'#82a0b0');
  for (let cell=0;cell<level.cols*level.rows;cell++) {
    const {x,y} = center(board,level,cell);
    paint.round(ctx,x-size/2+1,y-size/2+1,size-2,size-2,6,'#d6eeee');
    if(level.rocks.includes(cell)){
      paint.oval(ctx,x,y+size*.15,size*.34,size*.15,'#abc4d1');
      paint.round(ctx,x-size*.32,y-size*.19,size*.64,size*.42,12,'#8696ab','#6d879f');
      paint.oval(ctx,x-size*.08,y-size*.18,size*.215,size*.075,'#e6f0f2');
    }
  }
  const star=center(board,level,level.end), current=center(board,level,state.cell);
  paint.star(ctx,star.x,star.y,size*.33,'#ffcc65',true);
  const trail=state.history, last=trail[trail.length-1], from=last==null?current:center(board,level,last);
  if(last!=null){
    ctx.save();ctx.setLineDash([7,9]);ctx.lineCap='round';ctx.lineWidth=5;ctx.strokeStyle='#82adc4';
    ctx.beginPath();ctx.moveTo(from.x,from.y);ctx.lineTo(current.x,current.y);ctx.stroke();ctx.restore();
  }
  const event=fx.latest(ui,'iceGlide');
  const t=event && event.from===last && event.to===state.cell && !ui.still ? fx.ease(event.progress) : 1;
  const x=from.x+(current.x-from.x)*t, y=from.y+(current.y-from.y)*t;
  paint.oval(ctx,x,y+size*.27,size*.27,size*.07,'#9fc5cd');
  icon(ctx,'penguin',x,y-3,size*.65);
  if(count(level,state)){
    paint.oval(ctx,current.x+size*.25,current.y-size*.28,size*.14,size*.14,'#73a185');paint.text(ctx,'✓',current.x+size*.25,current.y-size*.28,size*.20,'#fffad9');
    paint.text(ctx,'停稳啦！',1034,350,34,'#426c7d');
  } else {
    for(const item of map.items) fx.withItem(ctx,ui,item.index,item,()=>paint.button(ctx,item,item.label,40));
    for(const control of map.controls) paint.button(ctx,control,control.label,23);
  }
  ctx.restore();
}

// 关卡只有至多十二个格子；通过最短路线验证，支持由任何合法保存状态继续求解。
function solve(level,state) {
  if (count(level,state)) return [];
  const links=graph(level);
  function search(start) {
    const seen=new Set([start]), queue=[{cell:start, actions:[]}];
    for(const entry of queue){
      if(entry.cell===level.end)return entry.actions;
      for(const [value,dest] of links.get(entry.cell)) {
        if(seen.has(dest))continue;
        seen.add(dest);queue.push({cell:dest,actions:[...entry.actions,{type:'slide',value}]});
      }
    }
    return null;
  }
  const actions=search(state.cell);
  if(actions)return actions;
  const fresh=search(level.start);
  if(!fresh)throw new Error('冰面目标不可达');
  return [{type:'reset'},...fresh];
}
module.exports={initial,valid,goal,count,update,instruction,layout,draw,solve};

},
"src/frame-photo.js":function(require,module,exports){
const paint = require('./paint');
const {icon} = require('./icons');
const feedback = require('./feedback-draw');

const directions = {up:[0,-1], down:[0,1], left:[-1,0], right:[1,0]};
const arrows = {up:'↑', down:'↓', left:'←', right:'→'};

function initial(level) {
  return {x:level.startFrame[0], y:level.startFrame[1], turned:false, shot:'aim'};
}

function dimensions(level, turned) {
  return turned ? [level.frame[1], level.frame[0]] : level.frame;
}

function frameContents(level, state) {
  const [width,height] = dimensions(level,state.turned);
  const objects = [];
  for (let y=state.y; y<state.y+height; y++) {
    for (let x=state.x; x<state.x+width; x++) {
      const object = level.subjects[y*level.cols+x];
      if (object) objects.push({x,y,object});
    }
  }
  return objects;
}

// 每位入镜的伙伴需在名单中出现相同次数，空位不会充当伙伴。
function inspect(level,state) {
  const missing = level.wanted.slice();
  const extra = [];
  for (const subject of frameContents(level,state)) {
    const i = missing.indexOf(subject.object);
    if (i < 0) extra.push(subject);
    else missing.splice(i,1);
  }
  return {missing,extra,matched:missing.length===0 && extra.length===0};
}

function valid(level,state) {
  if (!state || Object.keys(state).length!==4 || typeof state.turned!=='boolean' ||
      (!level.rotatable && state.turned) || !Number.isInteger(state.x) || !Number.isInteger(state.y)) return false;
  const [w,h]=dimensions(level,state.turned);
  if (state.x<0 || state.y<0 || state.x+w>level.cols || state.y+h>level.rows) return false;
  if (state.shot==='aim') return true;
  const correct=inspect(level,state).matched;
  return correct ? state.shot==='kept' : state.shot==='miss';
}

function update(level,state,action) {
  if (!action || state.shot==='kept') return state;
  if (action.type==='snap') {
    const shot = inspect(level,state).matched ? 'kept' : 'miss';
    return state.shot===shot ? state : {...state,shot};
  }
  if (action.type==='turn' && level.rotatable) {
    const turned=!state.turned;
    const [w,h]=dimensions(level,turned);
    if (w>level.cols || h>level.rows) return state;
    return {x:Math.min(state.x,level.cols-w), y:Math.min(state.y,level.rows-h), turned, shot:'aim'};
  }
  if (action.type!=='pan' || !Object.prototype.hasOwnProperty.call(directions,action.value)) return state;
  const [dx,dy]=directions[action.value], [w,h]=dimensions(level,state.turned);
  const x=state.x+dx, y=state.y+dy;
  return x<0 || y<0 || x+w>level.cols || y+h>level.rows ? state : {...state,x,y,shot:'aim'};
}
function goal() {return 1;}
function count(level,state) {return Number(state.shot==='kept');}
function instruction(level,state) {
  if (state.shot==='kept') return '合影拍好啦！';
  if (state.shot==='miss') {
    const result=inspect(level,state);
    if (result.missing.length) return '名单上的伙伴还没有到齐，移动相框再试试。';
    return '框里还有名单外的图案，挪一挪相框。';
  }
  return level.rotatable ? '照着名单取景。相框也能转过来拍。' : '移动相框，把名单上的伙伴一起拍下来。';
}

function layout(level) {
  const side=Math.min(124,Math.floor(438/level.cols),Math.floor(321/level.rows));
  const board={x:677-level.cols*side/2,y:401-level.rows*side/2,side,w:level.cols*side,h:level.rows*side};
  const positions=[['up',1022,315],['left',936,397],['down',1022,397],['right',1108,397]];
  const items=positions.map(([value,x,y],index)=>({x,y,w:78,h:72,index,action:{type:'pan',value},label:arrows[value]}));
  const controls=[];
  if (level.rotatable) controls.push({x:936,y:504,w:121,h:78,index:90,action:{type:'turn'},label:'转相框'});
  controls.push({x:level.rotatable?1070:963,y:504,w:level.rotatable?120:201,h:78,index:91,action:{type:'snap'},label:'拍一张'});
  return {board,items,controls,targets:[]};
}

function scene(ctx,level,state,map,check) {
  const b=map.board;
  const [w,h]=dimensions(level,state.turned);
  const left=b.x+state.x*b.side, top=b.y+state.y*b.side;
  paint.round(ctx,b.x-8,b.y-8,b.w+16,b.h+16,15,'#7c9293');
  for(let y=0;y<level.rows;y++)for(let x=0;x<level.cols;x++){
    const inside=x>=state.x&&y>=state.y&&x<state.x+w&&y<state.y+h;
    const px=b.x+x*b.side,py=b.y+y*b.side, s=b.side;
    paint.round(ctx,px+1,py+1,s-2,s-2,5,inside?(y%2?'#e4eed4':'#f6f0cb'):'#acc5b8');
    const object=level.subjects[y*level.cols+x];
    if(object)icon(ctx,object,px+s/2,py+s/2,s*.72);
    if(!inside){ctx.save();ctx.globalAlpha*=.25;paint.round(ctx,px+1,py+1,s-2,s-2,5,'#425c70');ctx.restore();}
    if(state.shot==='miss'&&check.extra.some(item=>item.x===x&&item.y===y)) {
      paint.oval(ctx,px+s-16,py+17,13,13,'#a96d67');paint.text(ctx,'×',px+s-16,py+17,20,'#fff5de');
    }
  }
  ctx.lineWidth=5;paint.round(ctx,left+2,top+2,w*b.side-4,h*b.side-4,8,null,state.shot==='kept'?'#588e73':'#fff0af');
  const corners=[[0,0,1,1],[w,0,-1,1],[0,h,1,-1],[w,h,-1,-1]];
  ctx.strokeStyle=state.shot==='kept'?'#448365':'#9b7334';ctx.lineWidth=6;ctx.lineCap='round';
  for(const [cx,cy,sx,sy] of corners){
    const x=left+cx*b.side+sx*6,y=top+cy*b.side+sy*6;
    ctx.beginPath();ctx.moveTo(x+sx*17,y);ctx.lineTo(x,y);ctx.lineTo(x,y+sy*17);ctx.stroke();
  }
  return {left,top,width:w*b.side,height:h*b.side};
}

function draw(ctx,level,state,map,ui={}) {
  const check=inspect(level,state);
  ctx.save();
  paint.round(ctx,417,205,788,389,24,'#e7dece');
  const frame=scene(ctx,level,state,map,check);
  const flash=feedback.latest(ui,'photoFlash');
  if(!ui.still && flash && flash.x===state.x && flash.y===state.y && flash.shot===state.shot && flash.turned===state.turned){
    ctx.save();ctx.globalAlpha*=.26*(1-flash.progress);paint.round(ctx,frame.left,frame.top,frame.width,frame.height,10,'#fffae4');ctx.restore();
  }
  paint.round(ctx,928,218,269,87,15,'#fff8e6');
  paint.text(ctx,'合影名单',983,258,22,'#566a79');
  level.wanted.forEach((mark,i)=>{
    const size=Math.min(59,165/level.wanted.length),x=1038+size/2+i*size;
    icon(ctx,mark,x,262,size*.86);
    if(state.shot==='miss'&&check.missing.includes(mark)){
      ctx.save();ctx.lineWidth=3;ctx.setLineDash([4,5]);paint.round(ctx,x-size*.48,231,size*.96,63,10,null,'#a67e45');ctx.restore();
    }
  });
  if(state.shot==='kept'){
    paint.round(ctx,949,337,227,195,9,'#fcf8e8','#9babb2');
    const [fw,fh]=dimensions(level,state.turned),unit=Math.min(184/fw,116/fh);
    const left=1062-fw*unit/2,top=357+(116-fh*unit)/2;
    paint.round(ctx,left-3,top-3,fw*unit+6,fh*unit+6,6,'#e4ecd5');
    for(const {object,x,y} of frameContents(level,state)) icon(ctx,object,left+(x-state.x+.5)*unit,top+(y-state.y+.5)*unit,unit*.83);
    paint.text(ctx,'合影拍好啦',1062,504,24,'#557663');
  }else{
    const [w,h]=dimensions(level,state.turned);
    for(const r of map.items){
      const [dx,dy]=directions[r.action.value];
      const blocked=state.x+dx<0||state.y+dy<0||state.x+dx+w>level.cols||state.y+dy+h>level.rows;
      ctx.save();if(blocked)ctx.globalAlpha*=.47;
      feedback.withItem(ctx,ui,r.index,r,()=>paint.button(ctx,r,r.label,36));ctx.restore();
    }
    for(const r of map.controls)paint.button(ctx,r,r.label,24,r.action.type==='snap');
  }
  ctx.restore();
}
module.exports={initial,valid,goal,count,update,instruction,layout,draw};

},
"src/domino-chain.js":function(require,module,exports){
const paint = require('./paint');
const {icon} = require('./icons');
const feedback = require('./feedback-draw');

function initial() {
  return {chain:[], selected:null, flipped:false, missed:false};
}
function goal(level) { return level.tiles.length; }
function count(level, state) { return state.chain.length; }
function oriented(level, index, flipped) {
  const [left,right] = level.tiles[index];
  return flipped ? [right,left] : [left,right];
}
function endMark(level, chain) {
  if (!chain.length) return level.startMark;
  const last = chain[chain.length - 1];
  return oriented(level,last.tile,last.flipped)[1];
}
function valid(level, state) {
  if (!state || Object.keys(state).length !== 4 || !Array.isArray(state.chain) ||
      state.chain.length > level.tiles.length || typeof state.flipped !== 'boolean' ||
      typeof state.missed !== 'boolean') return false;
  const inRange = i => Number.isInteger(i) && i >= 0 && i < level.tiles.length;
  const used = new Set();
  let mark = level.startMark;
  for (const entry of state.chain) {
    if (!entry || Object.keys(entry).length !== 2 || !inRange(entry.tile) ||
        typeof entry.flipped !== 'boolean' || used.has(entry.tile)) return false;
    const [incoming,outgoing] = oriented(level,entry.tile,entry.flipped);
    if (incoming !== mark) return false;
    used.add(entry.tile);
    mark = outgoing;
  }
  if (state.selected === null) return !state.flipped && !state.missed;
  if (!inRange(state.selected) || used.has(state.selected)) return false;
  return !state.missed || oriented(level,state.selected,state.flipped)[0] !== mark;
}
function update(level, state, action) {
  if (state.chain.length === level.tiles.length) return state;
  if (action.type === 'undo' && state.chain.length) {
    const last = state.chain[state.chain.length - 1];
    return {chain:state.chain.slice(0,-1),selected:last.tile,flipped:last.flipped,missed:false};
  }
  if (action.type === 'tile') {
    const index = action.index;
    if (!Number.isInteger(index) || index < 0 || index >= level.tiles.length ||
        state.chain.some(entry => entry.tile === index)) return state;
    return {...state,selected:state.selected === index ? null : index,flipped:false,missed:false};
  }
  if (state.selected === null) return state;
  if (action.type === 'flip') return {...state,flipped:!state.flipped,missed:false};
  if (action.type !== 'join') return state;
  const [left] = oriented(level,state.selected,state.flipped);
  if (left !== endMark(level,state.chain)) return state.missed ? state : {...state,missed:true};
  const entry = {tile:state.selected,flipped:state.flipped};
  return {chain:[...state.chain,entry],selected:null,flipped:false,missed:false};
}
function instruction(level, state) {
  if (state.missed) return '两头的图案不同。调个头，或换另一张牌。';
  if (state.selected !== null) return '看左边能不能接上，准备好就点接上。';
  return '看牌尾的图案，选一张接在后面。接不下去可以撤回。';
}
function layout(level) {
  const n = level.tiles.length, gap = 14;
  const width = Math.min(172, Math.floor((708 - gap*(n-1))/n));
  const left = 810 - (n*width+(n-1)*gap)/2;
  const items = level.tiles.map((_,index) => ({
    x:left+index*(width+gap),y:369,w:width,h:98,index,action:{type:'tile',index},
  }));
  const controls = ['flip','join','undo'].map((type,i) => ({
    x:504+i*211,y:499,w:193,h:78,index:100+i,action:{type},
  }));
  return {items,targets:[],controls};
}

function bone(ctx, pair, x, y, width, height, active, failed=false) {
  paint.round(ctx,x,y+4,width,height,12,'#b4a487');
  ctx.lineWidth=active?4:2;
  paint.round(ctx,x,y,width,height,12,active?'#ffe6a2':'#fff5d8',failed?'#bd775a':active?'#b39443':'#aa987b');
  ctx.strokeStyle='#cdbb98';ctx.lineWidth=2;ctx.beginPath();
  ctx.moveTo(x+width/2,y+6);ctx.lineTo(x+width/2,y+height-6);ctx.stroke();
  const size=Math.min(width*.39,height*.72);
  icon(ctx,pair[0],x+width*.25,y+height/2,size);
  icon(ctx,pair[1],x+width*.75,y+height/2,size);
}
function draw(ctx, level, state, map, ui) {
  const used = new Set(state.chain.map(item => item.tile));
  const done = state.chain.length === level.tiles.length;
  const width = Math.min(146,Math.floor(624/level.tiles.length)-8), gap=8;
  const x0=831-level.tiles.length*(width+gap)/2;
  ctx.save();paint.round(ctx,415,197,790,401,24,'#e7dcc4');
  paint.text(ctx,done?'骨牌接好啦！':'一样的图案，接在一起',811,220,24,'#685844');
  paint.round(ctx,x0-81,267,67,67,22,'#b8caaa');
  icon(ctx,level.startMark,x0-48,301,46);
  const recent = feedback.latest(ui,'dominoJoin');
  for (let i=0;i<level.tiles.length;i++) {
    const x=x0+i*(width+gap), placed=state.chain[i];
    if (placed) {
      const current=recent && recent.index===i && recent.tile===placed.tile && !ui.still;
      const y=266-(current?12*(1-feedback.ease(recent.progress)):0);
      bone(ctx,oriented(level,placed.tile,placed.flipped),x,y,width,67,false);
    } else {
      const next=i===state.chain.length;
      ctx.save();ctx.lineWidth=next?3:1.5;ctx.setLineDash([8,7]);
      paint.round(ctx,x,266,width,67,11,next?'#f7eacf':'#ddd0b7',next?'#aa865d':'#bdb19c');ctx.restore();
      if(next){ctx.save();ctx.globalAlpha*=.5;icon(ctx,endMark(level,state.chain),x+width*.25,300,39);ctx.restore();}
    }
  }
  if(done){
    paint.text(ctx,'✓',810,427,56,'#6c947a');
  }else{
    map.items.forEach(r=>{
      if(used.has(r.index)){
        paint.round(ctx,r.x,r.y,r.w,r.h,14,'#cfccb6');
        paint.text(ctx,'✓',r.x+r.w/2,r.y+r.h/2,35,'#75957a');
        return;
      }
      const active=state.selected===r.index;
      feedback.withItem(ctx,ui,r.index,r,()=>{
        bone(ctx,oriented(level,r.index,active&&state.flipped),r.x,r.y,r.w,r.h,active,active&&state.missed);
        if(active)paint.text(ctx,state.missed?'×':'✓',r.x+17,r.y+16,19,state.missed?'#a05248':'#638663');
      });
    });
    const labels=['调个头 ↔','接上 →','撤回'];
    for(const [i,r] of map.controls.entries()){
      const available=i===2?state.chain.length>0:state.selected!==null;
      ctx.save();if(!available)ctx.globalAlpha*=.48;paint.button(ctx,r,labels[i],26);ctx.restore();
    }
  }
  ctx.restore();
}
module.exports = {initial,valid,goal,count,update,instruction,layout,draw};

},
"src/ring-tower.js":function(require,module,exports){
// pegs[0] 是最小的环；每根柱子上最小的环总在最上方。
const p=require('./paint');
const fx=require('./feedback-draw');
const LIMIT=24;
const COLORS=['#f5c874','#86c2bd','#d49ca9'];

function initial(level) {
  return {pegs:level.startPegs.slice(),selected:null,history:[]};
}
function goal(level) {return level.startPegs.length;}
function count(level,state) {
  let settled=0;
  for(let i=state.pegs.length-1;i>=0 && state.pegs[i]===level.targetPeg;i--)settled++;
  return settled;
}
function won(level,state) {return count(level,state)===goal(level);}
function pegIndex(x) {return Number.isInteger(x)&&x>=0&&x<3;}
function transfer(pegs,from,to) {
  if(!pegIndex(from)||!pegIndex(to)||from===to)return null;
  const ring=pegs.indexOf(from),top=pegs.indexOf(to);
  if(ring<0||top!==-1&&ring>top)return null;
  const moved=pegs.slice();
  moved[ring]=to;
  return moved;
}
function same(a,b) {return a.length===b.length&&a.every((n,i)=>n===b[i]);}
function valid(level,state) {
  if(!state||Object.keys(state).length!==3||!Array.isArray(state.history)||state.history.length>LIMIT)return false;
  let prior=null;
  for(const pegs of [...state.history,state.pegs]) {
    if(!Array.isArray(pegs)||pegs.length!==goal(level)||!Array.from(pegs).every(pegIndex))return false;
    if(prior){
      const ring=prior.findIndex((peg,i)=>peg!==pegs[i]);
      if(ring===-1||prior.every(peg=>peg===level.targetPeg))return false;
      const moved=transfer(prior,prior[ring],pegs[ring]);
      if(!moved||!same(moved,pegs))return false;
    }
    prior=pegs;
  }
  return state.selected===null || (pegIndex(state.selected)&&state.pegs.includes(state.selected)&&!won(level,state));
}
function update(level,state,action) {
  if(!action||won(level,state))return state;
  if(action.type==='undo'&&state.history.length){
    return {pegs:state.history[state.history.length-1].slice(),selected:null,history:state.history.slice(0,-1)};
  }
  if(action.type==='reset'){
    return state.selected===null&&!state.history.length&&same(state.pegs,level.startPegs)?state:initial(level);
  }
  if(action.type!=='peg'||!pegIndex(action.index))return state;
  const peg=action.index;
  if(state.selected===null)return state.pegs.includes(peg)?{...state,selected:peg}:state;
  if(peg===state.selected)return {...state,selected:null};
  const moved=transfer(state.pegs,state.selected,peg);
  if(!moved)return state;
  return {pegs:moved,selected:null,history:[...state.history,state.pegs.slice()].slice(-LIMIT)};
}
function instruction(level,state) {
  if(won(level,state))return '套环都搬到星星柱啦！';
  return state.selected===null?'点一根柱子，拿起最上面的环。':'放到空柱或更大的环上。再点原柱可放回去。';
}
function layout() {
  const items=[465,700,935].map((x,index)=>({x,y:222,w:210,h:250,index,action:{type:'peg',index}}));
  return {items,targets:[],controls:[
    {x:540,y:505,w:210,h:76,index:90,label:'撤回一步',action:{type:'undo'}},
    {x:868,y:505,w:210,h:76,index:91,label:'重新搭塔',action:{type:'reset'}},
  ]};
}

function ringPos(pegs,ring,map) {
  const col=pegs[ring];
  const below=pegs.slice(ring+1).filter(peg=>peg===col).length;
  return {x:map.items[col].x+map.items[col].w/2,y:426-37*below};
}
function drawRing(ctx,rank,x,y,lifted,onPost=true) {
  const radius=42+rank*19;
  const color=COLORS[rank];
  ctx.save();ctx.lineWidth=2;
  p.round(ctx,x-radius,y-6,2*radius,27,13,color,lifted?'#786133':'#868d83');
  p.oval(ctx,x,y-4,radius-1,12,color);
  p.oval(ctx,x,y-5,14,5,'#897960');
  if(onPost)p.round(ctx,x-7,y-26,14,24,5,'#c59b72');
  if(lifted){p.oval(ctx,x-radius-8,y,4,4,'#be8d39');p.oval(ctx,x+radius+8,y,4,4,'#be8d39');}
  ctx.restore();
}
function draw(ctx,level,state,map,ui={}) {
  const done=won(level,state),goalPeg=level.targetPeg;
  const selected=state.pegs.indexOf(state.selected);
  const event=fx.latest(ui,'ringLift');
  const previous=state.history[state.history.length-1];
  const moving=!ui.still&&event&&previous&&state.selected===null&&
    previous[event.ring]===event.from&&state.pegs[event.ring]===event.to ? event.ring:-1;
  ctx.save();
  p.round(ctx,415,198,795,394,27,'#edf0dd');
  p.round(ctx,448,449,736,24,10,'#bd9a79');
  map.items.forEach(rect=>{
    const x=rect.x+rect.w/2;
    if(rect.index===state.selected)p.round(ctx,rect.x,rect.y+27,rect.w,197,17,'#fae9bc','#e6c579');
    if(rect.index===goalPeg){
      p.round(ctx,rect.x+5,444,rect.w-10,18,7,'#e8bf63');
      p.star(ctx,x,243,27,'#f5c766',true);
    }else p.oval(ctx,x,252,9,9,'#e0d5b7');
    p.round(ctx,x-9,275,18,173,8,'#c6a078','#a88260');
    p.round(ctx,x-72,441,144,12,5,rect.index===goalPeg?'#e1b551':'#b9987e');
  });
  for(let ring=state.pegs.length-1;ring>=0;ring--){
    if(ring===moving)continue;
    const pos=ringPos(state.pegs,ring,map);
    drawRing(ctx,ring,pos.x,pos.y-(ring===selected?26:0),ring===selected);
  }
  if(moving>=0){
    const a=ringPos(previous,moving,map),b=ringPos(state.pegs,moving,map);
    const phase=fx.ease(event.progress);
    drawRing(ctx,moving,a.x+(b.x-a.x)*phase,a.y+(b.y-a.y)*phase-78*Math.sin(Math.PI*phase),false,false);
  }
  if(done){
    p.star(ctx,765,532,24,'#efc465');
    p.text(ctx,'星塔搭好啦',865,532,28,'#61745e');
  }else{
    map.controls.forEach(rect=>p.button(ctx,rect,rect.label,24));
  }
  ctx.restore();
}
module.exports={initial,valid,goal,count,update,instruction,layout,draw};

},
"src/ribbon-cut.js":function(require,module,exports){
const p = require('./paint');
const fx = require('./feedback-draw');

const INK = '#654853';
const CREAM = '#fff6de';

function initial() {
  return {cuts:[], result:'plan'};
}

function lengths(level, cuts) {
  return [...cuts, level.units].map((end, i) => end - (i ? cuts[i-1] : 0));
}

function matches(level, cuts) {
  if (cuts.length + 1 !== level.orderLengths.length) return false;
  const actual = lengths(level,cuts).sort((a,b) => a-b);
  const order = [...level.orderLengths].sort((a,b) => a-b);
  return actual.every((value,i) => value === order[i]);
}

function valid(level, state) {
  if (!state || Object.keys(state).length !== 2 || !Array.isArray(state.cuts)) return false;
  const {cuts, result} = state;
  if (!Array.from(cuts).every((n,i) => Number.isInteger(n) && n > (i ? cuts[i-1] : 0) && n < level.units)) return false;
  if (result === 'plan') return true;
  if (result === 'done') return matches(level,cuts);
  return result === 'retry' && cuts.length > 0 && !matches(level,cuts);
}

function goal() { return 1; }
function count(level, state) { return Number(state.result === 'done'); }

function update(level, state, action) {
  if (state.result === 'done' || !action) return state;
  const index = action.index;
  if (action.type === 'notch' && Number.isInteger(index) && index > 0 && index < level.units) {
    const cuts = state.cuts.includes(index) ? state.cuts.filter(n => n !== index)
      : [...state.cuts,index].sort((a,b) => a-b);
    return {cuts,result:'plan'};
  }
  if (action.type !== 'cut' || !state.cuts.length) return state;
  const result = matches(level,state.cuts) ? 'done' : 'retry';
  return result === state.result ? state : {...state,result};
}

function instruction(level, state) {
  if (state.result === 'done') return '剪好啦！每一段都找到了自己的小样。';
  if (state.result === 'retry') return '看看还缺哪一段，点一下原来的剪口就能拿掉。';
  return '照着小样点剪口，再剪一剪。';
}

function measure(level) {
  const unit = Math.min(100, 638 / level.units);
  return {unit, left:810 - level.units * unit / 2};
}

function layout(level) {
  const {unit,left} = measure(level);
  return {
    items:Array.from({length:level.units-1}, (_,i) => {
      const index=i+1, w=Math.min(86,unit-6);
      return {x:left+index*unit-w/2,y:351,w,h:114,index,action:{type:'notch',index}};
    }),
    controls:[{x:961,y:487,w:215,h:77,index:100,label:'剪一剪',action:{type:'cut'}}],
    targets:[],
  };
}

function ribbon(ctx, x, y, length, unit, height, color) {
  const width = length*unit;
  p.round(ctx,x,y+3,width,height,4,'#d9c3aa');
  p.round(ctx,x,y,width,height,4,color);
  ctx.strokeStyle='#fff1d2'; ctx.lineWidth=2; ctx.setLineDash([4,6]);
  ctx.beginPath(); ctx.moveTo(x+3,y+5); ctx.lineTo(x+width-3,y+5);
  ctx.moveTo(x+3,y+height-5); ctx.lineTo(x+width-3,y+height-5); ctx.stroke();
  ctx.setLineDash([]);
  for (let i=0; i<length; i++) {
    const center=x+(i+.5)*unit, middle=y+height/2;
    p.oval(ctx,center,middle-2,4,5,CREAM);
    p.oval(ctx,center-3,middle+1,4,3,CREAM);
    p.oval(ctx,center+3,middle+1,4,3,CREAM);
    p.oval(ctx,center,middle,2,2,INK);
  }
}

function pieces(ctx, level, segments, y, height, gap, matchMarks) {
  const {unit} = measure(level);
  let x=810-(level.units*unit+(segments.length-1)*gap)/2;
  const remaining = [...level.orderLengths];
  segments.forEach(length => {
    ribbon(ctx,x,y,length,unit,height,level.ribbonColor);
    if (matchMarks) {
      const match=remaining.indexOf(length);
      if (match>=0) remaining.splice(match,1);
      p.text(ctx,match>=0?'✓':'↔',x+length*unit/2,y+height+15,21,match>=0?'#466c54':'#915c43');
    }
    x+=length*unit+gap;
  });
}

function scissors(ctx, x, y, active) {
  const color = active ? '#624355' : '#856e70';
  ctx.strokeStyle=color; ctx.lineWidth=3; ctx.lineCap='round';
  ctx.beginPath(); ctx.moveTo(x-10,y-9); ctx.lineTo(x+7,y+5);
  ctx.moveTo(x+10,y-9); ctx.lineTo(x-7,y+5); ctx.stroke();
  for (const dx of [-8,8]) {
    ctx.beginPath(); ctx.arc(x+dx,y+8,4,0,Math.PI*2); ctx.stroke();
  }
}

function draw(ctx, level, state, map, ui) {
  const {unit,left}=measure(level);
  const done=state.result==='done';
  const retry=state.result==='retry';
  ctx.save();
  p.round(ctx,415,205,795,385,20,'#eee1d1');
  p.round(ctx,430,215,765,110,15,'#fff7e9');
  p.text(ctx,'要剪成这样',810,237,24,INK);
  pieces(ctx,level,level.orderLengths,266,34,18,false);
  p.text(ctx,done?'剪好的彩带':'我的彩带',810,344,24,INK);
  if (done) {
    const burst=fx.latest(ui,'ribbonSnip');
    const progress=(!ui.still && burst && burst.result==='done') ? burst.progress : 1;
    pieces(ctx,level,lengths(level,state.cuts),385,56,6+16*progress,true);
    p.text(ctx,'每份小样都配齐了',810,514,30,'#496d58');
  } else {
    ribbon(ctx,left,365,level.units,unit,54,level.ribbonColor);
    map.items.forEach(rect => {
      const active=state.cuts.includes(rect.index), x=rect.x+rect.w/2;
      ctx.strokeStyle=active?'#513d49':'#725b63'; ctx.lineWidth=active?4:2;
      ctx.setLineDash(active?[5,3]:[3,5]); ctx.beginPath();
      ctx.moveTo(x,362); ctx.lineTo(x,420); ctx.stroke(); ctx.setLineDash([]);
      p.round(ctx,x-21,421,42,37,11,active?'#ffd37f':'#fffaec',active?'#a97e3c':'#cbb9a3');
      scissors(ctx,x,439,active);
    });
    if (retry) {
      const preview = lengths(level,state.cuts);
      let x=left;
      const remaining=[...level.orderLengths];
      preview.forEach(length => {
        const match=remaining.indexOf(length);
        if(match>=0) remaining.splice(match,1);
        const width=length*unit;
        const color=match>=0?'#466c54':'#915c43';
        p.round(ctx,x+3,467,width-6,5,2,color);
        p.round(ctx,x+width/2-14,456,28,27,8,'#fff8ec');
        p.text(ctx,match>=0?'✓':'↔',x+width/2,470,21,color);
        x+=width;
      });
      p.text(ctx,'换个剪口，再试试',676,525,25,INK);
    } else {
      p.text(ctx,'再点同一个剪口就能取掉',676,525,25,INK);
    }
    p.button(ctx,map.controls[0],'剪一剪',29,Boolean(state.cuts.length));
  }
  ctx.restore();
}

module.exports = {initial,valid,goal,count,update,instruction,layout,draw};

},
"src/shadow-stage.js":function(require,module,exports){
const p = require('./paint');

// 影偶到灯的距离，以灯到幕布的距离为一个单位。
const DISTANCE = [0.40, 0.57, 0.80];
const INK = '#49445b';
const NAME = {rabbit:'小兔', cat:'小猫', duck:'小鸭'};

function initial(level) {
  return {cue:0, depth:level.startDepth, lane:level.startLane, result:'adjust'};
}
function goal(level) { return level.cues.length; }
function count(level, state) { return state.cue; }
function aligned(target, state) {
  return state.depth === target.depth && state.lane === target.lane;
}
function valid(level, state) {
  if (!state || Object.keys(state).length !== 4) return false;
  const {cue, depth, lane, result} = state;
  if (!Number.isInteger(depth) || depth < 0 || depth >= level.depths) return false;
  if (!Number.isInteger(lane) || Math.abs(lane) > (level.sideways ? 1 : 0)) return false;
  if (!Number.isInteger(cue) || cue < 0 || cue > level.cues.length) return false;
  if (cue === level.cues.length) return result === 'done' && aligned(level.cues[cue-1],state);
  return result === 'adjust' || (result === 'retry' && !aligned(level.cues[cue],state));
}
function update(level, state, action) {
  if (!action || state.result === 'done') return state;
  if (action.type === 'perform') {
    if (!aligned(level.cues[state.cue],state)) {
      return state.result === 'retry' ? state : {...state,result:'retry'};
    }
    const cue = state.cue+1;
    return {...state,cue,result:cue === level.cues.length ? 'done' : 'adjust'};
  }
  if (action.delta !== -1 && action.delta !== 1) return state;
  if (action.type === 'depth') {
    const depth = state.depth+action.delta;
    if (depth >= 0 && depth < level.depths) return {...state,depth,result:'adjust'};
  }
  if (action.type === 'side' && level.sideways) {
    const lane = state.lane+action.delta;
    if (Math.abs(lane) <= 1) return {...state,lane,result:'adjust'};
  }
  return state;
}
function instruction(level, state) {
  if (state.result === 'done') return '影子戏演好啦！';
  const cue = level.cues[state.cue];
  if (aligned(cue,state)) return '轮廓合上啦，点开演！';
  if (state.result === 'retry') {
    if (state.depth !== cue.depth) return state.depth > cue.depth ? '影子还小，往灯边挪一挪。' : '影子还大，往幕布边挪一挪。';
    return state.lane < cue.lane ? '大小正好，再向右边挪一挪。' : '大小正好，再向左边挪一挪。';
  }
  return '挪动'+NAME[cue.puppet]+'，让影子套进金色轮廓。';
}
function layout(level) {
  const buttons = [
    {label:'靠近灯', action:{type:'depth',delta:-1}},
    {label:'靠近幕', action:{type:'depth',delta:1}}
  ];
  if (level.sideways) buttons.push(
    {label:'向左',action:{type:'side',delta:-1}},
    {label:'向右',action:{type:'side',delta:1}}
  );
  const w = level.sideways ? 126 : 180;
  const x = level.sideways ? 441 : 520;
  return {
    items:buttons.map((button,index)=>({...button,index,x:x+index*(w+11),y:492,w,h:77})),
    controls:[{index:100,label:'开演',action:{type:'perform'},x:level.sideways?1005:931,y:492,w:172,h:77}],
    targets:[]
  };
}

// 同一条闭合剪纸外形用于实体、投影和要对齐的描边。
function silhouette(ctx, puppet) {
  ctx.beginPath();
  if (puppet === 'rabbit') {
    ctx.moveTo(-.65,.48);
    ctx.bezierCurveTo(-.88,.11,-.75,-.20,-.46,-.32);
    ctx.bezierCurveTo(-.80,-1.29,-.33,-1.33,-.14,-.40);
    ctx.bezierCurveTo(-.01,-.49,.04,-.46,.12,-.43);
    ctx.bezierCurveTo(.23,-1.36,.73,-1.28,.43,-.32);
    ctx.bezierCurveTo(.85,-.15,.88,.55,.46,.72);
    ctx.bezierCurveTo(.16,.92,-.36,.86,-.65,.48);
  } else if (puppet === 'cat') {
    ctx.moveTo(-.68,-.12); ctx.lineTo(-.74,-.92); ctx.lineTo(-.21,-.55);
    ctx.quadraticCurveTo(0,-.61,.22,-.55);
    ctx.lineTo(.73,-.92); ctx.lineTo(.67,-.10);
    ctx.bezierCurveTo(1.02,.56,.49,.82,0,.84);
    ctx.bezierCurveTo(-.56,.82,-.93,.52,-.68,-.12);
  } else {
    ctx.moveTo(-.84,.02); ctx.quadraticCurveTo(-.56,.31,-.15,.14);
    ctx.bezierCurveTo(-.28,-.65,.50,-.95,.63,-.40);
    ctx.lineTo(.94,-.32); ctx.lineTo(.66,-.18);
    ctx.bezierCurveTo(.58,.84,-.73,.98,-.84,.02);
  }
  ctx.closePath();
}
function puppet(ctx, kind, x, y, size, outline=false, matched=false) {
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(size,size);
  silhouette(ctx,kind);
  if (outline) {
    ctx.lineJoin='round';
    ctx.strokeStyle='#fff8dc'; ctx.lineWidth=8/size; ctx.stroke();
    ctx.strokeStyle=matched?'#438367':'#b46d27'; ctx.lineWidth=3.5/size;
    if (!matched) ctx.setLineDash([9/size,6/size]);
    ctx.stroke();
  } else {
    ctx.fillStyle=INK; ctx.fill();
  }
  ctx.restore();
}
function frame(ctx, level, state, cue, match) {
  p.round(ctx,435,217,463,246,17,'#916673');
  p.round(ctx,445,227,443,220,15,'#fff2cd');
  p.round(ctx,445,228,20,220,8,'#c48487');
  p.round(ctx,868,228,20,220,8,'#c48487');
  const title=level.cues.length>1 ? '第'+(Math.min(state.cue+1,level.cues.length))+'幕 · '+NAME[cue.puppet] : NAME[cue.puppet]+'的幕布';
  p.text(ctx,title,666,253,22,'#775a64');
  const depth=DISTANCE[state.depth], target=DISTANCE[cue.depth];
  puppet(ctx,cue.puppet,666+state.lane*32/depth,350,28/depth);
  puppet(ctx,cue.puppet,666+cue.lane*32/target,350,28/target,true,match);
  if (match) p.text(ctx,'✓',842,421,30,'#438367');
}
function lampView(ctx, level, state, cue) {
  p.round(ctx,914,217,273,246,17,'#ddd5dc');
  p.text(ctx,'从上面看',1050,252,22,INK);
  const lampX=938, lampY=355, screenX=1162;
  const fraction=DISTANCE[state.depth];
  const x=lampX+(screenX-lampX)*fraction;
  const offset=state.lane*12;
  const endY=lampY+offset/fraction;
  const radius=14/fraction;
  ctx.fillStyle='#fff1bb';ctx.beginPath();ctx.moveTo(lampX,lampY);
  ctx.lineTo(screenX,endY-radius);ctx.lineTo(screenX,endY+radius);ctx.closePath();ctx.fill();
  p.round(ctx,screenX-3,281,6,131,3,'#877684');
  p.round(ctx,screenX-4,endY-radius,8,2*radius,4,INK);
  p.round(ctx,lampX-10,lampY-11,12,22,5,'#967d63');p.oval(ctx,lampX,lampY,6,11,'#ffcd68');
  for (const d of DISTANCE.slice(0,level.depths)) p.oval(ctx,lampX+(screenX-lampX)*d,389,4,4,'#9d8d9a');
  p.round(ctx,x-2,lampY+offset+5,4,22,2,'#ab8067');
  puppet(ctx,cue.puppet,x,lampY+offset,14);
  p.text(ctx,'灯',943,432,21,INK);p.text(ctx,'幕',1161,432,21,INK);
}
function draw(ctx, level, state, map) {
  const done=state.result==='done';
  const cue=level.cues[Math.min(state.cue,level.cues.length-1)];
  const match=aligned(cue,state);
  ctx.save();
  p.round(ctx,415,198,795,394,24,'#efe5de');
  frame(ctx,level,state,cue,match);
  lampView(ctx,level,state,cue);
  if (done) {
    p.star(ctx,682,527,22,'#efc36a');
    p.text(ctx,'影子戏演好啦',846,528,30,INK);
  } else {
    for (const button of map.items) {
      const enabled=button.action.type==='depth'
        ? state.depth+button.action.delta>=0 && state.depth+button.action.delta<level.depths
        : Math.abs(state.lane+button.action.delta)<=1;
      ctx.save();
      if (!enabled) ctx.globalAlpha*=.54;
      p.button(ctx,button,button.label,26);
      ctx.restore();
    }
    p.button(ctx,map.controls[0],'开演',30,match);
  }
  ctx.restore();
}
module.exports={initial,valid,goal,count,update,instruction,layout,draw};

},
"src/moon-ferry.js":function(require,module,exports){
const p = require('./paint');
const {icon} = require('./icons');
const fx = require('./feedback-draw');

const BOAT = 2;
const INK = '#395b68';
const reachable = new WeakMap();

function initial(level) {
  return {dock:0, spots:level.passengers.map(passenger => passenger.from)};
}
function goal(level) {return level.passengers.length;}
function count(level, state) {
  return state.spots.filter((spot, i) => spot === 1-level.passengers[i].from).length;
}
function seats(level, spots) {
  const occupied = [];
  spots.forEach((spot, i) => {
    if (spot === BOAT) for (let n=0; n<level.passengers[i].seats; n++) occupied.push(i);
  });
  return occupied;
}
function canSail(level, state) {
  return state.spots.includes(BOAT) || level.passengers.some((p, i) => p.from !== state.dock && state.spots[i] === p.from);
}
function update(level, state, action) {
  if (!action || count(level,state) === goal(level)) return state;
  if (action.type === 'reset') return initial(level);
  if (action.type === 'sail') {
    if (!canSail(level,state)) return state;
    const dock = 1-state.dock;
    return {dock, spots:state.spots.map(spot => spot === BOAT ? dock : spot)};
  }
  if (!Number.isInteger(action.index)) return state;
  const aboard = seats(level,state.spots);
  let i = action.index;
  if (action.type === 'seat') {
    if (action.dock !== state.dock || i < 0 || i >= aboard.length) return state;
    i = aboard[i];
  } else if (action.type !== 'passenger') return state;
  const passenger = level.passengers[i];
  if (!passenger || passenger.from !== state.dock) return state;
  const remove = state.spots[i] === BOAT;
  if (!remove && (state.spots[i] !== state.dock || aboard.length+passenger.seats > level.capacity)) return state;
  const spots = state.spots.slice();
  spots[i] = remove ? state.dock : BOAT;
  return {dock:state.dock, spots};
}

function key(state) {return state.dock + ':' + state.spots.join(',');}
function valid(level, state) {
  if (!state || Object.keys(state).length !== 2 || ![0,1].includes(state.dock) ||
      !Array.isArray(state.spots) || state.spots.length !== goal(level) ||
      !Array.from(state.spots).every(spot => [0,1,BOAT].includes(spot))) return false;
  if (!reachable.has(level)) {
    const start = initial(level);
    const seen = new Set([key(start)]), queue = [start];
    const actions = [...level.passengers.map((_,index) => ({type:'passenger',index})),{type:'sail'}];
    for (const s of queue) for (const action of actions) {
      const next = update(level,s,action), id = key(next);
      if (!seen.has(id)) {seen.add(id);queue.push(next);}
    }
    reachable.set(level,seen);
  }
  return reachable.get(level).has(key(state));
}

function instruction(level,state) {
  if (count(level,state) === goal(level)) return '到家啦！小伙伴都在自己的岸上。';
  const occupied = seats(level,state.spots).length;
  if (occupied === level.capacity) return '坐满啦！点开船；点船上伙伴可以下船。';
  if (occupied) return '还有一个座位，也可以现在开船。';
  if (!level.passengers.some((p,i) => p.from === state.dock && state.spots[i] === p.from)) return '这边都送到了，开空船去另一岸接人吧。';
  return '点这边岸上的伙伴，让它坐上船。';
}

const BANK_X = [506,1111];
const FERRY_X = [704,913];
function bankRect(level, dock, i) {
  const small = level.passengers.length <= 2;
  const x = BANK_X[dock]+(small?0:(i%2===0?-45:45));
  const y = level.passengers.length===1?366:small?310+i*105:310+Math.floor(i/2)*105;
  return {x:x-42,y:y-42,w:84,h:84};
}
function layout(level) {
  const items = level.passengers.map((p,index) => ({
    ...bankRect(level,p.from,index),index,action:{type:'passenger',index}
  }));
  for (let dock=0; dock<2; dock++) for (let seat=0; seat<level.capacity; seat++) {
    const x = FERRY_X[dock]+(seat-(level.capacity-1)/2)*91;
    items.push({x:x-45.5,y:309,w:91,h:112,index:10+dock*level.capacity+seat,action:{type:'seat',dock,index:seat}});
  }
  return {items, targets:[], controls:[
    {x:503,y:496,w:203,h:80,index:100,label:'重新接',action:{type:'reset'}},
    {x:825,y:496,w:275,h:80,index:101,label:'开船',action:{type:'sail'}},
  ]};
}

function drawBank(ctx, level, spots, dock, activeDock) {
  const x=BANK_X[dock];
  p.round(ctx,x-95,214,190,258,26,activeDock===dock?'#e4edc9':'#e5ead4');
  icon(ctx,dock===0?'flower':'moon',x-48,245,39);
  p.text(ctx,dock===0?'花岸':'月牙岸',x+18,246,23,INK);
  level.passengers.forEach((passenger,i) => {
    const delivered = dock !== passenger.from && spots[i] === dock;
    const waiting = dock === passenger.from && spots[i] !== 1-dock;
    if (!delivered && !waiting) return;
    const r=bankRect(level,dock,i), cx=r.x+r.w/2,cy=r.y+r.h/2;
    p.round(ctx,r.x+2,r.y+2,r.w-4,r.h-4,16,delivered?'#d2e6c8':spots[i]===BOAT?'#d6e2d0':'#fff9e8');
    if (spots[i] === BOAT) {
      p.text(ctx,'已上船',cx,cy,18,'#50756c');
      return;
    }
    icon(ctx,passenger.icon,cx,cy-3,passenger.seats===2?68:57);
    if (delivered) {
      p.oval(ctx,cx+27,cy+22,12,12,'#548663');
      p.text(ctx,'✓',cx+27,cy+22,17,'white');
    } else {
      for (let n=0;n<passenger.seats;n++) p.round(ctx,cx+(n-(passenger.seats-1)/2)*15-5,cy+27,10,8,3,'#ac8351');
    }
  });
}

function drawBoat(ctx, level, spots, x, wave) {
  const aboard=seats(level,spots);
  p.oval(ctx,x,432+wave,109,9,'#87bdc4');
  p.round(ctx,x-84,353,168,52,16,'#fff0cc','#c59f72');
  for (let n=0; n<level.capacity; n++) {
    const cx=x+(n-(level.capacity-1)/2)*91;
    p.round(ctx,cx-34,358,68,46,13,'#daba82','#b59467');
    if (aboard[n] === undefined) p.oval(ctx,cx,378,7,6,'#fff0ce');
  }
  for (let n=0; n<aboard.length;) {
    const passenger=level.passengers[aboard[n]], span=passenger.seats;
    const cx=x+(n+(span-1)/2-(level.capacity-1)/2)*91;
    icon(ctx,passenger.icon,cx,358+wave,span===2?96:69);
    n+=span;
  }
  ctx.beginPath(); ctx.moveTo(x-106,397+wave); ctx.lineTo(x+106,397+wave);
  ctx.quadraticCurveTo(x+86,437+wave,x+58,439+wave);ctx.lineTo(x-60,439+wave);
  ctx.quadraticCurveTo(x-88,437+wave,x-106,397+wave);ctx.closePath();ctx.fillStyle='#ba795d';ctx.fill();
  p.round(ctx,x-104,395+wave,208,10,5,'#e6ae72');
  p.oval(ctx,x,418+wave,14,14,'#fff5d7');p.oval(ctx,x,418+wave,8,8,'#bb815f');
}
function draw(ctx,level,state,map,ui={}) {
  const done=count(level,state)===goal(level);
  const event=fx.latest(ui,'ferrySail');
  const sailing=event && !ui.still && event.to===state.dock &&
    Array.isArray(event.after) && event.after.every((v,i)=>v===state.spots[i]);
  const progress=sailing?fx.ease(event.progress):1;
  const moving=sailing && progress<1;
  const shown=moving?event.before:state.spots;
  const x=moving?FERRY_X[event.from]+(FERRY_X[event.to]-FERRY_X[event.from])*progress:FERRY_X[state.dock];
  ctx.save();
  p.round(ctx,404,198,808,389,25,'#dceced');
  p.round(ctx,597,217,425,250,37,'#aed8dd');
  for (let row=0;row<3;row++) for (let col=0;col<4;col++) {
    const rippleX=620+col*98+(row%2)*16;
    p.round(ctx,rippleX,297+row*68,39,4,2,'#c8e5e5');
  }
  drawBank(ctx,level,shown,0,state.dock);
  drawBank(ctx,level,shown,1,state.dock);
  const dockEdge=state.dock===0?597:975;
  p.round(ctx,dockEdge,413,49,10,4,'#ca9c70');
  p.text(ctx,moving?'小船过河啦':level.passengers.some(v=>v.seats===2)?'小熊要坐两个座位':'小船有两个座位',811,250,24,INK);
  drawBoat(ctx,level,shown,x,moving?Math.sin(progress*Math.PI*2)*3:0);
  if (done) {
    p.text(ctx,'伙伴们到家啦',811,535,32,INK);
  } else {
    p.button(ctx,map.controls[0],map.controls[0].label,24);
    p.button(ctx,map.controls[1],state.dock===0?'开往月牙岸  →':'←  开往花岸',28,canSail(level,state));
  }
  ctx.restore();
}
module.exports = {initial,valid,goal,count,update,instruction,layout,draw};

},
"src/paper-fold.js":function(require,module,exports){
const p = require('./paint');
const fx = require('./feedback-draw');

function initial() { return {folds:[], punches:[], result:'work'}; }
function goal() { return 1; }
function count(level, state) { return Number(state.result === 'done'); }

function foldedCell(level, folds, index) {
  const col=index%level.cols, row=Math.floor(index/level.cols);
  const x=folds.includes('x') ? Math.min(col,level.cols-1-col) : col;
  const y=folds.includes('y') ? Math.min(row,level.rows-1-row) : row;
  return y*level.cols+x;
}
function matches(level, folds, punches) {
  for(let i=0;i<level.cols*level.rows;i++){
    if(punches.includes(foldedCell(level,folds,i)) !== level.targetHoles.includes(i)) return false;
  }
  return true;
}
function canFold(level,state,axis) {
  return !state.punches.length && state.folds.length < level.maxFolds &&
    level.axes.includes(axis) && !state.folds.includes(axis);
}
function valid(level,state) {
  if(!state || Object.keys(state).length!==3)return false;
  const {folds,punches,result}=state;
  if(!Array.isArray(folds)||folds.length>level.maxFolds||
      !Array.from(folds).every(a=>level.axes.includes(a))||new Set(folds).size!==folds.length)return false;
  if(!Array.isArray(punches)||punches.length>level.maxPunches||(!folds.length&&punches.length))return false;
  if(!Array.from(punches).every((v,i)=>Number.isInteger(v)&&v>=0&&v<level.cols*level.rows&&
      foldedCell(level,folds,v)===v&&(!i||punches[i-1]<v)))return false;
  if(result==='work')return true;
  if(!punches.length)return false;
  return result === (matches(level,folds,punches)?'done':'retry');
}
function update(level,state,action) {
  if(!action || state.result==='done')return state;
  if(action.type==='reset')return state.folds.length ? initial() : state;
  if(action.type==='unfold'){
    if(state.result==='retry')return {...state,result:'work'};
    if(!state.punches.length)return state;
    return {...state,result:matches(level,state.folds,state.punches)?'done':'retry'};
  }
  if(state.result!=='work')return state;
  if(action.type==='fold' && canFold(level,state,action.axis)){
    return {...state,folds:[...state.folds,action.axis]};
  }
  const i=action.index;
  if(action.type!=='punch'||!state.folds.length||!Number.isInteger(i)||i<0||
      i>=level.cols*level.rows||foldedCell(level,state.folds,i)!==i)return state;
  if(state.punches.includes(i))return {...state,punches:state.punches.filter(n=>n!==i)};
  if(state.punches.length>=level.maxPunches)return state;
  return {...state,punches:[...state.punches,i].sort((a,b)=>a-b)};
}
function instruction(level,state) {
  if(state.result==='done')return '展开啦！花孔和小样一样。';
  if(state.result==='retry')return '看看两张花窗，折回去改改孔，也可以重折。';
  if(!state.folds.length)return '先选折法，把纸叠起来。';
  if(!state.punches.length)return canFold(level,state,'x')||canFold(level,state,'y') ?
    '可以再折一次，也可以点圆点打孔。' : '点折好的纸，在圆点上打孔。';
  return '点展开看花；再点同一个孔可以取回。';
}

function layout(level) {
  const size=level.rows===2&&level.cols===2?114:level.rows===2?91:69;
  const left=654-level.cols*size/2, top=367-level.rows*size/2;
  const items=Array.from({length:level.rows*level.cols},(_,index)=>({
    index, x:left+index%level.cols*size, y:top+Math.floor(index/level.cols)*size,
    w:size, h:size, action:{type:'punch',index}
  }));
  const buttons=level.axes.map(axis=>({label:axis==='x'?'左右对折':'上下对折',action:{type:'fold',axis}}));
  buttons.push({label:'重折',action:{type:'reset'}},{label:'展开看花',action:{type:'unfold'}});
  const gap=14, width=level.axes.length===1?207:166, start=810-(buttons.length*width+(buttons.length-1)*gap)/2;
  const controls=buttons.map((b,i)=>({...b,index:100+i,x:start+i*(width+gap),y:520,w:width,h:68}));
  return {items,controls,targets:[]};
}

const INK='#624552', PAPER='#d58782', EDGE='#bb6f70', WINDOW='#fff3c8';
function hole(ctx,x,y,r,sx=1,sy=1) {
  ctx.save();ctx.translate(x,y);ctx.scale(sx,sy);
  p.oval(ctx,0,0,r*.97,r*.97,'#b36d6c');
  for(let i=0;i<4;i++){
    ctx.rotate(Math.PI/2);p.oval(ctx,0,-r*.43,r*.48,r*.59,WINDOW);
  }
  p.oval(ctx,0,0,r*.43,r*.43,WINDOW);ctx.restore();
}
function dashed(ctx,x1,y1,x2,y2) {
  ctx.save();ctx.strokeStyle='#925b69';ctx.lineWidth=2;ctx.setLineDash([6,6]);
  ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();ctx.restore();
}
function foldButton(ctx,button) {
  const x=button.x+15,y=button.y+button.h/2-18;
  p.button(ctx,button,'',24);
  p.round(ctx,x,y,42,36,3,'#e7ab9b');
  ctx.save();
  ctx.translate(x+21,y+18);
  if(button.action.axis==='y')ctx.rotate(Math.PI/2);
  dashed(ctx,0,-15,0,15);
  ctx.strokeStyle='#714959';ctx.lineWidth=3;ctx.lineCap='round';ctx.lineJoin='round';
  ctx.beginPath();ctx.moveTo(13,4);ctx.quadraticCurveTo(8,-11,-11,-1);
  ctx.lineTo(-5,-8);ctx.moveTo(-11,-1);ctx.lineTo(-2,0);ctx.stroke();
  ctx.restore();
  p.text(ctx,button.label,button.x+button.w/2+23,button.y+button.h/2,23,INK);
}
function target(ctx,level) {
  const size=Math.min(61,250/level.cols,222/level.rows);
  const w=level.cols*size,h=level.rows*size,x=1030-w/2,y=367-h/2;
  p.round(ctx,x-7,y-7,w+14,h+14,8,'#bd9983');
  p.round(ctx,x,y,w,h,3,PAPER);
  for(let i=0;i<level.cols*level.rows;i++){
    const cx=x+(i%level.cols+.5)*size,cy=y+(Math.floor(i/level.cols)+.5)*size;
    if(level.targetHoles.includes(i))hole(ctx,cx,cy,size*.27);
    else p.oval(ctx,cx,cy,3,3,'#b87273');
  }
}
function axisPosition(n,length,folds,axis,progress) {
  const step=folds.indexOf(axis);
  if(step<0 || n<length/2)return {center:n+.5,scale:1};
  // 最后折上的纸层先展开，先显示折痕处的窄边，再翻至另一半。
  const t=Math.max(0,Math.min(1,progress*folds.length-(folds.length-1-step)));
  const scale=-Math.cos(t*Math.PI);
  return {center:length/2+(n+.5-length/2)*scale,scale:Math.abs(scale)};
}
function sheet(ctx,level,state,map,progress,isOpen) {
  const r=map.items[0],size=r.w,w=level.cols*size,h=level.rows*size;
  p.round(ctx,r.x-4,r.y-4,w+8,h+8,5,'#d9c6bd');
  p.round(ctx,r.x,r.y,w,h,3,'#ede3d9');
  const folds=state.folds;
  const cols=level.cols/(folds.includes('x')?2:1), rows=level.rows/(folds.includes('y')?2:1);
  if(!isOpen||progress===0){
    if(folds.length){
      p.round(ctx,r.x-2,r.y-3,cols*size+6,rows*size+8,4,EDGE);
      if(folds.length===2)p.round(ctx,r.x-3,r.y-5,cols*size+6,rows*size+8,4,'#b97978');
    }
    p.round(ctx,r.x,r.y,cols*size,rows*size,3,PAPER);
    for(const item of map.items){
      if(foldedCell(level,folds,item.index)!==item.index)continue;
      const x=item.x+size/2,y=item.y+size/2;
      if(state.punches.includes(item.index))hole(ctx,x,y,size*.27);
      else p.oval(ctx,x,y,folds.length?10:4,folds.length?10:4,folds.length?'#f2c0b2':'#b87273');
    }
    if(!folds.includes('x')&&level.axes.includes('x'))dashed(ctx,r.x+w/2,r.y,r.x+w/2,r.y+rows*size);
    if(!folds.includes('y')&&level.axes.includes('y'))dashed(ctx,r.x,r.y+h/2,r.x+cols*size,r.y+h/2);
    return;
  }
  for(const item of map.items){
    const x=axisPosition(item.index%level.cols,level.cols,folds,'x',progress);
    const y=axisPosition(Math.floor(item.index/level.cols),level.rows,folds,'y',progress);
    const cx=r.x+x.center*size,cy=r.y+y.center*size;
    ctx.fillStyle=PAPER;
    ctx.fillRect(cx-x.scale*size/2,cy-y.scale*size/2,x.scale*size+.3,y.scale*size+.3);
    if(state.punches.includes(foldedCell(level,folds,item.index)))hole(ctx,cx,cy,size*.27,x.scale,y.scale);
    else p.oval(ctx,cx,cy,3*x.scale,3*y.scale,'#b87273');
  }
  if(progress===1){
    if(folds.includes('x'))dashed(ctx,r.x+w/2,r.y,r.x+w/2,r.y+h);
    if(folds.includes('y'))dashed(ctx,r.x,r.y+h/2,r.x+w,r.y+h/2);
  }
}
function draw(ctx,level,state,map,ui={}) {
  ctx.save();
  p.round(ctx,416,184,796,417,24,'#eee1d6');
  p.text(ctx,state.result==='work'?(state.folds.length?'叠好的纸':'我的彩纸'):'展开的花窗',654,207,24,INK);
  p.text(ctx,'花窗小样',1030,207,24,INK);
  const event=fx.latest(ui,'paperOpen');
  sheet(ctx,level,state,map,event&&!ui.still?event.progress:1,state.result!=='work');
  target(ctx,level);
  if(state.result==='done'){
    p.text(ctx,'花窗做好啦',810,555,31,INK);
  }else{
    for(const button of map.controls){
      const a=button.action;
      const enabled=a.type==='fold'?state.result==='work'&&canFold(level,state,a.axis):
        a.type==='reset'?state.folds.length>0:state.punches.length>0;
      ctx.save();if(!enabled)ctx.globalAlpha*=.48;
      const label=a.type==='unfold'&&state.result==='retry'?'折回改孔':button.label;
      if(a.type==='fold')foldButton(ctx,button);
      else p.button(ctx,button,label,26,a.type==='unfold'&&enabled);
      ctx.restore();
    }
  }
  ctx.restore();
}
module.exports={initial,valid,goal,count,update,instruction,layout,draw};

},
"src/seed-sow.js":function(require,module,exports){
const p = require('./paint');
const fx = require('./feedback-draw');
const HISTORY_LIMIT = 12;
const INK = '#515c48';
const SOIL = '#926d50';

function initial(level) {
  return {pits:level.startPits.slice(), history:[]};
}
function goal(level) { return level.targetPits.length; }
function count(level,state) {
  return state.pits.filter((amount,index)=>amount===level.targetPits[index]).length;
}
function same(a,b) { return a.length===b.length && a.every((v,i)=>v===b[i]); }
function sow(pits,index) {
  const next=pits.slice(), amount=next[index];
  next[index]=0;
  for(let n=1;n<=amount;n++) next[(index+n)%next.length]++;
  return next;
}
function update(level,state,action) {
  if (!action || count(level,state)===goal(level)) return state;
  if (action.type==='undo' && state.history.length) {
    return {pits:state.history[state.history.length-1],history:state.history.slice(0,-1)};
  }
  if (action.type==='reset') return initial(level);
  const i=action.index;
  if (action.type!=='sow' || !Number.isInteger(i) || i<0 || i>=state.pits.length || !state.pits[i]) return state;
  const history=[...state.history,state.pits].slice(-HISTORY_LIMIT);
  return {pits:sow(state.pits,i),history};
}

// 校验草稿时也核对撤回路径。保留最近若干步，以免连续尝试使存档无限增长。
const reachableCache = new WeakMap();
function reachable(level) {
  if (reachableCache.has(level)) return reachableCache.get(level);
  const queue=[level.startPits], found=new Set([level.startPits.join(',')]);
  for (const pits of queue) {
    if (same(pits,level.targetPits)) continue;
    pits.forEach((amount,i)=>{
      if (!amount) return;
      const next=sow(pits,i), key=next.join(',');
      if (!found.has(key)) { found.add(key); queue.push(next); }
    });
  }
  reachableCache.set(level,found);
  return found;
}
function valid(level,state) {
  if (!state || Object.keys(state).length!==2 || !Array.isArray(state.history) || state.history.length>HISTORY_LIMIT) return false;
  const found=reachable(level);
  let previous=null;
  for (const pits of [...state.history,state.pits]) {
    if (!Array.isArray(pits) || pits.length!==level.targetPits.length ||
        !Array.from(pits).every(v=>Number.isInteger(v)&&v>=0) || !found.has(pits.join(','))) return false;
    if (previous && (same(previous,level.targetPits) || !previous.some((n,i)=>n>0&&same(sow(previous,i),pits)))) return false;
    previous=pits;
  }
  return true;
}
function instruction(level,state) {
  if (count(level,state)===goal(level)) return '种好啦！每坑都和小样一样多。';
  return '选个有种子的坑，顺着箭头，每坑落一颗。';
}
function layout(level) {
  const n=goal(level), spacing=n===3?211:180;
  return {
    items:level.startPits.map((_,index)=>({
      x:810+(index-(n-1)/2)*spacing-72,y:336,w:144,h:105,index,action:{type:'sow',index}
    })),
    controls:[
      {x:528,y:501,w:205,h:77,index:100,label:'撤回一步',action:{type:'undo'}},
      {x:881,y:501,w:205,h:77,index:101,label:'重新播种',action:{type:'reset'}}
    ],targets:[]
  };
}
const CLUSTERS=[[],[[0,0]],[[-15,0],[15,0]],[[-15,-8],[15,-8],[0,11]],[[-15,-9],[15,-9],[-15,11],[15,11]]];
function kernel(ctx,x,y,scale) {
  ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);ctx.rotate(-.32);
  p.oval(ctx,0,0,10,8,'#f9d994');
  ctx.strokeStyle='#a16f40';ctx.lineWidth=1.8;ctx.beginPath();ctx.moveTo(-5,2);ctx.lineTo(5,-2);ctx.stroke();ctx.restore();
}
function seeds(ctx,amount,x,y,scale) {
  CLUSTERS[amount].forEach(([dx,dy])=>kernel(ctx,x+dx*scale,y+dy*scale,scale));
}
function arrow(ctx,x,y,direction) {
  ctx.fillStyle='#46715b';ctx.beginPath();ctx.moveTo(x+direction*11,y);
  ctx.lineTo(x-direction*6,y-8);ctx.lineTo(x-direction*6,y+8);ctx.closePath();ctx.fill();
}
function draw(ctx,level,state,map,ui={}) {
  const centers=map.items.map(rect=>rect.x+rect.w/2);
  const first=centers[0], last=centers[centers.length-1], done=count(level,state)===goal(level);
  const event=fx.latest(ui,'seedScatter');
  const anim=event && !ui.still && event.progress<1 && state.history.length &&
    same(event.before,state.history[state.history.length-1]) && same(event.after,state.pits);
  const shown=anim?event.before.slice():state.pits;
  let flying=null;
  if (anim) {
    const amount=event.before[event.source], time=event.progress*amount, landed=Math.floor(time);
    shown[event.source]=amount-landed-1;
    for (let step=1;step<=landed;step++) shown[(event.source+step)%shown.length]++;
    const t=time-landed, target=(event.source+landed+1)%shown.length;
    flying={x:centers[event.source]+(centers[target]-centers[event.source])*t,y:389-67*Math.sin(Math.PI*t)};
  }
  ctx.save();
  p.round(ctx,404,198,808,397,27,'#dce7cd');
  p.round(ctx,424,212,768,115,21,'#fff5d9');
  p.text(ctx,'照着小样播种',810,238,26,INK);
  for (let i=0;i<centers.length;i++) {
    const x=centers[i];
    p.oval(ctx,x,284,53,29,'#9d7c5d');
    seeds(ctx,level.targetPits[i],x,284,1.08);
  }
  ctx.strokeStyle='#6c8a67';ctx.lineWidth=4;ctx.lineCap='round';ctx.lineJoin='round';
  ctx.beginPath();ctx.moveTo(last,416);ctx.lineTo(last,446);
  ctx.quadraticCurveTo(last,465,last-20,465);ctx.lineTo(first+20,465);
  ctx.quadraticCurveTo(first,465,first,446);ctx.lineTo(first,420);ctx.stroke();
  arrow(ctx,(last+first)/2,465,-1);
  ctx.fillStyle='#46715b';ctx.beginPath();ctx.moveTo(first,418);ctx.lineTo(first-8,433);ctx.lineTo(first+8,433);ctx.closePath();ctx.fill();
  centers.forEach((x,i)=>{
    p.oval(ctx,x,392,69,41,'#b5946f');
    p.oval(ctx,x,387,64,35,SOIL);
    seeds(ctx,shown[i],x,387,1.28);
    if (i+1<centers.length) {
      const middle=(x+centers[i+1])/2;
      ctx.beginPath();ctx.moveTo(x+70,387);ctx.lineTo(centers[i+1]-72,387);ctx.stroke();
      arrow(ctx,middle,387,1);
    }
    if (!anim && state.pits[i]===level.targetPits[i]) {
      p.oval(ctx,x+55,360,14,14,'#5a8357');p.text(ctx,'✓',x+55,360,19,'#fff9dd');
    }
  });
  if (flying) kernel(ctx,flying.x,flying.y,1.4);
  if (done) p.text(ctx,'每个小坑都种好啦',810,539,31,INK);
  else {
    p.button(ctx,map.controls[0],map.controls[0].label,25,state.history.length>0);
    p.button(ctx,map.controls[1],map.controls[1].label,25);
  }
  ctx.restore();
}
module.exports={initial,valid,goal,count,update,instruction,layout,draw};

},
"src/window-slide.js":function(require,module,exports){
const p = require('./paint');
const {icon} = require('./icons');
const fx = require('./feedback-draw');

const HISTORY_LIMIT = 16;
const reachableCache = new WeakMap();

function initial(level) { return {tiles:level.startTiles.slice(),history:[]}; }
function goal(level) { return level.targetTiles.length-1; }
function count(level,state) {
  return state.tiles.filter((tile,i)=>tile!==null && tile===level.targetTiles[i]).length;
}
function same(a,b) { return a.length===b.length && a.every((tile,i)=>tile===b[i]); }
function adjacent(cols,a,b) {
  return Math.abs(a%cols-b%cols)+Math.abs(Math.floor(a/cols)-Math.floor(b/cols))===1;
}
function slide(level,tiles,index) {
  const gap=tiles.indexOf(null);
  if (!Number.isInteger(index) || index<0 || index>=tiles.length || !adjacent(level.cols,index,gap)) return null;
  const moved=tiles.slice();
  moved[gap]=tiles[index];
  moved[index]=null;
  return moved;
}
function update(level,state,action) {
  if (!action || count(level,state)===goal(level)) return state;
  if (action.type==='reset') return state.history.length || !same(state.tiles,level.startTiles) ? initial(level) : state;
  if (action.type==='undo' && state.history.length) {
    return {tiles:state.history[state.history.length-1],history:state.history.slice(0,-1)};
  }
  if (action.type!=='slide') return state;
  const tiles=slide(level,state.tiles,action.index);
  return tiles ? {tiles,history:[...state.history,state.tiles].slice(-HISTORY_LIMIT)} : state;
}
// 一个空位只允许与邻格交换，并非每种排列都能从开局走到。
function reachable(level) {
  if (reachableCache.has(level)) return reachableCache.get(level);
  const queue=[level.startTiles], found=new Set([JSON.stringify(level.startTiles)]);
  for (const tiles of queue) {
    if (same(tiles,level.targetTiles)) continue;
    for (let i=0;i<tiles.length;i++) {
      const moved=slide(level,tiles,i);
      if (!moved) continue;
      const key=JSON.stringify(moved);
      if (!found.has(key)) {found.add(key);queue.push(moved);}
    }
  }
  reachableCache.set(level,found);
  return found;
}
function valid(level,state) {
  if (!state || Object.keys(state).length!==2 || !Array.isArray(state.history) || state.history.length>HISTORY_LIMIT) return false;
  let previous=null;
  for (const tiles of [...state.history,state.tiles]) {
    if (!Array.isArray(tiles) || tiles.length!==level.startTiles.length || !Array.from(tiles).every(t=>t===null||typeof t==='string') ||
        !reachable(level).has(JSON.stringify(tiles))) return false;
    if (previous) {
      const moved=slide(level,previous,tiles.indexOf(null));
      if (same(previous,level.targetTiles) || !moved || !same(moved,tiles)) return false;
    }
    previous=tiles;
  }
  return true;
}
function instruction(level,state) {
  return count(level,state)===goal(level) ? '排好啦！整扇橱窗都和小样一样。' : '把旁边的滑片拖进空格，也可以点一下。';
}
function grid(level,cx,cy,cell) {
  const rows=level.startTiles.length/level.cols;
  return level.startTiles.map((_,i)=>({
    x:cx+(i%level.cols-level.cols/2)*cell+3, y:cy+(Math.floor(i/level.cols)-rows/2)*cell+3,
    w:cell-6,h:cell-6,index:i
  }));
}
function layout(level) {
  return {
    items:grid(level,660,365,112).map(r=>({...r,action:{type:'slide',index:r.index}})),
    sample:grid(level,1035,365,76),
    controls:[
      {x:531,y:501,w:195,h:75,index:100,label:'撤回一步',action:{type:'undo'}},
      {x:866,y:501,w:195,h:75,index:101,label:'重新摆放',action:{type:'reset'}}
    ],targets:[]
  };
}
// 只让紧邻空格的滑片沿轨道移动；松手前不改变棋盘或历史记录。
function dragStart(level,state,items,point) {
  const gap=state.tiles.indexOf(null);
  const index=items.findIndex(r=>point.x>=r.x && point.x<=r.x+r.w && point.y>=r.y && point.y<=r.y+r.h);
  if (index<0 || !adjacent(level.cols,index,gap)) return null;
  return {index,gap};
}
function dragRect(items,grip,dx,dy) {
  const a=items[grip.index], b=items[grip.gap], vx=b.x-a.x, vy=b.y-a.y;
  const t=Math.max(0,Math.min(1,(dx*vx+dy*vy)/(vx*vx+vy*vy)));
  return {...a,x:a.x+t*vx,y:a.y+t*vy};
}
function shelf(ctx,cells) {
  const first=cells[0],last=cells[cells.length-1];
  p.round(ctx,first.x-8,first.y-8,last.x+last.w-first.x+16,last.y+last.h-first.y+16,14,'#a98166');
  for (const r of cells) p.round(ctx,r.x,r.y,r.w,r.h,8,'#e4d8be');
}
function tileFace(ctx,r,tile) {
  p.round(ctx,r.x,r.y+2,r.w,r.h,10,'#c39d73');
  p.round(ctx,r.x,r.y,r.w,r.h-2,10,'#fff2cf');
  icon(ctx,tile,r.x+r.w/2,r.y+r.h/2-2,r.h*.68);
}
function arrow(ctx,r,gap) {
  const dx=Math.sign(gap.x-r.x), dy=Math.sign(gap.y-r.y);
  const x=r.x+r.w/2+dx*(r.w/2-10), y=r.y+r.h/2+dy*(r.h/2-10);
  ctx.fillStyle='#456e68';ctx.beginPath();ctx.moveTo(x+dx*6,y+dy*6);
  ctx.lineTo(x-dx*5+dy*7,y-dy*5-dx*7);ctx.lineTo(x-dx*5-dy*7,y-dy*5+dx*7);ctx.closePath();ctx.fill();
}
function draw(ctx,level,state,map,ui={}) {
  const done=count(level,state)===goal(level), gap=state.tiles.indexOf(null);
  const event=fx.latest(ui,'windowSlide'), previous=state.history[state.history.length-1];
  const drag=ui.slideDrag, moving=!drag && event && !ui.still && previous && previous[event.from]===event.tile && previous[event.to]===null &&
    state.tiles[event.to]===event.tile && gap===event.from && event.progress<1;
  ctx.save();
  p.round(ctx,406,194,798,397,25,'#d3e3dc');
  p.text(ctx,'我的橱窗',660,222,26,'#425e5b');
  p.text(ctx,'照着摆',1035,247,25,'#425e5b');
  shelf(ctx,map.items);shelf(ctx,map.sample);
  map.sample.forEach((r,i)=>{if(level.targetTiles[i]!==null) tileFace(ctx,r,level.targetTiles[i]);});
  map.items.forEach((r,i)=>{
    if (state.tiles[i]===null || (drag && drag.index===i) || (moving && event.to===i)) return;
    tileFace(ctx,r,state.tiles[i]);
    if (!done && !moving && adjacent(level.cols,gap,i)) arrow(ctx,r,map.items[gap]);
  });
  if (drag) tileFace(ctx,dragRect(map.items,drag,drag.dx,drag.dy),state.tiles[drag.index]);
  if (moving) {
    const a=map.items[event.from], b=map.items[event.to], t=fx.ease(event.progress);
    tileFace(ctx,{...a,x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t},event.tile);
  }
  if (done) p.text(ctx,'橱窗摆好啦',807,537,32,'#537459');
  else {
    for (const r of map.controls) p.button(ctx,r,r.label,25);
  }
  ctx.restore();
}
module.exports={initial,valid,goal,count,update,instruction,layout,draw,dragStart,dragRect};

},
"src/moon-magnet.js":function(require,module,exports){
const p = require('./paint');
const fx = require('./feedback-draw');
const POLES = ['red','blue'];
const DYE = {red:'#ba4c52', blue:'#3e739b'};
const INK = '#3c5260';
const LIMIT = 12;

function initial(level) { return {positions:level.startPositions.slice(),history:[]}; }
function goal(level) { return level.targetPositions.length; }
function count(level,state) { return state.positions.filter((pos,i)=>pos===level.targetPositions[i]).length; }
function same(a,b) { return a.length===b.length && a.every((v,i)=>v===b[i]); }
function pulse(level,positions,pole) {
  // 电磁铁在每条轨道的左端；同极推远，异极拉近，挡块限制移动范围。
  return positions.map((pos,i)=>Math.max(0,Math.min(level.trackSize-1,pos+(pole===level.leftPoles[i]?1:-1))));
}
function update(level,state,action) {
  if (!action || same(state.positions,level.targetPositions)) return state;
  if (action.type==='undo' && state.history.length) {
    return {positions:state.history[state.history.length-1],history:state.history.slice(0,-1)};
  }
  if (action.type==='reset') return state.history.length || !same(state.positions,level.startPositions) ? initial(level) : state;
  if (action.type!=='pulse' || !POLES.includes(action.pole)) return state;
  const next=pulse(level,state.positions,action.pole);
  if (same(next,state.positions)) return state;
  return {positions:next,history:[...state.history,state.positions].slice(-LIMIT)};
}

const reachCache=new WeakMap();
function reachable(level) {
  if (reachCache.has(level)) return reachCache.get(level);
  const queue=[level.startPositions], seen=new Set([level.startPositions.join(',')]);
  for (const row of queue) {
    if (same(row,level.targetPositions)) continue;
    for (const pole of POLES) {
      const next=pulse(level,row,pole), key=next.join(',');
      if (!seen.has(key)) { seen.add(key); queue.push(next); }
    }
  }
  reachCache.set(level,seen);
  return seen;
}
function valid(level,state) {
  if (!state || Object.keys(state).length!==2 || !Array.isArray(state.history) || state.history.length>LIMIT) return false;
  let previous=null;
  const seen=reachable(level);
  for (const row of [...state.history,state.positions]) {
    if (!Array.isArray(row) || row.length!==goal(level) ||
        !Array.from(row).every(v=>Number.isInteger(v)&&v>=0&&v<level.trackSize) || !seen.has(row.join(','))) return false;
    if (previous && (same(previous,level.targetPositions) || same(previous,row) ||
        !POLES.some(pole=>same(pulse(level,previous,pole),row)))) return false;
    previous=row;
  }
  return true;
}
function instruction(level,state) {
  if (count(level,state)===goal(level)) return '到站啦！小车停在星星上了。';
  if (level.leftPoles.length===1) return '选左边磁铁的磁极，把小车送到星星上。';
  return '点一次磁铁，两辆车一起动。让它们各自停在星星上。';
}
function layout() {
  return {
    items:POLES.map((pole,index)=>({x:422+index*215,y:492,w:202,h:84,index,action:{type:'pulse',pole}})),
    controls:[
      {x:877,y:494,w:154,h:80,index:100,label:'撤回一步',action:{type:'undo'}},
      {x:1045,y:494,w:151,h:80,index:101,label:'重新来',action:{type:'reset'}}
    ],targets:[]
  };
}

function symbol(ctx,pole,x,y,r) {
  if (pole==='red') {p.oval(ctx,x,y,r,r,'#fff8ea');return;}
  ctx.beginPath();ctx.moveTo(x,y-r*1.15);ctx.lineTo(x+r,y+r*.78);ctx.lineTo(x-r,y+r*.78);ctx.closePath();
  ctx.fillStyle='#fff8ea';ctx.fill();
}
function terminal(ctx,x,y,pole) {
  p.round(ctx,x-31,y-24,62,46,9,pole?DYE[pole]:'#7a898d','#566875');
  if (pole) symbol(ctx,pole,x,y-1,11);
  else {
    p.round(ctx,x-19,y-12,17,23,4,DYE.red);symbol(ctx,'red',x-11,y,5);
    p.round(ctx,x+2,y-12,17,23,4,DYE.blue);symbol(ctx,'blue',x+11,y,5);
  }
}
function arrow(ctx,x,y,sign) {
  ctx.save();
  ctx.strokeStyle='#586f76';ctx.lineWidth=4;ctx.lineCap='round';
  ctx.beginPath();ctx.moveTo(x-sign*13,y);ctx.lineTo(x+sign*10,y);
  ctx.moveTo(x+sign*3,y-7);ctx.lineTo(x+sign*11,y);ctx.lineTo(x+sign*3,y+7);ctx.stroke();
  ctx.restore();
}
function drawTrack(ctx,level,lane,y,pos,pole,atGoal) {
  const first=627, last=1123;
  const xFor=pos=>first+pos*(last-first)/(level.trackSize-1);
  const x=xFor(pos), target=xFor(level.targetPositions[lane]);
  p.round(ctx,421,y-51,772,97,14,'#fff8e8');
  p.round(ctx,569,y+10,610,7,3,'#8a999a');
  for(let i=0;i<level.trackSize;i++){
    p.oval(ctx,xFor(i),y+14,5,5,'#617679');
  }
  for(const end of [first-48,last+49])p.round(ctx,end-4,y-3,8,25,3,'#8d9b9c');
  p.oval(ctx,target,y+29,20,13,atGoal?'#a6c99e':'#f0d391');
  p.star(ctx,target,y+29,12,atGoal?'#476b4c':'#8c612b');
  terminal(ctx,476,y-5,pole);
  if(pole) arrow(ctx,542,y-7,pole===level.leftPoles[lane]?1:-1);
  p.round(ctx,x-42,y-30,78,29,7,'#e5cfad','#a98a67');
  p.round(ctx,x-41,y-30,43,29,6,DYE[level.leftPoles[lane]]);
  symbol(ctx,level.leftPoles[lane],x-20,y-15,9);
  p.round(ctx,x-44,y-3,88,10,4,'#a87952');
  for(const dx of [-26,26]){
    p.oval(ctx,x+dx,y+5,9,9,'#5f6d73');p.oval(ctx,x+dx,y+5,3,3,'#e8dbc1');
  }
}
function draw(ctx,level,state,map,ui={}) {
  const previous=state.history[state.history.length-1];
  const pole=previous?POLES.find(p=>same(pulse(level,previous,p),state.positions)):null;
  const e=fx.latest(ui,'magnetPulse');
  const animate=previous && e && !ui.still && e.pole===pole && same(previous,e.from) && same(state.positions,e.to);
  const done=count(level,state)===goal(level);
  ctx.save();
  ctx.lineWidth=2;
  p.round(ctx,405,194,805,404,23,'#d8e3e1');
  p.text(ctx,'相同的磁极推开，不同的吸过来',807,224,26,INK);
  state.positions.forEach((pos,i)=>{
    const y=goal(level)===1?363:304+110*i;
    const x=animate?previous[i]+(pos-previous[i])*fx.ease(e.progress):pos;
    drawTrack(ctx,level,i,y,x,pole,x===level.targetPositions[i]);
  });
  if (done) p.text(ctx,'小车到达星星站',805,537,33,'#456e5d');
  else {
    for(const r of map.items) {
      const color=r.action.pole;
      p.round(ctx,r.x,r.y+3,r.w,r.h,18,'#b6bfbd');
      p.round(ctx,r.x,r.y,r.w,r.h,18,DYE[color]);
      symbol(ctx,color,r.x+32,r.y+r.h/2,14);
      p.text(ctx,color==='red'?'红磁极':'蓝磁极',r.x+119,r.y+r.h/2,28,'#fff8ea');
    }
    for(const r of map.controls)p.button(ctx,r,r.label,24);
  }
  ctx.restore();
}
module.exports={initial,valid,goal,count,update,instruction,layout,draw};

},
"src/gear-train.js":function(require,module,exports){
const p=require('./paint');
const {icon}=require('./icons');
const limit=4, step=Math.PI/2, reachable=new WeakMap(), motion=new WeakMap();
function initial(l){return {angles:l.startAngles.slice(),coupled:true};}
function goal(l){return l.flowerWheels.length;}
function count(l,c){return l.flowerWheels.filter(i=>c.angles[i]===0).length;}
function turn(l,c,i){
  const last=c.angles.length-1;
  return {coupled:c.coupled,angles:c.angles.map((v,j)=>{
    if(!c.coupled && (i===last)!==(j===last))return v;
    return (v+(Math.abs(i-j)%2?limit-1:1))%limit;
  })};
}
function key(c){return c.angles.join('')+(c.coupled?'c':'o');}
function legal(l){
  if(reachable.has(l))return reachable.get(l);
  const queue=[initial(l)],keys=new Set([key(queue[0])]);
  for(const c of queue){
    if(count(l,c)===goal(l))continue;
    const next=l.driveWheels.map(i=>turn(l,c,i));
    if(l.clutch)next.push({...c,coupled:!c.coupled});
    for(const n of next){const k=key(n);if(!keys.has(k)){keys.add(k);queue.push(n);}}
  }
  reachable.set(l,keys);return keys;
}
function valid(l,c){return !!c&&Object.keys(c).length===2&&typeof c.coupled==='boolean'&&
  Array.isArray(c.angles)&&c.angles.length===l.startAngles.length&&
  Array.from(c.angles).every(v=>Number.isInteger(v)&&v>=0&&v<limit)&&legal(l).has(key(c));}
function update(l,c,a){
  if(!a||count(l,c)===goal(l))return c;
  if(a.type==='reset')return key(c)===key(initial(l))?c:initial(l);
  if(a.type==='clutch'&&l.clutch)return {...c,coupled:!c.coupled};
  return a.type==='turn'&&l.driveWheels.includes(a.index)?turn(l,c,a.index):c;
}
function instruction(l,c){
  if(count(l,c)===goal(l))return '花朵都朝着太阳，花窗开啦！';
  if(l.clutch)return c.coupled?'拉开右轮，就能把两边的花分开调。':'右轮已经拉开，看看哪朵花还没朝上。';
  return l.flowerWheels.length===1?'点带圆把手的齿轮，把花转到小太阳下面。':'点圆把手，看看相邻两只轮子各往哪边转。';
}
function layout(l){
  const n=l.startAngles.length;
  const wheels=l.startAngles.map((_,i)=>({x:802+(i-(n-1)/2)*144,y:374}));
  const items=l.driveWheels.map(i=>({index:i,x:wheels[i].x-59,y:315,w:i===n-1&&l.clutch?150:118,h:118,action:{type:'turn',index:i}}));
  const controls=[{index:100,x:l.clutch?899:703,y:498,w:200,h:77,label:'重新开始',action:{type:'reset'}}];
  if(l.clutch)controls.unshift({index:101,x:514,y:498,w:215,h:77,label:'拉开右轮',action:{type:'clutch'}});
  return {wheels,items,controls,targets:[]};
}
// 角度取附近的等价角；从最左侧重新经过朝上位置时，齿轮不会反绕一圈。
function anglesAt(ctx,l,c,ui){
  const now=Date.now(),old=motion.get(ctx),k=key(c);
  const at=(entry,t)=>entry.from.map((v,i)=>v+(entry.to[i]-v)*t);
  if(ui.still||!old||old.level!==l){motion.set(ctx,{level:l,k,from:c.angles,to:c.angles,start:now-200});return c.angles;}
  const t=Math.min(1,Math.max(0,(now-old.start)/195)),previous=at(old,t*(2-t));
  if(old.k===k)return previous;
  const to=c.angles.map((v,i)=>previous[i]+((v-previous[i]+6)%4+4)%4-2);
  motion.set(ctx,{level:l,k,from:previous,to,start:now});
  return previous;
}
function toothWheel(ctx,x,y,angle,i,crank,flower){
  const fills=['#c9854e','#68a694','#799abd'];
  ctx.save();ctx.translate(x,y);ctx.rotate(angle*step);
  ctx.beginPath();
  for(let t=0;t<16;t++)for(const [j,r] of [[-.46,66],[-.27,76],[.12,76],[.35,66]]){
    const a=(t+j+(i%2)*.5)*Math.PI/8,px=Math.cos(a)*r,py=Math.sin(a)*r;
    if(t===0&&j===-.46)ctx.moveTo(px,py);else ctx.lineTo(px,py);
  }
  ctx.closePath();ctx.lineWidth=3;ctx.fillStyle=fills[i];ctx.fill();ctx.strokeStyle='#4d6060';ctx.stroke();
  p.oval(ctx,0,0,54,54,'#fff2c7');
  for(let i=0;i<4;i++){ctx.rotate(step);p.oval(ctx,0,-36,6,6,'#c3b790');}
  if(flower){
    ctx.strokeStyle='#5b805b';ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(0,-35);ctx.stroke();
    p.oval(ctx,9,-15,9,4,'#83a378');icon(ctx,'flower',0,-39,40);
  }else{p.round(ctx,-7,-31,14,34,7,'#8f795d');p.oval(ctx,0,-31,10,10,'#c39558');}
  p.oval(ctx,0,0,crank?19:10,crank?19:10,crank?'#884d30':'#718074');
  if(crank){p.oval(ctx,0,-2,13,13,'#ffdc77');p.oval(ctx,-3,-5,4,4,'#fff1bd');}
  ctx.restore();
}
function sun(ctx,x,y,ok){
  ctx.save();ctx.translate(x,y);
  for(let i=0;i<8;i++){ctx.rotate(Math.PI/4);p.round(ctx,-2,-22,4,7,2,ok?'#b18438':'#c19457');}
  p.oval(ctx,0,0,13,13,ok?'#f5b837':'#f8d77c');
  ctx.fillStyle=ok?'#638761':'#8c8468';ctx.beginPath();ctx.moveTo(-6,24);ctx.lineTo(6,24);ctx.lineTo(0,32);ctx.closePath();ctx.fill();
  ctx.restore();
}
function draw(ctx,l,c,map,ui={}){
  const done=count(l,c)===goal(l),angles=anglesAt(ctx,l,c,ui);
  ctx.save();p.round(ctx,406,194,798,397,25,'#e3ebdb');p.round(ctx,431,243,746,231,22,'#f8f1d9');
  p.text(ctx,done?'花窗开啦！':l.clutch?'给两扇花窗调方向':'让花朵对准小太阳',802,221,25,'#416256');
  map.wheels.forEach((point,i)=>{
    const flower=l.flowerWheels.includes(i),crank=l.driveWheels.includes(i),x=point.x+(i===map.wheels.length-1&&!c.coupled?34:0);
    if(flower)sun(ctx,x,263,c.angles[i]===0);
    toothWheel(ctx,x,point.y,angles[i],i,crank,flower);
    if(crank&&!done)p.text(ctx,'↻',x,456,28,'#725134');
  });
  if(done)p.text(ctx,'太阳照进花房了',802,531,31,'#53735c');
  else for(const r of map.controls)p.button(ctx,r,r.action.type==='clutch'&&!c.coupled?'接上右轮':r.label,25);
  ctx.restore();
}
module.exports={initial,valid,goal,count,update,instruction,layout,draw};

},
"src/bubble-merge.js":function(require,module,exports){
const COLORS=['','#8ecbd8','#edbb80','#b7a4d4','#f5d678'];
const OUTLINES=['','#396d83','#865b3c','#71578b','#8b691c'];
const RADII=[0,27,34,42,50];
const NAMES=['','小泡','中泡','大泡','星泡'];

function initial(){return {trail:[],selected:null};}
function board(l,trail){
  const row=l.bubbles.slice();
  for(const i of trail){
    if (!Number.isInteger(i)||i<0||i+1>=row.length||row[i]!==row[i+1]||row.includes(l.targetTier))return null;
    row.splice(i,2,row[i]+1);
  }
  return row;
}
function valid(l,s){
  if(!s||Array.isArray(s)||typeof s!=='object'||Object.keys(s).length!==2||
     !Array.isArray(s.trail)||s.trail.length>=l.bubbles.length)return false;
  const row=board(l,s.trail);
  return !!row&&(s.selected===null||Number.isInteger(s.selected)&&s.selected>=0&&s.selected<row.length&&!row.includes(l.targetTier));
}
// 每次合并都少一颗泡泡。同一托盘只需判断一次，最多六颗。
const viability=new WeakMap();
function canFinish(l,row){
  if(row.includes(l.targetTier))return true;
  if(!viability.has(l))viability.set(l,new Map());
  const cache=viability.get(l), key=row.join(',');
  if(!cache.has(key))cache.set(key,row.some((v,i)=>v===row[i+1] &&
    canFinish(l,[...row.slice(0,i),v+1,...row.slice(i+2)])));
  return cache.get(key);
}
function goal(l){return l.mergesNeeded;}
function count(l,s){
  return board(l,s.trail).includes(l.targetTier)?goal(l):Math.min(goal(l)-1,s.trail.length);
}
function update(l,s,a){
  const row=board(l,s.trail);
  if(!a||!row||row.includes(l.targetTier))return s;
  if(a.type==='rescue'){
    if(canFinish(l,row))return s;
    for(let n=s.trail.length-1;n>=0;n--){
      const trail=s.trail.slice(0,n);
      if(canFinish(l,board(l,trail)))return {trail,selected:null};
    }
    return s;
  }
  if(a.type==='reset')return s.trail.length||s.selected!==null?initial():s;
  if(a.type==='undo')return s.trail.length?{trail:s.trail.slice(0,-1),selected:null}:s.selected!==null?initial():s;
  const i=a.index;
  if(a.type!=='bubble'||!Number.isInteger(i)||i<0||i>=row.length)return s;
  if(s.selected===i)return {trail:s.trail,selected:null};
  if(s.selected!==null&&Math.abs(i-s.selected)===1&&row[i]===row[s.selected]){
    return {trail:[...s.trail,Math.min(i,s.selected)],selected:null};
  }
  return {trail:s.trail,selected:i};
}
function instruction(l,s){
  const row=board(l,s.trail);
  if(row.includes(l.targetTier))return NAMES[l.targetTier]+'做好啦！';
  if(!canFinish(l,row))return '换一对试试。点左边的按钮，退回还能合成的位置。';
  if(s.selected!==null)return '再点旁边一样大的泡泡，让它们合在一起。';
  return '点两个挨着的一样大的泡泡，合出'+NAMES[l.targetTier]+'。';
}
function layout(l,s){
  const n=l.bubbles.length, step=Math.min(139,726/n), left=806-n*step/2;
  return {items:l.bubbles.map((_,index)=>({x:left+index*step+2,y:315,w:step-4,h:126,index,action:{type:'bubble',index}})),
    controls:[...(s?.trail?.length&&!canFinish(l,board(l,s.trail))?[{x:435,y:493,w:290,h:78,index:102,label:'退回能合的位置',action:{type:'rescue'}}]:[]),{x:766,y:493,w:190,h:78,index:100,label:'撤回一步',action:{type:'undo'}},
      {x:979,y:493,w:183,h:78,index:101,label:'重新来',action:{type:'reset'}}],targets:[]};
}
function draw(ctx,l,s,map,ui={}){
  const p=require('./paint'), row=board(l,s.trail),done=row.includes(l.targetTier),wanted=l.targetTier;
  const cx=i=>map.items[i].x+map.items[i].w/2,cy=378;
  function bubble(x,y,tier,scale=1){
    const r=RADII[tier]*scale;
    ctx.save();ctx.lineWidth=3;
    p.oval(ctx,x,y,r,r,OUTLINES[tier]);p.oval(ctx,x,y,r-2,r-2,COLORS[tier]);
    ctx.strokeStyle='#fff7e8';ctx.lineWidth=3;
    ctx.beginPath();ctx.arc(x,y,r*.75,-2.65,-1.75);ctx.stroke();
    if(tier===4)p.star(ctx,x,y+1,r*.45,'#fff1a8');
    else {for(let j=0;j<tier;j++)p.oval(ctx,x+(j-(tier-1)/2)*r*.37,y+3,r*.12,r*.12,OUTLINES[tier]);}
    ctx.restore();
  }
  ctx.save();ctx.lineWidth=2;
  p.round(ctx,403,194,807,404,26,'#e2f0ee');
  p.round(ctx,433,204,747,93,20,'#fff7e5');
  p.text(ctx,'今天要做：'+NAMES[wanted],738,251,31,'#365d68');
  bubble(976,250,wanted,.76);
  p.round(ctx,427,308,759,147,32,'#e9e1d5','#a4a69d');
  map.items.forEach((r,i)=>p.oval(ctx,cx(i),421,43,8,'#c4c6b9'));
  const last=s.trail[s.trail.length-1],events=(ui.feedback&&ui.feedback.events)||[];
  const ev=events.slice().reverse().find(e=>e.kind==='bubbleJoin'&&e.path===s.trail.join(','));
  const anim=last!==undefined&&ev&&!ui.still&&Number.isFinite(ev.progress)&&ev.progress<1;
  const t=anim?Math.max(0,Math.min(1,ev.progress)):1;
  if(s.selected!==null){
    const x=cx(s.selected);
    p.round(ctx,x-54,cy-55,108,111,35,'#fff1ac','#af803d');
  }
  for(let i=0;i<row.length;i++){
    let x=cx(i);
    if(anim&&i>last)x+=(cx(i+1)-x)*(1-t);
    if(anim&&i===last&&t<.48){
      bubble(x,cy,row[i]-1);bubble(cx(i+1)+(x-cx(i+1))*t/.48,cy,row[i]-1);
    }else{
      bubble(x,cy,row[i],anim&&i===last?.82+.18*Math.min(1,(t-.48)/.32):1);
    }
  }
  if(done)p.text(ctx,'做好啦，收下一颗'+NAMES[wanted]+'！',809,528,31,'#396952');
  else{
    const stalled=!canFinish(l,row);
    if(!stalled)p.text(ctx,s.selected!==null?'找找旁边的同伴':'点一对一样大的',593,530,26,'#365d68');
    for(const r of map.controls)p.button(ctx,r,r.label,26,stalled&&r.action.type==='rescue');
  }
  ctx.restore();
}
module.exports={initial,valid,goal,count,update,instruction,layout,draw};

},
"src/peg-hop.js":function(require,module,exports){
function initial(){return {jumps:[],selected:null};}
function allowed(l,frogs,a,b){
  if(!frogs.has(a)||frogs.has(b)||!Number.isInteger(b)||b<0||b>=l.cols*l.rows)return false;
  const dx=Math.abs(a%l.cols-b%l.cols),dy=Math.abs(Math.floor(a/l.cols)-Math.floor(b/l.cols));
  return ((dx===2&&dy===0)||(dx===0&&dy===2))&&frogs.has((a+b)/2);
}
function apply(frogs,a,b){frogs.delete(a);frogs.delete((a+b)/2);frogs.add(b);}
function board(l,jumps){
  const frogs=new Set(l.frogs);
  for(const pair of jumps){
    if(!Array.isArray(pair)||pair.length!==2||!allowed(l,frogs,pair[0],pair[1]))return null;
    apply(frogs,...pair);
  }
  return frogs;
}
function dragFrom(l,c,items,point){
  const i=items.findIndex(r=>point.x>=r.x && point.x<=r.x+r.w && point.y>=r.y && point.y<=r.y+r.h);
  return board(l,c.jumps).has(i)?i:null;
}
function goal(l){return l.frogs.length-1;}
function solved(l,frogs){return frogs.size===1&&frogs.has(l.homePad);}
function count(l,c){return solved(l,board(l,c.jumps))?goal(l):Math.min(goal(l)-1,c.jumps.length);}
function valid(l,c){
  if(!c||typeof c!=='object'||Object.keys(c).length!==2||!Array.isArray(c.jumps)||c.jumps.length>goal(l))return false;
  const frogs=board(l,c.jumps);return !!frogs&&(c.selected===null||(!solved(l,frogs)&&frogs.has(c.selected)));
}
function update(l,c,a){
  const frogs=board(l,c.jumps);
  if(!a||solved(l,frogs))return c;
  if(a.type==='hop')return allowed(l,frogs,a.from,a.index)?{jumps:[...c.jumps,[a.from,a.index]],selected:null}:c;
  if(a.type==='reset')return c.jumps.length||c.selected!==null?initial():c;
  if(a.type==='undo')return c.jumps.length?{jumps:c.jumps.slice(0,-1),selected:null}:c.selected!==null?initial():c;
  const i=a.index;
  if(a.type!=='pad'||!Number.isInteger(i))return c;
  if(frogs.has(i))return {...c,selected:c.selected===i?null:i};
  if(!allowed(l,frogs,c.selected,i))return c;
  return {jumps:[...c.jumps,[c.selected,i]],selected:null};
}
function canMove(l,f){for(const a of f)for(let b=0;b<l.cols*l.rows;b++)if(allowed(l,f,a,b))return true;return false;}
function instruction(l,c){
  const f=board(l,c.jumps);
  if(solved(l,f))return '最后一只小青蛙到花叶上啦！';
  if(!canMove(l,f))return '这里跳不动啦，撤回一步换个方向。';
  if(c.selected!==null)return [...Array(l.cols*l.rows).keys()].some(b=>allowed(l,f,c.selected,b))?'点带亮圈的空叶，从同伴头顶跳过去。':'这只前面没有空叶，换只青蛙看看。';
  return '拖青蛙跳过同伴，也可以点青蛙再点空叶。最后跳到花旁。';
}
function layout(l){
  const dx=Math.min(139,650/l.cols),dy=81;
  return {items:Array.from({length:l.cols*l.rows},(_,index)=>({index,x:804+(index%l.cols-(l.cols-1)/2)*dx-(dx-6)/2,
    y:363+(Math.floor(index/l.cols)-(l.rows-1)/2)*dy-38,w:dx-6,h:76,action:{type:'pad',index}})),
    controls:[{index:100,x:561,y:504,w:200,h:75,label:'撤回一步',action:{type:'undo'}},
      {index:101,x:849,y:504,w:200,h:75,label:'重新来',action:{type:'reset'}}],targets:[]};
}
function draw(ctx,l,c,m,ui={}){
 const p=require('./paint'), f=board(l,c.jumps), done=solved(l,f);
 const drag=ui.frogDrag,focus=drag?drag.from:c.selected;
 const center=i=>{const r=m.items[i];return [r.x+r.w/2,r.y+r.h/2];};
 function frog(x,y,scale=1){
  ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
  p.oval(ctx,-16,12,11,5,'#43844e');p.oval(ctx,16,12,11,5,'#43844e');
  p.oval(ctx,0,1,22,16,'#66a448');
  for(const k of [-1,1]){p.oval(ctx,k*11,-12,10,10,'#66a448');p.oval(ctx,k*11,-12,7,7,'#fff5d5');p.oval(ctx,k*11,-13,3,4,'#263f3d');}
  ctx.beginPath();ctx.moveTo(-8,4);ctx.quadraticCurveTo(0,14,8,4);ctx.strokeStyle='#315643';ctx.lineWidth=2.5;ctx.stroke();ctx.restore();
 }
 const last=c.jumps[c.jumps.length-1], event=(ui.feedback?.events||[]).slice().reverse().find(e=>e.kind==='frogLeap'&&last&&e.from===last[0]&&e.to===last[1]&&e.length===c.jumps.length);
 const t=event&&!ui.still?Math.max(0,Math.min(1,event.progress)):1;
 ctx.save();
 p.round(ctx,406,191,798,410,24,'#c9e6de');
 p.text(ctx,'最后一只，落在小花旁',804,219,26,'#38645a');
 p.round(ctx,439,242,732,246,21,'#8cc9c5');
 for(const r of m.items){
  const i=r.index,[x,y]=center(i);
  if(focus===i||allowed(l,f,focus,i))p.oval(ctx,x,y,49,36,focus===i?'#ffca55':'#fff6c0');
  p.oval(ctx,x,y+4,41,27,'#518c6a');p.oval(ctx,x,y,41,26,'#a5ce79');
  ctx.fillStyle='#8cc9c5';ctx.beginPath();ctx.moveTo(x+3,y+5);ctx.lineTo(x+42,y+9);ctx.lineTo(x+37,y+22);ctx.closePath();ctx.fill();
  if(i===l.homePad){for(let j=0;j<5;j++){const a=j*2*Math.PI/5;p.oval(ctx,x+31+Math.cos(a)*7,y-18+Math.sin(a)*7,6,6,'#f7a2ad');}p.oval(ctx,x+31,y-18,5,5,'#fae690');}
  if(f.has(i)&&drag?.from!==i&&(!last||i!==last[1]||t>=1))frog(x,y);
 }
 if(drag)frog(drag.x,drag.y-12);
 if(!drag&&last&&t<1){const [x,y]=center(last[0]),[u,v]=center(last[1]);if(t<.6)frog((x+u)/2,(y+v)/2+5*t,1-t/.64);
   frog(x+(u-x)*t,y+(v-y)*t-Math.sin(Math.PI*t)*42);}
 if(done)p.text(ctx,'小青蛙回到花叶啦',804,543,30,'#38645a');else for(const r of m.controls)p.button(ctx,r,r.label,25,r.action.type==='undo'&&!canMove(l,f));
 ctx.restore();
}
module.exports={initial,goal,count,valid,update,instruction,layout,draw,dragFrom};

},
"src/shell-sieve.js":function(require,module,exports){
const paints=['','#f3be90','#a3d9cf','#b8b3df','#f3d47d'];
const radii=[0,10,15,21,27];
const names=['','小','中','大','特大'];
function initial(){return {trail:[],pan:0};}
function divide(pans,pan,hole){
  if(!Number.isInteger(pan)||!pans[pan]||!Number.isInteger(hole)||hole<1||hole>=pans.length)return null;
  const dest=pans.findIndex(p=>!p.length);if(dest<0)return null;
  const pass=[],keep=[];
  for(const n of pans[pan])(n<=hole?pass:keep).push(n);
  if(!pass.length||!keep.length)return null;
  return pans.map((row,i)=>i===pan?keep:i===dest?pass:row);
}
function trays(l,trail){
  let pans=l.panTargets.map((_,i)=>i===0?l.shells.slice():[]);
  for(const move of trail){
    if(!Array.isArray(move)||move.length!==2)return null;
    pans=divide(pans,move[0],move[1]);if(!pans)return null;
  }
  return pans;
}
const correct=(r,target)=>!!r.length&&r.every(v=>v===target);
function goal(l){return l.panTargets.length;}
function count(l,s){return trays(l,s.trail).filter((r,i)=>correct(r,l.panTargets[i])).length;}
function valid(l,s){
  if(!s||Object.keys(s).length!==2||!Array.isArray(s.trail)||s.trail.length>=l.panTargets.length||!Number.isInteger(s.pan)||s.pan<0||s.pan>=l.panTargets.length)return false;
  const rows=trays(l,s.trail);return !!rows&&!!rows[s.pan].length;
}
function update(l,s,a){
  if(!a||count(l,s)===goal(l))return s;
  if(a.type==='reset')return s.trail.length||s.pan?initial():s;
  if(a.type==='undo')return s.trail.length?{trail:s.trail.slice(0,-1),pan:s.trail[s.trail.length-1][0]}:s;
  const rows=trays(l,s.trail),i=a.index;
  if(a.type==='pan')return Number.isInteger(i)&&rows[i]&&rows[i].length&&s.pan!==i?{trail:s.trail,pan:i}:s;
  if(a.type==='sift'&&divide(rows,s.pan,i))return {trail:[...s.trail,[s.pan,i]],pan:s.pan};
  return s;
}
function preview(l,s,hole){
  if(!Number.isInteger(hole)||hole<1||hole>=l.panTargets.length)return null;
  const row=trays(l,s.trail)[s.pan];
  return {pan:s.pan,hole,pass:row.filter(n=>n<=hole),keep:row.filter(n=>n>hole)};
}
function instruction(l,s){
  const rows=trays(l,s.trail);
  if(count(l,s)===goal(l))return '每盘都和上面的贝壳样子一样啦！';
  if(rows.some((row,i)=>row.length&&!row.includes(l.panTargets[i])))return '这盘留不下样品了，撤回换一种筛法吧。';
  if(rows[s.pan].every(n=>n===rows[s.pan][0]))return '这盘只剩一种啦，点一下还有大小贝壳的盘。';
  return '按住筛子看哪些会漏下，松手筛，移开就不筛。';
}
function layout(l){
  const n=l.panTargets.length,w=752/n,left=429;
  const pans=l.panTargets.map((_,i)=>({x:left+i*w+3,y:273,w:w-6,h:150,index:i,action:{type:'pan',index:i}}));
  const filters=Array.from({length:n-1},(_,i)=>({x:430+i*148,y:473,w:136,h:89,index:10+i,action:{type:'sift',index:i+1}}));
  return {items:[...pans,...filters],pans,filters,targets:[],controls:[
    {x:895,y:474,w:143,h:87,index:100,label:'撤回',action:{type:'undo'}},
    {x:1052,y:474,w:130,h:87,index:101,label:'重来',action:{type:'reset'}}]};
}
function draw(ctx,l,s,m,ui={}){
  const p=require('./paint'),rows=trays(l,s.trail),done=count(l,s)===goal(l);
  const shell=(x,y,n,f=1)=>{
    const r=radii[n]*f;
    ctx.save();ctx.translate(x,y);ctx.scale(r,r);
    ctx.lineWidth=.065;ctx.strokeStyle='#5d645e';ctx.fillStyle=paints[n];
    ctx.beginPath();ctx.moveTo(-.24,.70);ctx.quadraticCurveTo(-1.33,.02,-.90,-.50);
    ctx.quadraticCurveTo(-.79,-.91,-.46,-.77);ctx.quadraticCurveTo(0,-1.19,.42,-.78);
    ctx.quadraticCurveTo(.90,-.93,1,-.40);ctx.quadraticCurveTo(1.20,.09,.24,.70);
    ctx.closePath();ctx.fill();ctx.stroke();
    for(const k of [-1,0,1]){ctx.beginPath();ctx.moveTo(k*.08,.53);ctx.lineTo(k*.64,-.53);ctx.stroke();}
    ctx.restore();
  };
  const pos=(i,j,n)=>{
    const pan=m.pans[i],cols=Math.min(n,3),col=j%3,inRow=Math.min(3,n-Math.floor(j/3)*3);
    const step=Math.min(51,(pan.w-14)/cols);
    return {x:pan.x+pan.w/2+(col-(inRow-1)/2)*step,y:pan.y+(n>3?41+Math.floor(j/3)*54:76)};
  };
  const last=s.trail[s.trail.length-1], ev=ui.feedback&&ui.feedback.events.slice().reverse().find(e=>e.kind==='shellFall'&&e.path===JSON.stringify(s.trail));
  const t=ev&&!ui.still?Math.min(1,Math.max(0,ev.progress)):1;
  const from=last&&t<1?trays(l,s.trail.slice(0,-1)):null;
  ctx.save();ctx.lineWidth=2;p.round(ctx,405,193,806,403,25,'#dbece5');
  m.pans.forEach((r,i)=>{
    const cx=r.x+r.w/2,ok=correct(rows[i],l.panTargets[i]);
    p.round(ctx,r.x,205,r.w,56,12,'#fff4d8');p.text(ctx,'样品',cx-23,233,23,'#62583f');shell(cx+31,233,l.panTargets[i],.82);
    p.round(ctx,r.x,r.y,r.w,r.h,18,i===s.pan?'#f3dbac':'#f8ebd7',i===s.pan?'#96692f':'#b9a68d');
    if(ok){p.text(ctx,'✓',r.x+r.w-16,r.y+16,25,'#368365');}
    if(!rows[i].length){p.text(ctx,'空盘',cx,r.y+72,24,'#887a6a');}
    if(i===s.pan)p.text(ctx,'正在筛',cx,r.y+r.h-17,21,'#745027');
  });
  rows.forEach((r,i)=>r.forEach((n,j)=>{
    let {x,y}=pos(i,j,r.length);
    if(from&&last&&(i===last[0]||i===from.findIndex(v=>!v.length))){
      const filtered=from[last[0]].map((v,k)=>({v,k})).filter(({v})=>(v>last[1])===(i===last[0]));
      const a=pos(last[0],filtered[j].k,from[last[0]].length),t1=Math.max(0,(t-.20)/.80);
      x=a.x+(x-a.x)*t1+(t<.2?Math.sin(t*60)*5:0);y=a.y+(y-a.y)*t1-Math.sin(t1*Math.PI)*38;
    }
    shell(x,y,n);
  }));
  if(done)p.text(ctx,'贝壳分好啦！',811,514,32,'#427265');
  else{
    const peek=ui.sievePreview;
    if(peek){
      p.round(ctx,420,202,775,226,18,'#e7efe4');
      p.text(ctx,'试一试：'+names[peek.hole]+'孔筛',805,232,27,'#385f58');
      for(const [j,values] of [peek.keep,peek.pass].entries()){
        const x=432+j*384,mid=x+182;
        p.round(ctx,x,258,366,151,17,j?'#d3e8e8':'#f6e4ca');
        p.text(ctx,j?'会漏下':'会留下',mid,289,26,'#435d57');
        if(!values.length)p.text(ctx,'没有',mid,354,24,'#707f79');
        values.forEach((v,i)=>shell(mid+(i-(values.length-1)/2)*48,353,v,.85));
      }
      p.text(ctx,!peek.pass.length?'没有贝壳能穿过去，换大一点的筛孔':!peek.keep.length?'这次全会漏下，分不开两盘':'松手筛这一盘，移开就不筛',804,447,23,'#395f5c');
    }else p.text(ctx,'小于或刚好一样大的贝壳会漏下去',804,447,23,'#466d65');
    for(const f of m.filters){const n=f.action.index,x=f.x+f.w/2,y=f.y+31;
      p.round(ctx,f.x,f.y+4,f.w,f.h,15,'#a4b3a9');p.round(ctx,f.x,f.y,f.w,f.h,15,peek?.hole===n?'#ffe3a0':'#faf3da');
      p.round(ctx,x-47,y-21,94,42,12,'#b99b70');
      const hole=[0,7,12,17][n];for(const dx of [-23,23])p.oval(ctx,x+dx,y,hole,hole,'#fff7dc');
      p.text(ctx,names[n]+'孔筛',x,f.y+65,24,'#62563e');
    }
    for(const r of m.controls)p.button(ctx,r,r.label,24);
  }
  ctx.restore();
}
module.exports={initial,valid,goal,count,update,instruction,layout,draw,trays,preview};

},
"src/cake-flip.js":function(require,module,exports){
const LIMIT=12;
const same=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
function flip(row,k){return [...row.slice(0,k).reverse(),...row.slice(k)];}
function initial(l){return {stack:l.cakes.slice(),history:[]};}
function goal(l){return l.order.length;}
function count(l,c){return c.stack.filter((v,i)=>l.order[i]===v).length;}
function valid(l,c){
  if(!c||Object.keys(c).length!==2||!Array.isArray(c.stack)||!Array.isArray(c.history)||c.history.length>LIMIT)return false;
  let before=null;
  for(const row of [...c.history,c.stack]){
    if(!Array.isArray(row)||row.length!==l.cakes.length||new Set(row).size!==row.length||!Array.from(row).every(x=>l.cakes.includes(x)))return false;
    if(before&&(same(before,l.order)||!row.some((_,i)=>i>0&&same(flip(before,i+1),row))))return false;
    before=row;
  }
  return true;
}
function update(l,c,a){
  if(!a||same(c.stack,l.order))return c;
  if(a.type==='undo'&&c.history.length)return {stack:c.history[c.history.length-1].slice(),history:c.history.slice(0,-1)};
  if(a.type==='reset')return c.history.length||!same(c.stack,l.cakes)?initial(l):c;
  if(a.type!=='flip'||!Number.isInteger(a.index)||a.index<2||a.index>c.stack.length)return c;
  return {stack:flip(c.stack,a.index),history:[...c.history,c.stack].slice(-LIMIT)};
}
function instruction(l,c){return same(c.stack,l.order)?'图案排好啦，点心可以装盘了！':'点一把铲子，它上面的饼会一起翻。照右边的小样排好。';}
function rows(l){return l.cakes.map((_,i)=>354+(i-(l.cakes.length-1)/2)*70);}
function layout(l){
  const ys=rows(l);
  return {items:ys.slice(1).map((y,i)=>({index:i+2,x:476,y:y-29,w:431,h:68,action:{type:'flip',index:i+2}})),targets:[],
    controls:[{index:100,x:551,y:512,w:203,h:74,label:'撤回一步',action:{type:'undo'}},{index:101,x:863,y:512,w:187,h:74,label:'重新来',action:{type:'reset'}}]};
}
function draw(ctx,l,c,map,ui={}){
 const p=require('./paint'),{icon}=require('./icons'),ys=rows(l),done=same(c.stack,l.order);
 const evt=(ui.feedback?.events||[]).slice().reverse().find(e=>e.kind==='cakeFlip'&&e.stack===c.stack.join(','));
 const t=evt&&!ui.still?Math.min(1,Math.max(0,evt.progress)):1,k=evt?.depth||0;
 const dyes={heart:'#e8a4a0',leaf:'#a8c296',star:'#efc96d',flower:'#d2abd7'};
 function cake(x,y,width,motif,small=false){
   const h=small?36:49;
   p.round(ctx,x-width/2,y-h/2+4,width,h,16,'#ad7952');
   p.round(ctx,x-width/2,y-h/2,width,h-2,16,'#ecc18c','#a4774f');
   p.round(ctx,x-width/2+5,y-h/2+4,width-10,h-15,12,dyes[motif]||'#edc88e');
   icon(ctx,motif,x,y-2,small?29:40);
 }
 ctx.save();p.round(ctx,405,184,802,421,24,'#ecdccc');
 p.round(ctx,424,179,494,322,18,'#fff3dc');p.round(ctx,936,179,251,322,18,'#fcf0d6');
 p.text(ctx,'手里的点心',635,201,24,'#705140');p.text(ctx,'点心小样',1057,201,24,'#705140');
 for(const r of map.items){
   const y=ys[r.action.index-1]+20;
   p.round(ctx,675,y-4,125,7,3,'#869da6');p.round(ctx,793,y-13,87,23,10,'#ad7052');p.oval(ctx,864,y-1,4,4,'#f9d59c');
 }
 l.order.forEach((x,i)=>cake(1058,ys[i],133,x,true));
 c.stack.forEach((motif,i)=>{
   const sliding=i<k&&t<1;
   const from=sliding?k-1-i:i;
   const f=.5-.5*Math.cos(t*Math.PI);
   const y=ys[from]+(ys[i]-ys[from])*f;
   cake(620+(sliding?(i-(k-1)/2)*Math.sin(t*Math.PI)*29:0),y,231,motif);
 });
 if(done)p.text(ctx,'点心装好啦',803,550,32,'#715343');
 else for(const r of map.controls)p.button(ctx,r,r.label,25);
 ctx.restore();
}
module.exports={initial,goal,count,valid,update,instruction,layout,draw};

},
"src/flower-beds.js":function(require,module,exports){
const petal=['','#db7573','#647fc2','#eeb238'];
function initial(l){return {seed:1,flowers:l.fixed.slice()};}
function valid(l,c){
  if(!c||Object.keys(c).length!==2||!Number.isInteger(c.seed)||c.seed<1||c.seed>l.seeds||!Array.isArray(c.flowers)||c.flowers.length!==l.fixed.length)return false;
  return Array.from(c.flowers).every((v,i)=>Number.isInteger(v)&&v>=0&&v<=l.seeds&&(!l.fixed[i]||v===l.fixed[i]));
}
function pairs(l,flowers){
  const out=[];
  for(let i=0;i<flowers.length;i++){
    if(!flowers[i])continue;
    if(i%l.cols+1<l.cols&&flowers[i]===flowers[i+1])out.push([i,i+1]);
    if(i+l.cols<flowers.length&&flowers[i]===flowers[i+l.cols])out.push([i,i+l.cols]);
  }
  return out;
}
function goal(l){return l.fixed.filter(v=>!v).length;}
function count(l,c){
  const conflicts=new Set(pairs(l,c.flowers).flat());
  return c.flowers.filter((v,i)=>v&&!l.fixed[i]&&!conflicts.has(i)).length;
}
function update(l,c,a){
  if(!a||goal(l)===count(l,c))return c;
  if(a.type==='reset')return c.seed!==1||c.flowers.some((v,i)=>v!==l.fixed[i])?initial(l):c;
  const n=a.index;
  if(!Number.isInteger(n))return c;
  if(a.type==='seed')return n>=1&&n<=l.seeds&&n!==c.seed?{flowers:c.flowers,seed:n}:c;
  if(a.type!=='plant'||n<0||n>=l.fixed.length||l.fixed[n]||c.flowers[n]===c.seed)return c;
  const flowers=c.flowers.slice();flowers[n]=c.seed;return {flowers,seed:c.seed};
}
function instruction(l,c){
  if(count(l,c)===goal(l))return '花开齐啦，隔壁都不一样！';
  if(pairs(l,c.flowers).length)return '看叹号两边，挑另一种花，把其中一块换一换。';
  return '先挑花，再点泥地种下。挨着一条边的花要不同。';
}
function layout(l){
  const rows=l.fixed.length/l.cols,w=140,h=104,cx=716,cy=405;
  const beds=l.fixed.map((_,index)=>({x:cx+(index%l.cols-l.cols/2)*w,y:cy+(Math.floor(index/l.cols)-rows/2)*h,w,h,index,action:{type:'plant',index}}));
  const seeds=Array.from({length:l.seeds},(_,i)=>({x:986,y:253+i*91,w:178,h:79,index:20+i,action:{type:'seed',index:i+1}}));
  return {items:[...beds,...seeds],beds,seeds,controls:[{x:985,y:519,w:180,h:74,index:100,label:'重新种',action:{type:'reset'}}],targets:[]};
}
function draw(ctx,l,c,m,ui={}){
  const p=require('./paint'),edges=pairs(l,c.flowers),done=count(l,c)===goal(l),events=ui.feedback&&ui.feedback.events||[],last=events.slice().reverse().find(e=>e.kind==='bedBloom');
  function flower(x,y,k,z){
    ctx.save();ctx.translate(x,y);ctx.scale(z,z);
    const n=[0,4,5,8][k];
    for(let j=0;j<n;j++){ctx.save();ctx.rotate(j*Math.PI*2/n);
      if(k===2){ctx.fillStyle=petal[k];ctx.beginPath();ctx.moveTo(0,-36);ctx.quadraticCurveTo(23,-11,0,-1);ctx.quadraticCurveTo(-23,-11,0,-36);ctx.fill();}
      else p.oval(ctx,0,-18,k===1?16:6,k===1?17:15,petal[k]);
      ctx.restore();}
    p.oval(ctx,0,0,10,10,k===3?'#875732':'#ffdb7f');p.oval(ctx,-2,-2,2,2,'#fff3c8');ctx.restore();
  }
  ctx.save();ctx.lineWidth=2;p.round(ctx,405,194,804,402,22,'#dce9d6');
  p.text(ctx,done?'花园开好啦':edges.length?'相同的花挨着了':'相邻两块，种不同的花',718,239,28,'#38654f');
  m.beds.forEach((r,i)=>{
    const x=r.x+r.w/2,y=r.y+r.h/2,k=c.flowers[i];
    p.round(ctx,r.x+2,r.y+2,r.w-4,r.h-4,12,l.fixed[i]?'#b8cba2':'#e7c39a','#a68b64');
    if(!k){p.oval(ctx,x,y+9,19,7,'#9e7958');p.oval(ctx,x-24,y-12,3,2,'#bd9974');p.oval(ctx,x+25,y+16,3,2,'#bd9974');}
    else{
      const t=!ui.still&&last&&last.cell===i&&last.seed===k?last.progress:1;
      flower(x,y,k,Number.isFinite(t)?(.83+.17*Math.min(1,t)):1);
      if(l.fixed[i]){p.round(ctx,r.x+6,r.y+8,36,25,7,'#f4efda');p.text(ctx,'定',r.x+24,r.y+20,18,'#617453');}
    }
  });
  for(const [a,b] of edges){
    const r=m.beds[a],s=m.beds[b],x=(r.x+s.x+r.w)/2,y=(r.y+s.y+r.h)/2;
    const vert=r.y===s.y;
    p.round(ctx,x-(vert?3:30),y-(vert?30:3),vert?6:60,vert?60:6,3,'#9a463b');
    p.oval(ctx,x,y,14,14,'#a84d41');p.text(ctx,'!',x,y+1,21,'#fff4dd');
  }
  if(done){p.text(ctx,'小花们都有自己的颜色',1075,360,21,'#38654f');}
  else{
    m.seeds.forEach((r,i)=>{const k=i+1,on=c.seed===k;p.round(ctx,r.x,r.y,r.w,r.h,19,on?'#fff2ba':'#faf8ed',on?'#9b7446':'#a1b49a');
      flower(r.x+44,r.y+r.h/2,k,.74);p.text(ctx,['','圆瓣花','尖瓣花','太阳花'][k],r.x+116,r.y+r.h/2,25,'#465941');});
    p.button(ctx,m.controls[0],'重新种',23);
  }
  ctx.restore();
}
module.exports={initial,valid,goal,count,update,instruction,layout,draw,pairs};

},
"src/color-bay.js":function(require,module,exports){
const fills=['','#83c3e2','#99d2aa','#f2cb87'];
const ink=['','#315b83','#356b51','#855b30'];
const names=['','蓝圆水','绿叶水','金星水'];

function near(l,i){
  const n=l.waters.length,k=l.cols;
  return [i%k?i-1:-1,i%k<k-1?i+1:-1,i-k,i+k].filter(v=>v>=0&&v<n);
}
// 先扩张已连接的水面，再只沿同色相接的岸边继续扩张。角碰角不能过水。
function spread(l,wet,tone){
  const grown=new Set(wet),queue=[...wet];
  for(let k=0;k<queue.length;k++){
    for(const j of near(l,queue[k]))if(!grown.has(j)&&l.waters[j]===tone){grown.add(j);queue.push(j);}
  }
  return grown;
}
function board(l,tides){
  let tone=l.waters[l.flag],wet=spread(l,new Set([l.flag]),tone);
  for(const v of tides){
    if(!Number.isInteger(v)||v<1||v>l.tones||v===tone)return null;
    const grown=spread(l,wet,v);
    if(grown.size===wet.size)return null;
    wet=grown;tone=v;
  }
  return {tone,wet};
}
function initial(){return {tides:[]};}
function goal(l){return l.waters.length-1;}
function count(l,c){return board(l,c.tides).wet.size-1;}
function valid(l,c){return !!c&&Object.keys(c).length===1&&Array.isArray(c.tides)&&c.tides.length<=goal(l)&&!!board(l,c.tides);}
function update(l,c,a){
  const {tone,wet}=board(l,c.tides);
  if(!a||wet.size===l.waters.length)return c;
  if(a.type==='reset')return c.tides.length?initial():c;
  if(a.type==='undo')return c.tides.length?{tides:c.tides.slice(0,-1)}:c;
  if(a.type!=='tide'||!Number.isInteger(a.index)||a.index<1||a.index>l.tones||a.index===tone||spread(l,wet,a.index).size===wet.size)return c;
  return {tides:[...c.tides,a.index]};
}
function instruction(l,c){return count(l,c)===goal(l)?'小旗周围的水湾连成一大片啦！':'看看小旗水面挨着哪种颜色，点下面的水滴接过来。';}
function layout(l){
  const rows=l.waters.length/l.cols,w=Math.min(143,660/l.cols),h=Math.min(94,219/rows);
  const cells=l.waters.map((_,i)=>({x:803+(i%l.cols-l.cols/2)*w,y:356+(Math.floor(i/l.cols)-rows/2)*h,w,h,index:i}));
  return {cells,items:Array.from({length:l.tones},(_,i)=>({x:431+131*i,y:492,w:120,h:86,index:i,action:{type:'tide',index:i+1}})),
    controls:[{x:874,y:495,w:154,h:80,label:'撤回',index:100,action:{type:'undo'}},{x:1044,y:495,w:145,h:80,label:'重来',index:101,action:{type:'reset'}}],targets:[]};
}
function draw(ctx,l,c,m,ui={}){
  const p=require('./paint'),{tone,wet}=board(l,c.tides);
  const event=(ui.feedback?.events||[]).slice().reverse().find(e=>e.kind==='baySpread'&&e.step===c.tides.length&&e.tone===tone);
  const t=event&&!ui.still?Math.max(0,Math.min(1,event.progress)):1;
  const prior=t<1&&c.tides.length?board(l,c.tides.slice(0,-1)).wet:wet;
  const wave=(x,y,k,w)=>{ctx.strokeStyle=k;ctx.lineWidth=w;ctx.beginPath();ctx.moveTo(x-13,y);ctx.quadraticCurveTo(x-6,y-6,x,y);ctx.quadraticCurveTo(x+6,y+6,x+13,y);ctx.stroke();};
  function mark(x,y,k,r){
    ctx.save();ctx.translate(x,y);ctx.fillStyle=ink[k];
    if(k===1){ctx.lineWidth=3;ctx.strokeStyle=ink[k];ctx.beginPath();ctx.arc(0,0,r*.7,0,Math.PI*2);ctx.stroke();}
    if(k===2){ctx.beginPath();ctx.moveTo(-r,r*.54);ctx.quadraticCurveTo(-r*.8,-r*.86,r,-r*.65);ctx.quadraticCurveTo(r*.8,r*.8,-r,r*.54);ctx.fill();}
    if(k===3)p.star(ctx,0,0,r,ink[k]);
    ctx.restore();
  }
  ctx.save();p.round(ctx,402,192,810,402,25,'#d4e9df');
  p.text(ctx,wet.size===l.waters.length?'水湾都连起来啦':'小旗里的水一起换色',800,220,25,'#335e62');
  for(const r of m.cells){
    const i=r.index,on=wet.has(i),v=on?tone:l.waters[i],x=r.x+r.w/2,y=r.y+r.h/2;
    ctx.fillStyle=fills[v];ctx.fillRect(r.x,r.y,r.w+.4,r.h+.4);
    mark(x,y+3,v,13);wave(x+24,y+19,'#ffffff',2);
    if(on&&!prior.has(i)&&t<1){ctx.save();ctx.globalAlpha=1-t;ctx.strokeStyle='#fffce2';ctx.lineWidth=5;ctx.beginPath();ctx.arc(x,y,9+27*t,0,Math.PI*2);ctx.stroke();ctx.restore();}
    const sides=[[i%l.cols?i-1:-1,r.x,r.y,r.x,r.y+r.h],[i%l.cols<l.cols-1?i+1:-1,r.x+r.w,r.y,r.x+r.w,r.y+r.h],[i-l.cols,r.x,r.y,r.x+r.w,r.y],[i+l.cols,r.x,r.y+r.h,r.x+r.w,r.y+r.h]];
    for(const [j,a,b,d,e] of sides){
      const outside=j<0||j>=l.waters.length,edge=on&&!wet.has(j);
      if(!edge&&!outside&&(on||wet.has(j)||l.waters[i]===l.waters[j]))continue;
      ctx.strokeStyle=edge?'#355e65':'#838f84';ctx.lineWidth=edge?5:2;ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(d,e);ctx.stroke();
    }
  }
  const flag=m.cells[l.flag],x=flag.x+17,y=flag.y+12;
  ctx.fillStyle='#5f5049';ctx.fillRect(x,y,4,29);ctx.fillStyle='#fff9dc';ctx.beginPath();ctx.moveTo(x+3,y);ctx.lineTo(x+25,y+6);ctx.lineTo(x+3,y+14);ctx.closePath();ctx.fill();
  if(wet.size===l.waters.length)p.text(ctx,'一面小旗，一片大水湾',804,537,30,'#335e62');
  else{
    for(const r of m.items){const k=r.action.index,x=r.x+r.w/2;p.round(ctx,r.x,r.y,r.w,r.h,18,fills[k],ink[k]);mark(x,r.y+24,k,15);p.text(ctx,names[k],x,r.y+62,23,ink[k]);}
    for(const r of m.controls)p.button(ctx,r,r.label,24);
  }
  ctx.restore();
}
module.exports={initial,goal,count,valid,update,instruction,layout,draw,board};

},
"src/star-route.js":function(require,module,exports){
function initial(l){return {stops:[l.startPost]};}
function edge(l,a,b){return l.roads.findIndex(([x,y])=>x===a&&y===b||x===b&&y===a);}
function marked(l,stops){
  const used=new Set();
  for(let i=1;i<stops.length;i++){
    const e=edge(l,stops[i-1],stops[i]);if(e<0||used.has(e))return null;used.add(e);
  }
  return used;
}
function valid(l,c){
  return !!c && Object.keys(c).length===1 && Array.isArray(c.stops) && c.stops.length>=1 && c.stops.length<=l.roads.length+1 &&
    c.stops[0]===l.startPost && Array.from(c.stops).every(n=>Number.isInteger(n)&&n>=0&&n<l.posts.length) && marked(l,c.stops)!==null;
}
function count(l,c){return c.stops.length-1;}
function goal(l){return l.roads.length;}
function update(l,c,a){
  if(!a||count(l,c)===goal(l))return c;
  if(a.type==='undo')return c.stops.length>1?{stops:c.stops.slice(0,-1)}:c;
  if(a.type==='reset')return c.stops.length>1?initial(l):c;
  const next=a.index;
  if(a.type!=='deliver'||!Number.isInteger(next))return c;
  const e=edge(l,c.stops[c.stops.length-1],next);
  return e<0||marked(l,c.stops).has(e)?c:{stops:[...c.stops,next]};
}
function exits(l,c){
  const pos=c.stops[c.stops.length-1], used=marked(l,c.stops);
  return l.roads.flatMap(([a,b],i)=>used.has(i)?[]:a===pos?[b]:b===pos?[a]:[]);
}
// 投递前只绘制邮包位置；选距指尖最近的可用路段，并投影到线段上。
function dragPosition(l,c,point){
  const at=c.stops[c.stops.length-1],[x,y]=l.posts[at];
  let best={x,y},distance=Infinity;
  for(const i of exits(l,c)){
    const dx=l.posts[i][0]-x,dy=l.posts[i][1]-y;
    const t=Math.max(0,Math.min(1,((point.x-x)*dx+(point.y-y)*dy)/(dx*dx+dy*dy)));
    const px=x+t*dx,py=y+t*dy,d=(point.x-px)**2+(point.y-py)**2;
    if(d<distance){distance=d;best={x:px,y:py};}
  }
  return best;
}
function instruction(l,c){
  if(count(l,c)===goal(l))return '星星邮路都盖好邮戳啦！';
  if(!exits(l,c).length)return '还有信没送到。撤回一步，回到能换路的地方吧。';
  return '拖邮包到下一站，也可以点站送信。盖过邮戳的路不能再走。';
}
function layout(l){
  const items=l.posts.map(([x,y],i)=>({x:x-53,y:y-38,w:106,h:76,index:i,action:{type:'deliver',index:i}}));
  return {items,targets:[],controls:[
    {x:560,y:503,w:204,h:77,index:100,label:'撤回一步',action:{type:'undo'}},
    {x:841,y:503,w:205,h:77,index:101,label:'重新送',action:{type:'reset'}}]};
}
function draw(ctx,l,c,m,ui={}){
 const p=require('./paint'),used=marked(l,c.stops),at=c.stops[c.stops.length-1],possible=exits(l,c),done=used.size===l.roads.length;
 const event=(ui.feedback?.events||[]).slice().reverse().find(e=>e.kind==='postRide'&&e.to===at&&e.length===c.stops.length&&c.stops[c.stops.length-2]===e.from);
 const t=event&&!ui.still?Math.min(1,Math.max(0,event.progress)):1;
 function line(x,y,u,v,color,width){
   ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.lineCap='round';ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();
 }
 function letter(x,y,s){
   p.round(ctx,x-s/2,y-s*.33,s,s*.66,4,'#ffedaf','#945c32');
   line(x-s*.45,y-s*.26,x,y+s*.02,'#945c32',2);line(x,y+s*.02,x+s*.45,y-s*.26,'#945c32',2);
 }
 ctx.save();
 p.round(ctx,405,188,800,408,26,'#eee2c7');p.round(ctx,428,250,755,236,17,'#f8f1dd');
 p.text(ctx,done?'每条邮路都送到啦！':'走一次，盖一枚邮戳',806,217,27,'#63543f');
 l.roads.forEach(([a,b],i)=>{
   const [x,y]=l.posts[a],[u,v]=l.posts[b],posted=used.has(i),mx=(x+u)/2,my=(y+v)/2;
   line(x,y,u,v,posted?'#729b8d':'#bb8551',posted?7:10);
   if(posted){p.oval(ctx,mx,my,12,12,'#71978c');line(mx-5,my,mx-1,my+4,'#fff6dc',3);line(mx-1,my+4,mx+6,my-5,'#fff6dc',3);}
   else letter(mx,my,27);
 });
 l.posts.forEach(([x,y],i)=>{
   if(possible.includes(i))p.oval(ctx,x,y,36,33,'#f1ce78');
   p.oval(ctx,x,y,28,26,'#bfaa86');p.oval(ctx,x,y-2,25,23,'#fffae8');
   if(i===l.startPost){p.round(ctx,x-16,y-14,32,25,5,'#a75042');p.round(ctx,x-10,y-8,20,4,2,'#ffe6c9');}
   else p.star(ctx,x,y-2,14,'#efbe60');
 });
 const [x,y]=l.posts[at],pos=t<1&&event?l.posts[event.from]:l.posts[at],drag=ui.postDrag?dragPosition(l,c,ui.postDrag):null,bx=drag?drag.x:pos[0]+(x-pos[0])*t,by=drag?drag.y:pos[1]+(y-pos[1])*t;
 p.round(ctx,bx-19,by-34,38,25,7,'#317977','#225856');letter(bx,by-23,18);
 if(done)p.text(ctx,'最后一封星星信送到了',806,542,30,'#435e4e');else for(const r of m.controls)p.button(ctx,r,r.label,25,!possible.length&&r.action.type==='undo');
 ctx.restore();
}
module.exports={initial,valid,count,goal,update,instruction,layout,draw,dragPosition};

},
"src/lamp-toggle.js":function(require,module,exports){
const LIMIT=12,NAMES={moon:'月灯',star:'星灯',spare:'空架',hub:'分线盒'};
function initial(l){return {selected:null,sockets:l.sources.map(()=>null),history:[]};}
function square(l,i){return l.sources.includes('hub')&&l.sources[i]==='battery';}
function fits(l,i,j){const dest=l.ports[j];return dest==='spare'||(square(l,i)===(dest==='hub'));}
function power(l,sockets){
 const powered=new Set(['battery']);
 // 只从电池向已接线的设备传播。下游插线的先后顺序不参与判定。
 for(let pass=0;pass<l.sources.length;pass++)sockets.forEach((j,i)=>{if(j!==null&&powered.has(l.sources[i]))powered.add(l.ports[j]);});
 return powered;
}
function goal(l){return l.lamps.length;}
function count(l,c){const p=power(l,c.sockets);return l.lamps.filter(k=>p.has(k)).length;}
function good(l,row){
 if(!Array.isArray(row)||row.length!==l.sources.length)return false;
 const used=new Set();
 return Array.from(row).every((j,i)=>j===null||Number.isInteger(j)&&j>=0&&j<l.ports.length&&fits(l,i,j)&&!used.has(j)&&!!used.add(j));
}
function valid(l,c){
 if(!c||Object.keys(c).length!==3||!(c.selected===null||(Number.isInteger(c.selected)&&c.selected>=0&&c.selected<l.sources.length))||
  !Array.isArray(c.history)||c.history.length>LIMIT)return false;
 let prev=null;
 for(const row of [...c.history,c.sockets]){
   if(!good(l,row))return false;
   if(prev){const diff=row.map((j,i)=>j!==prev[i]?i:-1).filter(i=>i>=0);
     if(diff.length!==1||row[diff[0]]===null||count(l,{sockets:prev})===goal(l))return false;}
   prev=row;
 }
 return c.selected===null||count(l,c)!==goal(l);
}
function update(l,c,a){
 if(!a||count(l,c)===goal(l))return c;
 if(a.type==='undo')return c.history.length?{selected:null,sockets:c.history[c.history.length-1],history:c.history.slice(0,-1)}:c.selected!==null?{...c,selected:null}:c;
 if(a.type==='reset')return c.selected!==null||c.history.length||c.sockets.some(j=>j!==null)?initial(l):c;
 const i=a.index;if(!Number.isInteger(i))return c;
 if(a.type==='plug'&&i>=0&&i<l.sources.length)return {...c,selected:c.selected===i?null:i};
 const plug=a.type==='wire'?a.plug:c.selected;
 if(!['socket','wire'].includes(a.type)||!Number.isInteger(plug)||plug<0||plug>=l.sources.length||
    i<0||i>=l.ports.length||!fits(l,plug,i)||c.sockets.includes(i))return c;
 const sockets=c.sockets.slice();sockets[plug]=i;return {selected:null,sockets,history:[...c.history,c.sockets].slice(-LIMIT)};
}
function instruction(l,c){
 const live=power(l,c.sockets);if(count(l,c)===goal(l))return '萤灯都接通了！';
 if(c.selected!==null)return '线头选好啦。点一个能放下它的空插座。';
 if(c.sockets.some((j,i)=>j!==null&&l.sources[i]==='hub'&&!live.has('hub')))return '灯线接好却还没亮。把电池的线接到分线盒。';
 if(c.sockets.includes(l.ports.indexOf('spare')))return '空架只放线头，不会点灯。选那根线，换个插座。';
 return '把线头拖到插座，也可以点线头，再点插座。';
}
function layout(l){
 const hub=l.sources.length>1, two=l.sources.length>2;
 const plugs=l.sources.map((_,i)=>({x:(i===0?(hub?512:600):826)-49,y:(i===0?337:two?i===1?293:405:337)-37,w:98,h:74,index:i,action:{type:'plug',index:i}}));
 const ports=l.ports.map((k,j)=>({x:(k==='hub'?663:k==='spare'?529:hub?1026:936)-46,y:(k==='hub'?337:k==='spare'?454:two?k==='moon'?293:405:337)-37,w:92,h:74,index:10+j,action:{type:'socket',index:j}}));
 return {items:[...plugs,...ports],plugs,ports,controls:[{x:708,y:502,w:190,h:76,index:100,label:'撤回一步',action:{type:'undo'}},{x:934,y:502,w:194,h:76,index:101,label:'重新接线',action:{type:'reset'}}],targets:[]};
}
function draw(ctx,l,c,m,ui={}){
 const p=require('./paint'),live=power(l,c.sockets),hub=l.sources.length>1;
 const event=(ui.feedback?.events||[]).slice().reverse().find(e=>e.kind==='wireGlow'&&c.sockets[e.plug]===e.socket);
 const center=r=>[r.x+r.w/2,r.y+r.h/2], lit='#d59326',cold='#82989a';
 const line=(x,y,u,v,color,width)=>{ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.stroke();};
 ctx.save();p.round(ctx,405,187,800,411,24,'#e2e7dc');p.round(ctx,427,239,756,248,22,'#eff2e9');
 p.text(ctx,count(l,c)===goal(l)?'灯亮啦！':'把光从电池送到灯里',803,215,26,'#465d55');
 const [bx,by]=center(m.plugs[0]);p.round(ctx,bx-67,by-88,60,41,8,'#b2ca8f','#4a6546');p.round(ctx,bx-7,by-77,8,15,3,'#4a6546');p.text(ctx,'电池',bx-37,by-67,21,'#3d5035');
 line(bx-32,by-47,bx,by,'#849662',5);
 if(hub){const rc=m.ports[0],[x,y]=center(rc);
   p.round(ctx,x-28,242,244,222,18,'#d0deda','#77938d');p.text(ctx,'分线盒',x+84,264,22,'#3e625b');
   for(let i=1;i<m.plugs.length;i++){const [u,v]=center(m.plugs[i]);line(x,y,x+63,y,live.has('hub')?lit:cold,5);line(x+63,y,u,v,live.has('hub')?lit:cold,5);}
 }
 l.ports.forEach((key,j)=>{if(!l.lamps.includes(key))return;const [x,y]=center(m.ports[j]),lampX=x+87,on=live.has(key);
   line(x,y,lampX-10,y,on?lit:cold,6);if(on)p.oval(ctx,lampX,y,43,43,'#fff2bc');
   p.oval(ctx,lampX,y,28,30,on?'#f9d675':'#a9b8ba');p.text(ctx,key==='moon'?'☾':'★',lampX,y,29,on?'#7d5925':'#54686a');
   p.text(ctx,NAMES[key],lampX,y+45,19,'#455b58');});
 const drag=ui.wireDrag,active=drag?drag.plug:c.selected;
 for(const [i,j] of c.sockets.entries()){
   if(drag&&drag.plug===i)continue;
   if(j===null)continue;const [x,y]=center(m.plugs[i]),[u,v]=center(m.ports[j]);
   line(x,y,u,v,'#fff9e8',12);line(x,y,u,v,live.has(l.sources[i])?lit:cold,7);
   if(event&&event.plug===i&&!ui.still&&event.progress<1){const t=event.progress;p.oval(ctx,x+(u-x)*t,y+(v-y)*t,9,9,'#fff6ac');}
 }
 const shape=(x,y,sq,size,fill)=>sq?p.round(ctx,x-size,y-size,2*size,2*size,3,fill):p.oval(ctx,x,y,size,size,fill);
 m.ports.forEach((r,j)=>{const [x,y]=center(r),k=l.ports[j],free=!c.sockets.includes(j),aim=free&&active!==null&&fits(l,active,j);
   if(drag&&aim&&drag.target===j)p.oval(ctx,x,y,40,37,'#81c498');
   p.round(ctx,x-28,y-25,56,50,10,aim?'#fbe5a3':'#ece5d4',aim?'#ac7921':'#87958b');
   if(k==='spare'){shape(x-10,y,true,8,'#5f6864');shape(x+10,y,false,8,'#5f6864');p.text(ctx,'空架',x+64,y,21,'#6a6a58');}
   else shape(x,y,k==='hub',15,'#526763');
   if(!free)p.oval(ctx,x,y,6,6,'#f8ebbf');
 });
 m.plugs.forEach((r,i)=>{const [x,y]=center(r),sel=active===i;
   if(sel)p.oval(ctx,x,y,34,34,'#f5cc70');shape(x,y,square(l,i),23,live.has(l.sources[i])?'#d6984d':'#849b99');
   p.text(ctx,'›',x,y-1,26,'#fff7e1');
 });
 if(drag){
   const [x,y]=center(m.plugs[drag.plug]),color=live.has(l.sources[drag.plug])?lit:cold;
   line(x,y,drag.x,drag.y,'#fff9e8',13);line(x,y,drag.x,drag.y,color,7);
   shape(drag.x,drag.y,square(l,drag.plug),15,color);
 }
 if(count(l,c)===goal(l))p.text(ctx,'每盏灯都有电啦',809,539,30,'#485c40');else for(const r of m.controls)p.button(ctx,r,r.label,24);
 ctx.restore();
}
module.exports={initial,goal,count,valid,update,instruction,layout,draw,power};

},
"src/bead-drop.js":function(require,module,exports){
function initial(){return {drops:[]};}
function board(l,drops){
 const columns=l.targetCols.map(()=>[]);
 for(let i=0;i<drops.length;i++){
  const k=drops[i];
  if(!Number.isInteger(k)||!columns[k]||columns[k].length>=l.targetCols[k].length)return null;
  columns[k].push(l.beads[i]);
 }
 return columns;
}
function valid(l,c){return !!c&&Object.keys(c).length===1&&Array.isArray(c.drops)&&c.drops.length<=l.beads.length&&board(l,c.drops)!==null;}
function goal(l){return l.beads.length;}
function count(l,c){return board(l,c.drops).reduce((a,col,k)=>a+col.filter((b,i)=>b===l.targetCols[k][i]).length,0);}
function update(l,c,a){
 if(!a||count(l,c)===goal(l))return c;
 if(a.type==='undo')return c.drops.length?{drops:c.drops.slice(0,-1)}:c;
 if(a.type==='reset')return c.drops.length?initial():c;
 if(a.type!=='drop'||!Number.isInteger(a.index))return c;
 const k=a.index,cols=board(l,c.drops);
 if(!cols[k]||cols[k].length>=l.targetCols[k].length||c.drops.length>=l.beads.length)return c;
 return {drops:[...c.drops,k]};
}
function instruction(l,c){
 if(count(l,c)===goal(l))return '珠子站好啦，和旁边的小画一样！';
 const cols=board(l,c.drops),next=l.beads[c.drops.length];
 if(cols.some((col,k)=>col.some((v,i)=>l.targetCols[k][i]!==v)))return '有颗珠子和小样不同，撤回换条滑道试试。';
 if(!cols.some((col,k)=>l.targetCols[k][col.length]===next))return '下一颗没有合适的底座了。撤回一步，给它留个位置。';
 return '把金圈里的珠子拖进滑道，也可以点滑道让它落下。';
}
function layout(l){
 const w=133,cx=678;
 const nextBeads=l.beads.map((_,index)=>({x:608+index*78-38,y:205,w:76,h:76,index}));
 return {nextBeads,items:l.targetCols.map((_,index)=>({index,x:cx+(index-l.targetCols.length/2)*w+3,y:296,w:w-6,h:184,action:{type:'drop',index}})),
 controls:[{index:100,x:568,y:512,w:196,h:75,label:'撤回一步',action:{type:'undo'}},{index:101,x:855,y:512,w:190,h:75,label:'重新落',action:{type:'reset'}}],targets:[]};
}
function draw(ctx,l,c,m,ui={}){
 const p=require('./paint'),cols=board(l,c.drops),done=count(l,c)===goal(l);
 const dyes=['','#edab86','#8abeca','#b5bd80'],outlines=['','#a3614a','#416e83','#647044'];
 function bead(x,y,kind,r){
  p.oval(ctx,x,y,r,r,outlines[kind]);p.oval(ctx,x,y-1,r-2,r-2,dyes[kind]);
  if(kind===1)p.oval(ctx,x,y,r*.35,r*.35,'#fff5db');
  if(kind===2){ctx.fillStyle='#fff5db';ctx.beginPath();ctx.moveTo(x,y-r*.52);ctx.lineTo(x+r*.47,y+r*.35);ctx.lineTo(x-r*.47,y+r*.35);ctx.closePath();ctx.fill();}
  if(kind===3)p.star(ctx,x,y,r*.53,'#fff5db');
 }
 const drag=ui.beadDrag,next=c.drops.length,ev=ui.feedback?.events.slice().reverse().find(e=>e.kind==='beadFall'&&e.step===next&&e.index===c.drops[next-1]);
 const t=ev&&!ui.still?Math.max(0,Math.min(1,ev.progress)):1;
 ctx.save();p.round(ctx,405,190,805,408,22,'#e7e1d4');
 p.round(ctx,430,200,749,85,17,'#fbf2de');
 p.text(ctx,done?'全部落好啦':'接下来',499,242,25,'#695a45');
 for(let i=0;i<l.beads.length;i++){
  const x=m.nextBeads[i].x+m.nextBeads[i].w/2,k=l.beads[i];
  if(i===next)p.oval(ctx,x,243,32,32,'#ca9931');
  if(i<next||i===next&&drag)p.oval(ctx,x,243,14,14,'#d4cbbc');else bead(x,243,k,24);
 }
 p.round(ctx,930,293,245,198,16,'#fbefd6');
 p.text(ctx,'照着拼',1053,318,23,'#655942');
 for(const r of m.items){
  const i=r.index,col=cols[i],cx=r.x+r.w/2,max=l.targetCols[i].length;
  const topY=465-64*max;
  p.round(ctx,r.x+6,topY,r.w-12,64*max+12,10,'#bb9e75');
  p.round(ctx,r.x+11,topY,r.w-22,64*max+5,8,'#fbf4e4');
  const hover=drag&&drag.target===i,full=col.length===max;
  p.round(ctx,r.x+14,296,r.w-28,33,10,hover?(full?'#a36249':'#417969'):'#8c9d8d');
  p.text(ctx,hover&&full?'已满':'落珠 ↓',cx,312,21,'#fff9e9');
  for(let j=0;j<max;j++)p.oval(ctx,cx,435-64*j,27,27,'#e4dcc8');
  for(let j=0;j<max;j++){
   const y=435-64*j,x2=1051+(i-(l.targetCols.length-1)/2)*67;
   bead(x2,451-j*53,l.targetCols[i][j],21);
   if(hover&&j===col.length){
    p.oval(ctx,cx,y,30,30,'#d8ad49');p.oval(ctx,cx,y,25,25,'#fff4ce');
    ctx.save();ctx.globalAlpha=.52;bead(cx,y,l.beads[next],22);ctx.restore();
   }
   if(j<col.length){
    const falling=t<1&&ev.index===i&&j===col.length-1;
    bead(cx,falling?307+(y-307)*t*t:y,col[j],25);
    if(col[j]!==l.targetCols[i][j])p.text(ctx,'!',cx+38,y,25,'#934630');
   }
  }
 }
 if(drag&&!done&&next<l.beads.length)bead(drag.x,drag.y-23,l.beads[next],26);
 if(done)p.text(ctx,'收下一幅小珠画',804,545,29,'#547564');else for(const r of m.controls)p.button(ctx,r,r.label,25);
 ctx.restore();
}
module.exports={initial,goal,count,valid,update,instruction,layout,draw,board};

},
"src/light-bend.js":function(require,module,exports){
const LIMIT=12;
function initial(l){return {angles:l.angles.slice(),history:[]};}
// 光从月亮向右出发；斜镜和反斜镜交换横纵方向，镜子的两面都能反射。
function ray(l,angles){
 const path=[l.moonCell],seen=new Set();
 let x=l.moonCell%l.cols,y=Math.floor(l.moonCell/l.cols),dx=1,dy=0;
 for(;;){
  x+=dx;y+=dy;
  if(x<0||x>=l.cols||y<0||y>=l.rows)return {path,dx,dy,hit:false};
  const cell=x+y*l.cols, key=cell+','+dx+','+dy;
  if(seen.has(key)||cell===l.moonCell)return {path,dx,dy,hit:false};
  seen.add(key);path.push(cell);
  if(cell===l.starCell)return {path,dx,dy,hit:true};
  const mirror=l.mirrors.indexOf(cell);
  if(mirror>=0)[dx,dy]=angles[mirror]?[dy,dx]:[-dy,-dx];
 }
}
function goal(){return 1;}
function count(l,c){return ray(l,c.angles).hit?1:0;}
function valid(l,c){
 if(!c||Object.keys(c).length!==2||!Array.isArray(c.history)||c.history.length>LIMIT)return false;
 let prev=null;
 for(const row of [...c.history,c.angles]){
  if(!Array.isArray(row)||row.length!==l.mirrors.length||!Array.from(row).every(a=>a===0||a===1))return false;
  if(prev&&(ray(l,prev).hit||row.filter((a,i)=>a!==prev[i]).length!==1))return false;
  prev=row;
 }
 return true;
}
function update(l,c,a){
 if(!a||count(l,c))return c;
 if(a.type==='reset')return c.history.length||c.angles.some((v,i)=>v!==l.angles[i])?initial(l):c;
 if(a.type==='undo')return c.history.length?{angles:c.history[c.history.length-1],history:c.history.slice(0,-1)}:c;
 if(a.type!=='tilt'||!Number.isInteger(a.index)||a.index<0||a.index>=l.mirrors.length)return c;
 const angles=c.angles.slice();angles[a.index]^=1;
 return {angles,history:[...c.history,c.angles].slice(-LIMIT)};
}
function instruction(l,c){
 if(count(l,c))return '月光拐过弯，星星亮啦！';
 return '点小镜子，看看月光往哪边拐。把光送到星星上。';
}
function layout(l){
 const w=Math.min(155,680/l.cols),h=86;
 const cells=Array.from({length:l.cols*l.rows},(_,i)=>({x:805+(i%l.cols-(l.cols-1)/2)*w,y:361+(Math.floor(i/l.cols)-(l.rows-1)/2)*h}));
 const items=l.mirrors.map((cell,index)=>({index,x:cells[cell].x-54,y:cells[cell].y-41,w:108,h:82,action:{type:'tilt',index}}));
 return {items,cells,targets:[],controls:[{x:560,y:507,w:201,h:76,index:100,label:'撤回一步',action:{type:'undo'}},{x:847,y:507,w:196,h:76,index:101,label:'重新照',action:{type:'reset'}}]};
}
function draw(ctx,l,c,m,ui={}){
 const p=require('./paint'),{path,hit,dx,dy}=ray(l,c.angles),sky='#405470';
 const event=ui.feedback?.events.slice().reverse().find(e=>e.kind==='mirrorGleam'&&c.angles[e.index]===e.angle);
 const t=event&&!ui.still?Math.min(1,Math.max(0,event.progress)):1;
 const moon=m.cells[l.moonCell],star=m.cells[l.starCell],end=m.cells[path[path.length-1]];
 function stroke(a,b,color,width){
  ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.lineWidth=width;ctx.strokeStyle=color;ctx.lineCap='round';ctx.stroke();
 }
 ctx.save();
 p.round(ctx,407,190,795,407,24,'#d6dcea');p.round(ctx,426,210,756,281,18,sky);
 for(const r of m.cells)p.oval(ctx,r.x,r.y,3,3,'#7788a0');
 for(const [color,width] of [['#bd9355',16],['#ffe39a',10],['#fff9cb',4]]){
  for(let i=1;i<path.length;i++)stroke(m.cells[path[i-1]],m.cells[path[i]],color,width);
  if(!hit)stroke(end,{x:end.x+dx*53,y:end.y+dy*36},color,width);
 }
 p.oval(ctx,moon.x,moon.y,31,31,sky);p.moon(ctx,moon.x,moon.y,27,sky);
 if(hit)p.oval(ctx,star.x,star.y,36,36,'#cb9752');
 p.star(ctx,star.x,star.y,29,hit?'#fff6aa':'#afc0d5');
 m.items.forEach((r,i)=>{
  const {x,y}=m.cells[l.mirrors[i]],lit=path.includes(l.mirrors[i]);
  if(event&&event.index===i&&t<1){ctx.save();ctx.globalAlpha=1-t;p.oval(ctx,x,y,39+t*10,39+t*10,'#efffff');ctx.restore();}
  p.oval(ctx,x,y,36,36,lit?'#ffdc85':'#a5b4ce');p.oval(ctx,x,y,31,31,'#365263');
  const s=c.angles[i]?1:-1,a={x:x-21,y:y-s*21},b={x:x+21,y:y+s*21};
  stroke(a,b,'#68b7cb',15);stroke(a,b,'#e6fbff',8);
 });
 if(hit)p.text(ctx,'星星接到月光啦',806,544,30,'#385578');
 else for(const r of m.controls)p.button(ctx,r,r.label,25);
 ctx.restore();
}
module.exports={initial,valid,count,goal,update,instruction,layout,draw,ray};

},
"src/cup-chase.js":function(require,module,exports){
function initial(){return {step:-1,pick:null};}
function goal(){return 1;}
function starPosition(l,step){
 let pos=l.starAt;
 for(let i=0;i<step;i++){
  const [a,b]=l.swaps[i];
  if(pos===a)pos=b;else if(pos===b)pos=a;
 }
 return pos;
}
function valid(l,c){
 return !!c&&Object.keys(c).length===2&&Number.isInteger(c.step)&&c.step>=-1&&c.step<=l.swaps.length&&
   (c.pick===null||c.step===l.swaps.length&&Number.isInteger(c.pick)&&c.pick>=0&&c.pick<l.cups);
}
function count(l,c){return c.step===l.swaps.length&&c.pick===starPosition(l,c.step)?1:0;}
function update(l,c,a){
 if(!a||count(l,c))return c;
 if(a.type==='again')return c.step<0?c:initial();
 if(c.pick!==null)return c;
 if(a.type==='cover'&&c.step===-1)return {step:0,pick:null};
 if(a.type==='swap'&&c.step>=0&&c.step<l.swaps.length)return {step:c.step+1,pick:null};
 if(a.type==='guess'&&c.step===l.swaps.length&&Number.isInteger(a.index)&&a.index>=0&&a.index<l.cups)
   return {step:c.step,pick:a.index};
 return c;
}
function instruction(l,c){
 if(count(l,c))return '找到了，星星一直跟着这只杯子！';
 if(c.step<0)return '记住星星在哪儿，准备好再盖上杯子。';
 if(c.pick!==null)return '这只杯子里是空的。点再看一次，跟住藏星星的杯子。';
 if(c.step<l.swaps.length)return '点换位置，看看藏星星的杯子去了哪里。';
 return '星星现在藏在哪里？点一只杯子，打开看看。';
}
function layout(l,c){
 const items=Array.from({length:l.cups},(_,i)=>({x:802+(i-(l.cups-1)/2)*227-85,y:290,w:170,h:151,index:i,action:{type:'guess',index:i}}));
 const control=(x,index,label,type)=>({x,y:499,w:203,h:80,index,label,action:{type}});
 return {items,controls:[control(466,100,'盖上杯子','cover'),c?.step===-1?control(704,103,'慢一点','pace'):control(704,101,'换位置','swap'),control(942,102,'再看一次','again')],targets:[]};
}
function draw(ctx,l,c,map,ui={}){
 const p=require('./paint'),finished=count(l,c),ready=c.step===l.swaps.length,shown=c.step===-1;
 const event=ui.feedback?.events.slice().reverse().find(e=>e.kind==='cupSwap'&&e.step===c.step);
 const moving=!!(event&&c.step>0&&!ui.still&&c.pick===null&&event.progress<1);
 const mid=i=>map.items[i].x+85,cy=366,ink='#45596a';
 function cup(x,y){
  ctx.save();ctx.translate(x,y);
  p.oval(ctx,0,-35,41,8,'#368283');
  ctx.beginPath();ctx.moveTo(-41,-35);ctx.lineTo(41,-35);ctx.lineTo(55,33);ctx.lineTo(-55,33);ctx.closePath();
  ctx.fillStyle='#52a7a5';ctx.fill();
  p.oval(ctx,0,-35,39,6,'#86c8bd');
  p.round(ctx,-59,27,118,13,6,'#347575');
  p.round(ctx,-36,-24,9,42,4,'#86c8bd');
  p.oval(ctx,-11,-4,3,4,'#28585a');p.oval(ctx,11,-4,3,4,'#28585a');
  ctx.beginPath();ctx.moveTo(-6,4);ctx.quadraticCurveTo(0,10,6,4);ctx.strokeStyle='#28585a';ctx.lineWidth=3;ctx.stroke();ctx.restore();
 }
 ctx.save();p.round(ctx,403,187,803,407,25,'#d9e7e3');
 p.round(ctx,424,245,760,240,24,'#fff1d8');
 const title=finished?'星星回来啦':shown?'看好星星':moving?'看着杯子走':c.pick!==null?'这里空空的':ready?'打开一只杯子':'准备换位置';
 p.text(ctx,title,802,215,27,ink);
 if(ui.cupSlow&&!finished){
   p.round(ctx,450,195,151,39,17,'#fff1c6');
   p.text(ctx,'慢速',526,215,23,'#805b20');
 }
 if(!shown&&!finished)for(let i=0;i<l.swaps.length;i++)p.oval(ctx,1048+i*33,216,10,10,i<c.step?'#528c7a':'#fff7db');
 map.items.forEach((r,i)=>{
  const x=mid(i);p.oval(ctx,x,402,75,14,ready&&!moving&&c.pick===null?'#ebc37d':'#d8c7a9');
  if(shown&&i===l.starAt||finished&&i===c.pick){p.oval(ctx,x,394,33,30,'#e6a946');p.star(ctx,x,392,24,'#fff1a6');}
 });
 const [left,right]=moving?l.swaps[c.step-1]:[-1,-1];
 const t=moving?(1-Math.cos(Math.PI*Math.min(1,Math.max(0,event.progress))))/2:0;
 map.items.forEach((r,i)=>{
  if(i===left||i===right)return;
  cup(mid(i),shown||i===c.pick?cy-61:cy);
 });
 if(moving){
  const x=mid(left),y=mid(right),arc=81*Math.sin(Math.PI*t);
  cup(x+(y-x)*t,cy-arc);cup(y+(x-y)*t,cy+arc);
 }
 if(finished)p.text(ctx,'你跟住那只杯子啦！',802,536,30,ink);
 else if(!moving)for(const r of map.controls){
  const type=r.action.type;
  if(type==='pace'){p.button(ctx,r,ui.cupSlow?'正常速度':r.label,25,ui.cupSlow);continue;}
  if(type==='cover'?shown:type==='swap'?!shown&&!ready:!shown)p.button(ctx,r,r.label,25,type!=='again'||c.pick!==null);
 }
 ctx.restore();
}
module.exports={initial,goal,count,valid,update,instruction,layout,draw,starPosition};

},
"src/kite-untangle.js":function(require,module,exports){
const LIMIT=12;
function initial(l){return {order:l.reels.slice(),selected:null,history:[]};}
// 两条线段的交点须同时在两线内部；风筝的高低和线轴的前后都会改变交点。
function intersection(a,b,c,d){
 const x=b[0]-a[0],y=b[1]-a[1],u=d[0]-c[0],v=d[1]-c[1];
 const det=x*v-y*u;if(!det)return null;
 const dx=c[0]-a[0],dy=c[1]-a[1],t=(dx*v-dy*u)/det,s=(dx*y-dy*x)/det;
 return t>0&&t<1&&s>0&&s<1?[a[0]+t*x,a[1]+t*y]:null;
}
function knots(l,order,points=l.spools){
 const list=[];
 for(let i=0;i<order.length;i++)for(let j=0;j<i;j++){
  const at=intersection(points[i],l.kites[order[i]],points[j],l.kites[order[j]]);
  if(at)list.push({i,j,at});
 }
 return list;
}
function goal(l){return l.reels.length;}
function count(l,c){const bad=new Set();for(const p of knots(l,c.order)){bad.add(p.i);bad.add(p.j);}return goal(l)-bad.size;}
function free(l,i){return Number.isInteger(i)&&i>=0&&i<l.reels.length&&i!==l.fixed;}
function valid(l,c){
 if(!c||Object.keys(c).length!==3||!Array.isArray(c.history)||c.history.length>LIMIT||!(c.selected===null||free(l,c.selected)))return false;
 let prev=null;
 for(const order of [...c.history,c.order]){
  if(!Array.isArray(order)||order.length!==goal(l)||new Set(order).size!==goal(l)||!Array.from(order).every(n=>l.reels.includes(n))||
     (l.fixed!=null&&order[l.fixed]!==l.reels[l.fixed]))return false;
  if(prev&&(!knots(l,prev).length||order.filter((v,i)=>v!==prev[i]).length!==2))return false;
  prev=order;
 }
 return c.selected===null||knots(l,c.order).length>0;
}
function update(l,c,a){
 if(!a||!knots(l,c.order).length)return c;
 if(a.type==='reset')return initial(l);
 if(a.type==='undo')return c.selected!==null?{...c,selected:null}:c.history.length?{order:c.history[c.history.length-1],selected:null,history:c.history.slice(0,-1)}:c;
 const i=a.index,s=c.selected;
 if(a.type!=='spool'||!free(l,i))return c;
 if(s===null||s===i)return {...c,selected:s===i?null:i};
 const order=c.order.slice();[order[i],order[s]]=[order[s],order[i]];
 return {order,selected:null,history:[...c.history,c.order].slice(-LIMIT)};
}
function instruction(l,c){
 if(!knots(l,c.order).length)return '风筝线全分开啦！';
 if(c.selected!==null)return '再点另一个线轴，看看红结会不会解开。';
 return l.fixed!=null?'中间钉住的线轴不动。换换旁边的，让红结消失。':'点两个线轴换位置，把风筝线上的红结解开。';
}
function layout(l){
 return {items:l.spools.map(([x,y],index)=>({x:x-53,y:y-38,w:106,h:76,index,action:{type:'spool',index}})),targets:[],
  controls:[{x:560,y:505,w:203,h:76,index:100,label:'撤回一步',action:{type:'undo'}},{x:840,y:505,w:203,h:76,index:101,label:'重新摆',action:{type:'reset'}}]};
}
function draw(ctx,l,c,m,ui={}){
 const p=require('./paint'),colors=['#287975','#b26c28','#765da5','#386da4','#925273'];
 const e=ui.feedback?.events.slice().reverse().find(ev=>ev.kind==='spoolSwap'&&ev.order===c.order.join(','));
 const t=e&&!ui.still?(1-Math.cos(Math.PI*e.progress))/2:1;
 const points=l.spools.map(([x,y],i)=>{
   if(t===1||(i!==e.from&&i!==e.to))return [x,y];
   const [u,v]=l.spools[i===e.from?e.to:e.from];
   return [u+(x-u)*t,v+(y-v)*t+(i===e.from?-1:1)*Math.sin(t*Math.PI)*30];
 });
 const line=(a,b,color,w)=>{ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.strokeStyle=color;ctx.lineWidth=w;ctx.stroke();};
 ctx.save();ctx.lineCap='round';
 p.round(ctx,405,189,798,406,25,'#d3e7e0');p.round(ctx,424,201,760,285,21,'#edf5ed');
 c.order.forEach((id,i)=>line(l.kites[id],points[i],colors[id],6));
 l.kites.forEach(([x,y],i)=>{
  ctx.beginPath();ctx.moveTo(x,y-29);ctx.lineTo(x+25,y-5);ctx.lineTo(x,y+30);ctx.lineTo(x-25,y-5);ctx.closePath();ctx.fillStyle=colors[i];ctx.fill();
  line([x,y-24],[x,y+23],'#fff1ce',3);line([x-20,y-5],[x+20,y-5],'#fff1ce',3);
 });
 for(const {at:[x,y]} of knots(l,c.order,points)){
  p.oval(ctx,x,y,16,16,'#fff4db');p.oval(ctx,x,y,13,13,'#ce4d43');
  for(const sign of [-1,1])line([x-5,y+sign*5],[x+5,y-sign*5],'#fff7d8',4);
 }
 points.forEach(([x,y],i)=>{
  if(i===c.selected)p.oval(ctx,x,y,49,36,'#ffd266');
  const tint=colors[c.order[i]];
  p.round(ctx,x-29,y-19,58,38,9,tint);
  for(const dx of [-28,28])p.round(ctx,x+dx-6,y-26,12,52,5,'#966c49');
  for(const dx of [-13,0,13])line([x+dx-4,y-14],[x+dx+4,y+14],'#fbefcf',3);
  if(i===l.fixed){p.round(ctx,x-22,y-16,44,32,7,'#f5e3c7');p.text(ctx,'定',x,y,22,'#655548');}
 });
 if(count(l,c)===goal(l))p.text(ctx,'风筝可以起飞啦！',805,539,31,'#417065');
 else for(const r of m.controls)p.button(ctx,r,r.label,25);
 ctx.restore();
}
module.exports={initial,goal,count,valid,update,instruction,layout,draw,intersection,knots};

},
"src/queue-bus.js":function(require,module,exports){
function initial(){return {line:[]};}
function goal(l){return l.seats.length;}
function count(l,c){return c.line.length;}
// 存储每次选择的队号；从头验票，队中乘客不能跳到前面。
function cursors(l,line){
 const next=[0,0];
 for(let i=0;i<line.length;i++){
  const q=line[i];
  if((q!==0&&q!==1)||l.queues[q][next[q]]!==l.seats[i])return null;
  next[q]++;
 }
 return next;
}
function valid(l,c){
 return !!c&&Object.keys(c).length===1&&Array.isArray(c.line)&&c.line.length<=goal(l)&&cursors(l,c.line)!==null;
}
function update(l,c,a){
 if(!a||count(l,c)===goal(l))return c;
 if(a.type==='undo')return c.line.length?{line:c.line.slice(0,-1)}:c;
 if(a.type==='reset')return c.line.length?initial():c;
 if(a.type!=='board')return c;
 const line=[...c.line,a.index];
 return cursors(l,line)?{line}:c;
}
function hint(l,c){
 const next=cursors(l,c.line),want=l.seats[c.line.length];
 return l.queues.filter((row,q)=>row[next[q]]===want).length;
}
function instruction(l,c){
 if(c.line.length===goal(l))return '都坐好啦，小巴出发！';
 if(!hint(l,c))return '下一位还排在后面。撤回一步，换另一队先上车。';
 if(hint(l,c)===2)return '两队最前面都一样，看看下个座位还要接谁。';
 return '看金框座位，点队伍最前面的小伙伴。';
}
function layout(){
 return {items:[0,1].map(index=>({index,x:470,y:369+107*index,w:143,h:98,action:{type:'board',index}})),
  controls:[{x:979,y:378,w:192,h:80,label:'撤回一步',index:100,action:{type:'undo'}},
   {x:979,y:485,w:192,h:80,label:'重新排队',index:101,action:{type:'reset'}}],targets:[]};
}
function draw(ctx,l,c,map,ui={}){
 const p=require('./paint'),{icon}=require('./icons');
 const n=c.line.length,next=cursors(l,c.line),done=n===goal(l);
 const e=ui.feedback?.events.slice().reverse().find(v=>v.kind==='busBoard'&&v.step===n&&v.index===c.line[n-1]);
 const t=e&&!ui.still?Math.min(1,Math.max(0,e.progress)):1;
 const seatX=i=>827+(i-(l.seats.length-1)/2)*98;
 const front=541,spacing=120;
 ctx.save();ctx.lineWidth=3;
 p.round(ctx,407,190,798,404,22,'#dceae6');
 for(const x of [565,1046]){p.oval(ctx,x,333,26,26,'#415975');p.oval(ctx,x,333,12,12,'#a3bbc9');}
 p.round(ctx,432,207,745,124,24,'#e9aa5c','#985e37');
 p.round(ctx,445,222,74,77,13,'#b4dce5');
 p.round(ctx,439,302,22,14,5,'#fff3a2');
 for(let i=0;i<l.seats.length;i++){
  const x=seatX(i),active=n===i,taken=i<n;
  p.round(ctx,x-43,218,86,86,13,taken?'#ccedcc':active?'#fff8ce':'#fcf7ea',active?'#91551c':'#a17f58');
  if(active)p.round(ctx,x-39,222,78,78,10,null,'#f6bf3d');
  if(!taken){ctx.globalAlpha=active?1:.67;icon(ctx,l.seats[i],x,260,active?56:49);ctx.globalAlpha=1;}
  else if(i!==n-1||t===1){icon(ctx,l.seats[i],x,259,59);p.text(ctx,'✓',x+32,291,20,'#2d6c54');}
 }
 if(done)p.text(ctx,'乘客到齐，出发啦！',805,455,36,'#385d5c');
 else{
  for(const b of map.items){
   const q=b.index,row=l.queues[q],y=b.y+b.h/2,queue=row.slice(next[q]);
   p.round(ctx,436,b.y+3,502,92,21,q?'#e4dff0':'#cedfea');
   if(!queue.length){p.text(ctx,'这队已上车',696,y,25,'#566976');continue;}
   p.round(ctx,b.x+5,b.y+6,b.w-10,b.h-12,19,'#fff6d4','#bd9151');
   p.text(ctx,'↑',494,y,29,'#86552e');
   queue.forEach((kind,i)=>{
    const dx=t<1&&e.index===q?(1-t)*spacing:0;
    icon(ctx,kind,front+i*spacing+dx,y,i?58:67);
   });
  }
  for(const r of map.controls)p.button(ctx,r,r.label,25,!hint(l,c)&&r.action.type==='undo');
 }
 if(t<1){
  const b=map.items[e.index],y=b.y+b.h/2;
  icon(ctx,l.seats[n-1],front+(seatX(n-1)-front)*t,y+(258-y)*t-44*Math.sin(Math.PI*t),64);
 }
 ctx.restore();
}
module.exports={initial,goal,count,valid,update,instruction,layout,draw};

},
"src/car-jam.js":function(require,module,exports){
const LIMIT=24,STEP=92;
function initial(l){return {positions:l.cars.map(car=>car.start),selected:null,history:[]};}
// 横车只保存最左列，竖车只保存最上行。点亮的格子是移动后车头或车尾所在的位置。
function cell(l,i,offset){
 const car=l.cars[i];return car.axis==='x'?car.lane*l.cols+offset:offset*l.cols+car.lane;
}
function owner(l,positions,index){
 return l.cars.findIndex((car,i)=>{
  for(let n=0;n<car.length;n++)if(cell(l,i,positions[i]+n)===index)return true;
  return false;
 });
}
function moves(l,positions,i){
 const car=l.cars[i],result=[];
 if(!car)return result;
 const end=car.axis==='x'?l.cols:l.rows;
 for(const dir of [-1,1]){
  for(let to=positions[i]+dir;to>=0&&to+car.length<=end;to+=dir){
   const index=cell(l,i,dir===1?to+car.length-1:to);
   if(owner(l,positions,index)!==-1)break;
   result.push({cell:index,to});
  }
 }
 return result;
}
// 按住车身的哪一格都行；沿车轴计算位移，不能穿过挡车。
function drag(l,c,index,dx,dy){
 const car=l.cars[index],vertical=car.axis==='y';
 const along=(vertical?dy:dx)/STEP,across=(vertical?dx:dy)/STEP;
 const start=c.positions[index],legal=moves(l,c.positions,index).map(m=>m.to);
 const low=Math.min(start,...legal),high=Math.max(start,...legal);
 const side=Math.abs(across)>.75||Math.abs(across)>Math.abs(along);
 const position=side?start:Math.min(high,Math.max(low,start+along));
 // 出口在棋盘外，只有红车前方完全畅通时才允许拖过边线。
 const exiting=index===0&&high+car.length===l.cols&&start+along>=high;
 const target=exiting?high:start+Math.sign(along)*Math.round(Math.abs(along));
 return {index,position,to:!side&&legal.includes(target)?target:null};
}
function finished(l,positions){return positions[0]+l.cars[0].length===l.cols;}
function blockers(l,positions){
 const row=l.cars[0].lane;
 return l.cars.filter((car,i)=>car.axis==='y'&&car.lane>positions[0]&&positions[i]<=row&&positions[i]+car.length>row).length;
}
function goal(l){return 1+blockers(l,initial(l).positions);}
function count(l,c){return finished(l,c.positions)?goal(l):Math.max(0,goal(l)-1-blockers(l,c.positions));}
// 撤回栈会截断。即使最早一帧已不是起点，也要检查它能从原停车场走到。
const reachable=new WeakMap();
function boards(l){
 if(reachable.has(l))return reachable.get(l);
 const q=[initial(l).positions],seen=new Set([q[0].join(',')]);
 for(const positions of q){
  if(finished(l,positions))continue;
  for(let i=0;i<l.cars.length;i++)for(const move of moves(l,positions,i)){
   const next=positions.slice();next[i]=move.to;
   const key=next.join(',');if(!seen.has(key)){q.push(next);seen.add(key);}
  }
 }
 reachable.set(l,seen);return seen;
}
function valid(l,c){
 if(!c||Array.isArray(c)||Object.keys(c).length!==3||!Array.isArray(c.history)||c.history.length>LIMIT)return false;
 const n=l.cars.length;
 let prev=null;
 for(const pos of [...c.history,c.positions]){
  if(!Array.isArray(pos)||pos.length!==n||!Array.from(pos).every(Number.isInteger))return false;
  if(!prev){if(!boards(l).has(pos.join(',')))return false;}
  else{
   const i=pos.findIndex((v,j)=>prev[j]!==v);
   if(i<0||finished(l,prev)||pos.some((v,j)=>j!==i&&prev[j]!==v)||!moves(l,prev,i).some(m=>m.to===pos[i]))return false;
  }
  prev=pos;
 }
 return c.selected===null||(!finished(l,c.positions)&&Number.isInteger(c.selected)&&c.selected>=0&&c.selected<n);
}
function update(l,c,a){
 if(!a||finished(l,c.positions))return c;
 if(a.type==='reset')return initial(l);
 if(a.type==='undo'){
  if(c.selected!==null)return {...c,selected:null};
  return c.history.length?{positions:c.history[c.history.length-1],selected:null,history:c.history.slice(0,-1)}:c;
 }
 if(a.type==='drive'){
  if(!Number.isInteger(a.index)||!l.cars[a.index]||!moves(l,c.positions,a.index).some(m=>m.to===a.to))return c;
  const positions=c.positions.slice();positions[a.index]=a.to;
  return {positions,selected:null,history:[...c.history,c.positions].slice(-LIMIT)};
 }
 if(a.type!=='parking'||!Number.isInteger(a.index)||a.index<0||a.index>=l.cols*l.rows)return c;
 const i=owner(l,c.positions,a.index);
 if(i!==-1)return {...c,selected:c.selected===i?null:i};
 const move=moves(l,c.positions,c.selected).find(m=>m.cell===a.index);
 if(!move)return c;
 const positions=c.positions.slice();positions[c.selected]=move.to;
 return {positions,selected:null,history:[...c.history,c.positions].slice(-LIMIT)};
}
function instruction(l,c){
 if(finished(l,c.positions))return '红色小车开出停车场啦！';
 if(c.selected!==null){
  if(!moves(l,c.positions,c.selected).length)return '这辆车动不了，先挪开挡在它前面的车。';
  return c.selected===0&&!blockers(l,c.positions)?'点最右边的亮格，开出停车场。':'顺着车身，点想去的亮格。';
 }
 if(!blockers(l,c.positions))return '路通啦！把红车拖到最右边，或点车再点亮格。';
 return '顺着车身拖一拖，也可以点车再点亮格。让红车从右边出去。';
}
function layout(l){
 const x=707-l.cols*STEP/2,y=210;
 const items=Array.from({length:l.cols*l.rows},(_,index)=>({index,x:x+index%l.cols*STEP+1,y:y+Math.floor(index/l.cols)*STEP+1,w:STEP-2,h:STEP-2,action:{type:'parking',index}}));
 return {items,targets:[],controls:[{x:1008,y:400,w:176,h:74,index:100,label:'撤回一步',action:{type:'undo'}},{x:1008,y:496,w:176,h:74,index:101,label:'重新摆',action:{type:'reset'}}]};
}
function draw(ctx,l,c,m,ui={}){
 const p=require('./paint'),done=finished(l,c.positions),lane=l.cars[0].lane;
 const colors=['#df5148','#3988c6','#339687','#9463b5','#d78233'];
 const first=m.items[0],left=first.x-1,top=first.y-1,right=left+l.cols*STEP,exitY=top+STEP*(lane+.5);
 const events=ui.still?[]:(ui.feedback?.events||[]).slice().reverse();
 const effect=events.find(e=>e.kind==='carSlide'&&e.to===c.positions[e.index]||e.kind==='carBlocked'&&e.index===c.selected);
 const t=effect?(1-Math.cos(Math.PI*effect.progress))/2:1;
 const selected=ui.carDrag?.index??c.selected,choices=moves(l,c.positions,selected);
 function arrow(x,y,angle,color){
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);
  ctx.strokeStyle=color;ctx.lineWidth=7;ctx.lineCap='round';ctx.lineJoin='round';
  ctx.beginPath();ctx.moveTo(-16,0);ctx.lineTo(16,0);ctx.moveTo(3,-14);ctx.lineTo(17,0);ctx.lineTo(3,14);ctx.stroke();ctx.restore();
 }
 ctx.save();
 p.round(ctx,406,192,798,402,26,'#d5e6d4');
 p.round(ctx,left-9,top-9,l.cols*STEP+18,l.rows*STEP+18,18,'#788e99');
 p.round(ctx,right-4,exitY-42,1190-right+4,84,12,'#608575');
 if(!done){arrow((right+1045)/2,exitY,0,'#fff2b2');p.text(ctx,'出口',1111,exitY,29,'#fffbe5');}
 for(const r of m.items){
  const onLane=Math.floor(r.index/l.cols)===lane,move=choices.find(a=>a.cell===r.index);
  p.round(ctx,r.x+1,r.y+1,r.w-2,r.h-2,8,move?'#ffdf79':onLane?'#e1eed9':'#e3e9e8');
  if(move){
   const angle=(l.cars[selected].axis==='y'?Math.PI/2:0)+(move.to<c.positions[selected]?Math.PI:0);
   arrow(r.x+r.w/2,r.y+r.h/2,angle,'#77562d');
  }else if(onLane)p.round(ctx,r.x+28,r.y+42,34,6,3,'#95ad93');
 }
 l.cars.forEach((car,i)=>{
  const vertical=car.axis==='y',extent=car.length*STEP/2,active=effect?.index===i&&ui.carDrag?.index!==i;
  const pos=ui.carDrag?.index===i?ui.carDrag.position:c.positions[i],start=active&&effect.kind==='carSlide'?effect.from:pos;
  const end=done&&i===0?l.cols+(1094-right-extent)/STEP:pos;
  const offset=(start+(end-start)*(active?t:1))*STEP+extent;
  const x=left+(vertical?(car.lane+.5)*STEP:offset),y=top+(vertical?offset:(car.lane+.5)*STEP);
  ctx.save();ctx.translate(x,y);if(vertical)ctx.rotate(Math.PI/2);
  if(active&&effect.kind==='carBlocked')ctx.translate(5*Math.sin(effect.progress*4*Math.PI),0);
  if(selected===i)p.round(ctx,-extent+1,-45,2*extent-2,90,22,'#ffc445');
  for(const sign of [-1,1])for(const endSign of [-1,1])p.round(ctx,endSign*(extent-37)-15,sign*34-6,30,12,5,'#354953');
  p.round(ctx,-extent+7,-32,extent*2-14,68,20,'#455a62');
  p.round(ctx,-extent+7,-35,extent*2-14,67,20,colors[i]);
  p.round(ctx,-extent+22,-29,extent*2-44,4,2,'#ffffff66');
  p.round(ctx,-48,-24,94,47,11,'#234e65');
  p.round(ctx,-43,-20,84,39,8,'#afddea');
  p.round(ctx,-26,-25,49,49,8,colors[i]);
  for(const sign of [-1,1]){
   p.round(ctx,extent-18,sign*17-7,9,14,4,'#fff5ad');
   p.round(ctx,-extent+10,sign*17-6,6,12,3,'#ffb99d');
  }
  if(i===0)p.star(ctx,-1,0,15,'#fff1ae');
  ctx.restore();
 });
 if(done)p.text(ctx,'开出来啦！',1092,462,29,'#315f50');
 else for(const r of m.controls)p.button(ctx,r,r.label,25);
 ctx.restore();
}
module.exports={initial,goal,count,valid,update,instruction,layout,draw,cell,moves,owner,drag};

},
"src/island-lamp.js":function(require,module,exports){
function initial(){return {lamps:[]};}
function goal(l){return l.boats.length;}
function validIsland(l,index){return Number.isInteger(index)&&index>=0&&index<l.islands.length;}
function valid(l,c){
 return !!c&&Object.keys(c).length===1&&Array.isArray(c.lamps)&&c.lamps.length<=l.limit&&
  new Set(c.lamps).size===c.lamps.length&&Array.from(c.lamps).every(i=>validIsland(l,i));
}

// 四束光各自走到岸边或第一块礁石为止，画光路和计算船数共享同一次扫描。
function illuminate(l,c){
 const lit=new Set(),beams=[];
 for(const index of c.lamps){
  const from=l.islands[index];
  for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
   let x=from%l.cols+dx,y=Math.floor(from/l.cols)+dy,last=from;
   while(x>=0&&x<l.cols&&y>=0&&y<l.rows){
    const cell=y*l.cols+x;
    if(l.rocks.includes(cell))break;
    if(l.boats.includes(cell))lit.add(cell);
    last=cell;x+=dx;y+=dy;
   }
   beams.push({index,from,last,dx,dy});
  }
 }
 return {lit,beams};
}
function count(l,c){return illuminate(l,c).lit.size;}
// 预览和正式落塔走同一条光路。预览不进入 challenge 或灯塔计数。
function preview(l,c,index){
 if(!validIsland(l,index)||c.lamps.includes(index)||c.lamps.length>=l.limit)return null;
 const current=illuminate(l,c).lit;
 if(current.size===goal(l))return null;
 const {lit,beams}=illuminate(l,{lamps:[index]});
 return {index,beams,boats:[...lit].filter(b=>!current.has(b))};
}
function update(l,c,a){
 if(!a||count(l,c)===goal(l))return c;
 if(a.type==='reset')return c.lamps.length?initial():c;
 if(a.type!=='island'||!validIsland(l,a.index))return c;
 if(c.lamps.includes(a.index))return {lamps:c.lamps.filter(i=>i!==a.index)};
 return c.lamps.length<l.limit?{lamps:[...c.lamps,a.index]}:c;
}
function instruction(l,c){
 if(count(l,c)===goal(l))return '所有小船都看见灯光啦！';
 if(c.lamps.length===l.limit)return '还有船没亮。点一座灯塔取回，再换个岛试试。';
 if(!l.rocks.length)return '按住小岛看光路，松手放灯塔，滑开取消。';
 return '按住试照，滑开取消。光遇礁石就停，再点取回。';
}
function layout(l){
 const w=576/l.cols,h=368/l.rows;
 const centers=Array.from({length:l.cols*l.rows},(_,i)=>({x:424+(i%l.cols+.5)*w,y:208+(Math.floor(i/l.cols)+.5)*h}));
 const items=l.islands.map((cell,index)=>{
  const {x,y}=centers[cell],width=Math.min(w-6,128),height=Math.min(h-6,104);
  return {index,x:x-width/2,y:y-height/2,w:width,h:height,action:{type:'island',index}};
 });
 return {centers,w,h,items,targets:[],controls:[{index:100,x:1021,y:491,w:163,h:77,label:'重新摆',action:{type:'reset'}}]};
}

function draw(ctx,l,c,m,ui={}){
 const p=require('./paint'),{icon}=require('./icons');
 const {lit,beams}=illuminate(l,c),done=lit.size===goal(l),left=l.limit-c.lamps.length;
 const event=(ui.feedback?.events||[]).slice().reverse().find(e=>e.kind==='islandBeam'&&
  e.step===c.lamps.length&&e.index===c.lamps[e.step-1]);
 const t=event&&!ui.still?Math.max(0,Math.min(1,event.progress)):1;
 const ink='#275672',scale=Math.min(1.24,m.h/92);
 function line(x,y,u,v,width,color){
  ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();
 }
 ctx.save();ctx.lineCap='round';
 p.round(ctx,406,190,797,405,25,'#d4e9e7');
 p.round(ctx,421,205,582,374,19,'#639fba');
 for(const [i,{x,y}] of m.centers.entries()){
  p.round(ctx,x-m.w/2+1,y-m.h/2+1,m.w-2,m.h-2,12,'#7fbace');
  if(!l.boats.includes(i)&&!l.islands.includes(i)&&!l.rocks.includes(i)){
   line(x-15,y-3,x+4,y-3,4,'#a2d6dd');line(x-2,y+5,x+13,y+5,3,'#a2d6dd');
  }
 }
 const peek=ui.islandPreview;
 if(peek){
  for(const b of peek.beams){
   const {x,y}=m.centers[b.from],end=m.centers[b.last];
   const u=end.x+b.dx*(m.w/2-8),v=end.y+b.dy*(m.h/2-8);
   line(x,y,u,v,17,'rgba(39,120,137,.45)');
   line(x,y,u,v,7,'#b6fff0');
  }
 }
 for(const b of beams){
  const {x,y}=m.centers[b.from],end=m.centers[b.last],a=b.index===event?.index?t:1;
  const u=x+(end.x-x+b.dx*(m.w/2-8))*a,v=y+(end.y-y+b.dy*(m.h/2-8))*a;
  line(x,y,u,v,19,'rgba(255,228,120,.55)');line(x,y,u,v,7,'#fff5ad');
 }
 for(const cell of l.rocks){
  const {x,y}=m.centers[cell];
  ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
  p.oval(ctx,0,16,36,10,'#5896ab');
  ctx.fillStyle='#475974';ctx.beginPath();ctx.moveTo(-33,16);ctx.lineTo(-22,-13);ctx.lineTo(-4,-26);
  ctx.lineTo(12,-18);ctx.lineTo(20,-3);ctx.lineTo(28,-2);ctx.lineTo(36,16);ctx.closePath();ctx.fill();
  ctx.fillStyle='#788ba2';ctx.beginPath();ctx.moveTo(-30,11);ctx.lineTo(-21,-12);ctx.lineTo(-5,-24);
  ctx.lineTo(9,-17);ctx.lineTo(-6,-13);ctx.lineTo(-13,6);ctx.closePath();ctx.fill();
  line(-19,17,22,17,4,'#a0d8dc');ctx.restore();
 }
 for(const cell of l.boats){
  const {x,y}=m.centers[cell],on=lit.has(cell);
  ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
  if(on){p.oval(ctx,0,0,39,37,'#ffcf55');p.oval(ctx,0,0,34,32,'#fff5b9');}
  else if(peek?.boats.includes(cell)){
   p.oval(ctx,0,0,40,38,'#278a87');p.oval(ctx,0,0,35,33,'#b6fff0');
  }else p.oval(ctx,0,14,33,10,'#568fa9');
  icon(ctx,'boat',0,0,61);
  if(on){
   p.oval(ctx,26,-21,13,13,'#31826f');
   line(20,-21,25,-16,3.5,'#fffdf0');line(25,-16,32,-26,3.5,'#fffdf0');
  }
  ctx.restore();
 }
 for(const [i,cell] of l.islands.entries()){
  const {x,y}=m.centers[cell],on=c.lamps.includes(i);
  ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
  p.oval(ctx,0,15,40,20,'#5799aa');p.oval(ctx,0,10,40,21,'#f5d699');
  p.oval(ctx,0,5,35,19,'#8ec777');
  if(on){
   p.oval(ctx,0,-13,24,24,'#ffe98d');
   icon(ctx,'lighthouse',0,-9-(i===event?.index?12*Math.sin(Math.PI*t):0),62);
  }else{
   if(peek?.index===i)p.oval(ctx,0,1,30,29,'#b6fff0');
   p.oval(ctx,0,1,20,20,'#fff5d6');
   line(-9,1,9,1,5,'#377565');line(0,-8,0,10,5,'#377565');
  }
  ctx.restore();
 }
 p.round(ctx,1021,209,163,253,23,'#f8f6e6');
 p.text(ctx,'剩余灯塔',1102,239,24,ink);
 for(let i=0;i<l.limit;i++){
  const x=1102+(i-(l.limit-1)/2)*49;
  p.oval(ctx,x,292,22,25,i<left?'#ffe495':'#e0e6df');
  ctx.globalAlpha=i<left?1:.25;icon(ctx,'lighthouse',x,289,46);ctx.globalAlpha=1;
 }
 line(1045,336,1160,336,2,'#d3dfd5');
 p.text(ctx,peek?'试照新亮':'亮起的小船',1102,368,23,ink);
 p.text(ctx,peek?'+'+peek.boats.length+' 艘':lit.size+' / '+goal(l),1102,415,35,peek?'#207971':ink);
 if(done)p.text(ctx,'全都亮啦！',1102,531,26,ink);
 else p.button(ctx,m.controls[0],m.controls[0].label,25);
 ctx.restore();
}
module.exports={initial,goal,count,valid,preview,update,instruction,layout,draw};

},
"src/bear-lever.js":function(require,module,exports){
const LIMIT=24,BEAR_WEIGHT=2,CX=805,CY=371;
const names={rabbit:'小兔',duck:'小鸭',turtle:'小龟'};
function initial(l){return {positions:l.riders.map(r=>r.start),selected:null,history:[]};}
// 座位为到支点的有向格数，左负右正，0 表示还在等候。小熊留在固定座位上。
function torque(l,positions){
 return positions.reduce((sum,x,i)=>sum+x*l.riders[i].weight,l.bear*BEAR_WEIGHT);
}
function finished(l,pos){return !pos.includes(0)&&torque(l,pos)===0;}
function goal(l){return l.riders.length+1;}
function count(l,c){
 if(finished(l,c.positions))return goal(l);
 return c.positions.filter((x,i)=>Math.abs(x)!==Math.abs(l.riders[i].start)).length;
}
function valid(l,c){
 if(!c||Array.isArray(c)||Object.keys(c).length!==3||!Array.isArray(c.history)||c.history.length>LIMIT)return false;
 let prev=null;
 for(const pos of [...c.history,c.positions]){
  if(!Array.isArray(pos)||pos.length!==l.riders.length)return false;
  const taken=new Set([l.bear]);let changed=0;
  for(let i=0;i<pos.length;i++){
   const x=pos[i];
   if(!Number.isInteger(x)||Math.abs(x)>l.span||taken.has(x))return false;
   if(x)taken.add(x);
   else if(l.riders[i].start||prev&&prev[i])return false;
   if(prev&&x!==prev[i])changed++;
  }
  if(prev&&(changed!==1||finished(l,prev)))return false;
  prev=pos;
 }
 return c.selected===null||(!finished(l,c.positions)&&Number.isInteger(c.selected)&&c.selected>=0&&c.selected<l.riders.length);
}
function update(l,c,a){
 if(!a||finished(l,c.positions))return c;
 if(a.type==='reset')return initial(l);
 if(a.type==='undo'){
  if(c.selected!==null)return {...c,selected:null};
  return c.history.length?{positions:c.history[c.history.length-1],selected:null,history:c.history.slice(0,-1)}:c;
 }
 const x=a.index;if(!Number.isInteger(x))return c;
 if(a.type==='rider'&&x>=0&&x<l.riders.length)return {...c,selected:c.selected===x?null:x};
 if(a.type!=='seat'||!x||x===l.bear||Math.abs(x)>l.span)return c;
 const owner=c.positions.indexOf(x);
 if(c.selected===null)return owner<0?c:{...c,selected:owner};
 if(owner>=0)return c;
 const positions=c.positions.slice();positions[c.selected]=x;
 return {positions,selected:null,history:[...c.history,c.positions].slice(-LIMIT)};
}
function instruction(l,c){
 if(finished(l,c.positions))return '都坐好啦，两边一样高！';
 if(c.selected!==null)return '选好了'+names[l.riders[c.selected].kind]+'，点亮着的空座。离中间越远，压得越低。';
 const diff=torque(l,c.positions);
 if(!diff)return '板子平了，还有伙伴没坐好。给大家都找个座位吧。';
 if(l.span===2)return '点小鸭，再点右边的空座。小鸭轻，往远处试试。';
 if(c.positions.includes(0))return '先点下面的伙伴，再点空座。小熊不动，大家都要坐好。';
 return (diff<0?'左边':'右边')+'低了。点一位伙伴，再点空座换个远近。';
}
function layout(l){
 const step=Math.floor(380/(l.span+.5)),items=[];
 for(let s=-l.span;s<=l.span;s++)if(s&&s!==l.bear){
  items.push({index:items.length,x:CX+s*step-step/2+2,y:252,w:step-4,h:194,action:{type:'seat',index:s}});
 }
 const cards=l.riders.map((r,i)=>({index:20+i,x:653-73*l.riders.length+146*i,y:482,w:136,h:90,action:{type:'rider',index:i}}));
 return {step,items:items.concat(cards),cards,targets:[],controls:[
  {index:100,x:892,y:488,w:139,h:76,label:'撤回一步',action:{type:'undo'}},
  {index:101,x:1044,y:488,w:138,h:76,label:'重新坐',action:{type:'reset'}}
 ]};
}
function draw(ctx,l,c,m,ui={}){
 const p=require('./paint'),{icon}=require('./icons'),done=finished(l,c.positions);
 const diff=torque(l,c.positions),half=l.span*m.step;
 const effect=ui.still?null:(ui.feedback?.events||[]).slice().reverse().find(e=>e.kind==='leverTilt'&&e.to===c.positions[e.index]&&e.from===c.history[c.history.length-1]?.[e.index]);
 const t=effect?(1-Math.cos(Math.PI*effect.progress))/2:1;
 const tilt=d=>Math.sign(d)*Math.min(39,16+Math.abs(d)*5);
 const prev=effect?torque(l,c.history[c.history.length-1]):diff;
 const drop=tilt(prev)*(1-t)+tilt(diff)*t;
 const x=s=>CX+s*m.step,y=s=>CY+s*drop/l.span;
 function dots(cx,cy,n){
  for(let i=0;i<n;i++)p.oval(ctx,cx+(i-(n-1)/2)*15,cy,5.5,5.5,'#754929');
 }
 function animal(kind,weight,cx,cy,active){
  p.round(ctx,cx-35,cy-76,70,76,20,active?'#ffdf73':'#fff8e9',active?'#b97825':'#bd9770');
  icon(ctx,kind,cx,cy-47,53);dots(cx,cy-13,weight);
 }
 function meter(s,label,value){
  const left=s<0?422:945,low=diff*s>0;
  p.round(ctx,left,201,243,45,20,low?'#ffdbac':'#f6f5df');
  p.text(ctx,label+' '+value,left+51,224,23,'#4b615c');
  for(let i=0;i<value;i++)p.oval(ctx,left+106+i%12*11,218+12*Math.floor(i/12),4.4,4.4,low?'#bd6931':'#47887b');
 }
 ctx.save();ctx.lineWidth=3;
 p.round(ctx,406,190,798,405,24,'#d9efec');
 p.round(ctx,416,428,778,158,26,'#bedfbd');
 const right=c.positions.reduce((n,s,i)=>n+Math.max(0,s)*l.riders[i].weight,0);
 meter(-1,'左边',right-diff);meter(1,'右边',right);
 p.text(ctx,done?'两边一样高啦！':'圆点越多，伙伴越重',CX,224,23,'#395e60');
 p.oval(ctx,CX,457,113,13,'#97c4a2');
 ctx.beginPath();ctx.moveTo(CX,CY-12);ctx.lineTo(CX-62,455);ctx.lineTo(CX+62,455);ctx.closePath();
 ctx.fillStyle='#40898a';ctx.fill();
 p.round(ctx,CX-72,447,144,13,6,'#286975');
 ctx.save();ctx.translate(CX,CY);ctx.rotate(Math.atan2(drop,half));
 p.round(ctx,-half-40,-4,2*half+80,31,13,'#99572d');
 p.round(ctx,-half-40,-6,2*half+80,24,10,'#de9653');
 ctx.restore();
 p.oval(ctx,CX,CY+9,21,21,'#2e686d');p.oval(ctx,CX,CY+9,13,13,'#fff4cb');
 for(let s=-l.span;s<=l.span;s++){
  if(!s)continue;
  const cx=x(s),cy=y(s),i=c.positions.indexOf(s),fixed=s===l.bear;
  const empty=!fixed&&i===-1,lit=empty&&c.selected!==null;
  if(empty){
   p.round(ctx,cx-33,cy-60,66,60,15,lit?'#ffe187':'#f7f7e5',lit?'#c58d33':'#8cb3a6');
   p.text(ctx,lit?'↓':'＋',cx,cy-31,34,lit?'#7b532c':'#6d948d');
  }else if(fixed)animal('bear',BEAR_WEIGHT,cx,cy,false);
  else if(i!==effect?.index||t===1)animal(l.riders[i].kind,l.riders[i].weight,cx,cy,c.selected===i);
  p.round(ctx,cx-37,cy-6,74,32,11,fixed?'#88512f':lit?'#bc7028':'#426e80');
  p.text(ctx,Math.abs(s)+'格',cx,cy+10,21,'#fff8df');
 }
 if(done){
  p.star(ctx,CX-147,527,23);p.star(ctx,CX+147,527,23);
  p.text(ctx,'大家都坐稳啦！',CX,527,32,'#2c6659');
 }else{
  m.cards.forEach((r,i)=>{
   const rider=l.riders[i],s=c.positions[i],active=c.selected===i;
   p.round(ctx,r.x,r.y,r.w,r.h,21,active?'#ffe181':'#fff8e6',active?'#b97825':'#8cb5a0');
   icon(ctx,rider.kind,r.x+35,r.y+35,57);dots(r.x+97,r.y+24,rider.weight);
   p.text(ctx,names[rider.kind],r.x+97,r.y+49,21,'#514e45');
   p.text(ctx,s?(s<0?'左':'右')+Math.abs(s)+'格':'等上板',r.x+68,r.y+74,20,'#346668');
  });
  for(const r of m.controls)p.button(ctx,r,r.label,24);
 }
 if(effect&&t<1){
  const {index,from,to}=effect,r=m.cards[index],rider=l.riders[index];
  const sx=from?x(from):r.x+35,sy=from?y(from):r.y+74;
  animal(rider.kind,rider.weight,sx+(x(to)-sx)*t,sy+(y(to)-sy)*t-32*Math.sin(t*Math.PI),true);
 }
 ctx.restore();
}
module.exports={initial,goal,count,valid,update,instruction,layout,draw,torque};

},
"src/sweet-clear.js":function(require,module,exports){
// 0 代表空格，格号固定按行排列。只记实际点过的格号，撤回时重演此前的步骤。
function initial(){return {trail:[]};}
function group(l,cells,index){
 if(!Number.isInteger(index)||index<0||index>=cells.length||!cells[index])return [];
 const found=[index],w=l.cols;
 for(const i of found){
  const next=[i-w,i+w];
  if(i%w)next.push(i-1);
  if(i%w!==w-1)next.push(i+1);
  for(const j of next)if(cells[j]===cells[index]&&!found.includes(j))found.push(j);
 }
 return found;
}
// 每列由下往上装入，只有非空列才占位置。动画与判定共用同一份格号映射。
function settle(l,cells,removed,origins){
 const next=Array(cells.length).fill(0);
 let column=0;
 for(let x=0;x<l.cols;x++){
  let row=l.rows-1;
  for(let from=x+(l.rows-1)*l.cols;from>=0;from-=l.cols){
   if(!cells[from]||removed.includes(from))continue;
   const to=row*l.cols+column;
   next[to]=cells[from];
   if(origins)origins[to]=from;
   row--;
  }
  if(row<l.rows-1)column++;
 }
 return next;
}
function board(l,c){
 let cells=l.sweets.slice();
 for(const index of c.trail){
  const removed=group(l,cells,index);
  if(removed.length<2)return null;
  cells=settle(l,cells,removed);
 }
 return cells;
}
function goal(l){return l.sweets.length;}
function count(l,c){return board(l,c).filter(v=>!v).length;}
function valid(l,c){
 return !!c&&typeof c==='object'&&!Array.isArray(c)&&Object.keys(c).length===1&&
  Array.isArray(c.trail)&&c.trail.length<=goal(l)/2&&!!board(l,c);
}
function update(l,c,a){
 const cells=board(l,c);
 if(!a||!cells||!cells.some(Boolean))return c;
 if(a.type==='rescue'&&!canFinish(l,cells)){
  // 从最近的一步往回找，保留仍然可以收完整盘的最长历史前缀。
  for(let n=c.trail.length-1;n>=0;n--){
   const candidate={trail:c.trail.slice(0,n)};
   if(canFinish(l,board(l,candidate)))return candidate;
  }
 }
 if(a.type==='reset'&&c.trail.length)return initial();
 if(a.type==='undo'&&c.trail.length)return {trail:c.trail.slice(0,-1)};
 if(a.type!=='sweet'||group(l,cells,a.index).length<2)return c;
 return {trail:[...c.trail,a.index]};
}
// 一旦错过了让孤糖合拢的机会就提示撤回，避免孩子把余下的糖点完才发现要重来。
const paths=new WeakMap();
function canFinish(l,cells){
 if(!cells.some(Boolean))return true;
 if(!paths.has(l))paths.set(l,new Map());
 const cache=paths.get(l),key=cells.join(',');
 if(!cache.has(key)){
  const seen=new Set();
  const possible=cells.some((kind,i)=>{
   if(!kind||seen.has(i))return false;
   const piece=group(l,cells,i);
   piece.forEach(j=>seen.add(j));
   return piece.length>1&&canFinish(l,settle(l,cells,piece));
  });
  cache.set(key,possible);
 }
 return cache.get(key);
}
function instruction(l,c){
 const cells=board(l,c);
 if(!cells.some(Boolean))return '糖果全收好啦！';
 if(!canFinish(l,cells))return '这条路收不完啦。点黄按钮退回能过的位置，或撤回一步。';
 return '点上下或左右连在一起的同样糖果，收好整盘糖。';
}
function layout(l,c){
 const step=l.rows===4?92:120;
 const items=l.sweets.map((_,index)=>({
  x:700+(index%l.cols-l.cols/2)*step+1,y:393+(Math.floor(index/l.cols)-l.rows/2)*step+1,
  w:step-2,h:step-2,index,action:{type:'sweet',index}
 }));
 const rescue=c?.trail?.length&&!canFinish(l,board(l,c));
 return {items,targets:[],controls:[
  ...(rescue?[{x:925,y:292,w:268,h:76,index:102,label:'退回能过的位置',action:{type:'rescue'}}]:[]),
  {x:992,y:388,w:184,h:74,index:100,label:'撤回一步',action:{type:'undo'}},
  {x:992,y:482,w:184,h:74,index:101,label:'重新摆',action:{type:'reset'}}
 ]};
}
const colors=['','#eb5968','#4294cf','#ffc841','#8e66c6'];
const edges=['','#b73653','#21669b','#bf7519','#663ea0'];
function candy(ctx,p,kind,x,y,scale){
 ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
 function shape(fill){
  if(kind===1)p.oval(ctx,0,0,32,32,fill);
  if(kind===2)p.round(ctx,-29,-29,58,58,11,fill);
  if(kind===3)p.star(ctx,0,1,36,fill);
  if(kind===4){ctx.save();ctx.rotate(Math.PI/4);p.round(ctx,-26,-26,52,52,7,fill);ctx.restore();}
 }
 ctx.translate(0,4);shape(edges[kind]);ctx.translate(0,-5);shape(colors[kind]);
 if(kind===1){
  ctx.strokeStyle='#ffdbce';ctx.lineCap='round';ctx.lineWidth=4;ctx.beginPath();
  for(let j=0;j<=36;j++){
   const t=j*.29,r=2+j*.51;
   ctx.lineTo(Math.cos(t)*r,Math.sin(t)*r);
  }
  ctx.stroke();
 }
 if(kind===2)for(const dx of [-10,10])p.round(ctx,dx-4,-25,8,50,4,'#a3dcf6');
 if(kind===4){ctx.rotate(Math.PI/4);p.round(ctx,-13,-13,26,26,5,'#cda8f4');ctx.rotate(-Math.PI/4);}
 p.oval(ctx,-11,kind===3?-7:-17,6,3,'#fffbee');
 ctx.restore();
}
function draw(ctx,l,c,m,ui={}){
 const p=require('./paint'),cells=board(l,c),done=!cells.some(Boolean),stuck=!canFinish(l,cells);
 const path=c.trail.join(','),step=m.items[0].w+2,scale=step/96;
 const cx=i=>m.items[i].x+m.items[i].w/2,cy=i=>m.items[i].y+m.items[i].h/2;
 const event=!ui.still&&(ui.feedback?.events||[]).slice().reverse().find(e=>
  (e.kind==='sweetDrop'||e.kind==='sweetSolo')&&e.path===path&&Number.isFinite(e.progress));
 const t=event?Math.max(0,Math.min(1,event.progress)):1;
 const moving=event&&event.kind==='sweetDrop'&&c.trail.length&&t<1;
 ctx.save();
 p.round(ctx,405,192,800,403,26,'#fae3dc');
 const width=l.cols*step,height=l.rows*step;
 p.round(ctx,700-width/2-12,393-height/2-10,width+24,height+23,25,'#daa39b');
 p.round(ctx,700-width/2-10,393-height/2-10,width+20,height+20,22,'#fff8ec');
 for(const r of m.items)p.round(ctx,r.x+2,r.y+2,r.w-4,r.h-4,18,'#f7e6d4');
 const origins=[];
 if(moving){
  const before=board(l,{trail:c.trail.slice(0,-1)}),removed=group(l,before,c.trail[c.trail.length-1]);
  settle(l,before,removed,origins);
  const pop=Math.min(1,t/.32);
  if(pop<1)for(const i of removed)candy(ctx,p,before[i],cx(i),cy(i),scale*(1-pop*pop));
 }else{
  // 用同色带连起共边的伙伴，斜角的同色糖之间保留间隙。
  for(const [i,kind] of cells.entries()){
   if(!kind)continue;
   ctx.save();ctx.globalAlpha=.35;
   if(i%l.cols&&cells[i-1]===kind)p.round(ctx,cx(i-1),cy(i)-14,step,28,10,colors[kind]);
   if(cells[i-l.cols]===kind)p.round(ctx,cx(i)-14,cy(i-l.cols),28,step,10,colors[kind]);
   ctx.restore();
  }
 }
 const drop=Math.min(1,Math.max(0,(t-.20)/.46))**2,slide=(1-Math.cos(Math.max(0,t-.66)/.34*Math.PI))/2;
 cells.forEach((kind,i)=>{
  if(!kind)return;
  const from=moving?origins[i]:i;
  const wiggle=event?.kind==='sweetSolo'&&event.index===i?6*Math.sin(4*Math.PI*t):0;
  candy(ctx,p,kind,cx(from)+(cx(i)-cx(from))*slide+wiggle,cy(from)+(cy(i)-cy(from))*drop,scale);
 });
 // 右边的罐子只显示已经收好的糖，盘面里仍可点的糖保持原尺寸。
 const left=cells.slice(),collected=l.sweets.filter(kind=>{
  const pos=left.indexOf(kind);
  if(pos===-1)return true;
  left[pos]=0;return false;
 });
 ctx.lineWidth=3;
 if(stuck){
  candy(ctx,p,1,1059,228,.64);
  p.text(ctx,'换一片试试',1059,266,24,'#75434c');
 }else{
 p.round(ctx,1018,233,132,102,22,'#fffcf4','#ad817c');
 p.round(ctx,1029,218,110,22,9,'#ac6f71');
 collected.forEach((kind,i)=>candy(ctx,p,kind,1043+i%4*27,318-Math.floor(i/4)*21,.28));
 p.text(ctx,done?'都收好啦！':collected.length+' / '+goal(l)+' 颗',1084,360,24,'#75434c');
 }
 if(!done)for(const r of m.controls)p.button(ctx,r,r.label,26,r.action.type==='rescue');
 ctx.restore();
}
module.exports={initial,goal,count,valid,update,instruction,layout,draw,group,board};

},
"src/star-cube.js":function(require,module,exports){
const LIMIT=24, reachable=new WeakMap();
// 六个位置依次为顶面、底面、左面、右面、远面（棋盘上边）、近面（棋盘下边）。
const turns={
 right:[2,3,1,0,4,5],left:[3,2,0,1,4,5],
 down:[4,5,2,3,1,0],up:[5,4,2,3,0,1]
};
const arrows={right:'→',left:'←',down:'↓',up:'↑'};
const colors={sky:'#9ed7f4',peach:'#f8ae9a',mint:'#9bdcca',lilac:'#c4b8ed',pink:'#f2bcda',star:'#296e97'};
function initial(l){
 const faces=['sky','peach','mint','lilac','pink'];
 faces.splice(l.starFace,0,'star');
 return {cell:l.start,faces,history:[]};
}
function direction(l,from,to){
 if(!Number.isInteger(to)||to<0||to>=l.rows*l.cols)return null;
 if(to===from+l.cols)return 'down';
 if(to===from-l.cols)return 'up';
 if(Math.floor(from/l.cols)!==Math.floor(to/l.cols))return null;
 return to===from+1?'right':to===from-1?'left':null;
}
function goal(){return 2;}
function count(l,c){return Number(c.cell===l.end)+Number(c.faces[0]==='star');}
function roll(l,c,cell){
 const dir=direction(l,c.cell,cell);
 return dir&&{cell,faces:turns[dir].map(i=>c.faces[i])};
}
function update(l,c,a){
 if(!a||count(l,c)===goal())return c;
 if(a.type==='reset')return initial(l);
 if(a.type==='undo'&&c.history.length)return {...c.history[c.history.length-1],history:c.history.slice(0,-1)};
 if(a.type!=='roll')return c;
 const next=roll(l,c,a.index);
 return next?{...next,history:[...c.history,{cell:c.cell,faces:c.faces}].slice(-LIMIT)}:c;
}
function key(c){return c.cell+':'+c.faces.join(',');}
// 撤回记录只保留最近 24 步，首项可能已不是起点。只接受从起点确实能翻到的姿态。
function possible(l){
 if(reachable.has(l))return reachable.get(l);
 const start=initial(l),queue=[start],seen=new Set([key(start)]);
 for(const c of queue){
  if(count(l,c)===goal())continue;
  for(const cell of [c.cell-1,c.cell+1,c.cell-l.cols,c.cell+l.cols]){
   const next=roll(l,c,cell);
   if(next&&!seen.has(key(next))){seen.add(key(next));queue.push(next);}
  }
 }
 reachable.set(l,seen);
 return seen;
}
function valid(l,c){
 if(!c||!Array.isArray(c.history)||c.history.length>LIMIT)return false;
 let prev=null;
 for(const s of [...c.history,c]){
  if(!s||Array.isArray(s)||Object.keys(s).length!==(s===c?3:2)||!Number.isInteger(s.cell)||
     !Array.isArray(s.faces)||s.faces.length!==6||!s.faces.every(v=>typeof v==='string'))return false;
  if(prev){
   const next=roll(l,prev,s.cell);
   if(!next||count(l,prev)===goal()||key(next)!==key(s))return false;
  }else if(!possible(l).has(key(s)))return false;
  prev=s;
 }
 return true;
}
function instruction(l,c){
 if(count(l,c)===goal())return '到小旗啦，星星也朝上了！';
 if(c.cell===l.end)return '到小旗了，星星还没朝上。绕一圈再回来吧！';
 if(c.faces[0]==='star')return '星星朝上了，还要滚到小旗那里哦。';
 if(l.rows===1)return '点右边的小旗，让左边的星星翻到顶上。';
 return '点亮着的邻格，滚到小旗时要让星星朝上。';
}
function layout(l){
 const pitch=Math.min(178,Math.floor(384/l.cols),Math.floor(360/l.rows));
 const items=Array.from({length:l.cols*l.rows},(_,index)=>({
  index,x:625+pitch*(index%l.cols-l.cols/2)+4,y:391+pitch*(Math.floor(index/l.cols)-l.rows/2)+4,
  w:pitch-8,h:pitch-8,action:{type:'roll',index}
 }));
 return {items,targets:[],controls:[
  {index:90,x:862,y:502,w:151,h:74,label:'退一步',action:{type:'undo'}},
  {index:91,x:1028,y:502,w:151,h:74,label:'回起点',action:{type:'reset'}}
 ]};
}
function polygon(ctx,points,fill,line){
 ctx.beginPath();
 points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
 ctx.closePath();ctx.fillStyle=fill;ctx.fill();ctx.strokeStyle=line;ctx.stroke();
}
// 用正交投影画出当前可见的三个面。绕接地边翻转时，星星与所在面共用同一组顶点变换。
const normals=[[0,0,1],[0,0,-1],[-1,0,0],[1,0,0],[0,-1,0],[0,1,0]];
function cube(ctx,faces,x,y,size,dx,dy,t){
 const angle=t*Math.PI/2,cos=Math.cos(angle),sin=Math.sin(angle);
 function rotate([a,b,z]){
  const along=a*dx+b*dy,shift=along*(cos-1)+z*sin;
  return [a+dx*shift,b+dy*shift,z*cos-along*sin];
 }
 ctx.save();ctx.lineJoin='round';ctx.lineWidth=2.5;
 normals.forEach((n,i)=>{
  const [nx,ny,nz]=rotate(n);
  if(nz-.42*nx+.38*ny<.001)return;
  const u=n[0]?1:0,v=n[2]?1:2;
  function point(a,b){
   const pos=n.map(k=>k/2);pos[u]=a;pos[v]=b;
   const [px,py,z]=rotate(pos);
   return [x+size*(px+.42*z),y+size*(py-.38*z)];
  }
  polygon(ctx,[point(-.5,-.5),point(.5,-.5),point(.5,.5),point(-.5,.5)],colors[faces[i]],'#346882');
  if(faces[i]==='star'){
   const star=Array.from({length:10},(_,k)=>{
    const theta=k*Math.PI/5-Math.PI/2,r=k%2?.2:.43;
    return point(r*Math.cos(theta),r*Math.sin(theta));
   });
   polygon(ctx,star,'#ffdc5a','#fff4a6');
  }
 });
 ctx.restore();
}
function draw(ctx,l,c,m,ui={}){
 const p=require('./paint'),fx=require('./feedback-draw');
 const done=count(l,c)===goal(),last=c.history[c.history.length-1],event=fx.latest(ui,'cubeRoll');
 const moving=!ui.still&&last&&event&&event.progress<1&&event.from===last.cell&&event.to===c.cell;
 const t=moving?(1-Math.cos(Math.PI*event.progress))/2:0;
 const dest=m.items[c.cell],from=moving?m.items[last.cell]:dest;
 const dx=Math.sign(dest.x-from.x),dy=Math.sign(dest.y-from.y),size=dest.w*.57;
 ctx.save();ctx.lineWidth=3;ctx.lineJoin='round';
 p.round(ctx,413,194,424,395,32,'#acdce5');
 p.round(ctx,851,194,339,294,30,'#ecf6f0');
 function flag(x,y,s){
  p.round(ctx,x-s*.35,y-s*.46,s*.085,s,3,'#815344');
  polygon(ctx,[[x-s*.28,y-s*.46],[x+s*.45,y-s*.2],[x-s*.28,y+s*.05]],'#ff796b','#c34f4b');
 }
 for(const r of m.items){
  const dir=direction(l,c.cell,r.index),lit=dir&&!done,end=r.index===l.end;
  const x=r.x+r.w/2,y=r.y+r.h/2;
  fx.withItem(ctx,ui,r.index,r,()=>{
   p.round(ctx,r.x,r.y+4,r.w,r.h,19,'#80b3c0');
   p.round(ctx,r.x,r.y,r.w,r.h,19,end?'#fff1bc':lit?'#fffff6':'#d3ebec',end?'#e7a142':lit?'#4fa591':'#a0cbd1');
   if(end&&c.cell!==l.end)flag(x,y,r.w*.54);
   else if(lit)p.text(ctx,arrows[dir],x,y,r.w*.47,'#318274');
  });
 }
 const x=from.x+(dest.x-from.x)*t+dest.w/2,y=from.y+(dest.y-from.y)*t+dest.h/2;
 p.oval(ctx,x,y+size*.47,size*.61,size*.21,'#89b1b4');
 cube(ctx,moving?last.faces:c.faces,x,y-size*.23*Math.sin(t*Math.PI),size,dx,dy,t);
 if(c.cell===l.end)flag(dest.x+dest.w*.84,dest.y+dest.h*.24,dest.w*.32);
 const star=c.faces.indexOf('star');
 const names=['顶面','底面','左面','右面','远面 ↑','近面 ↓'];
 p.text(ctx,done?'星星朝上啦！':'星星在'+names[star],1020,222,27,'#275e70');
 const net=[[0,0],[0,2],[-1,0],[1,0],[0,-1],[0,1]];
 net.forEach(([col,row],i)=>{
  const x=1020+col*77,y=332+row*61;
  p.round(ctx,x-36,y-28,72,56,12,colors[c.faces[i]],i===0?'#2c607d':'#a2bfcc');
  if(i===star)p.star(ctx,x,y,22);
  else p.text(ctx,['顶','底','←','→','↑','↓'][i],x,y,i<2?23:29,'#36556c');
 });
 if(done)p.text(ctx,'小旗和星星都找到了！',1020,539,26,'#296b66');
 else for(const r of m.controls)p.button(ctx,r,r.label,25);
 ctx.restore();
}
module.exports={initial,goal,count,valid,update,instruction,layout,draw};

},
"src/sky-blocks.js":function(require,module,exports){
const LIMIT=24;
function initial(l){return {heights:l.startHeights.slice(),history:[]};}
// 格子按后排到前排存放。从正面按列看，从左侧按行看，同一视线只露出最高处。
function project(l,heights){
 const front=Array(l.cols).fill(0),side=Array(l.rows).fill(0);
 heights.forEach((h,i)=>{
  const col=i%l.cols,row=Math.floor(i/l.cols);
  front[col]=Math.max(front[col],h);
  side[row]=Math.max(side[row],h);
 });
 return {front,side};
}
function goal(l){return l.cols+l.rows;}
function count(l,c){
 const {front,side}=project(l,c.heights);
 return front.filter((h,i)=>h===l.front[i]).length+side.filter((h,i)=>h===l.side[i]).length;
}
function valid(l,c){
 if(!c||Array.isArray(c)||Object.keys(c).length!==2||!Array.isArray(c.history)||c.history.length>LIMIT)return false;
 let prev=null;
 for(const heights of [...c.history,c.heights]){
  if(!Array.isArray(heights)||heights.length!==l.cols*l.rows)return false;
  let changes=0;
  for(let i=0;i<heights.length;i++){
   const h=heights[i];
   if(!Number.isInteger(h)||h<0||h>l.maxHeight)return false;
   if(prev&&h!==prev[i]){
    if(h!==(prev[i]+1)%(l.maxHeight+1))return false;
    changes++;
   }
  }
  if(prev&&(changes!==1||count(l,{heights:prev})===goal(l)))return false;
  prev=heights;
 }
 return true;
}
function update(l,c,a){
 if(!a||count(l,c)===goal(l))return c;
 if(a.type==="reset")return initial(l);
 if(a.type==="undo")return c.history.length?{heights:c.history[c.history.length-1],history:c.history.slice(0,-1)}:c;
 const i=a.index;
 if(a.type!=="stack"||!Number.isInteger(i)||i<0||i>=c.heights.length)return c;
 const heights=c.heights.slice();
 heights[i]=(heights[i]+1)%(l.maxHeight+1);
 return {heights,history:[...c.history,c.heights].slice(-LIMIT)};
}
function instruction(l,c){
 const {front,side}=project(l,c.heights);
 const goodFront=front.every((h,i)=>h===l.front[i]),goodSide=side.every((h,i)=>h===l.side[i]);
 if(goodFront&&goodSide)return "两边看都一样高，小楼搭好啦！";
 if(goodFront)return side.some((h,i)=>h>l.side[i])?"正面一样啦！再看看左边，哪排太高了？":"正面一样啦！再从左边看看，哪排还矮了？";
 if(front.some((h,i)=>h>l.front[i])||side.some((h,i)=>h>l.side[i]))return "小楼太高啦。试试撤回一步，或点到这栋变回空地。";
 if(l.rows===1)return "点空地搭一层，再点小楼，它就会长高。";
 if(goodSide)return "左边看一样啦！再比比正面，哪栋还要长高？";
 return "顺着箭头看，每条线上只看最高的楼。";
}
function layout(l){
 const step=366/l.cols,rowStep=248/l.rows;
 const items=l.startHeights.map((_,i)=>({
  index:i,x:476+(i%l.cols)*step,y:205+Math.floor(i/l.cols)*rowStep,
  w:step-10,h:rowStep-10,action:{type:"stack",index:i}
 }));
 return {items,targets:[],controls:[
  {index:100,x:855,y:507,w:160,h:72,label:"撤回一步",action:{type:"undo"}},
  {index:101,x:1029,y:507,w:160,h:72,label:"重新搭",action:{type:"reset"}}
 ]};
}
function draw(ctx,l,c,m,ui={}){
 const p=require("./paint"),{icon}=require("./icons");
 const seen=project(l,c.heights),done=count(l,c)===goal(l);
 const last=c.history[c.history.length-1];
 const effect=ui.still?null:(ui.feedback?.events||[]).slice().reverse().find(e=>
  e.kind==="skyStack"&&last&&last[e.index]===e.from&&c.heights[e.index]===e.to);
 const t=effect?1-(1-effect.progress)**3:1;
 const marks={front:["star","heart","triangle"],side:["moon","flower"]};
 const ink="#325c70",blue="#3c81b0",green="#258071";
 function arrow(x,y,up){
  ctx.save();ctx.translate(x,y);if(up)ctx.rotate(-Math.PI/2);
  ctx.beginPath();ctx.moveTo(-10,0);ctx.lineTo(10,0);ctx.moveTo(2,-8);ctx.lineTo(10,0);ctx.lineTo(2,8);
  ctx.lineWidth=4;ctx.lineCap="round";ctx.lineJoin="round";ctx.strokeStyle=up?blue:green;ctx.stroke();ctx.restore();
 }
 function view(key,top,label){
  const front=key==="front",want=l[key],now=seen[key],ok=now.every((v,i)=>v===want[i]);
  const color=front?blue:green;
  p.round(ctx,849,top,344,140,21,ok?"#dbf5d7":"#fffdf4",ok?"#64ad85":"#c6ddd9");
  p.text(ctx,label,887,top+45,23,color);arrow(887,top+80,front);
  if(ok)p.text(ctx,"✓",887,top+113,26,green);
  for(const [cx,heights,title] of [[990,want,"图样"],[1124,now,"我搭的"]]){
   p.text(ctx,title,cx,top+19,21,ink);
   const y=top+104;
   p.round(ctx,cx-60,y,120,4,2,"#97b7b8");
   heights.forEach((height,i)=>{
    const x=cx+(i-(heights.length-1)/2)*39;
    icon(ctx,marks[key][i],x,y+19,25);
    const current=heights===now,high=current&&height>want[i];
    for(let z=0;z<height;z++){
     const fill=high&&z>=want[i]?"#e78256":current&&height===want[i]?"#52aa84":color;
     p.round(ctx,x-17,y-23*(z+1),34,21,4,fill);
    }
    if(current)for(let z=height;z<want[i];z++)p.round(ctx,x-16,y-23*(z+1)+1,32,18,4,"#edf2f2","#b2c9cb");
   });
  }
 }
 function block(cx,base,w,h){
  const x=cx-w/2,y=base-h;
  p.round(ctx,x+5,y-5,w,h,6,"#bd6332");
  p.round(ctx,x+2,y-6,w+2,h-3,6,"#ffdc87");
  p.round(ctx,x,y,w,h-1,6,"#ef9958","#bd693b");
  for(const d of [-1,1])p.round(ctx,cx+d*w*.2-h*.22,y+h*.24,h*.44,h*.46,3,"#fff6cd");
 }
 ctx.save();ctx.lineWidth=2;
 p.round(ctx,406,190,798,405,24,"#d9eeef");
 view("front",201,"正面");view("side",350,"左边");
 for(const r of m.items){
  const i=r.index,h=c.heights[i],cx=r.x+r.w/2,cy=r.y+r.h/2;
  const layer=l.rows===1?64:l.maxHeight===2?38:27,w=Math.min(r.w-35,layer*2.25);
  const base=r.y+r.h-(l.rows===1?35:12);
  const moving=effect?.index===i;
  p.round(ctx,r.x,r.y,r.w,r.h,19,moving?"#fff0b5":"#fff9e7",moving?"#d99831":"#9dbfbf");
  p.oval(ctx,cx,base,w*.62,8,"#e6dabb");
  if(i%l.cols===0){
   icon(ctx,marks.side[Math.floor(i/l.cols)],432,cy,34);arrow(460,cy,false);
  }
  if(i>=l.cols*(l.rows-1)){
   arrow(cx,462,true);icon(ctx,marks.front[i%l.cols],cx,490,31);
  }
  if(!h){
   p.text(ctx,"＋",cx,cy,l.rows===1?68:48,"#438782");
   if(moving&&t<1){
    ctx.save();ctx.globalAlpha=1-t;
    for(let j=0;j<effect.from;j++)block(cx,base-j*layer+8*t,w,layer);
    ctx.restore();
   }
  }else{
   for(let j=0;j<h;j++){
    const drop=moving&&j===h-1?12*(1-t):0;
    block(cx,base-j*layer-drop,w,layer);
   }
   if(!done)p.text(ctx,h===l.maxHeight?"↻":"＋",r.x+r.w-18,r.y+18,23,"#397a79");
  }
 }
 if(done){
  p.star(ctx,902,542,22);p.star(ctx,1142,542,22);p.text(ctx,"两面都搭对啦",1022,542,27,green);
 }else for(const r of m.controls)p.button(ctx,r,r.label,25);
 p.text(ctx,done?"每一排都和图样一样高啦！":"点一下加一层，搭满再点就清空",626,548,24,ink);
 ctx.restore();
}
module.exports={initial,goal,count,valid,update,instruction,layout,draw,project};

},
"src/canal-lock.js":function(require,module,exports){
const actions=['raise','lower','leftGate','rightGate','sail'],limit=24;
function initial(l){
 return {boat:l.startBoat,water:l.startWater,gate:l.startGate,history:[]};
}
function goal(l){return 2-l.startBoat;}
function count(l,c){return c.boat-l.startBoat;}

// 左岸、闸室、右岸依次为 0、1、2。闸门既是开关，也是两片等高水面之间的通道。
function move(l,{boat,water,gate},type){
 if(boat===2)return null;
 if(type==='raise'||type==='lower'){
  if(gate!=='closed')return null;
  water+=type==='raise'?1:-1;
  if(water<1||water>3)return null;
 }else if(type==='leftGate'||type==='rightGate'){
  const side=type==='leftGate'?'left':'right';
  if(gate===side)gate='closed';
  else if(gate==='closed'&&water===l[side])gate=side;
  else return null;
 }else if(type==='sail'){
  if(gate!==(boat===0?'left':'right')||water!==l[gate])return null;
  boat++;
 }else return null;
 return {boat,water,gate};
}
function update(l,c,a){
 if(!a||c.boat===2)return c;
 const {boat,water,gate,history}=c;
 if(a.type==='reset')return history.length||boat!==l.startBoat||water!==l.startWater||gate!==l.startGate?initial(l):c;
 if(a.type==='undo')return history.length?{...history[history.length-1],history:history.slice(0,-1)}:c;
 const next=move(l,c,a.type);
 return next?{...next,history:history.concat({boat,water,gate}).slice(-limit)}:c;
}
function same(a,b){return a&&a.boat===b.boat&&a.water===b.water&&a.gate===b.gate;}
function valid(l,c){
 if(!c||!Array.isArray(c.history)||c.history.length>limit)return false;
 let prev=null;
 for(const s of [...c.history,c]){
  if(!s||Array.isArray(s)||Object.keys(s).length!==(s===c?4:3)||
    !Number.isInteger(s.boat)||s.boat<l.startBoat||s.boat>2||![1,2,3].includes(s.water)||
    !['left','right','closed'].includes(s.gate)||s.gate!=='closed'&&s.water!==l[s.gate])return false;
  // 历史截断后首项可以是任一未到岸局面。到岸即结束，必须保留真实的过闸动作。
  if(!prev?s.boat===2:!actions.some(type=>same(move(l,prev,type),s)))return false;
  prev=s;
 }
 return true;
}
function instruction(l,c){
 if(c.boat===2)return '小船靠岸啦！';
 const side=c.boat===0?'left':'right',name=side==='left'?'左':'右';
 if(c.gate===side)return '水面齐了，闸门也打开啦。点「开船」吧！';
 if(c.gate!=='closed')return '先关好'+(c.gate==='left'?'左':'右')+'闸，才能调水位哦。';
 if(c.water===l[side])return '水面一样高啦，打开'+name+'闸吧！';
 if(l.startBoat===1)return '点「'+(c.water<l.right?'升水':'降水')+'」，让闸里的水和右边一样高。';
 return '看看小船前面的'+name+'闸，让闸门两边的水面一样高。';
}
function layout(){
 const labels=['升水','降水','左闸','右闸','开船','退一步','重来'];
 const keys=[...actions,'undo','reset'].map((type,index)=>({
  index,x:421+index*110,y:496,w:100,h:82,label:labels[index],action:{type}
 }));
 return {items:keys.slice(0,5),targets:[],controls:keys.slice(5)};
}

function draw(ctx,l,c,m,ui={}){
 const p=require('./paint'),fx=require('./feedback-draw');
 const prev=c.history[c.history.length-1],e=fx.latest(ui,'lockMove');
 const moving=!ui.still&&prev&&e&&e.progress<1&&same(move(l,prev,e.move),c);
 const t=moving?(1-Math.cos(Math.PI*e.progress))/2:1,from=moving?prev:c;
 const blend=(a,b)=>a+(b-a)*t;
 const surface=w=>420-(w-1)*47;
 const water=blend(from.water,c.water),pools=[l.left,water,l.right];
 const edges=[416,666,936,1186],centres=[541,801,1061];
 const ink='#28546b',cream='#fff7de';
 ctx.save();ctx.lineJoin='round';ctx.lineCap='round';ctx.lineWidth=3;
 function box(...args){p.round(ctx,...args);}
 function oval(...args){p.oval(ctx,...args);}
 function text(...args){p.text(ctx,...args);}
 function shape(points,color,outline){
  ctx.beginPath();
  points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
  ctx.closePath();ctx.fillStyle=color;ctx.fill();
  if(outline){ctx.strokeStyle=outline;ctx.stroke();}
 }
 ctx.save();
 box(416,194,770,286,28,'#c7ecf6');ctx.clip();
 oval(469,247,27,27,'#ffe396');
 for(const [x,y] of [[560,257],[860,241],[1022,266]]){
  oval(x,y,40,11,'#f6fcf9');oval(x+5,y-8,20,14,'#f6fcf9');
 }
 for(const [x,h] of [[464,149],[622,129],[922,146],[1100,166]]){
  oval(x,432,178,h,'#a4daca');
 }
 for(const [x,h] of [[494,110],[792,115],[1132,118]])oval(x,442,201,h,'#86c6ad');
 // 岸边的小旗和木栈桥标出终点。
 const dock=surface(l.right);
 box(1141,dock-88,6,92,3,'#905d45');
 shape([[1144,dock-88],[1179,dock-74],[1144,dock-60]],'#f67053','#b7513b');
 box(1123,dock-7,68,13,5,'#bf8659','#8d654c');
 for(let i=0;i<3;i++){
  const x=edges[i],w=edges[i+1]-x,y=surface(pools[i]);
  box(x,y,w,480-y,0,i===1?'#3a9dcc':'#409dbe');
  box(x,y,w,22,0,'#61cedd');
  box(x,y-3,w,6,0,'#effffc');
  for(let k=0;k<3;k++){
   box(x+24+k*70,y+12+(k%2)*12,34,4,2,'#b5edf6');
  }
  const name=['左岸','闸里','右岸'][i];
  text(name+'  '+['低','中','高'][Math.round(pools[i])-1],centres[i],453,23,'#ffffff');
 }
 // 闸板降到水下才能通航，顶灯与门板同步变化。
 for(const [i,side] of ['left','right'].entries()){
  const x=edges[i+1],open=blend(Number(from.gate===side),Number(c.gate===side));
  const top=280+open*174;
  box(x-14,top,28,490-top,6,'#53788b','#345167');
  for(let y=top+16;y<485;y+=24)box(x-11,y,22,5,2,'#8eb2b9');
  box(x-21,top-5,42,17,6,'#ffbf54','#855b3b');
  box(x-57,207,114,47,22,'#fffdf1');
  oval(x-35,230,11,11,open>.8?'#2bad82':'#ed7960');
  text((i?'右':'左')+'闸',x+12,231,24,ink);
  if(open>.8)text('→',x,surface(pools[i])-33,46,'#237a68');
 }
 // 船在闸内随水面升降，航行时只沿相同高度的水面前进。
 const x=blend(centres[from.boat],centres[c.boat]);
 const y=surface(pools[c.boat]);
 ctx.save();ctx.translate(x,y);
 box(-48,-60,16,36,4,ink);box(-52,-64,24,9,4,'#f27860');
 box(-30,-65,67,46,9,cream,ink);
 box(-38,-70,83,12,6,'#f7a54f',ink);
 for(const dx of [-21,5])box(dx,-54,21,21,5,'#77c5dd',ink);
 shape([[-71,-29],[67,-29],[49,-3],[34,2],[-45,2],[-59,-8]],'#ef7357',ink);
 box(-68,-32,139,8,4,'#fff0c8',ink);
 for(const dx of [-38,29]){oval(dx,-12,8,8,cream);oval(dx,-12,4,4,ink);}
 box(-56,-1,109,5,2,'#e0fcff');
 ctx.restore();ctx.restore();
 box(416,194,770,286,28,null,'#8cbfc9');
 for(const r of [...m.items,...m.controls]){
  const type=r.action.type,gate=type==='leftGate'||type==='rightGate';
  const open=gate&&type===c.gate+'Gate',control=r.index>=5;
  const usable=c.boat!==2&&(control?c.history.length>0:!!move(l,c,type));
  const label=gate?(open?'关':'开')+r.label:r.label;
  fx.withItem(ctx,ui,r.index,r,()=>{
   box(r.x,r.y+5,r.w,r.h,19,'#a5bdc7');
   box(r.x,r.y,r.w,r.h,19,usable?(control?cream:type==='sail'?'#ffdf88':'#d2f4df'):'#e3eced',
    usable?'#619889':'#b9d0d5');
   const color=usable?ink:'#617d8b';
   text(['↑','↓',open?'↑':'↓',open?'↑':'↓','→','↶','↺'][r.index],r.x+50,r.y+23,32,color);
   text(label,r.x+50,r.y+58,24,color);
  });
 }
 ctx.restore();
}
module.exports={initial,goal,count,valid,update,instruction,layout,draw};

},
"src/flower-clock.js":function(require,module,exports){
function initial(){return {used:[]};}
function goal(l){return l.flowers.length;}
// 只保存出卡顺序。越过的花不计入，绕一圈回到同一朵花也只记一次。
function trace(l,used){
 let at=l.start;
 const picked=new Set();
 for(const index of used){
  at=(at+l.cards[index])%l.size;
  if(l.flowers.includes(at))picked.add(at);
 }
 return {at,picked};
}
function count(l,c){return trace(l,c.used).picked.size;}
function update(l,c,a){
 if(!a||count(l,c)===goal(l))return c;
 if(a.type==='reset')return c.used.length?initial():c;
 if(a.type==='undo')return c.used.length?{used:c.used.slice(0,-1)}:c;
 const i=a.index;
 if(a.type!=='jump'||!Number.isInteger(i)||i<0||i>=l.cards.length||c.used.includes(i))return c;
 const at=trace(l,c.used).at;
 if(l.thorns.includes((at+l.cards[i])%l.size))return c;
 return {used:[...c.used,i]};
}
function valid(l,c){
 if(!c||Array.isArray(c)||Object.keys(c).length!==1||!Array.isArray(c.used)||c.used.length>l.cards.length)return false;
 let state=initial();
 for(const index of c.used){
  const next=update(l,state,{type:'jump',index});
  if(next===state)return false;
  state=next;
 }
 return true;
}
function instruction(l,c){
 const left=goal(l)-count(l,c);
 if(!left)return '花朵采齐啦！';
 if(left>l.cards.length-c.used.length)return '卡片不够啦，撤回一步换张卡试试。';
 if(l.thorns.length){
  if(l.cards.every((_,index)=>update(l,c,{type:'jump',index})===c))return '前面有尖刺，撤回一步再选吧。';
  return '跳过尖刺，落在花上才算采到哦。';
 }
 return '顺着箭头数，卡上有几个点就跳几步。';
}
function layout(l){
 const n=l.cards.length;
 return {items:l.cards.map((_,index)=>({
  index,x:n===3&&index===2?924:832+184*(index%2),y:n===2?320:261+119*Math.floor(index/2),
  w:166,h:103,action:{type:'jump',index}
 })),targets:[],controls:[
  {index:100,x:832,y:505,w:166,h:73,label:'撤回一步',action:{type:'undo'}},
  {index:101,x:1016,y:505,w:166,h:73,label:'重新跳',action:{type:'reset'}}
 ]};
}
function draw(ctx,l,c,m,ui={}){
 const p=require('./paint'),{icon}=require('./icons');
 const ink='#265f56',cx=610,cy=393,radius=145,turn=Math.PI*2/l.size;
 const events=ui.still?[]:ui.feedback?.events||[];
 const last=c.used[c.used.length-1],event=events.slice().reverse().find(e=>e.kind==='flowerJump');
 const moving=event&&event.turn===c.used.length&&event.index===last&&event.progress<1;
 const {at,picked}=trace(l,moving?c.used.slice(0,-1):c.used);
 const done=picked.size===goal(l);
 function point(step,r=radius){
  return [cx+Math.sin(step*turn)*r,cy-Math.cos(step*turn)*r];
 }
 function bloom(x,y,s){
  ctx.save();ctx.translate(x,y);ctx.scale(s,s);
  for(let i=0;i<6;i++){ctx.rotate(Math.PI/3);p.oval(ctx,0,-14,9,12,'#e96183');}
  p.oval(ctx,0,0,11,11,'#ffce54');p.oval(ctx,-3,-3,3,3,'#fff6c4');ctx.restore();
 }
 function bug(x,y,angle,bounce){
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);
  p.oval(ctx,0,3,26,23,'#31564e');
  ctx.scale(1+bounce*.12,1+bounce*.12);
  for(const d of [-1,1]){
   ctx.strokeStyle='#253f44';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(20,6*d);ctx.lineTo(29,14*d);ctx.stroke();
   p.oval(ctx,29,14*d,3,3,'#253f44');
  }
  p.oval(ctx,17,0,12,16,'#253f44');
  for(const d of [-1,1])p.oval(ctx,22,6*d,3,3,'#fffdf6');
  p.oval(ctx,-4,0,22,22,'#392f3a');
  for(const d of [-1,1]){
   p.oval(ctx,-4,10*d,20,10,'#fa5547');
   for(const dx of [-12,3])p.oval(ctx,dx,10*d,4,4,'#412f37');
  }
  p.oval(ctx,-6,-16,4,2,'#ffc2aa');ctx.restore();
 }
 ctx.save();ctx.lineWidth=2;
 p.round(ctx,405,191,799,404,27,'#dbf1dc');
 p.oval(ctx,cx,cy,190,190,'#b0dbb2');
 p.oval(ctx,cx,cy,179,179,'#f5f7db');
 p.oval(ctx,cx,cy,151,151,'#7fba91');
 p.oval(ctx,cx,cy,139,139,'#f5f7db');
 for(let i=0;i<l.size;i++){
  const [x,y]=point(i),[ax,ay]=point(i+.5);
  ctx.save();ctx.translate(ax,ay);ctx.rotate((i+.5)*turn);
  ctx.beginPath();ctx.moveTo(-8,-9);ctx.lineTo(5,0);ctx.lineTo(-8,9);
  ctx.strokeStyle='#286d53';ctx.lineWidth=6;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke();ctx.restore();
  const thorn=l.thorns.includes(i),flower=l.flowers.includes(i)&&!picked.has(i);
  p.oval(ctx,x,y+3,35,35,thorn?'#bb746b':'#71ae8a');
  p.oval(ctx,x,y,34,34,thorn?'#ffe1ce':flower?'#fff8e3':'#d6ecb4');
  if(thorn){
   ctx.fillStyle='#964447';ctx.beginPath();ctx.moveTo(x-23,y+13);
   for(let j=-1;j<=1;j++){ctx.lineTo(x+j*15,y-(j?12:22));ctx.lineTo(x+j*15+8,y+13);}
   ctx.closePath();ctx.fill();
  }else if(flower)bloom(x,y,1);
  else if(picked.has(i))p.text(ctx,'✓',x,y,34,ink);
  else icon(ctx,'leaf',x,y,53);
 }
 p.text(ctx,done?'采齐啦！':'采到的花',cx,cy-24,25,ink);
 for(let j=0;j<goal(l);j++){
  const x=cx+(j-(goal(l)-1)/2)*50;
  p.oval(ctx,x,cy+23,22,22,'#dfebc5');
  if(j<picked.size)bloom(x,cy+23,.85);
 }
 const travel=moving?event.progress*l.cards[last]:0,bounce=Math.sin((travel%1)*Math.PI);
 const [bx,by]=point(at+travel,radius-bounce*12);
 bug(bx,by,(at+travel)*turn,bounce);
 const recent=events.slice().reverse().find(e=>['shake','pulse','flowerJump'].includes(e.kind));
 const shake=recent?.kind==='shake'&&recent.index<l.cards.length&&
  update(l,c,{type:'jump',index:recent.index})===c?recent:null;
 const reason=shake&&(c.used.includes(shake.index)?'这张卡用过啦':'尖刺上不能停哦');
 p.text(ctx,done?'花朵采齐啦！':reason?reason:l.thorns.length?'跳过尖刺，别停在上面':'选一张卡，每张只能用一次',1007,226,25,shake?'#994044':ink);
 for(const r of m.items){
  const i=r.index,n=l.cards[i],used=c.used.includes(i),x=r.x+r.w/2,y=r.y;
  ctx.save();
  if(shake&&shake.index===i)ctx.translate(Math.sin(shake.progress*6*Math.PI)*6*(1-shake.progress),0);
  p.round(ctx,r.x,y+4,r.w,r.h,20,used?'#b2ceb6':'#d2a450');
  p.round(ctx,r.x,y,r.w,r.h,20,used?'#cce2ce':'#fff7da',used?'#a3c4ac':'#e1b453');
  p.text(ctx,n+' 步',x,y+35,32,used?'#658c7c':ink);
  if(used)p.text(ctx,'已用',x,y+76,22,'#53786e');
  else for(let j=0;j<n;j++)p.oval(ctx,x+(j-(n-1)/2)*27,y+76,9,9,'#ce6448');
  ctx.restore();
 }
 if(done){p.star(ctx,887,542,22);p.star(ctx,1127,542,22);p.text(ctx,'瓢虫到家啦',1007,542,26,ink);}
 else for(const r of m.controls)p.button(ctx,r,r.label,25);
 ctx.restore();
}
module.exports={initial,goal,count,valid,update,instruction,layout,draw};

},
"src/water-pour.js":function(require,module,exports){
const paint = require('./paint');
const fx = require('./feedback-draw');

const HISTORY_LIMIT = 24;
const graphs = new WeakMap();
const key = water => water.join(',');
const equal = (a,b) => a.length === b.length && a.every((v,i) => v === b[i]);

function initial(level) {
  return {water: level.startWater.slice(), selected: null, history: []};
}
function transfer(level, water, from, to) {
  const amount = Math.min(water[from], level.capacities[to] - water[to]);
  if (from === to || amount <= 0) return null;
  const next = water.slice();
  next[from] -= amount;
  next[to] += amount;
  return next;
}

// 杯量很小，按关缓存可达状态，校验存档时也核对每步确为一次完整倾倒。
function graph(level) {
  if (graphs.has(level)) return graphs.get(level);
  const todo = [level.startWater], result = new Map();
  for (const amounts of todo) {
    const id = key(amounts);
    if (result.has(id)) continue;
    const links = new Set();
    result.set(id, links);
    if (equal(amounts,level.goalWater)) continue;
    for (let i = 0; i < amounts.length; i++) {
      for (let j = 0; j < amounts.length; j++) {
        const next = transfer(level, amounts, i, j);
        if (next) { links.add(key(next)); if (!result.has(key(next))) todo.push(next); }
      }
    }
  }
  graphs.set(level,result);
  return result;
}
function valid(level,state) {
  if (!state || Object.keys(state).length !== 3 || !Array.isArray(state.history)
      || state.history.length > HISTORY_LIMIT) return false;
  const routes = graph(level);
  let previous = null;
  for (const amounts of [...state.history,state.water]) {
    if (!Array.isArray(amounts) || amounts.length !== level.capacities.length
        || !Array.from(amounts).every(Number.isInteger)) return false;
    const id = key(amounts);
    if (!routes.has(id) || (previous !== null && !routes.get(previous).has(id))) return false;
    previous = id;
  }
  if (state.selected === null) return true;
  return Number.isInteger(state.selected) && state.water[state.selected] > 0
    && !equal(state.water,level.goalWater);
}
function count(level,state) {
  return state.water.filter((v,i) => v === level.goalWater[i]).length;
}
function update(level,state,action) {
  if (equal(state.water,level.goalWater)) return state;
  if (action.type === 'reset') {
    return state.selected === null && !state.history.length && equal(state.water,level.startWater)
      ? state : initial(level);
  }
  if (action.type === 'undo' && state.history.length) {
    return {water: state.history[state.history.length-1].slice(), selected: null, history: state.history.slice(0,-1)};
  }
  const index = action.index;
  if (action.type !== 'cup' || !Number.isInteger(index) || index < 0 || index >= state.water.length) return state;
  if (index === state.selected) return {...state,selected:null};
  if (state.selected === null) return state.water[index] > 0 ? {...state,selected:index} : state;
  const water = transfer(level,state.water,state.selected,index);
  if (!water) return state;
  return {water,selected:null,history:[...state.history,state.water.slice()].slice(-HISTORY_LIMIT)};
}
function instruction(state) {
  return state.selected === null ? '先点有水的杯子，把泉水分到金线处。' : '点接水的杯子。杯子满了或水倒完，就会停下。';
}
function layout(level) {
  const count = level.capacities.length, spacing = count === 2 ? 268 : 224;
  const items = level.capacities.map((_,index) => ({
    x: 810 + (index - (count - 1)/2)*spacing - 88, y: 222, w: 176, h: 248,
    index, action: {type:'cup', index},
  }));
  return {items,targets:[],controls:[
    {x:553,y:497,w:190,h:75,label:'撤回一倒',index:90,action:{type:'undo'}},
    {x:870,y:497,w:190,h:75,label:'重新分水',index:91,action:{type:'reset'}},
  ]};
}

function cup(ctx,rect,capacity,amount,goal,unit,active,matched) {
  const x=rect.x+rect.w/2, bottom=456, top=bottom-capacity*unit, left=x-62;
  if (active) paint.round(ctx,rect.x,rect.y,rect.w,rect.h,22,'#ffedbb');
  ctx.lineWidth=4;
  paint.round(ctx,left-3,top-4,130,bottom-top+12,14,'#f4faf7','#7f9ba3');
  if (amount > 0) {
    const surface=bottom-amount*unit;
    paint.round(ctx,left+4,surface,116,Math.max(1,bottom-surface+2),7,'#76bfca');
    paint.oval(ctx,x,surface+2,58,5,'#a4dede');
  }
  for (let n=1;n<=capacity;n++) {
    const y=bottom-n*unit;
    ctx.strokeStyle='#758f99';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(left+5,y);ctx.lineTo(left+17,y);ctx.stroke();
  }
  const target=bottom-goal*unit;
  ctx.strokeStyle='#987126';ctx.lineWidth=5;ctx.setLineDash([10,6]);
  ctx.beginPath();ctx.moveTo(left-3,target);ctx.lineTo(left+127,target);ctx.stroke();ctx.setLineDash([]);
  ctx.fillStyle='#f3cf76';ctx.beginPath();ctx.moveTo(left+123,target);ctx.lineTo(left+144,target-10);ctx.lineTo(left+144,target+10);ctx.closePath();ctx.fill();
  if (matched) {paint.oval(ctx,x,top-24,16,16,'#85ad93');paint.text(ctx,'✓',x,top-24,22,'#fffbea');}
  if (active) paint.text(ctx,'▼',x,top-28,24,'#9c7529');
}

function draw(ctx,level,state,map,ui) {
  const done = equal(state.water,level.goalWater);
  const event = fx.latest(ui,'waterTransfer');
  const animate = !ui.still && event && state.selected === null && event.after.every((v,i)=>v===state.water[i])
    && state.history.length && equal(state.history[state.history.length-1], event.before);
  const phase = animate ? fx.ease(event.progress) : 1;
  const unit=166/Math.max(...level.capacities);
  ctx.save();
  paint.round(ctx,415,198,792,392,28,'#e2efea');
  paint.round(ctx,440,457,740,18,8,'#acc7b6');
  map.items.forEach((rect,i) => {
    const water = animate ? event.before[i]+(state.water[i]-event.before[i])*phase : state.water[i];
    cup(ctx,rect,level.capacities[i],water,level.goalWater[i],unit,state.selected===i,
      state.water[i]===level.goalWater[i] && (!animate || phase>.97));
  });
  if (animate && event.progress<.92) {
    const a=map.items[event.from], b=map.items[event.to];
    const t=event.progress;
    const x=a.x+a.w/2+(b.x-a.x)*t;
    const y=456-level.capacities[event.from]*unit+(level.capacities[event.from]-level.capacities[event.to])*unit*t-72*Math.sin(Math.PI*t);
    paint.oval(ctx,x,y,9,13,'#58aabd');
  }
  if (!done) for(const rect of map.controls)paint.button(ctx,rect,rect.label,24);
  ctx.restore();
}

module.exports = {initial, valid, update, count, layout, instruction, draw};

},
"src/mailrail.js":function(require,module,exports){
const paint = require('./paint');
const {icon} = require('./icons');
const feedback = require('./feedback-draw');

function initial(level) {
  return {switches: Array(level.stops.length - 1).fill(0), delivered: 0, trip: 'ready'};
}

// 第一个岔口分到上站，或让车继续到下一段。在三站关中，后一段才受第二个岔口控制。
function destination(switches) {
  return switches[0] === 0 ? 0 : 1 + (switches[1] || 0);
}

function valid(level, state) {
  if (!state || Object.keys(state).length !== 3 || !Array.isArray(state.switches)
      || state.switches.length !== level.stops.length - 1) return false;
  if (!Array.from(state.switches).every(bit => bit === 0 || bit === 1)) return false;
  const {delivered, trip} = state;
  if (!Number.isInteger(delivered) || delivered < 0 || delivered > level.letters.length) return false;
  const mark = level.stops[destination(state.switches)];
  if (trip === 'accepted') return delivered > 0 && level.letters[delivered - 1] === mark;
  if (delivered === level.letters.length) return false;
  return trip === 'ready' || (trip === 'missed' && level.letters[delivered] !== mark);
}

function update(level, state, action) {
  if (state.delivered === level.letters.length) return state;
  if (action.type === 'switch' && Number.isInteger(action.index)
      && action.index >= 0 && action.index < state.switches.length) {
    const switches = state.switches.slice();
    switches[action.index] = 1 - switches[action.index];
    return {...state, switches, trip: 'ready'};
  }
  if (action.type !== 'send') return state;
  const accepted = level.stops[destination(state.switches)] === level.letters[state.delivered];
  if (accepted) return {...state, delivered: state.delivered + 1, trip: 'accepted'};
  return state.trip === 'missed' ? state : {...state, trip: 'missed'};
}

function instruction(state) {
  return state.trip === 'missed' ? '这封信上的图案和小屋不同，拨动岔口再试试。' : '看信封上的图案，拨动岔口，让邮车开到一样的小屋。';
}

function layout(level) {
  const three = level.stops.length === 3;
  const origin = {x: 493, y: 353};
  const forks = [{x: 677, y: 353}];
  if (three) forks.push({x: 841, y: 405});
  const stations = (three ? [247,365,483] : [270,440]).map(y => ({x: 1075, y}));
  const items = forks.map((point, index) => ({
    x: point.x - 62, y: point.y - 54, w: 124, h: 108, index, action: {type: 'switch', index}
  }));
  const send = {x: 445, y: 485, w: 213, h: 95, index: 100, action: {type: 'send'}};
  return {items, targets: [], controls: [send], origin, forks, stations};
}

function route(map, stop) {
  const points = [map.origin, map.forks[0]];
  if (stop > 0 && map.forks.length > 1) points.push(map.forks[1]);
  const station = map.stations[stop];
  points.push({x: station.x - 116, y: station.y}, station);
  return points;
}

function strokePath(ctx, points, width, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
  ctx.stroke();
}

function pathPosition(points, fraction) {
  const lengths = points.slice(1).map((b, i) => Math.hypot(b.x - points[i].x, b.y - points[i].y));
  let remaining = fraction * lengths.reduce((sum, length) => sum + length, 0);
  for (let i = 0; i < lengths.length; i++) {
    if (remaining <= lengths[i]) {
      const t = remaining / lengths[i];
      return {x: points[i].x + t * (points[i + 1].x - points[i].x),
        y: points[i].y + t * (points[i + 1].y - points[i].y)};
    }
    remaining -= lengths[i];
  }
  return points[points.length - 1];
}

function envelope(ctx, x, y, mark, size) {
  paint.round(ctx, x - size / 2, y - size * .31, size, size * .62, 8, '#fff5d6', '#ac8263');
  strokePath(ctx, [{x:x-size*.46, y:y-size*.25}, {x,y:y+size*.06}, {x:x+size*.46,y:y-size*.25}], 2, '#d4ad85');
  icon(ctx, mark, x, y, size * .43);
}

function drawHouse(ctx, point, mark, missed, delivered) {
  const x = point.x + 60, y = point.y;
  paint.round(ctx, x - 40, y - 27, 80, 66, 9, '#fff2d7', '#b4977f');
  ctx.beginPath();
  ctx.moveTo(x - 53, y - 24);
  ctx.lineTo(x, y - 57);
  ctx.lineTo(x + 53, y - 24);
  ctx.closePath();
  ctx.fillStyle = '#b37c73';
  ctx.fill();
  icon(ctx, mark, x, y, 43);
  paint.round(ctx, x - 13, y + 24, 26, 5, 2, '#9a816f');
  if (delivered) {
    paint.oval(ctx, x + 34, y + 28, 15, 15, '#8db59a');
    paint.text(ctx, '✓', x + 34, y + 28, 20, '#fff9e4');
  }
  if (missed) paint.text(ctx, '？', x + 52, y - 31, 28, '#856b65');
}

function draw(ctx, level, state, map, ui) {
  const done = state.delivered === level.letters.length;
  const station = destination(state.switches);
  const path = route(map, station);
  const event = feedback.latest(ui, 'mailTrip');
  const outgoingIndex = state.trip === 'accepted' ? state.delivered - 1 : state.delivered;
  const travelling = !ui.still && state.trip !== 'ready' && event && event.delivered === state.delivered
    && event.route === state.switches.join('') && event.address === outgoingIndex;
  const mark = level.letters[travelling || done ? outgoingIndex : state.delivered];
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  paint.round(ctx, 415, 199, 795, 391, 28, '#dfece3');
  for (let i = 0; i < map.stations.length; i++) {
    const track = route(map, i);
    strokePath(ctx, track, 13, '#9faeb1');
    strokePath(ctx, track, 6, '#eee5c9');
  }
  strokePath(ctx, path, 8, '#558a8b');
  ctx.setLineDash([5, 11]);
  strokePath(ctx, path, 3, '#ffedac');
  ctx.setLineDash([]);
  const arrived = !travelling || event.progress >= .59;
  const posted = state.trip === 'accepted' && !arrived ? state.delivered - 1 : state.delivered;
  map.stations.forEach((point, i) => {
    const missed = arrived && state.trip === 'missed' && i === station;
    drawHouse(ctx, point, level.stops[i], missed, level.letters.slice(0, posted).includes(level.stops[i]));
  });
  map.forks.forEach((point, i) => {
    const up = state.switches[i] === 0;
    paint.oval(ctx, point.x, point.y, 33, 33, '#fff3cc');
    strokePath(ctx, [point,{x:point.x+19,y:point.y+(up?-20:20)}], 9, '#496778');
    paint.oval(ctx, point.x+19, point.y+(up?-20:20), 12, 12, '#dd9b62');
    paint.oval(ctx, point.x, point.y, 7, 7, '#697d82');
  });
  const position = !travelling ? (done ? 1 : 0) : Math.min(1, event.progress / .59);
  const fraction = travelling && !done && event.progress > .8 ? Math.max(0,(1-event.progress)/.2) : position;
  const car = pathPosition(path, fraction);
  paint.round(ctx, car.x-31, car.y-21, 62, 29, 8, '#7294ab', '#596d7b');
  paint.oval(ctx, car.x-18, car.y+9, 8, 8, '#5c6671');
  paint.oval(ctx, car.x+18, car.y+9, 8, 8, '#5c6671');
  if (!(state.trip === 'accepted' && arrived && (travelling || done))) envelope(ctx, car.x, car.y-25, mark, 53);
  // 信封在发车前和途中始终可见，即使静音也可以对照屋上的图案。
  envelope(ctx, 492, 247, mark, 93);
  if (!done) paint.button(ctx, map.controls[0], '发车  ▶', 30);
  ctx.restore();
}

module.exports = {initial, valid, update, instruction, layout, draw};

},
"src/variety-challenges.js":function(require,module,exports){
const TYPES=new Set(['trace','clean','mix','rotate','share','balance','listen','hide']);
const reasoning=require('./reasoning-rules');
const isVariety=type=>TYPES.has(type);
const sum=values=>values.reduce((a,b)=>a+b,0);
const sameColors=(a,b)=>a.length===b.length&&a.every(value=>b.includes(value));
function initial(l){
 if(reasoning.handles(l))return reasoning.initial(l);
 if(l.type==='trace')return {reached:0};
 if(l.type==='clean')return {cleared:[]};
 if(l.type==='mix')return {selected:[],solved:false};
 if(l.type==='rotate')return {turns:l.rotations.slice()};
 if(l.type==='share')return {given:[]};
 if(l.type==='balance')return {added:[],solved:false};
 if(l.type==='listen')return {solved:false};
 if(l.type==='hide')return {mode:'preview',solved:false};
 return null;
}
function goal(l){
 if(reasoning.handles(l))return 1;
 if(l.type==='trace')return l.points.length;
 if(l.type==='clean')return l.patches;
 if(l.type==='rotate')return l.icons.length;
 if(l.type==='share')return l.gifts.length;
 return 1;
}
function progress(l,c){
 if(!c)return 0;
 if(reasoning.handles(l))return c.solved?1:0;
 if(l.type==='trace')return c.reached;
 if(l.type==='clean')return c.cleared.length;
 if(l.type==='rotate')return c.turns.filter(turn=>turn===0).length;
 if(l.type==='share')return c.given.length;
 return c.solved?1:0;
}
function complete(l,c){return !!c&&progress(l,c)===goal(l);}
function update(l,c,a){
 if(!c||!a||complete(l,c))return c;
 if(reasoning.handles(l))return reasoning.update(l,c,a);
 const index=a.index,validIndex=Number.isInteger(index)&&index>=0;
 if(l.type==='trace'&&a.type==='trace'&&validIndex&&index===c.reached&&index<l.points.length)return {reached:c.reached+1};
 if(l.type==='clean'&&a.type==='wipe'&&validIndex&&index<l.patches&&!c.cleared.includes(index))return {cleared:[...c.cleared,index]};
 if(l.type==='mix'){
  if(a.type==='color'&&c.selected.includes(a.value)){
   return {...c,selected:c.selected.filter(color=>color!==a.value)};
  }
  if(a.type==='color'&&l.colors.includes(a.value)&&c.selected.length<2&&!c.selected.includes(a.value))return {...c,selected:[...c.selected,a.value]};
  if(a.type==='clear'&&c.selected.length)return {selected:[],solved:false};
  if(a.type==='mix'&&sameColors(c.selected,l.recipe))return {...c,solved:true};
 }
 if(l.type==='rotate'&&a.type==='rotate'&&validIndex&&index<c.turns.length&&c.turns[index]!==0){const turns=c.turns.slice();turns[index]=(turns[index]+1)%4;return {turns};}
 if(l.type==='share'&&a.type==='give'&&validIndex&&index<l.gifts.length&&Number.isInteger(a.target)&&a.target>=0&&a.target<l.recipients.length&&!c.given.some(x=>x.index===index)&&c.given.filter(x=>x.target===a.target).length<reasoning.need(l,a.target))return {given:[...c.given,{index,target:a.target}]};
 if(l.type==='balance'){
  if(a.type==='add'&&l.weights.includes(a.value)&&sum(c.added)+a.value<=l.target+3)return {...c,added:[...c.added,a.value]};
  if(a.type==='undo'&&c.added.length)return {...c,added:c.added.slice(0,-1)};
  if(a.type==='weigh'&&sum(c.added)===l.target)return {...c,solved:true};
 }
 if(l.type==='listen'&&a.type==='answer'&&a.value===l.answer)return {solved:true};
 if(l.type==='hide'){
  if(a.type==='previewDone'&&c.mode==='preview')return {mode:'choose',solved:false};
  if(a.type==='replay')return {mode:'preview',solved:false};
  if(a.type==='answer'&&c.mode==='choose'&&a.value===l.shown[l.hiddenIndex])return {mode:'choose',solved:true};
 }
 return c;
}
function uniqueIndices(values,max){return Array.isArray(values)&&new Set(values).size===values.length&&values.every(x=>Number.isInteger(x)&&x>=0&&x<max);}
function valid(l,c){
 if(!c||typeof c!=='object'||Array.isArray(c))return false;
 if(reasoning.handles(l))return reasoning.valid(l,c);
 if(l.type==='trace')return Number.isInteger(c.reached)&&c.reached>=0&&c.reached<=l.points.length;
 if(l.type==='clean')return uniqueIndices(c.cleared,l.patches);
 if(l.type==='mix')return Array.isArray(c.selected)&&c.selected.length<=2&&new Set(c.selected).size===c.selected.length&&c.selected.every(x=>l.colors.includes(x))&&typeof c.solved==='boolean'&&(!c.solved||sameColors(c.selected,l.recipe));
 if(l.type==='rotate')return Array.isArray(c.turns)&&c.turns.length===l.icons.length&&c.turns.every(x=>Number.isInteger(x)&&x>=0&&x<4);
 if(l.type==='share')return Array.isArray(c.given)&&c.given.every(x=>x&&typeof x==='object'&&Number.isInteger(x.target)&&x.target>=0&&x.target<l.recipients.length)&&uniqueIndices(c.given.map(x=>x.index),l.gifts.length)&&l.recipients.every((_,target)=>c.given.filter(x=>x.target===target).length<=reasoning.need(l,target));
 if(l.type==='balance')return Array.isArray(c.added)&&c.added.every(x=>l.weights.includes(x))&&sum(c.added)<=l.target+3&&typeof c.solved==='boolean'&&(!c.solved||sum(c.added)===l.target);
 if(l.type==='listen')return typeof c.solved==='boolean';
 if(l.type==='hide')return ['preview','choose'].includes(c.mode)&&typeof c.solved==='boolean'&&(!c.solved||c.mode==='choose');
 return false;
}
function resume(l,c){
 if(!valid(l,c))return initial(l);
 if(l.type==='hide'&&!c.solved)return initial(l);
 return JSON.parse(JSON.stringify(c));
}
function instruction(l,c){
 if(complete(l,c))return '完成啦！一起去下一关吧。';
 if(reasoning.handles(l))return reasoning.instruction(l,c);
 if(l.type==='share'&&l.needs)return '看看圆点要几份，给每位伙伴分够点心吧。';
 const text={trace:'从亮星星开始，按顺序点亮或连起来吧。',clean:'用手指擦一擦白雾，看看里面藏着什么。',mix:'选两种颜料，调成右边的颜色，再点调色。',rotate:'点一点图案，把它们转正吧。',share:'每位伙伴分一份，拖过去或点选再放下吧。',balance:'给右边加砝码，一样重后点称好了。',listen:'点喇叭听一听，选出正在叫的小动物。',hide:c&&c.mode==='preview'?'先看清这些伙伴，记住后点「我记住啦」。':'谁躲起来了？从下面找出来吧。'};
 return text[l.type]||'';
}
module.exports={isVariety,initial,goal,progress,complete,update,valid,resume,instruction};

},
"src/reasoning-rules.js":function(require,module,exports){
const handles=l=>l&&((l.type==='rotate'&&l.variant==='road')||(l.type==='clean'&&l.variant==='clue'));
const need=(l,target)=>l.needs?l.needs[target]:1;
function clueReady(l,c){return !!(l&&l.variant==='clue'&&c&&Array.isArray(c.cleared)&&c.cleared.length>=l.reveal&&l.clueCells.some(index=>c.cleared.includes(index)));}
function clueHint(l,c){
 if(!l||l.variant!=='clue'||!c||!Array.isArray(c.cleared)||c.solved||clueReady(l,c))return null;
 if(!l.clueCells.some(i=>c.cleared.includes(i)))return l.clueCells.find(i=>!c.cleared.includes(i))??null;
 const cols=l.patches===12?4:3,columns=new Set(l.clueCells.map(i=>i%cols));
 const distance=i=>Math.min(...l.clueCells.map(k=>Math.abs(i%cols-k%cols)+Math.abs(Math.floor(i/cols)-Math.floor(k/cols))));
 const cells=Array.from({length:l.patches},(_,i)=>i).filter(i=>!c.cleared.includes(i));
 cells.sort((a,b)=>Number(!columns.has(a%cols))-Number(!columns.has(b%cols))||distance(a)-distance(b)||a-b);
 return cells[0]??null;
}
function roadMask(l,c,index){const turn=c.turns[index],mask=l.road.edges[index];return ((mask<<turn)|(mask>>(4-turn)))&15;}
function roadReach(l,c){
 const r=l.road,connected=[],seen=new Set();
 if(!(roadMask(l,c,r.start)&(1<<r.entry)))return {connected,complete:false};
 const queue=[r.start];seen.add(r.start);
 for(let i=0;i<queue.length;i++){
  const cell=queue[i],mask=roadMask(l,c,cell),x=cell%r.cols,y=Math.floor(cell/r.cols);connected.push(cell);
  for(let d=0;d<4;d++){
   if(!(mask&(1<<d)))continue;const nx=x+[0,1,0,-1][d],ny=y+[-1,0,1,0][d];
   if(nx<0||nx>=r.cols||ny<0||ny>=r.rows)continue;const next=ny*r.cols+nx;
   if(!seen.has(next)&&(roadMask(l,c,next)&(1<<((d+2)%4)))){seen.add(next);queue.push(next);}
  }
 }
 return {connected,complete:seen.has(r.end)&&!!(roadMask(l,c,r.end)&(1<<r.exit))};
}
function initial(l){return l.variant==='road'?{turns:l.road.turns.slice(),solved:false}:{cleared:[],solved:false};}
function update(l,c,a){
 if(l.variant==='road'){
  if(a.type==='rotate'&&Number.isInteger(a.index)&&a.index>=0&&a.index<c.turns.length&&(!l.road.editable||l.road.editable.includes(a.index))){const turns=c.turns.slice();turns[a.index]=(turns[a.index]+1)%4;return {...c,turns};}
  if(a.type==='travel'&&roadReach(l,c).complete)return {...c,solved:true};
 }else{
  if(a.type==='wipe'&&Number.isInteger(a.index)&&a.index>=0&&a.index<l.patches&&!c.cleared.includes(a.index))return {...c,cleared:[...c.cleared,a.index]};
  if(a.type==='answer'&&clueReady(l,c)&&a.value===l.answer)return {...c,solved:true};
 }
 return c;
}
function valid(l,c){
 if(!c||typeof c!=='object'||Array.isArray(c)||typeof c.solved!=='boolean')return false;
 if(l.variant==='road')return Array.isArray(c.turns)&&c.turns.length===l.road.edges.length&&c.turns.every((x,i)=>Number.isInteger(x)&&x>=0&&x<4&&(!l.road.editable||l.road.editable.includes(i)||x===0))&&(!c.solved||roadReach(l,c).complete);
 return Array.isArray(c.cleared)&&new Set(c.cleared).size===c.cleared.length&&c.cleared.every(x=>Number.isInteger(x)&&x>=0&&x<l.patches)&&(!c.solved||clueReady(l,c));
}
function instruction(l,c){
 if(l.variant==='road')return roadReach(l,c).complete?'小路连好啦，点走一走吧！':l.road.editable?'转动金色路块，接通后点走一走。':'点路块转一转，接到小旗后点走一走。';
 return clueReady(l,c)?'猜到了吗？点下面一样的图案吧。':c&&c.cleared.some(i=>l.clueCells.includes(i))?'再擦开亮起来的地方，就可以选啦。':'先擦开亮起来的小窗，找一找线索。';
}
module.exports={handles,need,clueReady,clueHint,roadMask,roadReach,initial,update,valid,instruction};

},
"src/levels.js":function(require,module,exports){
const DAY_THEMES = ["星光森林", "月亮海湾", "云朵星球"];
const STATIONS = [
 ["星光营地","蘑菇溪桥","花谷花园","伙伴小屋"],
 ["贝壳浅滩","热闹码头","月亮灯塔","海湾小屋"],
 ["云朵入口","星球小站","空间营地","晚安星港"],
];
const ORDERS = [
 ["find","bridge","count","maze","puzzle","sort","memory","sequence","spot","order","bridge","count","pattern","find","memory","maze","sort","sequence","order","care"],
 ["puzzle","find","maze","count","spot","sort","memory","bridge","pattern","sequence","order","puzzle","find","sort","bridge","count","memory","sequence","order","care"],
 ["maze","sequence","puzzle","find","pattern","count","memory","sort","spot","bridge","order","find","sequence","memory","count","bridge","sort","maze","order","care"],
];
const TITLES = [
 ["营地亮灯","铺好木桥","给小兔送水果","林间小路","拼出树屋","收拾小营地","谁在树后","萤火虫暗号","花园找不同","给树苗排队","石头过小溪","准备小点心","星星列队","找到小花灯","玩偶好朋友","回家的小径","衣服回小屋","月亮灯密码","摆好小枕头","小兔睡着啦"],
 ["修好小帆船","捡起小贝壳","穿过浅水湾","小鱼来点名","海滩找不同","码头大扫除","海洋好朋友","搭起小栈桥","贝壳花边","灯塔的信号","小船排排队","拼好月亮灯塔","海星捉迷藏","把行李装船","彩色浮桥","分享野餐水果","海风记忆卡","航行指示灯","贝壳从小到大","小熊海边晚安"],
 ["走进云朵城","星球欢迎灯","修好小火箭","收集小星球","宇宙花纹","给飞船补给","太空玩偶配对","整理宇航行李","星空找不同","接通星光桥","火箭发射排队","找回爱心星","空间站密码","云朵记忆盒","点数小卫星","铺好回程桥","太空衣物归位","返回星光卧室","睡前玩偶排队","小恐龙晚安"],
];
const SHAPES=["star","circle","triangle","square","moon","heart"];
const COLORS=["blue","coral","yellow","green"];
const CATEGORY={fruit:["apple","pear","banana"],toy:["ball","block","car"],clothes:["shirt","sock","hat"]};
const SCENE_ICONS=[["flower","apple","tree","rabbit","mushroom","leaf"],["shell","fish","starfish","boat","lighthouse","pear"],["planet","rocket","star","satellite","heart","dino"]];
function shuffled(values,seed){const a=values.slice();let n=seed*7919+17;for(let i=a.length-1;i>0;i--){n=(n*16807)%2147483647;const j=n%(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;}
function route(cols,rows,blocked,start,end){const queue=[[start]],seen=new Set([start]);while(queue.length){const path=queue.shift(),cell=path[path.length-1];if(cell===end)return path;for(const next of [cell-cols,cell+cols,cell-1,cell+1]){if(next<0||next>=cols*rows||blocked.includes(next)||seen.has(next)||Math.abs(next%cols-cell%cols)+Math.abs(Math.floor(next/cols)-Math.floor(cell/cols))!==1)continue;seen.add(next);queue.push([...path,next]);}}throw new Error('路线不可达');}
const MAZES=[{cols:3,rows:3,blocked:[4],start:6,end:2},{cols:4,rows:3,blocked:[1,5],start:8,end:3},{cols:4,rows:3,blocked:[2,6,8],start:0,end:11},{cols:4,rows:3,blocked:[1,5,7],start:0,end:3},{cols:4,rows:3,blocked:[4,6,10],start:8,end:0}];
const BRIEFS={find:"找出和目标一样的所有小伙伴。",bridge:"把桥板放进相同图案的空位。",count:"数一数，选择一样多的圆点。",sort:"看篮子图案，把物品分类送回家。",memory:"翻开卡片，找到两个一样的图案。",sequence:"先看彩灯示范，再照着顺序点。",order:"从最小的开始，一个一个点。",care:"放好枕头、盖被子，再关掉灯。",maze:"点相邻的安全格，走到小旗那里。",puzzle:"对照小图，把拼图片放回原位。",spot:"仔细比较，点右边不同的地方。",pattern:"看前面的规律，补上最后一个。"};
const INTRO_ACTIONS={find:"找出同样的图案吧",bridge:"一起把桥板放好吧",count:"数一数准备了几个吧",sort:"把物品分类放好吧",order:"从最小的开始排队吧",maze:"沿安全的小路前进吧",puzzle:"一起把画面拼完整吧"};
const LEVELS=[];let mazeIndex=0;
for(let day=0;day<3;day++){
 const seen={};
 ORDERS[day].forEach((type,index)=>{
  const occurrence=seen[type]||0;seen[type]=occurrence+1;
  const id=day*20+index+1,stationIndex=Math.floor(index/5),pool=SCENE_ICONS[day];
  const l={id,day,index,type,title:TITLES[day][index],theme:DAY_THEMES[day],stationIndex,station:STATIONS[day][stationIndex],brief:BRIEFS[type],voice:type};
  const shift=day*2+occurrence;
  if(type==='find'){
   l.target=day===0?(occurrence===0?'star':'flower'):pool[occurrence*2];
   const other=pool.filter(x=>x!==l.target);
   l.items=shuffled([...Array(3+day).fill(l.target),...Array.from({length:day+1},(_,i)=>other[(i+shift)%other.length])],id);
  }
  if(type==='bridge'){l.targets=Array.from({length:3+day},(_,i)=>SHAPES[(i+shift)%6]);l.items=shuffled(l.targets,id+4);}
  if(type==='count'){l.count=2+day+occurrence;l.icon=[['apple','banana'],['fish','pear'],['planet','satellite']][day][occurrence];l.choices=shuffled([l.count,...shuffled([1,2,3,4,5,6].filter(n=>n!==l.count),id).slice(0,2)],id+20);}
  if(type==='sort'){l.categories=day===0?(occurrence?['clothes','toy']:['fruit','toy']):day===1?(occurrence?['clothes','toy']:['fruit','toy','clothes']):['fruit','toy','clothes'];l.items=shuffled(Array.from({length:4+day},(_,i)=>{const category=l.categories[i%l.categories.length];return {category,icon:CATEGORY[category][(Math.floor(i/l.categories.length)+occurrence+day)%3]};}),id);}
  if(type==='memory'){const pairs=day===0?2:day===1?3:3+occurrence;const symbols=Array.from({length:pairs},(_,i)=>pool[(i+shift)%pool.length]);l.cards=shuffled([...symbols,...symbols],id);}
  if(type==='sequence'){const sequences=[[[0,1],[2,0]],[[0,3,2],[1,0,3]],[[3,0,1],[0,2,3,1]]];l.colors=COLORS;l.sequence=sequences[day][occurrence].map(i=>COLORS[i]);}
  if(type==='order'){l.icon=[['tree','pillow'],['boat','shell'],['rocket','bear']][day][occurrence];l.sizes=shuffled(day===2?[24,34,44,54]:[28,42,56],id);}
  if(type==='care'){l.animal=['rabbit','bear','dino'][day];l.voice='pillow';}
  if(type==='maze'){Object.assign(l,MAZES[mazeIndex++]);l.solution=route(l.cols,l.rows,l.blocked,l.start,l.end);l.companion=['rabbit','bear','dino'][day];}
  if(type==='puzzle'){l.picture=day===0?'treehouse':day===1?(occurrence?'lighthouse':'boat'):'rocket';l.cols=day===2?3:2;l.rows=2;l.pieces=shuffled(Array.from({length:l.cols*l.rows},(_,i)=>i),id);}
  if(type==='spot'){l.left=pool.slice(0,day===0?4:6);l.right=l.left.slice();l.differences=shuffled(l.left.map((_,i)=>i),id).slice(0,day===0?1:2);l.differences.forEach((i,k)=>{l.right[i]=pool[(i+1+k)%pool.length];if(l.right[i]===l.left[i])l.right[i]='heart';});}
  if(type==='pattern'){l.cycle=[['star','moon'],['shell','shell','fish'],['planet','star','rocket']][day];l.series=Array.from({length:day===0?4:5},(_,i)=>l.cycle[i%l.cycle.length]);l.answer=l.cycle[l.series.length%l.cycle.length];l.choices=shuffled([l.answer,...pool.filter(x=>x!==l.answer).slice(0,2)],id);}
  if(index%5===0){l.voice=`intro-${day+1}-${stationIndex+1}`;l.introText=`来到${l.station}，${INTRO_ACTIONS[type]}！`;}
  LEVELS.push(l);
 });
}
// 将每组重复的一轮替换为不同操作方式，未替换关卡的规则和编号保持稳定。
const VARIETY_TASKS = [
 [2,'trace','连出星星小桥'],[4,'share','小兔的分享点心'],[7,'rotate','扶正树屋路牌'],[10,'hide','谁躲进了花丛'],
 [12,'clean','擦亮点心橱窗'],[14,'mix','调一盏橙色小灯'],[17,'balance','小屋里的天平'],[18,'listen','听听谁在门外'],
 [21,'mix','调出海湾的绿色'],[27,'listen','码头是谁在叫'],[28,'hide','海风藏起了谁'],[30,'share','海边分享小点心'],
 [33,'clean','擦亮灯塔的窗'],[34,'rotate','扶正航海图'],[36,'trace','连出回家的星路'],[39,'balance','小船装货一样重'],
 [42,'rotate','转正太空路标'],[46,'share','分享星球小点心'],[48,'hide','谁躲到云朵后'],[51,'trace','连亮火箭航线'],
 [52,'balance','空间站称一称'],[54,'listen','星空里谁在叫'],[56,'clean','擦亮星港舷窗'],[58,'mix','调出紫色星光'],
];
const VARIETY_BRIEFS={trace:'从亮着的星星开始，按顺序连起来。',clean:'擦一擦白雾，看看窗外藏着什么。',mix:'选两种颜料，调出和目标一样的颜色。',rotate:'点一点图案，把它们转正。',share:'给每位伙伴一份点心，不多也不少。',balance:'添上或取回砝码，让两边一样重。',listen:'点喇叭听一听，找到正在叫的伙伴。',hide:'先记住伙伴，再找出躲起来的那一个。'};
const VARIETY_INTROS={trace:'按顺序连亮星星吧',clean:'擦亮窗户看看风景吧',mix:'一起调出目标颜色吧',share:'给每位伙伴分一份点心吧'};
for(const [id,type,title] of VARIETY_TASKS){
 const old=LEVELS[id-1],day=old.day,pool=SCENE_ICONS[day];
 const l={id,day,index:old.index,type,title,theme:old.theme,stationIndex:old.stationIndex,station:old.station,brief:VARIETY_BRIEFS[type],voice:type};
 if(type==='trace')l.points=[[[.08,.75],[.32,.42],[.60,.55],[.90,.18]],[[.08,.20],[.28,.62],[.50,.25],[.73,.70],[.92,.30]],[[.08,.72],[.27,.35],[.48,.65],[.70,.25],[.92,.50]]][day];
 if(type==='clean'){l.picture=['treehouse','lighthouse','rocket'][day];l.patches=day===2?12:9;}
 if(type==='mix'){l.colors=['red','yellow','blue'];l.recipe=[['red','yellow'],['yellow','blue'],['red','blue']][day];l.targetColor=['orange','green','purple'][day];}
 if(type==='rotate'){l.icons=[['tree','rabbit','car'],['boat','lighthouse','car'],['rocket','satellite','dino']][day];l.rotations=[[1,3,2],[2,1,3],[3,2,1]][day];}
 if(type==='share'){l.recipients=day===0?['rabbit','bear']:day===1?['bear','rabbit','dino']:['dino','bear','rabbit'];l.gifts=Array(l.recipients.length).fill(['apple','pear','banana'][day]);}
 if(type==='balance'){l.target=3+day;l.weights=[1,2];}
 if(type==='listen'){l.answer=['cat','dog','duck'][day];l.choices=shuffled(['cat','dog','duck'],id);l.voice='listen-'+l.answer;}
 if(type==='hide'){l.shown=pool.slice(0,day===0?3:4);l.hiddenIndex=day%l.shown.length;const answer=l.shown[l.hiddenIndex];l.choices=shuffled([answer,...pool.filter(x=>x!==answer).slice(0,2)],id);}
 if(l.index%5===0){l.voice=`intro-${day+1}-${l.stationIndex+1}`;l.introText=`来到${l.station}，${VARIETY_INTROS[type]}！`;}
 LEVELS[id-1]=l;
}
const extra=require('./extra-chapters').extraChapters(shuffled,route);
DAY_THEMES.push(...extra.themes);STATIONS.push(...extra.stations);
for(const level of extra.levels){level.brief=BRIEFS[level.type]||VARIETY_BRIEFS[level.type];LEVELS.push(level);}
const garden=require('./chapter-garden').gardenChapter(shuffled,route);
DAY_THEMES.push(garden.theme);STATIONS.push(garden.stations);
for(const level of garden.levels){level.brief=BRIEFS[level.type]||VARIETY_BRIEFS[level.type];LEVELS.push(level);}
const workshop=require('./chapter-workshop').workshopChapter(shuffled,route);
DAY_THEMES.push(workshop.theme);STATIONS.push(workshop.stations);
for(const level of workshop.levels){level.brief=level.variant==='road'?'转动路块，接通起点到小旗的小路。':level.variant==='clue'?'擦出物件线索，再选出一样的图案。':level.needs?'看看圆点，给每位伙伴分够点心。':BRIEFS[level.type]||VARIETY_BRIEFS[level.type];LEVELS.push(level);}
for(const chapter of require('./chapter-playgrounds').playgroundChapters(shuffled,route)){
 DAY_THEMES.push(chapter.theme);STATIONS.push(chapter.stations);
 for(const level of chapter.levels){level.brief=level.variant==='road'?'转动路块，接通起点到小旗的小路。':level.needs?'看看圆点，给每位伙伴分够点心。':BRIEFS[level.type]||VARIETY_BRIEFS[level.type];LEVELS.push(level);}
}
const previousLevels=LEVELS.slice();
require('./reasoning-levels').upgradeLevels(LEVELS);
// 快照必须在推理玩法升级之后、难度升级之前，且与新版对象隔离。
const difficultyPreviousLevels=JSON.parse(JSON.stringify(LEVELS));
require('./difficulty').upgradeLevels(LEVELS,shuffled,route);
const contentPreviousLevels=JSON.parse(JSON.stringify(LEVELS));
require('./fresh-play').upgradeLevels(LEVELS);
for(let i=0;i<LEVELS.length;i++){
 const l=LEVELS[i];
 if(l.type==='sequence')LEVELS[i]={...l,guidedSequence:l.id===8};
 if([42,62].includes(l.id)){const editable=[1,4];LEVELS[i]={...l,road:{...l.road,editable,turns:l.road.turns.map((t,i)=>editable.includes(i)?t:0)}};}
 if(l.id===28)LEVELS[i]={...l,choices:['fish','lighthouse','shell']};
 if(l.id===48)LEVELS[i]={...l,choices:['planet','moon','star']};
}
const openingPreviousLevels=JSON.parse(JSON.stringify(LEVELS));
require('./opening-levels').upgradeLevels(LEVELS);
const post = require('./chapter-post').postChapter(DAY_THEMES.length, route);
DAY_THEMES.push(post.theme);
STATIONS.push(post.stations);
LEVELS.push(...post.levels);
const spring = require('./chapter-spring').springChapter(DAY_THEMES.length);
DAY_THEMES.push(spring.theme);
STATIONS.push(spring.stations);
LEVELS.push(...spring.levels);
const studio = require('./chapter-studio').studioChapter(DAY_THEMES.length);
DAY_THEMES.push(studio.theme);
STATIONS.push(studio.stations);
LEVELS.push(...studio.levels);
const ice = require('./chapter-ice').iceChapter(DAY_THEMES.length);
DAY_THEMES.push(ice.theme);
STATIONS.push(ice.stations);
LEVELS.push(...ice.levels);
const camera = require('./chapter-camera').cameraChapter(DAY_THEMES.length);
DAY_THEMES.push(camera.theme);
STATIONS.push(camera.stations);
LEVELS.push(...camera.levels);
const domino = require('./chapter-domino').dominoChapter(DAY_THEMES.length);
DAY_THEMES.push(domino.theme);
STATIONS.push(domino.stations);
LEVELS.push(...domino.levels);
const rings = require('./chapter-rings').ringsChapter(DAY_THEMES.length);
DAY_THEMES.push(rings.theme);
STATIONS.push(rings.stations);
LEVELS.push(...rings.levels);
const ribbons = require('./chapter-ribbons').ribbonsChapter(DAY_THEMES.length);
DAY_THEMES.push(ribbons.theme);
STATIONS.push(ribbons.stations);
LEVELS.push(...ribbons.levels);
const shadows = require('./chapter-shadows').shadowsChapter(DAY_THEMES.length);
DAY_THEMES.push(shadows.theme);
STATIONS.push(shadows.stations);
LEVELS.push(...shadows.levels);
const ferries = require('./chapter-ferries').ferriesChapter(DAY_THEMES.length);
DAY_THEMES.push(ferries.theme);
STATIONS.push(ferries.stations);
LEVELS.push(...ferries.levels);
const papers = require('./chapter-papers').papersChapter(DAY_THEMES.length);
DAY_THEMES.push(papers.theme);
STATIONS.push(papers.stations);
LEVELS.push(...papers.levels);
const seeds = require('./chapter-seeds').seedsChapter(DAY_THEMES.length);
DAY_THEMES.push(seeds.theme);
STATIONS.push(seeds.stations);
LEVELS.push(...seeds.levels);
const slides = require('./chapter-slides').slidesChapter(DAY_THEMES.length);
DAY_THEMES.push(slides.theme);
STATIONS.push(slides.stations);
LEVELS.push(...slides.levels);
const magnets = require('./chapter-magnets').magnetsChapter(DAY_THEMES.length);
DAY_THEMES.push(magnets.theme);
STATIONS.push(magnets.stations);
LEVELS.push(...magnets.levels);
const gears = require('./chapter-gears').gearsChapter(DAY_THEMES.length);
DAY_THEMES.push(gears.theme);
STATIONS.push(gears.stations);
LEVELS.push(...gears.levels);
const bubbles = require('./chapter-bubbles').bubblesChapter(DAY_THEMES.length);
DAY_THEMES.push(bubbles.theme);
STATIONS.push(bubbles.stations);
LEVELS.push(...bubbles.levels);
const pond = require('./chapter-pond').pondChapter(DAY_THEMES.length);
DAY_THEMES.push(pond.theme);
STATIONS.push(pond.stations);
LEVELS.push(...pond.levels);
const sieves = require('./chapter-sieves').sievesChapter(DAY_THEMES.length);
DAY_THEMES.push(sieves.theme);
STATIONS.push(sieves.stations);
LEVELS.push(...sieves.levels);
const cakes = require('./chapter-cakes').cakesChapter(DAY_THEMES.length);
DAY_THEMES.push(cakes.theme);
STATIONS.push(cakes.stations);
LEVELS.push(...cakes.levels);
const beds = require('./chapter-beds').bedsChapter(DAY_THEMES.length);
DAY_THEMES.push(beds.theme);
STATIONS.push(beds.stations);
LEVELS.push(...beds.levels);
const bays = require('./chapter-bays').baysChapter(DAY_THEMES.length);
DAY_THEMES.push(bays.theme);
STATIONS.push(bays.stations);
LEVELS.push(...bays.levels);
const routes = require('./chapter-routes').routesChapter(DAY_THEMES.length);
DAY_THEMES.push(routes.theme);
STATIONS.push(routes.stations);
LEVELS.push(...routes.levels);
const lamps = require('./chapter-lamps').lampsChapter(DAY_THEMES.length);
DAY_THEMES.push(lamps.theme);
STATIONS.push(lamps.stations);
LEVELS.push(...lamps.levels);
const beads = require('./chapter-beads').beadsChapter(DAY_THEMES.length);
DAY_THEMES.push(beads.theme);
STATIONS.push(beads.stations);
LEVELS.push(...beads.levels);
const lights = require('./chapter-lights').lightsChapter(DAY_THEMES.length);
DAY_THEMES.push(lights.theme);
STATIONS.push(lights.stations);
LEVELS.push(...lights.levels);
const cups = require('./chapter-cups').cupsChapter(DAY_THEMES.length);
DAY_THEMES.push(cups.theme);
STATIONS.push(cups.stations);
LEVELS.push(...cups.levels);
const kites = require('./chapter-kites').kitesChapter(DAY_THEMES.length);
DAY_THEMES.push(kites.theme);
STATIONS.push(kites.stations);
LEVELS.push(...kites.levels);
const buses = require('./chapter-buses').busesChapter(DAY_THEMES.length);
DAY_THEMES.push(buses.theme);
STATIONS.push(buses.stations);
LEVELS.push(...buses.levels);
const cars = require('./chapter-cars').carsChapter(DAY_THEMES.length);
DAY_THEMES.push(cars.theme);
STATIONS.push(cars.stations);
LEVELS.push(...cars.levels);
const islands = require('./chapter-islands').islandsChapter(DAY_THEMES.length);
DAY_THEMES.push(islands.theme);
STATIONS.push(islands.stations);
LEVELS.push(...islands.levels);
const levers = require('./chapter-levers').leversChapter(DAY_THEMES.length);
DAY_THEMES.push(levers.theme);
STATIONS.push(levers.stations);
LEVELS.push(...levers.levels);
const sweets = require('./chapter-sweets').sweetsChapter(DAY_THEMES.length);
DAY_THEMES.push(sweets.theme);
STATIONS.push(sweets.stations);
LEVELS.push(...sweets.levels);
const cubes = require('./chapter-cubes').cubesChapter(DAY_THEMES.length);
DAY_THEMES.push(cubes.theme);
STATIONS.push(cubes.stations);
LEVELS.push(...cubes.levels);
const skies = require('./chapter-skies').skiesChapter(DAY_THEMES.length);
DAY_THEMES.push(skies.theme);
STATIONS.push(skies.stations);
LEVELS.push(...skies.levels);
const locks = require('./chapter-locks').locksChapter(DAY_THEMES.length);
DAY_THEMES.push(locks.theme);
STATIONS.push(locks.stations);
LEVELS.push(...locks.levels);
const clocks = require('./chapter-clocks').clocksChapter(DAY_THEMES.length);
DAY_THEMES.push(clocks.theme);
STATIONS.push(clocks.stations);
LEVELS.push(...clocks.levels);
const CHAPTER_COUNT = DAY_THEMES.length;
module.exports={LEVELS,previousLevels,difficultyPreviousLevels,contentPreviousLevels,openingPreviousLevels,DAY_THEMES,STATIONS,SHAPES,COLORS,CATEGORY,shuffled,route,CHAPTER_COUNT};

},
"src/extra-chapters.js":function(require,module,exports){
function extraChapters(shuffled,route){
 const themes=['彩虹农场','雪夜小镇'];
 const stations=[['风车入口','果园小径','农场集市','谷仓小屋'],['雪地车站','松林雪道','暖灯广场','雪夜小屋']];
 const orders=[
  ['find','rotate','share','pattern','maze','count','trace','mix','memory','clean','sort','listen','puzzle','balance','spot','sequence','hide','bridge','order','care'],
  ['clean','memory','balance','find','puzzle','rotate','sort','trace','listen','pattern','share','maze','count','hide','mix','order','spot','sequence','bridge','care'],
 ];
 const titles=[
  ['采下红草莓','扶正风车路牌','分享农场小点心','果园里的花纹','穿过萝卜田','装好一篮橙子','连亮风车小路','调出紫色风车','农场伙伴记忆盒','擦亮谷仓窗户','集市物品回家','篱笆后谁在叫','拼出彩虹农场','给粮仓称一称','果园哪里变了','谷仓彩灯暗号','谁藏进稻草堆','铺好彩虹小桥','萝卜从小到大','小乌龟睡着啦'],
  ['擦亮雪地车站','雪镇玩偶配对','给雪橇称行李','找到企鹅朋友','拼出暖灯雪镇','转正雪镇路牌','整理雪地旅行箱','连出松林星路','雪地里谁在叫','围巾上的图案','分享暖暖小点心','走过松林雪道','准备纸杯蛋糕','谁躲进了雪屋','调出松叶的绿色','企鹅排好队','暖灯广场找不同','雪夜灯光信号','搭好回家的小桥','小企鹅晚安'],
 ];
 const pools=[['strawberry','orange','carrot','turtle','kite','train'],['penguin','cupcake','train','sandwich','bear','tree']];
 const intros=[['找出成熟的草莓吧','数清篮子里的橙子吧','把水果和玩具分类放好吧','看清彩灯再照着点吧'],['擦亮窗户看看风景吧','把歪着的图案转正吧','给每位伙伴一份点心吧','让企鹅从小到大排队吧']];
 const levels=[];
 for(let group=0;group<2;group++)orders[group].forEach((type,index)=>{
  const day=group+3,id=day*20+index+1,stationIndex=Math.floor(index/5),pool=pools[group];
  const l={id,day,index,type,title:titles[group][index],theme:themes[group],stationIndex,station:stations[group][stationIndex],brief:'',voice:type};
  if(type==='find'){l.target=group===0?'strawberry':'penguin';l.items=shuffled([...Array(4).fill(l.target),...pool.filter(x=>x!==l.target).slice(0,4)],id);}
  if(type==='bridge'){l.targets=group===0?['heart','star','triangle','moon']:['circle','moon','square','heart'];l.items=shuffled(l.targets,id);}
  if(type==='count'){l.count=group===0?4:5;l.icon=group===0?'orange':'cupcake';l.choices=shuffled(group===0?[2,4,5]:[3,5,6],id);}
  if(type==='sort'){
   l.categories=group===0?['fruit','toy']:['toy','clothes'];
   l.items=shuffled(group===0?[{category:'fruit',icon:'strawberry'},{category:'fruit',icon:'orange'},{category:'fruit',icon:'pear'},{category:'toy',icon:'train'},{category:'toy',icon:'kite'},{category:'toy',icon:'ball'}]:[{category:'toy',icon:'train'},{category:'toy',icon:'car'},{category:'toy',icon:'block'},{category:'clothes',icon:'shirt'},{category:'clothes',icon:'hat'},{category:'clothes',icon:'sock'}],id);
  }
  if(type==='memory'){const symbols=group===0?['strawberry','turtle','kite','train']:['penguin','cupcake','car','tree'];l.cards=shuffled([...symbols,...symbols],id);}
  if(type==='sequence'){l.colors=['blue','coral','yellow','green'];l.sequence=group===0?['yellow','green','coral']:['blue','green','yellow','coral'];}
  if(type==='order'){l.icon=group===0?'carrot':'penguin';l.sizes=shuffled(group===0?[25,35,45,55]:[22,34,46,58],id);}
  if(type==='care'){l.animal=group===0?'turtle':'penguin';l.voice='pillow';}
  if(type==='maze'){Object.assign(l,group===0?{cols:4,rows:3,blocked:[2,5],start:0,end:11,blockIcon:'mushroom'}:{cols:4,rows:3,blocked:[4,6,9],start:0,end:11,blockIcon:'tree'});l.solution=route(l.cols,l.rows,l.blocked,l.start,l.end);l.companion=group===0?'turtle':'penguin';}
  if(type==='puzzle'){l.picture=group===0?'farm':'snow';l.cols=3;l.rows=2;l.pieces=shuffled([0,1,2,3,4,5],id);}
  if(type==='spot'){l.left=pool.slice();l.right=pool.slice();l.differences=group===0?[1,4]:[0,4];l.right[l.differences[0]]=group===0?'apple':'duck';l.right[l.differences[1]]=group===0?'ball':'dino';}
  if(type==='pattern'){l.cycle=group===0?['strawberry','orange','orange']:['penguin','cupcake','train'];l.series=Array.from({length:5},(_,i)=>l.cycle[i%3]);l.answer=l.cycle[2];l.choices=shuffled(group===0?['strawberry','orange','carrot']:['penguin','cupcake','train'],id);}
  if(type==='trace')l.points=group===0?[[.08,.65],[.35,.15],[.62,.65],[.90,.25]]:[[.07,.20],[.25,.65],[.48,.25],[.72,.70],[.93,.30]];
  if(type==='clean'){l.picture=group===0?'farm':'snow';l.patches=group===0?12:9;}
  if(type==='mix'){l.colors=group===0?['yellow','red','blue']:['blue','yellow','red'];l.recipe=group===0?['red','blue']:['yellow','blue'];l.targetColor=group===0?'purple':'green';}
  if(type==='rotate'){l.icons=group===0?['train','carrot','kite']:['penguin','train','lighthouse'];l.rotations=group===0?[2,3,1]:[1,2,3];}
  if(type==='share'){l.recipients=group===0?['rabbit','turtle','bear']:['penguin','bear','rabbit'];l.gifts=Array(3).fill(group===0?'strawberry':'cupcake');}
  if(type==='balance'){l.target=group===0?4:6;l.weights=group===0?[1,3]:[1,2];}
  if(type==='listen'){l.answer=group===0?'duck':'cat';l.choices=group===0?['dog','duck','cat']:['cat','dog','duck'];l.voice='listen-'+l.answer;}
  if(type==='hide'){l.shown=group===0?['strawberry','orange','train','kite']:['penguin','bear','cupcake','car'];l.hiddenIndex=group===0?2:1;l.choices=group===0?['train','ball','tree']:['bear','rabbit','dino'];}
  if(index%5===0){l.voice=`intro-${day+1}-${stationIndex+1}`;l.introText=`来到${l.station}，${intros[group][stationIndex]}！`;}
  levels.push(l);
 });
 return {themes,stations,levels};
}
module.exports={extraChapters};

},
"src/chapter-garden.js":function(require,module,exports){
function gardenChapter(shuffled,route){
 const theme='萤火花园',stations=['花园入口','露珠花径','萤光池畔','花房小屋'];
 const order=['trace','find','share','rotate','count','puzzle','maze','mix','spot','memory','clean','pattern','listen','balance','sort','hide','sequence','bridge','order','care'];
 const titles=['连亮萤火小径','找到发光小花','分享花园点心','扶正花房路牌','数好小草莓','拼出萤火花房','走过露珠小径','调出暖橙灯光','花丛哪里不同','花园玩偶配对','擦亮花房小窗','花叶花纹接龙','花房里谁在叫','花灯两边一样重','收好花园玩具','谁躲进了叶子后','萤火虫亮灯暗号','搭好池边小桥','小树苗排队','小熊花园晚安'];
 const data={
  trace:{points:[[.08,.68],[.27,.22],[.49,.57],[.71,.18],[.92,.66]]},
  find:{target:'flower',items:shuffled(['flower','flower','flower','flower','leaf','mushroom','strawberry'],102)},
  share:{gifts:['pear','pear','pear'],recipients:['duck','rabbit','turtle']},
  rotate:{icons:['flower','mushroom','train'],rotations:[3,1,2]},
  count:{count:3,icon:'strawberry',choices:shuffled([2,3,5],105)},
  puzzle:{picture:'garden',cols:2,rows:2,pieces:shuffled([0,1,2,3],106)},
  maze:{cols:4,rows:4,start:12,end:3,blocked:[1,5,9,10],blockIcon:'mushroom',companion:'rabbit'},
  mix:{colors:['blue','red','yellow'],recipe:['red','yellow'],targetColor:'orange'},
  spot:{left:['flower','leaf','rabbit','mushroom','kite','turtle'],right:['flower','tree','rabbit','mushroom','ball','turtle'],differences:[1,4]},
  memory:{cards:shuffled(['flower','leaf','rabbit','flower','leaf','rabbit'],110)},
  clean:{picture:'garden',patches:9},
  pattern:{cycle:['flower','flower','leaf'],series:['flower','flower','leaf','flower','flower'],answer:'leaf',choices:shuffled(['flower','leaf','star'],112)},
  listen:{answer:'dog',choices:['dog','duck','cat'],voice:'listen-dog'},
  balance:{target:5,weights:[1,3]},
  sort:{categories:['fruit','toy'],items:shuffled([{category:'fruit',icon:'strawberry'},{category:'fruit',icon:'apple'},{category:'fruit',icon:'orange'},{category:'toy',icon:'kite'},{category:'toy',icon:'block'},{category:'toy',icon:'car'}],115)},
  hide:{shown:['rabbit','flower','mushroom'],hiddenIndex:1,choices:['leaf','star','flower']},
  sequence:{colors:['blue','coral','yellow','green'],sequence:['green','coral','yellow']},
  bridge:{targets:['moon','triangle','heart'],items:shuffled(['moon','triangle','heart'],118)},
  order:{icon:'tree',sizes:shuffled([30,44,58],119)},
  care:{animal:'bear',lampColor:'#d9df9d',voice:'pillow'},
 };
 const maze=data.maze;maze.solution=route(maze.cols,maze.rows,maze.blocked,maze.start,maze.end);
 const levels=order.map((type,index)=>({id:101+index,day:5,index,type,title:titles[index],theme,stationIndex:Math.floor(index/5),station:stations[Math.floor(index/5)],voice:type,...data[type]}));
 return {theme,stations,levels};
}
module.exports={gardenChapter};

},
"src/chapter-workshop.js":function(require,module,exports){
const {makeRoad}=require('./reasoning-levels');
function workshopChapter(shuffled,route){
 const theme='积木工坊',stations=['积木广场','拼搭小屋','彩色车站','晚安工坊'];
 const tasks=[
  {type:'find',title:'挑出三角积木',target:'triangle',items:shuffled(['triangle','triangle','triangle','square','circle','heart'],121)},
  {type:'puzzle',title:'拼出积木城堡',picture:'block-castle',cols:2,rows:2,pieces:shuffled([0,1,2,3],122)},
  {type:'count',title:'数好彩色小球',count:3,icon:'ball',choices:shuffled([2,3,5],123)},
  {type:'bridge',title:'拼好工坊小桥',targets:['square','circle','triangle','star'],items:shuffled(['square','circle','triangle','star'],124)},
  {type:'pattern',title:'两两排队的花纹',cycle:['circle','circle','triangle','triangle'],series:['circle','circle','triangle','triangle','circle','circle'],answer:'triangle',choices:shuffled(['circle','triangle','square'],125)},
  {type:'maze',title:'穿过积木小巷',cols:4,rows:3,start:8,end:3,blocked:[0,2,6],blockIcon:'block',companion:'rabbit'},
  {type:'share',title:'按圆点分工坊午点',needs:[3,2,1],recipients:['rabbit','turtle','penguin'],gifts:Array(6).fill('sandwich')},
  {type:'spot',title:'玩具架哪里不同',left:['car','block','train','ball','kite','turtle'],right:['car','block','boat','ball','star','turtle'],differences:[2,4]},
  {type:'memory',title:'工坊玩具找朋友',cards:shuffled(['car','train','block','car','train','block'],129)},
  {type:'rotate',variant:'road',title:'接通城堡回廊',voice:'road',road:makeRoad(3,2,[0,3,4,5,2],[2,1,3,1,2,1])},
  {type:'sort',title:'玩具衣物各回家',categories:['toy','clothes'],items:shuffled([{category:'toy',icon:'block'},{category:'toy',icon:'ball'},{category:'toy',icon:'kite'},{category:'clothes',icon:'sock'},{category:'clothes',icon:'shirt'},{category:'clothes',icon:'hat'}],131)},
  {type:'puzzle',title:'拼好彩色车站',picture:'toy-station',cols:3,rows:2,pieces:shuffled([0,1,2,3,4,5],132)},
  {type:'pattern',title:'三种车票排队',cycle:['star','circle','heart'],series:['star','circle','heart','star','circle'],answer:'heart',choices:shuffled(['circle','star','heart'],133)},
  {type:'count',title:'小汽车来点名',count:5,icon:'car',choices:shuffled([3,5,6],134)},
  {type:'hide',title:'谁躲进玩具箱',shown:['train','block','car','kite'],hiddenIndex:3,choices:['ball','kite','boat']},
  {type:'maze',title:'绕过积木回小屋',cols:4,rows:4,start:12,end:3,blocked:[1,4,8,14],blockIcon:'block',companion:'bear'},
  {type:'clean',variant:'clue',title:'小窗里是什么车',voice:'clue',patches:12,reveal:4,clueCells:[5,6],answer:'train',choices:['car','train','rocket']},
  {type:'sequence',title:'工坊晚安灯光',colors:['blue','coral','yellow','green'],sequence:['coral','green','blue']},
  {type:'order',title:'积木塔排好队',icon:'block',sizes:shuffled([26,40,54],139)},
  {type:'care',title:'小熊工坊晚安',animal:'bear',lampColor:'#ead1ab',voice:'pillow'},
 ];
 for(const l of tasks)if(l.type==='maze')l.solution=route(l.cols,l.rows,l.blocked,l.start,l.end);
 const levels=tasks.map((l,index)=>({id:121+index,day:6,index,theme,stationIndex:Math.floor(index/5),station:stations[Math.floor(index/5)],voice:l.type,...l}));
 return {theme,stations,levels};
}
module.exports={workshopChapter};

},
"src/reasoning-levels.js":function(require,module,exports){
function makeRoad(cols,rows,path,turns){
 const edges=Array.from({length:cols*rows},(_,i)=>i%2?10:3),direction=(a,b)=>b===a-cols?0:b===a+1?1:b===a+cols?2:3;
 path.forEach((cell,i)=>{const from=i===0?3:direction(cell,path[i-1]),to=i===path.length-1?1:direction(cell,path[i+1]);edges[cell]=(1<<from)|(1<<to);});
 return {cols,rows,start:path[0],end:path[path.length-1],entry:3,exit:1,edges,turns};
}
const ROADS=[
 [2,2,[0,1,3],[1,2,3,1]],
 [3,2,[3,0,1,4,5,2],[1,3,2,1,3,2]],
 [3,2,[0,3,4,1,2,5],[1,2,1,3,2,3]],
 [3,2,[3,4,1,2],[2,1,3,1,2,1]],
 [3,2,[0,1,4,5],[1,3,2,2,1,3]],
];
const CLUES=[['shell',['fish','shell','starfish']],['rocket',['rocket','planet','satellite']],['strawberry',['orange','carrot','strawberry']],['penguin',['bear','penguin','rabbit']],['flower',['flower','mushroom','leaf']]];
const NEEDS=[[1,2,1],[2,1,2],[1,3,1],[2,3,1],[2,1,3]];
const TITLES={rotate:['接通码头小路','连通太空走廊','接好风车小径','接通雪镇小路','接好花房小径'],clean:['海湾小窗猜一猜','星港小窗猜一猜','谷仓小窗猜一猜','雪镇小窗猜一猜','花房小窗猜一猜'],share:['按圆点分海边点心','按圆点分星球点心','按圆点分农场点心','按圆点分暖暖点心','按圆点分花园点心']};
function upgradeLevels(levels){
 for(let i=0;i<levels.length;i++){
  const old=levels[i];if(old.day<1||old.day>ROADS.length||!TITLES[old.type])continue;const group=old.day-1,l={...old,title:TITLES[old.type][group]};let action;
  if(l.type==='rotate'){l.variant='road';l.road=makeRoad(...ROADS[group]);l.voice='road';l.brief='转动路块，接通起点到小旗的小路，再点走一走。';action='转动路块，接通小路吧';}
  if(l.type==='clean'){l.variant='clue';[l.answer,l.choices]=CLUES[group];l.choices=l.choices.slice();l.reveal=Math.ceil(l.patches/3);l.clueCells=l.patches===12?[5,6]:[4];l.voice='clue';l.brief='擦开小窗中间的线索，再选出藏起来的图案。';action='擦开线索，猜猜藏着什么';}
  if(l.type==='share'){l.needs=NEEDS[group].slice();l.gifts=Array(l.needs.reduce((a,b)=>a+b,0)).fill(old.gifts[0]);l.brief='看伙伴需要的圆点数量，给每位伙伴分够点心。';action='看看圆点，给伙伴分够点心吧';}
  if(old.introText){l.voice=old.voice;l.introText=`来到${l.station}，${action}！`;}
  levels[i]=l;
 }
 return levels;
}
module.exports={upgradeLevels,makeRoad};

},
"src/chapter-playgrounds.js":function(require,module,exports){
const {makeRoad}=require('./reasoning-levels');
function playgroundChapters(shuffled,route){
 const groups=[
  {theme:'风筝山坡',stations:['风筝入口','彩绳草坪','野餐山坡','晚风小屋'],tasks:[
   {type:'find',title:'找齐心形风筝贴',target:'heart',items:['heart','star','heart','triangle','heart','circle']},
   {type:'puzzle',title:'拼出风筝山坡',picture:'kite-hill',cols:2,rows:2},
   {type:'count',title:'草坪上的风筝',count:4,icon:'kite',choices:[3,4,6]},
   {type:'pattern',title:'彩绳一双一单',cycle:['star','star','heart'],series:['star','star','heart','star','star'],answer:'heart',choices:['moon','heart','star']},
   {type:'maze',title:'绕开石块送风筝',cols:4,rows:3,start:0,end:11,blocked:[1,5,7],blockIcon:'block',companion:'rabbit'},
   {type:'share',title:'给野餐伙伴分水果',needs:[2,2,1],recipients:['duck','turtle','rabbit'],gifts:Array(5).fill('orange')},
   {type:'spot',title:'两张风筝照片',left:['kite','flower','ball','tree','heart','rabbit'],right:['kite','leaf','ball','tree','moon','rabbit'],differences:[1,4]},
   {type:'rotate',variant:'road',voice:'road',title:'接通山坡小径',road:makeRoad(3,2,[0,1,4,3],[3,2,1,2,1,3])},
   {type:'memory',title:'找回成对的贴纸',cards:['kite','heart','flower','kite','heart','flower']},
   {type:'bridge',title:'给彩桥补图案',targets:['heart','square','moon','circle'],items:['moon','heart','circle','square']},
   {type:'puzzle',title:'拼好野餐小桌',picture:'picnic',cols:3,rows:2},
   {type:'count',title:'野餐点心有几份',count:5,icon:'sandwich',choices:[4,5,3]},
   {type:'sort',title:'收好帽子与玩具',categories:['clothes','toy'],items:[{category:'clothes',icon:'hat'},{category:'toy',icon:'kite'},{category:'clothes',icon:'shirt'},{category:'toy',icon:'ball'},{category:'clothes',icon:'sock'},{category:'toy',icon:'car'}]},
   {type:'hide',title:'篮子里少了谁',shown:['orange','sandwich','kite','hat'],hiddenIndex:1,choices:['sandwich','apple','ball']},
   {type:'pattern',title:'花朵与树叶成双',cycle:['flower','flower','leaf','leaf'],series:['flower','flower','leaf','leaf','flower'],answer:'flower',choices:['leaf','flower','tree']},
   {type:'maze',title:'沿山坡回小屋',cols:4,rows:4,start:15,end:0,blocked:[2,5,10,12],blockIcon:'tree',companion:'turtle'},
   {type:'trace',title:'连出风筝的尾巴',points:[[.10,.20],[.30,.60],[.48,.24],[.68,.66],[.90,.34]]},
   {type:'sequence',title:'晚风小屋的灯',colors:['blue','coral','yellow','green'],sequence:['yellow','blue','yellow']},
   {type:'order',title:'风筝从小到大',icon:'kite',sizes:[52,28,40]},
   {type:'care',title:'小兔山坡晚安',animal:'rabbit',lampColor:'#e1d1b4',voice:'pillow'},
  ]},
  {theme:'月光乐园',stations:['月亮门口','旋转广场','灯桥池畔','月光小屋'],tasks:[
   {type:'pattern',title:'月亮门票排排队',cycle:['moon','star','star'],series:['moon','star','star','moon','star'],answer:'star',choices:['star','moon','heart']},
   {type:'maze',title:'走到月亮转轮',cols:3,rows:4,start:9,end:2,blocked:[1,4,7],blockIcon:'block',companion:'bear'},
   {type:'puzzle',title:'拼出月亮转轮',picture:'moon-wheel',cols:2,rows:2},
   {type:'count',title:'气球小球来点名',count:6,icon:'ball',choices:[4,6,5]},
   {type:'sort',title:'水果和玩具分开',categories:['fruit','toy'],items:[{category:'fruit',icon:'pear'},{category:'toy',icon:'train'},{category:'fruit',icon:'orange'},{category:'toy',icon:'block'},{category:'fruit',icon:'banana'},{category:'toy',icon:'kite'}]},
   {type:'rotate',variant:'road',voice:'road',title:'连起广场环形路',road:makeRoad(3,2,[3,0,1,2,5,4],[2,3,1,1,2,3])},
   {type:'find',title:'给月亮灯找伙伴',target:'moon',items:['moon','heart','moon','star','circle','moon','moon']},
   {type:'share',title:'按圆点分小蛋糕',needs:[1,2,3],recipients:['bear','penguin','rabbit'],gifts:Array(6).fill('cupcake')},
   {type:'spot',title:'乐园照片哪里不同',left:['moon','train','ball','flower','boat','bear'],right:['star','train','ball','flower','rocket','bear'],differences:[0,4]},
   {type:'hide',title:'月光玩具藏起来',shown:['train','ball','boat'],hiddenIndex:0,choices:['train','car','rocket']},
   {type:'puzzle',title:'拼好月光灯桥',picture:'lamp-bridge',cols:3,rows:2},
   {type:'pattern',title:'桥灯换着排',cycle:['heart','circle','moon'],series:['heart','circle','moon','heart'],answer:'circle',choices:['heart','moon','circle']},
   {type:'maze',title:'绕池塘回家',cols:4,rows:4,start:3,end:12,blocked:[5,6,9,10],blockIcon:'leaf',companion:'penguin'},
   {type:'balance',title:'两边灯球一样重',target:6,weights:[1,3]},
   {type:'memory',title:'月光伙伴找同伴',cards:['moon','bear','boat','moon','bear','boat']},
   {type:'trace',title:'连亮回家小星路',points:[[.08,.55],[.29,.18],[.50,.58],[.70,.23],[.91,.75]]},
   {type:'count',title:'回家带几只小船',count:3,icon:'boat',choices:[2,4,3]},
   {type:'sequence',title:'月光小屋亮灯',colors:['blue','coral','yellow','green'],sequence:['blue','green','coral']},
   {type:'order',title:'小熊从小到大',icon:'bear',sizes:[42,56,28]},
   {type:'care',title:'小熊乐园晚安',animal:'bear',lampColor:'#d8d5b9',voice:'pillow'},
  ]},
 ];
 return groups.map((group,j)=>({...group,levels:group.tasks.map((task,index)=>{
  const day=7+j,id=day*20+index+1,l={id,day,index,theme:group.theme,stationIndex:Math.floor(index/5),station:group.stations[Math.floor(index/5)],voice:task.type,...task};
  if(l.type==='puzzle')l.pieces=shuffled(Array.from({length:l.cols*l.rows},(_,i)=>i),id);
  if(l.type==='maze')l.solution=route(l.cols,l.rows,l.blocked,l.start,l.end);
  if(l.type==='find'||l.type==='sort')l.items=shuffled(l.items,id);
  if(l.type==='memory')l.cards=shuffled(l.cards,id);
  if(l.type==='count'||l.type==='pattern')l.choices=shuffled(l.choices,id);
  return l;
 })}));
}
module.exports={playgroundChapters};

},
"src/difficulty.js":function(require,module,exports){
// 各组重复同一条组内曲线；主题只换内容，不负责加难。
const REVISION = 1;
const PATTERN_TITLES={125:'工坊图案接龙',133:'小车票找规律',144:'彩绳花纹接龙',155:'花叶图案接龙'};
const MAZE_BLOCKS = {
  16:[1,6],23:[1,5,7],41:[5,10,11],65:[1,6],92:[1,3,9],107:[0,1,6,9],
  126:[0,2,10],136:[0,5,6,14],145:[1,5,7],156:[2,5,6,13],162:[0,3,7],173:[0,1,6,9],
};
function stageFor(l) {
  return {
    group:l.day+1,
    rank:Math.min(19,l.index+1),
    stage:l.type==='care'?'晚安收尾':`挑战 ${l.index+1}/19`,
  };
}
function spreadCards(l,shuffled) {
  const cols=l.cards.length===4?2:4;
  for(let seed=1;seed<=512;seed++) {
    const cards=shuffled(l.cards,l.id*100+seed);
    if(cards.every((value,i)=>value===l.cards[i]))continue;
    const separated=cards.every((value,i)=>{
      const other=cards.indexOf(value,i+1);
      return other<0||Math.abs(i%cols-other%cols)+Math.abs(Math.floor(i/cols)-Math.floor(other/cols))>1;
    });
    if(separated)return cards;
  }
  return l.cards.slice();
}
function upgradeLevels(levels,shuffled,route) {
  for(let i=0;i<levels.length;i++) {
    const old=levels[i];
    if(!['maze','pattern','memory','order','puzzle','count'].includes(old.type))continue;
    const l={...old},progress=Math.max(0,Math.min(18,l.index))/18;
    if(l.type==='maze') {
      l.blocked=MAZE_BLOCKS[l.id].slice();
      l.solution=route(l.cols,l.rows,l.blocked,l.start,l.end);
    }
    if(l.type==='pattern') {
      if(PATTERN_TITLES[l.id])l.title=PATTERN_TITLES[l.id];
      const symbols=[...new Set([l.answer,...l.cycle,...l.choices,'star','moon','heart'])];
      l.cycle=l.index<6?[symbols[0],symbols[1]]:l.index<13?[symbols[0],symbols[0],symbols[1]]:[symbols[0],symbols[1],symbols[1],symbols[2]];
      l.series=Array.from({length:l.cycle.length*2},(_,i)=>l.cycle[i%l.cycle.length]);
      // 第二轮留空；旋转周期只改变展示起点，旧存档和故事的答案图案保持不变。
      if(l.index>=7) {
        l.gapIndex=Math.min(l.cycle.length*2-2,l.cycle.length+Math.floor(l.cycle.length/2));
        const shift=l.cycle.findIndex((_,offset)=>l.cycle[(l.gapIndex+offset)%l.cycle.length]===l.answer);
        l.cycle=l.cycle.map((_,index)=>l.cycle[(index+shift)%l.cycle.length]);
        l.series=Array.from({length:l.cycle.length*2},(_,index)=>l.cycle[index%l.cycle.length]).filter((_,index)=>index!==l.gapIndex);
        l.brief='看图案怎样重复，补上中间空着的图案。';
        if(!l.introText)l.voice='pattern-gap';
      }
      const choices=[...new Set([l.answer,...l.cycle,...l.choices])].slice(0,3);
      l.choices=shuffled(choices,l.id+401);
    }
    if(l.type==='memory'){
      const pairs=l.index<9?2:3;
      const symbols=[...new Set([...l.cards,'flower','star','moon','heart'])].slice(0,pairs);
      l.cards=spreadCards({...l,cards:symbols.concat(symbols)},shuffled);
    }
    if(l.type==='count'){
      // 旧故事引用的数量保持含义，其余按组内位置校准；不再出现前6后3。
      l.count=[66,134].includes(l.id)?old.count:Math.min(6,3+Math.floor(l.index/6));
      l.choices=shuffled([l.count-1,l.count,l.count+1],l.id+501);
    }
    if(l.type==='order') {
      const sorted=[...l.sizes].sort((a,b)=>a-b),step=10-5*progress;
      l.sizes=l.sizes.map(size=>34+sorted.indexOf(size)*step);
    }
    if(l.type==='puzzle') {
      l.referenceMode=l.index>=9?'on-demand':'always';
      // 同一序号用相同辅助；早段6块拼图稍多留底图以抵消基础数量差异。
      l.guideOpacity=.12*(1-progress)+(l.pieces.length>4&&l.index<6?.025:0);
      if(l.referenceMode==='on-demand') {
        l.brief='看拼图片上的线索来拼图，想看一眼就点「看完整图」。';
        if(!l.introText)l.voice='puzzle-challenge';
      }
    }
    levels[i]=l;
  }
  return levels;
}
module.exports={REVISION,stageFor,upgradeLevels};

},
"src/opening-levels.js":function(require,module,exports){
const VOICES={
 'opening-torch':'手指在暗处移动，照亮藏起来的星星。',
 'opening-paint':'选两种颜料，调出绿色，给花朵穿新衣。',
};
function identity(l){const n={};for(const key of ['id','day','index','theme','stationIndex','station'])n[key]=l[key];return n;}
function upgradeLevels(levels){
 const a=levels[0];levels[0]={...a,title:'手电找星星',opening:'torch',voice:'opening-torch',brief:VOICES['opening-torch']};delete levels[0].introText;
 levels[1]={...identity(levels[1]),type:'mix',title:'花朵调色师',opening:'paint',colors:['red','yellow','blue'],recipe:['yellow','blue'],targetColor:'green',voice:'opening-paint',brief:VOICES['opening-paint']};
 levels[2]={...identity(levels[2]),type:'balance',title:'点心天平',opening:'scale',weights:[1,2],target:3,voice:'balance',brief:'添上或取回砝码，让两边一样重。'};
 levels[3]={...identity(levels[3]),type:'commands',title:'小车听指令',opening:'route',cols:2,rows:2,start:2,end:1,blocked:[],maxCommands:2,initialCommands:[],voice:'fresh-commands',brief:'先排两步方向，再让小车走到星星。'};
 levels[4]={...levels[4],title:'树屋拼装师',opening:'treehouse'};
 return levels;
}
function torchLayout(){
 return {board:{x:420,y:210,w:770,h:370},items:[[485,280],[980,255],[750,440],[1080,460]].map(([x,y],index)=>({x:x-43,y:y-43,w:86,h:86,index})),targets:[],help:null};
}
function torchActions(l,c,m,from,to){
 if(l.opening!=='torch'||!from||!to)return [];
 const dx=to.x-from.x,dy=to.y-from.y,n=dx*dx+dy*dy;
 return m.items.filter(r=>l.items[r.index]===l.target&&!c.found.includes(r.index)).filter(r=>{
  const x=r.x+r.w/2,y=r.y+r.h/2,t=n?Math.max(0,Math.min(1,((x-from.x)*dx+(y-from.y)*dy)/n)):0;
  return Math.hypot(x-from.x-dx*t,y-from.y-dy*t)<=84;
 }).map(r=>({type:'pick',index:r.index}));
}
module.exports={VOICES,upgradeLevels,torchLayout,torchActions};

},
"src/chapter-post.js":function(require,module,exports){
const { makeRoad } = require('./reasoning-levels');

function postChapter(day, route) {
  const theme = '月夜邮局';
  const stations = ['月台收信处', '月牙贴票台', '小镇投递街', '灯下回信屋'];
  const rounds = [
    {
      type: 'mailrail', title: '第一封月亮信', voice: 'post-rail',
      stops: ['star', 'moon'], letters: ['moon'],
      brief: '看信封的图案，拨好岔道，让信车开到同样图案的小屋。',
    },
    {
      type: 'trace', title: '画出信封折线',
      points: [[0.08, 0.25], [0.5, 0.80], [0.92, 0.25]],
      brief: '沿三颗星画出信封盖上的折线。',
    },
    {
      type: 'sort', title: '包裹进货篮',
      categories: ['toy', 'clothes'],
      items: [{category:'clothes',icon:'hat'}, {category:'toy',icon:'train'},
        {category:'toy',icon:'kite'}, {category:'clothes',icon:'sock'}],
      brief: '把要寄走的衣物和玩具分别装进货篮。',
    },
    {
      type: 'listen', title: '谁在柜台取信', voice: 'listen-dog',
      choices: ['duck','cat','dog'], answer: 'dog',
      brief: '听听谁来取信，点点发出声音的小动物。',
    },
    {
      type: 'puzzle', title: '拼起邮局明信片', picture: 'postcard',
      cols: 2, rows: 2, pieces: [1,3,0,2], referenceMode: 'always',
      guideOpacity: 0.12 * (1 - 4/18),
      brief: '看完整的小图，把邮局明信片拼起来。',
    },
    {
      type: 'mix', title: '调出紫色印泥',
      colors: ['yellow','red','blue'], recipe: ['red','blue'], targetColor: 'purple',
      brief: '选两种颜色，把印泥调成紫色。',
    },
    {
      type: 'mirror', title: '对折星星邮票', voice: 'fresh-mirror',
      cols: 3, rows: 2, sourceCells: [2,3],
      brief: '看中线左边的邮票，在镜子里补出两颗星星。',
    },
    {
      type: 'order', title: '邮筒从小到大',
      icon: 'postbox', sizes: [34 + 2*(10-5*7/18), 34, 34 + (10-5*7/18)],
      brief: '从最小的邮筒开始，依次点到最大的。',
    },
    {
      type: 'share', title: '邮差的茶歇盘',
      recipients: ['rabbit','penguin','bear'], needs: [1,2,1], gifts: Array(4).fill('cupcake'),
      brief: '看看盘上的圆点，给三位邮差分够小蛋糕。',
    },
    {
      type: 'mailrail', title: '换轨跑两趟', voice: 'post-rail',
      stops: ['heart','moon','star'], letters: ['star','moon'],
      brief: '看清两封信的标记，每一趟都为信车选好岔道。',
    },
    {
      type: 'rotate', variant: 'road', title: '铺通快递巷', voice: 'road',
      road: {...makeRoad(3,2,[3,4,1,2],[0,3,2,0,1,0]), editable: [1,2,4]},
      brief: '转动金色路块，把邮路接通，再点走一走。',
    },
    {
      type: 'clean', variant: 'clue', title: '擦出邮车的车窗', voice: 'clue',
      patches: 9, reveal: 3, clueCells: [4], choices: ['car','train','boat'], answer: 'train',
      brief: '擦开亮起的小窗，看线索认出运信的车。',
    },
    {
      type: 'commands', title: '邮车穿过树篱', voice: 'fresh-commands',
      cols: 3, rows: 2, start: 5, end: 0, blocked: [1], maxCommands: 3, initialCommands: [],
      brief: '先排好三步方向，再让小车出发。',
    },
    {
      type: 'hide', title: '收件合影少了谁',
      shown: ['bear','duck','rabbit','penguin'], hiddenIndex: 1, choices: ['penguin','cat','duck'],
      brief: '记住收信的伙伴，准备好了再看看谁藏起来了。',
    },
    {
      type: 'balance', title: '包裹称重台',
      target: 5, weights: [2,1],
      brief: '把砝码加到另一边，直到秤杆摆平。',
    },
    {
      type: 'memory', title: '配齐纪念邮票',
      cards: ['heart','postbox','moon','postbox','moon','heart'],
      brief: '记住翻过的图案，把三对纪念邮票找齐。',
    },
    {
      type: 'pattern', title: '续上邮票齿纹', voice: 'pattern-gap',
      cycle: ['moon','heart','heart','star'], series: ['moon','heart','heart','star','moon','heart','star'],
      gapIndex: 5, answer: 'heart', choices: ['star','heart','moon'],
      brief: '看一看重复的花纹，补上中间空着的邮票。',
    },
    {
      type: 'maze', title: '绕过路桩送回信',
      cols: 4, rows: 4, start: 12, end: 3, blocked: [1,5,6,10], blockIcon: 'block',
      brief: '绕过路桩，沿着相邻的安全格走到小旗。',
    },
    {
      type: 'mailrail', title: '晚班邮车逐站投递', voice: 'post-rail',
      stops: ['moon','heart','star'], letters: ['heart','moon','star','heart'],
      brief: '一封一封核对图案，拨动岔道，把最后一批信送到家。',
    },
    {
      type: 'care', title: '邮差小熊熄灯啦', voice: 'pillow',
      animal: 'bear', lampColor: '#e8d2a5',
      brief: '放好枕头，盖上被子，让忙完的小熊安心睡觉。',
    },
  ];

  const levels = rounds.map((round, index) => {
    const stationIndex = Math.floor(index / 5);
    const level = {
      id: day * 20 + index + 1, day, index, theme, stationIndex, station: stations[stationIndex],
      voice: round.type, ...round,
    };
    if (level.type === 'maze') level.solution = route(level.cols, level.rows, level.blocked, level.start, level.end);
    return level;
  });
  return { theme, stations, levels };
}

module.exports = { postChapter };

},
"src/chapter-spring.js":function(require,module,exports){
function springChapter(day) {
  const theme = '月牙泉水坊';
  const stations = ['泉眼边', '荷叶池', '木轮水坊', '晚风石桥'];
  const rounds = [
    {
      type: 'pour', title: '第一杯泉水', voice: 'spring-pour',
      capacities: [3, 2], startWater: [3, 0], goalWater: [1, 2],
      brief: '点盛水的杯子，再点空杯，让水面碰到标线。',
    },
    {
      type: 'find', title: '收集晨露', target: 'springdrop',
      items: ['springdrop', 'leaf', 'shell', 'springdrop', 'leaf', 'springdrop'],
      brief: '找到晶亮的水滴。',
    },
    {
      type: 'bridge', title: '补上泉眼石桥',
      targets: ['circle', 'square', 'triangle'], items: ['triangle', 'circle', 'square'],
      brief: '把石板放进形状一样的缺口。',
    },
    {
      type: 'spot', title: '水边两张合影',
      left: ['fish', 'duck', 'springdrop', 'leaf'], right: ['fish', 'duck', 'shell', 'leaf'], differences: [2],
      brief: '仔细比一比两张合影，找出改变的物件。',
    },
    {
      type: 'gates', title: '开闸浇小花', voice: 'fresh-gates',
      startGates: [false, false], switches: [[0, 1], [1]],
      brief: '试试两个开关，打开两道闸门，再放水。',
    },
    {
      type: 'count', title: '鸭宝宝点名',
      icon: 'duck', count: 3, choices: [4, 3, 2],
      brief: '给鸭宝宝点个名，选出一样多的圆点。',
    },
    {
      type: 'layers', title: '荷叶后的小鱼', voice: 'fresh-layers',
      elements: ['springdrop', 'fish', 'leaf'], targetOrder: [0, 1, 2],
      brief: '看小图，找出前后顺序，把池边的小画叠起来。',
    },
    {
      type: 'clean', title: '擦开水雾看小船',
      picture: 'boat', patches: 9,
      brief: '沿着窗面擦一擦，把藏在雾里的画找出来。',
    },
    {
      type: 'memory', title: '水滴和贝壳结伴',
      cards: ['springdrop', 'shell', 'shell', 'springdrop'],
      brief: '记住翻过的图案，给水滴和贝壳分别找同伴。',
    },
    {
      type: 'pour', title: '借小杯留一格', voice: 'spring-pour',
      capacities: [4, 3, 2], startWater: [4, 0, 0], goalWater: [1, 1, 2],
      brief: '三只杯子轮流接水，把每杯水面分到标线。',
    },
    {
      type: 'puzzle', title: '拼出木轮水坊', voice: 'puzzle-challenge',
      picture: 'spring-wheel', cols: 3, rows: 2, pieces: [4, 2, 5, 1, 3, 0],
      guideOpacity: 0.12 * (1 - 10 / 18), referenceMode: 'on-demand',
      brief: '把水轮、屋顶和溪水的图块接起来。想看样子，就点完整图。',
    },
    {
      type: 'pattern', title: '水珠串缺哪颗', voice: 'pattern-gap',
      cycle: ['leaf', 'leaf', 'springdrop'], series: ['leaf', 'leaf', 'springdrop', 'leaf', 'springdrop'],
      gapIndex: 4, answer: 'leaf', choices: ['springdrop', 'shell', 'leaf'],
      brief: '看珠串怎样重复，把中间缺的图案补上。',
    },
    {
      type: 'hide', title: '谁离开了溪边',
      shown: ['rabbit', 'turtle', 'duck', 'dino'], hiddenIndex: 1, choices: ['bear', 'duck', 'turtle'],
      brief: '看清溪边的伙伴，准备好再藏，记住悄悄离开的是谁。',
    },
    {
      type: 'trace', title: '描一片弯弯荷叶',
      points: [[0.11, 0.66], [0.23, 0.26], [0.55, 0.14], [0.84, 0.35], [0.66, 0.67], [0.39, 0.77]],
      brief: '沿星星连起来，描出荷叶的弧线。',
    },
    {
      type: 'rotate', title: '扶正溪边路牌',
      icons: ['lighthouse', 'duck', 'boat'], rotations: [2, 1, 3],
      brief: '照着小图转一转，把每块路牌扶正。',
    },
    {
      type: 'balance', title: '泉边鹅卵石秤',
      target: 5, weights: [2, 3],
      brief: '添上或取回砝码，把天平两端配到一样重。',
    },
    {
      type: 'order', title: '小小水滴排队',
      icon: 'springdrop', sizes: [34 + 2 * (10 - 5 * 16 / 18), 34, 34 + (10 - 5 * 16 / 18)],
      brief: '从最小的水滴开始，依次找到更大的。',
    },
    {
      type: 'sequence', title: '晚泉灯光暗号', guidedSequence: false,
      colors: ['blue', 'green', 'yellow', 'coral'], sequence: ['green', 'blue', 'green'],
      brief: '先看灯光示范，再点出刚才的顺序。',
    },
    {
      type: 'pour', title: '小杯只留一格', voice: 'spring-pour',
      capacities: [5, 3, 2], startWater: [5, 0, 0], goalWater: [4, 0, 1],
      brief: '借中杯和小杯来回倒，让三只杯子的水位都碰到标线。',
    },
    {
      type: 'care', title: '溪边小恐龙晚安', animal: 'dino', lampColor: '#d4dcc2', voice: 'pillow',
      brief: '放好枕头，盖好小被子，轻轻关灯。',
    },
  ];
  const levels = rounds.map((task, index) => {
    const stationIndex = Math.floor(index / 5);
    return {
      id: day * 20 + index + 1, day, index, theme, stationIndex,
      station: stations[stationIndex], voice: task.type, ...task,
    };
  });
  return { theme, stations, levels };
}

module.exports = { springChapter };

},
"src/chapter-studio.js":function(require,module,exports){
function studioChapter(day) {
  const theme = '印章画室';
  const stations = ['花纹桌', '小小画廊', '蓝布工坊', '星灯窗边'];
  const rounds = [
    {
      type:'printmask', title:'两枚小花印', voice:'studio-print', cols:2, rows:2,
      plates:[[0],[1,2],[3]], targetCells:[0,3],
      brief:'看小样，挑两枚小印章，一起印出花纹。',
    },
    {
      type:'trace', title:'描出画框的屋顶',
      points:[[.09,.72],[.32,.47],[.5,.25],[.72,.47],[.91,.72]],
      brief:'沿星星描出画框上尖尖的屋顶。',
    },
    {
      type:'find', title:'给画框贴叶子', target:'leaf',
      items:['leaf','shell','leaf','flower','heart','leaf'],
      brief:'看好样子，把画框上相同的叶子找齐。',
    },
    {
      type:'order', title:'星星印从小到大', icon:'star',
      sizes:[34+2*(10-5*3/18),34,34+(10-5*3/18)],
      brief:'比较三个星星印的大小，从小到大点出来。',
    },
    {
      type:'puzzle', title:'拼出月亮转轮画', picture:'moon-wheel',
      cols:2, rows:2, pieces:[2,0,3,1], referenceMode:'always',
      guideOpacity:.12*(1-4/18), brief:'把四块图案拼回去，看看月亮转轮长什么样。',
    },
    {
      type:'rotate', title:'扶正水彩小画',
      icons:['car','fish','penguin'], rotations:[2,3,2],
      brief:'点小画转方向，让它和上面的样子相同。',
    },
    {
      type:'memory', title:'找出成对的叶片印',
      cards:['leaf','heart','heart','leaf'],
      brief:'记住叶印和爱心的位置，找齐两对。',
    },
    {
      type:'layers', title:'花朵前后的伙伴', voice:'fresh-layers',
      elements:['bear','flower','rabbit'], targetOrder:[2,0,1],
      brief:'看左边的画，先放最后面的图案，排出遮挡顺序。',
    },
    {
      type:'sort', title:'打包画室小礼物', categories:['fruit','toy'],
      items:[{icon:'kite',category:'toy'},{icon:'orange',category:'fruit'},
             {icon:'pear',category:'fruit'},{icon:'block',category:'toy'},
             {icon:'train',category:'toy'}],
      brief:'把水果和玩具放进相应的篮子。',
    },
    {
      type:'printmask', title:'重叠的小印花', voice:'studio-print', cols:3, rows:2,
      plates:[[0,3],[1,4,5],[2,5],[0,1,4]], targetCells:[0,1,4,5],
      brief:'两枚印章可以盖在同一格，试着印出小样里的弯纹。',
    },
    {
      type:'spot', title:'两页画册', left:['leaf','rabbit','fish','flower','moon','hat'],
      right:['heart','rabbit','fish','leaf','moon','hat'], differences:[0,3],
      brief:'仔细比一比两幅画，找到变了的图案。',
    },
    {
      type:'pattern', title:'绸带中间的印记', voice:'pattern-gap',
      cycle:['circle','square','square'], series:['circle','square','square','circle','square'],
      gapIndex:4, answer:'square', choices:['heart','square','circle'],
      brief:'看看绸带上重复的花纹，补齐中间空出的图案。',
    },
    {
      type:'bridge', title:'给图案桥嵌石', targets:['triangle','moon','heart','circle'],
      items:['moon','circle','triangle','heart'], brief:'把每块桥石放到相同图形的缺口。',
    },
    {
      type:'commands', title:'运画小车绕树走', voice:'fresh-commands',
      cols:3, rows:2, start:0, end:5, blocked:[4], maxCommands:3, initialCommands:[],
      brief:'先排方向，小车要绕过树把画送到星星旁边。',
    },
    {
      type:'mirror', title:'给星灯描倒影', voice:'fresh-mirror',
      cols:3, rows:2, sourceCells:[0,1,5], brief:'照着镜线左边，在右边补齐三颗星星。',
    },
    {
      type:'hide', title:'窗台上少了什么', shown:['flower','leaf','moon','star'],
      hiddenIndex:2, choices:['heart','moon','square'],
      brief:'看清窗台上的图案，等准备好了再让它们藏起来。',
    },
    {
      type:'balance', title:'两种砝码称画框',
      target:7, weights:[2,3], brief:'用两点和三点砝码试一试，让装好画框的秤盘平衡。',
    },
    {
      type:'sequence', title:'记住画室灯号', guidedSequence:false,
      colors:['coral','green','blue','yellow'], sequence:['coral','yellow','blue','yellow'],
      brief:'看看灯光怎么亮，轮到你时照着点。',
    },
    {
      type:'printmask', title:'给小窗印一朵花', voice:'studio-print', cols:3, rows:3,
      plates:[[0,1,3],[1,4],[3,4],[7,8],[4,5,7]], targetCells:[1,3,4,5,7],
      brief:'看看哪些印章叠起来能印出整朵花，边上的空格要留白。',
    },
    {
      type:'care', title:'抱着画册的小兔晚安', animal:'rabbit', lampColor:'#edc9aa', voice:'pillow',
      brief:'帮小兔铺好枕头，盖上被子，关灯说晚安。',
    },
  ];
  const levels = rounds.map((round,index) => {
    const stationIndex = Math.floor(index/5);
    return {id:day*20+index+1,day,index,theme,stationIndex,station:stations[stationIndex],voice:round.type,...round};
  });
  return {theme,stations,levels};
}

module.exports = {studioChapter};

},
"src/chapter-ice.js":function(require,module,exports){
function iceChapter(day) {
  const theme='冰晶湖';
  const stations=['月牙冰岸','芦苇浅滩','蓝冰小岛','暖灯木屋'];
  const rounds=[
    {
      type:'glide', title:'小企鹅试滑', voice:'ice-glide',
      cols:3,rows:2,start:3,end:5,rocks:[0],
      brief:'看冰面上的星星，选一个方向，让小企鹅滑到星星上。'
    },
    {
      type:'find',title:'岸边的暖手帽',target:'hat',items:['hat','shell','hat','sock','hat'],
      brief:'在湖岸的行李里，把同样的帽子找齐。'
    },
    {
      type:'order',title:'小企鹅量身高',icon:'penguin',
      sizes:[34+(10-5*2/18),34+2*(10-5*2/18),34],
      brief:'从最小的企鹅开始点，一直找到最大的。'
    },
    {
      type:'listen',title:'芦苇里谁在叫',voice:'listen-duck',
      choices:['dog','duck','cat'],answer:'duck',
      brief:'听芦苇丛里的叫声，选出藏在里面的小伙伴。'
    },
    {
      type:'clean',title:'擦净雪屋的玻璃',picture:'snow',patches:12,
      brief:'擦开雪雾，看一看窗里的冬夜。'
    },
    {
      type:'rotate',title:'扶正溜冰场路标',icons:['hat','penguin','tree'],rotations:[1,2,1],
      brief:'对照上面的小图案，把转弯的标志扶正。'
    },
    {
      type:'bridge',title:'修补冰桥踏板',
      targets:['moon','triangle','heart','square'],items:['triangle','square','moon','heart'],
      brief:'看清空位的轮廓，找到合适的踏板，补好冰桥。'
    },
    {
      type:'memory',title:'雪靴上的徽章',cards:['fish','hat','hat','fish'],
      brief:'记住翻开的位置，找出两对徽章。'
    },
    {
      type:'balance',title:'热饮摊配砝码',target:4,weights:[2,3],
      brief:'给天平添砝码，让两边一样重，称好热饮摊的货物。'
    },
    {
      type:'glide',title:'借石头拐个弯',voice:'ice-glide',
      cols:3,rows:3,start:6,end:3,rocks:[2],
      brief:'想一想会停在哪里，借湖岸和石头拐弯，回到星星处。'
    },
    {
      type:'spot',title:'冰上小岛两张照片',
      left:['bear','moon','hat','fish','boat','penguin'],right:['bear','star','hat','shell','boat','penguin'],differences:[1,3],
      brief:'左右的照片排得一样，找找右图有哪两样变了。'
    },
    {
      type:'sort',title:'收起岛上的野餐包',
      categories:['fruit','clothes'],items:[{category:'clothes',icon:'sock'},{category:'fruit',icon:'pear'},{category:'clothes',icon:'shirt'},{category:'fruit',icon:'banana'},{category:'fruit',icon:'orange'},{category:'clothes',icon:'hat'}],
      brief:'把水果收进食物篮，把衣物放进换装篮。'
    },
    {
      type:'pattern',title:'冰岸围巾缺一针',voice:'pattern-gap',
      cycle:['fish','moon','fish','shell'],series:['fish','moon','fish','shell','fish','moon','shell'],gapIndex:6,answer:'fish',choices:['moon','shell','fish'],
      brief:'对照围巾两段花纹，把中间缺的图案织好。'
    },
    {
      type:'sequence',title:'小岛窗灯传讯',guidedSequence:false,colors:['blue','green','coral','yellow'],sequence:['blue','yellow','coral'],
      brief:'先看窗灯发出的暗号，再照着亮起的顺序点亮。'
    },
    {
      type:'mirror',title:'湖面倒映的星桥',voice:'fresh-mirror',cols:3,rows:2,sourceCells:[1,3,5],
      brief:'看清左边的三颗星，把对称位置补齐。'
    },
    {
      type:'layers',title:'雪松挡住了谁',voice:'fresh-layers',elements:['tree','penguin','bear'],targetOrder:[2,0,1],
      brief:'照着小图先放后面的伙伴，再放前面的雪松和企鹅。'
    },
    {
      type:'commands',title:'清雪车开到岸边',voice:'fresh-commands',cols:3,rows:2,start:2,end:3,blocked:[4],maxCommands:3,initialCommands:['left'],
      brief:'给清雪车排好方向，绕过挡道的树，开到星星。'
    },
    {
      type:'hide',title:'木屋来客藏起来',shown:['penguin','hat','fish','turtle'],hiddenIndex:2,choices:['shell','fish','duck'],
      brief:'看清木屋里的四个图案，想好了再藏，找回少掉的图案。'
    },
    {
      type:'glide',title:'穿过星光再停稳',voice:'ice-glide',
      cols:4,rows:3,start:8,end:10,rocks:[0,1],
      brief:'滑过星星还没到家，绕到另一边，想办法正好停在星星上。'
    },
    {
      type:'care',title:'冰岸小屋轻轻熄灯',voice:'pillow',animal:'bear',lampColor:'#bcd8e6',
      brief:'放好小枕头，盖上被子，轻轻关掉冰岸小屋的灯。'
    }
  ];
  const levels=rounds.map((spec,index)=>{
    const stationIndex=Math.floor(index/5);
    return {id:day*20+index+1,day,index,theme,stationIndex,station:stations[stationIndex],voice:spec.type,...spec};
  });
  return {theme,stations,levels};
}
module.exports={iceChapter};

},
"src/chapter-camera.js":function(require,module,exports){
function cameraChapter(day) {
  const theme = '萤火照相馆';
  const stations = ['小小取景台', '露台照相角', '溪畔晒相架', '晚安相册'];
  const rounds = [
    {
      type:'framephoto', title:'小鸭和小猫的合影', voice:'camera-frame',
      cols:3, rows:2, frame:[2,1], startFrame:[0,0], rotatable:false,
      subjects:['rabbit','cat','duck', null,'flower',null], wanted:['duck','cat'],
      brief:'把小鸭和小猫一起框进相框，再按快门。',
    },
    {
      type:'listen', title:'谁在镜头外叫', voice:'listen-cat',
      choices:['dog','cat','duck'], answer:'cat',
      brief:'听谁在叫，找出今天来照相的伙伴。',
    },
    {
      type:'trace', title:'描出相片挂绳',
      points:[[.10,.22],[.34,.54],[.61,.62],[.89,.30]],
      brief:'沿星星画出晾相片的弯绳。',
    },
    {
      type:'mirror', title:'补好相框星角', voice:'fresh-mirror',
      cols:3, rows:2, sourceCells:[0,4],
      brief:'比较镜线两侧，补齐相框另一边的星角。',
    },
    {
      type:'bridge', title:'搭好露台踏板',
      targets:['moon','circle','triangle'], items:['triangle','moon','circle'],
      brief:'找出相同图案的踏板，把通往露台的小桥补好。',
    },
    {
      type:'clean', title:'擦出船边合影', picture:'boat', patches:12,
      brief:'擦掉照片玻璃上的雾，看看小船。',
    },
    {
      type:'layers', title:'花丛探出两张脸', voice:'fresh-layers',
      elements:['rabbit','penguin','flower'], targetOrder:[1,2,0],
      brief:'观察花丛前后的伙伴，把他们叠成小图的样子。',
    },
    {
      type:'memory', title:'相册中的双胞胎', cards:['cat','duck','duck','cat'],
      brief:'翻开相片，记住位置，找到成对的伙伴。',
    },
    {
      type:'order', title:'露台花盆由小到大', icon:'flower',
      sizes:[34+10-5*8/18,34,34+2*(10-5*8/18)],
      brief:'看看花朵的大小，从小到大依次点选。',
    },
    {
      type:'framephoto', title:'转过相框拍一排', voice:'camera-frame',
      cols:4, rows:3, frame:[2,1], startFrame:[0,0], rotatable:true,
      subjects:['rabbit',null,'flower',null, null,'cat','bear','penguin', 'duck',null,'duck','leaf'], wanted:['duck','bear'],
      brief:'移动相框，转成竖幅，让小熊和小鸭一起入镜。',
    },
    {
      type:'sort', title:'整理拍照用的小道具',
      categories:['toy','clothes'], items:[{icon:'shirt',category:'clothes'},{icon:'block',category:'toy'},
        {icon:'kite',category:'toy'},{icon:'hat',category:'clothes'},{icon:'train',category:'toy'},{icon:'sock',category:'clothes'}],
      brief:'把玩具和衣物道具放进各自的篮子。',
    },
    {
      type:'spot', title:'哪张底片不一样',
      left:['rabbit','flower','duck','boat','ball','tree'], right:['rabbit','leaf','duck','boat','kite','tree'], differences:[1,4],
      brief:'对照两张底片，找到换了的两样东西。',
    },
    {
      type:'puzzle', title:'拼回小船照片', voice:'puzzle-challenge', picture:'boat',
      cols:3, rows:2, pieces:[5,2,0,4,1,3], referenceMode:'on-demand', guideOpacity:.12*(1-12/18),
      brief:'把船边的照片拼好，想看原图可以点看完整图。',
    },
    {
      type:'pattern', title:'相册贴边少了一枚', voice:'pattern-gap',
      cycle:['leaf','heart','star'], series:['leaf','heart','star','leaf','star'], gapIndex:4, answer:'heart', choices:['leaf','star','heart'],
      brief:'观察重复的小花边，补上中间空出来的图案。',
    },
    {
      type:'mix', title:'给封面调一碟橙色',
      colors:['blue','red','yellow'], recipe:['red','yellow'], targetColor:'orange',
      brief:'挑两种颜料，把封面的颜色调成橙色。',
    },
    {
      type:'commands', title:'运相册的小车', voice:'fresh-commands',
      cols:3, rows:2, start:5, end:0, blocked:[3], maxCommands:3, initialCommands:['left'],
      brief:'排好方向，送相册的小车要避开树，开到星星旁边。',
    },
    {
      type:'hide', title:'谁溜出了合影',
      shown:['cat','duck','bear','rabbit'], hiddenIndex:1, choices:['duck','turtle','penguin'],
      brief:'记住合影里的伙伴，准备好再让它们藏起来。',
    },
    {
      type:'sequence', title:'洗相房的晚灯', guidedSequence:false,
      colors:['yellow','coral','green','blue'], sequence:['yellow','green','coral','green'],
      brief:'看清四盏灯亮起的顺序，轮到你时再点。',
    },
    {
      type:'framephoto', title:'给三位朋友留一张', voice:'camera-frame',
      cols:5, rows:4, frame:[3,2], startFrame:[0,0], rotatable:true,
      subjects:['flower',null,null,'tree','penguin', null,'rabbit',null,'cat',null,
        'bear',null,'flower',null,'duck', null,'leaf',null,'rabbit',null], wanted:['duck','rabbit','cat'],
      brief:'核对三个朋友的图案，把他们框在同一张照片里。',
    },
    {
      type:'care', title:'抱着相册的小熊晚安', voice:'pillow', animal:'bear', lampColor:'#e3ca9c',
      brief:'给小熊放枕头、盖被子，关上相册旁的小夜灯。',
    },
  ];
  const levels = rounds.map((round,index) => {
    const stationIndex = Math.floor(index / 5);
    return {id:day*20+index+1,day,index,theme,stationIndex,station:stations[stationIndex],voice:round.type,...round};
  });
  return {theme,stations,levels};
}

module.exports = {cameraChapter};

},
"src/chapter-domino.js":function(require,module,exports){
function dominoChapter(day) {
  const theme = '骨牌小铺';
  const stations = ['门口小桌', '配色柜', '木牌架', '暖灯铺子'];
  const rounds = [
    {
      type:'domino', title:'月亮接爱心', voice:'domino-chain', startMark:'star',
      tiles:[['moon','heart'],['star','moon']], brief:'看看开头的星星，把一样图案的两头接起来。',
    },
    {
      type:'sort', title:'打开小铺的货箱', categories:['toy','fruit'],
      items:[{category:'fruit',icon:'banana'},{category:'toy',icon:'train'},
        {category:'toy',icon:'block'},{category:'fruit',icon:'strawberry'}],
      brief:'打开两个货箱，把玩具和水果放回自己的家。',
    },
    {
      type:'spot', title:'橱窗印花对照', left:['heart','star','moon','leaf'],right:['heart','star','shell','leaf'],
      differences:[2], brief:'对比两扇小窗，轻点换了花纹的地方。',
    },
    {
      type:'trace',title:'描出木牌小门',points:[[.09,.80],[.11,.21],[.55,.20],[.57,.76],[.89,.76]],
      brief:'连起亮星，沿着木牌铺门口的小路走一遍。',
    },
    {
      type:'order',title:'积木摆上展示架',icon:'block',sizes:[34+2*(10-5*4/18),34+(10-5*4/18),34],
      brief:'挑出最小的积木，再挑大一点的，把它们依次摆好。',
    },
    {
      type:'mirror',title:'木牌架的倒影',voice:'fresh-mirror',cols:3,rows:2,sourceCells:[1,4],
      brief:'看木牌上的星星，在镜子的另一边找到对应的位置。',
    },
    {
      type:'bridge',title:'配色柜的凹槽', targets:['triangle','heart','moon','square'],items:['square','triangle','moon','heart'],
      brief:'对着凹槽的形状，把小牌逐个放稳。',
    },
    {
      type:'mix',title:'给木牌调暖橙', colors:['yellow','blue','red'],recipe:['yellow','red'],targetColor:'orange',
      brief:'挑两种颜色，给新木牌调一碗橙色颜料。',
    },
    {
      type:'memory',title:'背面的小印记',cards:['triangle','shell','shell','triangle'],
      brief:'翻开木片，记住哪些木片藏着相同的印记。',
    },
    {
      type:'domino',title:'把贝壳那头转过来',voice:'domino-chain',startMark:'leaf',
      tiles:[['moon','shell'],['shell','leaf'],['moon','flower']],brief:'选好牌再翻一翻，让左边图案和牌尾相同。',
    },
    {
      type:'puzzle',title:'拼出给客人的积木画',voice:'puzzle-challenge',picture:'block-castle',cols:3,rows:2,pieces:[4,1,5,2,0,3],
      referenceMode:'on-demand',guideOpacity:.12*(1-10/18),brief:'看看城堡的颜色和边缘，拼好这幅木片画。',
    },
    {
      type:'pattern',title:'找回木边花纹',voice:'pattern-gap',cycle:['heart','heart','triangle'],series:['heart','heart','triangle','heart','triangle'],
      gapIndex:4,answer:'heart',choices:['triangle','moon','heart'],brief:'看一看木边上重复的花纹，补回中间空着的图案。',
    },
    {
      type:'rotate',title:'木牌店的三个招牌',icons:['train','lighthouse','rabbit'],rotations:[1,3,1],
      brief:'对照小图，转动招牌，直到三个图案都正过来。',
    },
    {
      type:'hide',title:'木架上少了一块',shown:['postbox','kite','flower','moon'],hiddenIndex:0,choices:['postbox','train','heart'],
      brief:'记好四个小图，准备好再藏，认出刚才藏走的那一块。',
    },
    {
      type:'balance',title:'给礼盒配砝码',target:8,weights:[3,2],
      brief:'给礼盒称重，让两种砝码加起来刚好和礼盒一样重。',
    },
    {
      type:'commands',title:'送木牌的小车',voice:'fresh-commands',cols:3,rows:2,start:1,end:5,blocked:[2],maxCommands:3,initialCommands:[],
      brief:'看一眼树在哪里，给小车排方向，让它把牌送到星星旁。',
    },
    {
      type:'layers',title:'窗前客人留影',voice:'fresh-layers',elements:['rabbit','tree','bear'],targetOrder:[0,2,1],
      brief:'看看照片里谁挡住了谁，先放最远的，再放近处的。',
    },
    {
      type:'sequence',title:'小铺收工的灯号',guidedSequence:false,colors:['green','blue','yellow','coral'],
      sequence:['coral','green','yellow','green'],brief:'等灯光示范结束，再按刚才的顺序点亮。',
    },
    {
      type:'domino',title:'绕一圈再接树叶',voice:'domino-chain',startMark:'star',
      tiles:[['star','leaf'],['heart','moon'],['moon','star'],['star','heart']],
      brief:'哪张牌要留到最后？试一试，接不下去可以撤回。',
    },
    {
      type:'care',title:'木牌收好小熊安睡',animal:'bear',lampColor:'#d8b391',voice:'pillow',
      brief:'给小熊放好枕头，盖好被子，再把小铺的灯轻轻关掉。',
    },
  ];
  const levels = rounds.map((task,index) => {
    const stationIndex = Math.floor(index / 5);
    return {id:day*20+index+1, day, index, theme, stationIndex, station:stations[stationIndex], voice:task.type, ...task};
  });
  return {theme, stations, levels};
}
module.exports = {dominoChapter};

},
"src/chapter-rings.js":function(require,module,exports){
function ringsChapter(day) {
  const theme = '套环小塔';
  const stations = ['木环台', '花纹廊', '玩具工房', '星顶阁'];
  const rounds = [
    {
      type:'ringtower', title:'给星柱戴帽子', voice:'rings-tower',
      startPegs:[0,2], targetPeg:2,
      brief:'取下左边的小环，放到带星星的柱子上。',
    },
    {
      type:'listen', title:'木架后面谁在叫', voice:'listen-dog',
      answer:'dog', choices:['cat','dog','duck'],
      brief:'听听木架后面的叫声，找到等套环的小伙伴。',
    },
    {
      type:'find', title:'圈圈藏在挂钩上', target:'circle',
      items:['circle','triangle','leaf','circle','heart','circle'],
      brief:'看看挂钩上的小挂饰，找出圆圈。',
    },
    {
      type:'order', title:'把木塔摆上展台',icon:'block',
      sizes:[34+10-5*3/18,34+2*(10-5*3/18),34],
      brief:'看看大小不同的积木，从最小的一块排起。',
    },
    {
      type:'bridge',title:'铺上四块圆台踏板',
      targets:['circle','heart','star','square'],items:['heart','square','circle','star'],
      brief:'把踏板放到图案相同的空位上。',
    },
    {
      type:'puzzle',title:'拼好积木塔的照片',picture:'block-castle',cols:2,rows:2,
      pieces:[3,1,0,2],referenceMode:'always',guideOpacity:.12*(1-5/18),
      brief:'看看完整图，把积木城堡的照片拼好。',
    },
    {
      type:'memory',title:'找齐小塔吊饰',cards:['star','leaf','leaf','star'],
      brief:'翻开吊饰牌，记住星星和叶片的位置。',
    },
    {
      type:'trace',title:'沿着塔楼屋檐走',points:[[.06,.72],[.20,.58],[.46,.17],[.72,.48],[.91,.69]],
      brief:'从亮星星开始连，画出屋檐。',
    },
    {
      type:'rotate',title:'转正架上的玩具牌',
      icons:['train','rabbit','hat'],rotations:[2,1,2],
      brief:'对照上面的小图，把三个招牌转正。',
    },
    {
      type:'ringtower',title:'先搬大环再戴小环',voice:'rings-tower',startPegs:[1,0],targetPeg:2,
      brief:'两只环分开放着，把它们搬到星星柱上。',
    },
    {
      type:'mirror',title:'补上塔窗的两颗星',voice:'fresh-mirror',cols:3,rows:2,sourceCells:[2,4],
      brief:'在镜线右边补上两颗星，让两面一样。',
    },
    {
      type:'spot',title:'木匠换了哪两件',left:['bear','leaf','block','car','moon','shell'],
      right:['bear','heart','block','car','star','shell'],differences:[1,4],
      brief:'看看两张工作台照片，找出换了的两样东西。',
    },
    {
      type:'pattern',title:'套环上的双色花边',voice:'pattern-gap',
      cycle:['heart','circle','circle'],series:['heart','circle','circle','heart','circle'],gapIndex:4,answer:'circle',choices:['heart','star','circle'],
      brief:'看清重复的圆圈和爱心，补回中间那一枚。',
    },
    {
      type:'balance',title:'把木环礼盒称一称',
      target:7,weights:[3,2],
      brief:'添取砝码，给礼盒配出一样的重量。',
    },
    {
      type:'commands',title:'让小车来运木环',voice:'fresh-commands',
      cols:3,rows:2,start:3,end:2,blocked:[5],maxCommands:3,initialCommands:[],
      brief:'绕开树，先排好方向再让小车出发。',
    },
    {
      type:'layers',title:'星阁窗台合一张影',voice:'fresh-layers',
      elements:['tree','bear','flower'],targetOrder:[1,2,0],
      brief:'比较遮挡的边缘，从最后面开始叠出窗台合影。',
    },
    {
      type:'framephoto',title:'塔下的小熊和小兔',voice:'camera-frame',
      cols:3,rows:3,frame:[2,1],startFrame:[1,0],rotatable:true,
      subjects:['flower','moon','cat','bear','leaf','duck','rabbit','star','bear'],wanted:['bear','rabbit'],
      brief:'挪动相框，把小熊和小兔一起拍下来。',
    },
    {
      type:'sequence',title:'塔顶小灯轮流亮',guidedSequence:false,
      colors:['green','coral','yellow','blue'],sequence:['green','coral','blue','green'],
      brief:'先看伙伴演示，再按记住的顺序点灯。',
    },
    {
      type:'ringtower',title:'借一根柱子搭星塔',voice:'rings-tower',startPegs:[1,1,0],targetPeg:2,
      brief:'三只环要搬到星柱，借旁边的柱子歇一歇。',
    },
    {
      type:'care',title:'塔顶给小兔道晚安',voice:'pillow',animal:'rabbit',lampColor:'#e4c49a',
      brief:'放好枕头，盖上被子，把塔顶的小灯轻轻关上。',
    },
  ];
  const levels=rounds.map((round,index)=>{
    const stationIndex=Math.floor(index/5);
    return {id:day*20+index+1,day,index,theme,stationIndex,station:stations[stationIndex],voice:round.type,...round};
  });
  return {theme,stations,levels};
}
module.exports={ringsChapter};

},
"src/chapter-ribbons.js":function(require,module,exports){
function ribbonsChapter(day) {
  const theme = '彩带裁缝铺';
  const stations = ['裁带桌', '花边橱窗', '缝纫小间', '晚灯衣架'];
  const rounds = [
    {type:'ribboncut', title:'一剪分两段', voice:'ribbon-cut', units:4, orderLengths:[2,2],
      ribbonColor:'#b993b3', brief:'给两只袖口各剪一段，长度照着小样。'},
    {type:'sort', title:'迎客的衣物篮', categories:['clothes','toy'],
      items:[{category:'toy',icon:'block'},{category:'clothes',icon:'sock'},
        {category:'clothes',icon:'shirt'},{category:'toy',icon:'kite'}],
      brief:'把试穿的衣物和等候时玩的玩具送进各自的篮子。'},
    {type:'mix', title:'试染青叶花边', colors:['yellow','red','blue'],
      recipe:['blue','yellow'], targetColor:'green', brief:'试选两种颜料，让花边染成绿色。'},
    {type:'trace', title:'沿衣领描线', points:[[.09,.20],[.25,.50],[.48,.72],[.70,.53],[.91,.24]],
      brief:'从第一颗星星开始，沿衣领的弧线走一遍。'},
    {type:'rotate', title:'挂正门前的绣片', icons:['leaf','shirt','bear'], rotations:[1,2,1],
      brief:'照着小图，把倒着的绣片转回来。'},
    {type:'spot', title:'橱窗胸针换了谁', left:['flower','leaf','heart','moon'],
      right:['flower','springdrop','heart','moon'], differences:[1], brief:'看看两排胸针，找出被换掉的那一枚。'},
    {type:'memory', title:'花扣找一双', cards:['flower','moon','moon','flower'],
      brief:'翻着记住位置，配好两对衣扣。'},
    {type:'puzzle', title:'拼好野餐布上的绣画', picture:'picnic', cols:2, rows:2,
      pieces:[3,0,1,2], guideOpacity:.12*(1-7/18), referenceMode:'always',
      brief:'对照绣画小样，拼起野餐桌和草地。'},
    {type:'order', title:'花扣由小到大', icon:'heart', sizes:[34+(10-5*8/18),34+2*(10-5*8/18),34],
      brief:'比较心形扣子的大小，先找最小的一枚。'},
    {type:'ribboncut', title:'给三份礼物裁彩带', voice:'ribbon-cut', units:6,
      orderLengths:[1,2,3], ribbonColor:'#91b4a7', brief:'选两处剪口，给三份礼物剪出长短不同的彩带。'},
    {type:'layers', title:'叠好衣袋贴画', voice:'fresh-layers', elements:['leaf','rabbit','flower'],
      targetOrder:[2,1,0], brief:'看看谁在衣袋贴画的后面，把图案一层层放上去。'},
    {type:'pattern', title:'围巾中间的小花边', voice:'pattern-gap', cycle:['moon','heart','star'],
      series:['moon','heart','star','moon','star'], gapIndex:4, answer:'heart', choices:['moon','heart','star'],
      brief:'看看两端的花边，找回中间缺少的那一枚图案。'},
    {type:'hide', title:'是谁取走了绣样', shown:['leaf','heart','springdrop','moon'],
      hiddenIndex:2, choices:['springdrop','star','shell'], brief:'看清四张绣样，准备好了再猜哪一张躲起来了。'},
    {type:'bridge', title:'把饰片放进压模', targets:['circle','star','heart','square'],
      items:['heart','square','star','circle'], brief:'找出相同形状，给四个压模分别装上饰片。'},
    {type:'commands', title:'给衣架运布包', voice:'fresh-commands', cols:3, rows:2,
      start:0, end:5, blocked:[1], maxCommands:3, initialCommands:[],
      brief:'小车要绕过树，排好方向，让布包到达星星旁。'},
    {type:'mirror', title:'补全对折的星纹', voice:'fresh-mirror', cols:3, rows:2, sourceCells:[2,4,5],
      brief:'看好镜线，把对折花边另一侧的星纹补齐。'},
    {type:'balance', title:'衣料包怎样配平', target:7, weights:[3,4],
      brief:'用两种砝码称衣料包，让两边一样重。'},
    {type:'sequence', title:'衣架上的收工灯号', guidedSequence:false,
      colors:['green','yellow','coral','blue'], sequence:['blue','yellow','green','yellow'],
      brief:'先看灯光怎样亮，等小伙伴示范结束再照着点。'},
    {type:'ribboncut', title:'裁出一套缎带', voice:'ribbon-cut', units:8, orderLengths:[1,2,2,3],
      ribbonColor:'#d79586', brief:'有两段一样长，试着给四张小样各配一段。'},
    {type:'care', title:'裁缝小兔收工了', voice:'pillow', animal:'rabbit', lampColor:'#cdbbcb',
      brief:'摆好枕头，盖好小被子，轻轻关掉灯。'},
  ];
  const levels = rounds.map((round, index) => {
    const stationIndex = Math.floor(index / 5);
    return {id:day*20+index+1, day, index, theme, stationIndex, station:stations[stationIndex],
      voice:round.type, ...round};
  });
  return {theme, stations, levels};
}

module.exports = {ribbonsChapter};

},
"src/chapter-shadows.js":function(require,module,exports){
function shadowsChapter(day) {
  const theme = '影子剧场';
  const stations = ['小幕台', '影偶柜', '换景间', '月光戏台'];
  const rounds = [
    {type:'shadowstage', title:'小兔的长耳朵', voice:'shadow-stage', depths:2, sideways:false,
      startDepth:1, startLane:0, cues:[{puppet:'rabbit',depth:0,lane:0}],
      brief:'把小兔移近灯，让大耳朵的影子套进幕布上的描线。'},
    {type:'find', title:'月亮票在哪里', target:'moon',
      items:['star','moon','leaf','circle','moon','shell'],
      brief:'看看今天的戏票，把有月亮图案的找出来。'},
    {type:'trace', title:'挑起小幕布', points:[[.12,.68],[.28,.40],[.52,.19],[.77,.38]],
      brief:'从第一颗星星划起，沿着幕布拉绳走到另一头。'},
    {type:'sort', title:'开演前分道具', categories:['clothes','toy'],
      items:[{icon:'sock',category:'clothes'},{icon:'train',category:'toy'},
        {icon:'hat',category:'clothes'},{icon:'block',category:'toy'}],
      brief:'小演员要穿的放衣篮，玩的放玩具篮。'},
    {type:'listen', title:'幕布后谁在彩排', voice:'listen-duck', answer:'duck', choices:['duck','cat','dog'],
      brief:'闭上眼睛听一听，幕布后是哪位小演员？'},
    {type:'rotate', title:'影偶竖起来', icons:['cat','boat','rabbit'], rotations:[1,3,2],
      brief:'看看小图，让台上的三个道具都正过来。'},
    {type:'memory', title:'两对胸针', cards:['moon','star','star','moon'],
      brief:'翻过胸针，看谁和谁是一对。'},
    {type:'puzzle', title:'拼起舞台的城堡布景', picture:'block-castle', cols:2, rows:2,
      pieces:[1,3,0,2], guideOpacity:.12*(1-7/18), referenceMode:'always',
      brief:'看看城堡的尖顶和积木，把四块布景拼起来。'},
    {type:'order', title:'从小树剪影排起', icon:'tree',
      sizes:[34+2*(10-5*8/18),34,34+(10-5*8/18)],
      brief:'先点最小的树，再往大了排。'},
    {type:'shadowstage', title:'窗边的小猫', voice:'shadow-stage', depths:3, sideways:true,
      startDepth:1, startLane:0, cues:[{puppet:'cat',depth:2,lane:-1}],
      brief:'看看小猫影子有多大、偏向哪边，把它送进窗边的猫轮廓。'},
    {type:'bridge', title:'搭起登台踏板', targets:['star','square','heart','circle'], items:['circle','heart','star','square'],
      brief:'找出踏板和洞口相同的图案，把登台的小桥搭起来。'},
    {type:'layers', title:'谁躲在叶子后面', voice:'fresh-layers',
      elements:['leaf','cat','rabbit'], targetOrder:[1,0,2],
      brief:'看看哪片边缘在前面，从最远的开始叠起换景板。'},
    {type:'spot', title:'两张节目单', left:['rabbit','star','hat','moon','cat','leaf'],
      right:['rabbit','heart','hat','moon','cat','shell'], differences:[1,5],
      brief:'看看两张节目单，把不同的两处指出来。'},
    {type:'mix', title:'给夜幕染紫色', colors:['blue','yellow','red'], recipe:['blue','red'], targetColor:'purple',
      brief:'夜幕要染成紫色。选好颜料，再把它们调在一起。'},
    {type:'pattern', title:'戏台边少了什么', voice:'pattern-gap',
      cycle:['star','leaf','leaf'], series:['star','leaf','leaf','star','leaf'], gapIndex:4, answer:'leaf', choices:['moon','leaf','star'],
      brief:'沿着戏台边上一段段看，补回中间掉下的装饰。'},
    {type:'commands', title:'运灯车绕个弯', voice:'fresh-commands',
      cols:3,rows:2,start:1,end:3,blocked:[4],maxCommands:2,initialCommands:[],
      brief:'看看树和星星在哪儿，安排小车绕过去。'},
    {type:'hide', title:'谢幕前谁下台了', shown:['rabbit','cat','duck','bear'],hiddenIndex:2,choices:['bear','duck','penguin'],
      brief:'记住舞台上的四位小演员，看看谁悄悄下台了。'},
    {type:'sequence', title:'换幕的灯语', guidedSequence:false,
      colors:['blue','yellow','green','coral'], sequence:['green','coral','yellow','green'],
      brief:'先看灯光怎样亮，再把换幕的暗号点给伙伴看。'},
    {type:'shadowstage', title:'两幕月光戏', voice:'shadow-stage', depths:3, sideways:true,
      startDepth:2, startLane:0, cues:[{puppet:'duck',depth:1,lane:1},{puppet:'rabbit',depth:0,lane:-1}],
      brief:'小鸭先登台，小兔接着出场。每换一幕，让新影子找到自己的轮廓。'},
    {type:'care', title:'小熊演员谢幕了', voice:'pillow', animal:'bear', lampColor:'#bebacb',
      brief:'给演完戏的小熊送去枕头、盖上被子，熄灯说晚安。'}
  ];
  const levels=rounds.map((round,index)=>{
    const stationIndex=Math.floor(index/5);
    return {id:day*20+index+1,day,index,theme,stationIndex,station:stations[stationIndex],voice:round.type,...round};
  });
  return {theme,stations,levels};
}

module.exports={shadowsChapter};

},
"src/chapter-ferries.js":function(require,module,exports){
function ferriesChapter(day) {
  const theme='月牙渡口';
  const stations=['花岸栈桥','芦苇湾','月牙船台','晚风泊位'];
  const rounds=[
    {type:'moonferry',title:'接小鸭去月牙岸',voice:'moon-ferry',capacity:2,
      passengers:[{icon:'duck',from:0,seats:1}],
      brief:'点花岸的小鸭上船，把它送到月牙岸。'},
    {type:'trace',title:'沿栈桥走到水边',points:[[.12,.27],[.36,.42],[.59,.38],[.86,.67]],
      brief:'沿着亮星星，从岸边画到船旁。'},
    {type:'find',title:'找回船票上的贝壳',target:'shell',items:['shell','moon','fish','shell','leaf','shell'],
      brief:'看清票面的标记，找到三枚贝壳。'},
    {type:'listen',title:'是谁在船头招手',voice:'listen-duck',choices:['duck','rabbit','cat'],answer:'duck',
      brief:'听听船头伙伴的叫声，点出它来。'},
    {type:'bridge',title:'拼合上船的浮板',targets:['square','moon','circle','star'],items:['star','square','moon','circle'],
      brief:'栈桥少了几块踏板，把图案放进一样的缺口。'},
    {type:'rotate',title:'挂正码头木牌',icons:['fish','duck','boat'],rotations:[1,3,1],
      brief:'对照小木牌，把三幅图转回正方向。'},
    {type:'clean',title:'擦亮客舱的玻璃',picture:'boat',patches:8,
      brief:'擦掉水汽，看看窗外的小帆船。'},
    {type:'memory',title:'把两对船票找齐',cards:['boat','shell','shell','boat'],
      brief:'翻开船票，记住小船和贝壳各自的位置。'},
    {type:'order',title:'按大小收好贝壳',icon:'shell',sizes:[34+2*(10-5*8/18),34,34+10-5*8/18],
      brief:'从最小的一枚开始，把贝壳依次收好。'},
    {type:'moonferry',title:'来回各接一趟',voice:'moon-ferry',capacity:2,
      passengers:[{icon:'rabbit',from:0,seats:1},{icon:'duck',from:0,seats:1},{icon:'cat',from:1,seats:1}],
      brief:'花岸的两位可以同船，回程再接月牙岸的小猫。'},
    {type:'spot',title:'哪两张船票换了图',left:['shell','boat','duck','moon','fish','leaf'],
      right:['shell','boat','cat','moon','leaf','leaf'],differences:[2,4],brief:'对照两排船票，找出换了图案的两张。'},
    {type:'pour',title:'在码头给水杯分水',voice:'spring-pour',capacities:[5,3,2],startWater:[5,0,0],goalWater:[2,1,2],
      brief:'选水杯相互倒水，让每杯的水停在标线上。'},
    {type:'pattern',title:'船栏中间少了什么',voice:'pattern-gap',cycle:['shell','leaf','moon'],
      series:['shell','leaf','moon','shell','moon'],gapIndex:4,answer:'leaf',choices:['moon','shell','leaf'],
      brief:'两组图案排得一样，找回中间掉下的图案。'},
    {type:'mix',title:'调出船篷的紫色',colors:['yellow','blue','red'],recipe:['blue','red'],targetColor:'purple',
      brief:'看看篷布要的颜色，试选两种颜料来调色。'},
    {type:'domino',title:'让船台的信号牌首尾相接',voice:'domino-chain',startMark:'shell',
      tiles:[['leaf','moon'],['shell','fish'],['leaf','fish']],brief:'先看贝壳标记，转好每张木牌，让相同图案相接。'},
    {type:'puzzle',title:'拼出返航小帆船',voice:'puzzle-challenge',picture:'boat',cols:3,rows:2,
      pieces:[3,5,1,2,0,4],referenceMode:'on-demand',guideOpacity:.12*(1-15/18),
      brief:'看看帆和船身的边缘，拼好六片返航图。'},
    {type:'commands',title:'让小车绕行去装货',voice:'fresh-commands',cols:3,rows:3,start:6,end:2,
      blocked:[3,4],maxCommands:4,initialCommands:['right'],brief:'装货的小车要绕过树，排好方向再出发。'},
    {type:'sequence',title:'记住靠岸的灯号',guidedSequence:false,colors:['blue','green','yellow','coral'],
      sequence:['green','blue','green','yellow'],brief:'先看靠岸灯号，轮到你时，照着它的顺序点亮。'},
    {type:'moonferry',title:'给小熊留出两个座位',voice:'moon-ferry',capacity:2,
      passengers:[{icon:'bear',from:0,seats:2},{icon:'rabbit',from:0,seats:1},{icon:'duck',from:0,seats:1},{icon:'cat',from:1,seats:1}],
      brief:'小熊要两个座位；两位小伙伴可以同船。安排好往返，把大家接到对岸。'},
    {type:'care',title:'回到船屋的小熊晚安',voice:'pillow',animal:'bear',lampColor:'#ecd9aa',
      brief:'把枕头放好，替小熊盖上被子，关掉船屋的小灯。'},
  ];
  const levels=rounds.map((round,index)=>{
    const stationIndex=Math.floor(index/5);
    return {id:day*20+index+1,day,index,theme,stationIndex,station:stations[stationIndex],voice:round.type,...round};
  });
  return {theme,stations,levels};
}
module.exports={ferriesChapter};

},
"src/chapter-papers.js":function(require,module,exports){
function papersChapter(day) {
  const theme='折纸花窗';
  const stations=['窗花纸桌','折痕长廊','透光小窗','团花灯屋'];
  const rounds=[
    {type:'paperfold',title:'一朵花变两朵',voice:'paper-fold',cols:2,rows:2,axes:['x'],maxFolds:1,maxPunches:1,
      targetHoles:[0,1],brief:'把纸左右对折，选一个地方打孔，展开找找两朵花。'},
    {type:'find',title:'红纸上的小草莓',items:['leaf','strawberry','mushroom','star','strawberry','heart'],target:'strawberry',
      brief:'看清桌上的图案，挑出草莓纸贴。'},
    {type:'trace',title:'描好小屋的屋檐',points:[[.12,.66],[.32,.43],[.49,.24],[.72,.50],[.86,.65]],
      brief:'从亮起的第一颗星开始，顺着屋檐的轮廓划过去。'},
    {type:'bridge',title:'给木框镶上花片',items:['circle','heart','square'],targets:['heart','square','circle'],
      brief:'看看木框的空洞，找到同样形状的花片。'},
    {type:'listen',title:'谁在门外等窗花',voice:'listen-dog',answer:'dog',choices:['duck','dog','cat'],
      brief:'仔细听，谁来取窗花？'},
    {type:'rotate',title:'转正纸上的小船',icons:['boat','rabbit','tree'],rotations:[3,1,2],
      brief:'看看小图，转一转贴画，让它们摆正。'},
    {type:'memory',title:'花片一对对',cards:['strawberry','shell','shell','strawberry'],
      brief:'翻开纸片，找到成对的草莓和贝壳。'},
    {type:'clean',title:'擦开树屋的窗子',picture:'treehouse',patches:7,
      brief:'用手擦掉窗上的雾，看清树屋的样子。'},
    {type:'order',title:'纸船从小到大',icon:'boat',sizes:[34+(10-5*8/18),34,34+2*(10-5*8/18)],
      brief:'先选最小的纸船，再选大一点的。'},
    {type:'paperfold',title:'两行小花窗',voice:'paper-fold',cols:4,rows:2,axes:['x','y'],maxFolds:1,maxPunches:2,
      targetHoles:[0,2,4,6],brief:'小样的上下两排相同。想想怎样对折、在哪两处打孔。'},
    {type:'spot',title:'花窗小摊的两套贴纸',left:['shell','moon','leaf','boat','heart','rabbit'],
      right:['shell','star','leaf','boat','flower','rabbit'],differences:[1,4],brief:'找出两排贴纸里不同的两个图案。'},
    {type:'layers',title:'谁遮住了花枝',voice:'fresh-layers',elements:['flower','leaf','rabbit'],targetOrder:[1,2,0],
      brief:'看看哪张边缘露在外面，把花枝和小兔一层层贴起来。'},
    {type:'pattern',title:'窗框的纸珠花边',voice:'pattern-gap',cycle:['leaf','heart','heart'],
      series:['leaf','heart','heart','leaf','heart'],gapIndex:4,answer:'heart',choices:['star','leaf','heart'],
      brief:'看看两段纸珠花边，补回中间缺少的图案。'},
    {type:'ribboncut',title:'给三片窗花配挂带',voice:'ribbon-cut',units:7,orderLengths:[3,1,3],ribbonColor:'#b997a6',
      brief:'看看窗花要挂得多高，在彩带上选好两处剪口。'},
    {type:'mix',title:'调出桔色透光纸',colors:['blue','red','yellow'],recipe:['yellow','red'],targetColor:'orange',
      brief:'给透光纸调出橙色。先试两种颜料，再点调色。'},
    {type:'puzzle',title:'拼好小屋窗景',voice:'puzzle-challenge',picture:'treehouse',cols:3,rows:2,pieces:[3,0,5,2,4,1],
      guideOpacity:.12*(1-15/18),referenceMode:'on-demand',brief:'观察树屋窗景的边缘，把六片画放回去。'},
    {type:'hide',title:'少了哪张月光剪影',shown:['tree','shell','rabbit','heart'],hiddenIndex:1,choices:['flower','shell','heart'],
      brief:'先记住四张剪影，藏好后找出少掉的一张。'},
    {type:'sequence',title:'花窗前的四盏灯',guidedSequence:false,colors:['yellow','coral','green','blue'],
      sequence:['coral','green','yellow','coral'],brief:'先看亮灯次序，再把窗前的灯依次点亮。'},
    {type:'paperfold',title:'两道折痕的团花',voice:'paper-fold',cols:4,rows:4,axes:['x','y'],maxFolds:2,maxPunches:2,
      targetHoles:[0,3,5,6,9,10,12,15],brief:'两次对折，再打两个孔，让团花的四个角一起透光。'},
    {type:'care',title:'给窗边小兔道晚安',voice:'pillow',animal:'rabbit',lampColor:'#e8ba96',
      brief:'给小兔放上枕头、盖好被子，轻轻关上窗边的灯。'}
  ];
  const levels=rounds.map((round,index)=>{
    const stationIndex=Math.floor(index/5);
    return {id:day*20+index+1,day,index,theme,stationIndex,station:stations[stationIndex],voice:round.type,...round};
  });
  return {theme,stations,levels};
}
module.exports={papersChapter};

},
"src/chapter-seeds.js":function(require,module,exports){
function seedsChapter(day) {
  const theme='种子小院';
  const stations=['门前苗床','叶影暖房','果树篱边','月下花圃'];
  const rounds=[
    {type:'seedsow',title:'豆子挨个落进坑',voice:'seed-sow',startPits:[2,0,0],targetPits:[0,1,1],
      brief:'小样里，后两个坑各有一颗。点一下装着豆子的坑。'},
    {type:'find',title:'叶子底下的红果',target:'strawberry',items:['leaf','strawberry','flower','strawberry','strawberry','moon'],
      brief:'在花与叶子之间，把红草莓都找出来。'},
    {type:'trace',title:'沿田埂走到门边',points:[[.08,.70],[.26,.58],[.47,.63],[.72,.35],[.90,.38]],
      brief:'从第一颗星星沿着田埂，走到菜园的小门。'},
    {type:'listen',title:'苗床旁的叫声',voice:'listen-cat',answer:'cat',choices:['duck','dog','cat'],
      brief:'听听清晨的苗床旁，是哪位小客人在叫。'},
    {type:'rotate',title:'摆好认花的小牌',icons:['tree','flower','rabbit'],rotations:[1,2,1],
      brief:'看上面的小图，把苗床上的三张牌扶正。'},
    {type:'memory',title:'暖房的两对标签',cards:['strawberry','leaf','leaf','strawberry'],
      brief:'记住标签的位置，让草莓和草莓、叶子和叶子配成对。'},
    {type:'sort',title:'园丁洗好围裙啦',categories:['toy','clothes'],
      items:[{icon:'shirt',category:'clothes'},{icon:'train',category:'toy'},{icon:'kite',category:'toy'},{icon:'hat',category:'clothes'}],
      brief:'把衣物收进衣篮，小火车和风筝送回玩具篮。'},
    {type:'clean',title:'擦去暖房的晨雾',picture:'picnic',patches:7,
      brief:'擦去小窗上的水汽，看看窗外野餐的地方。'},
    {type:'order',title:'排一排果苗木牌',icon:'strawberry',sizes:[34+10-5*8/18,34,34+2*(10-5*8/18)],
      brief:'比较三个果实图案，先找最小的，再找大一点的。'},
    {type:'seedsow',title:'把种子分到第二行',voice:'seed-sow',startPits:[1,2,0],targetPits:[0,1,2],
      brief:'先选一坑来播，让另外一坑也凑出下一把种子。'},
    {type:'bridge',title:'找齐苗圃围栏的花片',targets:['triangle','star','circle','square'],items:['square','triangle','star','circle'],
      brief:'看看围栏空缺的边缘，送进去同形状的花片。'},
    {type:'spot',title:'比较两块园地的标记',left:['flower','leaf','strawberry','tree','shell','rabbit'],
      right:['flower','moon','strawberry','tree','shell','cat'],differences:[1,5],
      brief:'逐对看两排标记，哪两张变了样？'},
    {type:'layers',title:'花篱前的小兔',voice:'fresh-layers',elements:['rabbit','flower','leaf'],targetOrder:[2,0,1],
      brief:'比比遮住的边缘，把花、小兔和叶子按前后叠好。'},
    {type:'pattern',title:'接好疏果篮的花纹',voice:'pattern-gap',cycle:['strawberry','leaf','leaf'],
      series:['strawberry','leaf','leaf','strawberry','leaf'],gapIndex:4,answer:'leaf',choices:['flower','strawberry','leaf'],
      brief:'看看果子和叶子怎样一组一组出现，补好中间的空位。'},
    {type:'puzzle',title:'拼出树下的野餐垫',voice:'puzzle-challenge',picture:'picnic',cols:3,rows:2,
      pieces:[4,0,3,1,5,2],referenceMode:'on-demand',guideOpacity:.12*(1-14/18),
      brief:'对照完整图的物件和边缘，把六片野餐画拼起来。'},
    {type:'commands',title:'送苗小车绕树走',voice:'fresh-commands',cols:3,rows:3,
      start:2,end:6,blocked:[1,4],maxCommands:4,initialCommands:['down'],
      brief:'先看树和小路，安排小车的四步，把幼苗送到星星边。'},
    {type:'hide',title:'收篮前哪样不见了',shown:['strawberry','leaf','rabbit','flower'],hiddenIndex:3,choices:['flower','leaf','moon'],
      brief:'记住院子里的四样东西，准备好再找哪一样躲了起来。'},
    {type:'sequence',title:'篱笆上的晚灯',guidedSequence:false,colors:['blue','yellow','green','coral'],
      sequence:['coral','green','coral','blue'],brief:'先看四次亮灯，轮到你时按相同顺序点回去。'},
    {type:'seedsow',title:'绕过院角接着播',voice:'seed-sow',startPits:[1,2,1,0],targetPits:[3,1,0,0],
      brief:'走到最后一坑，种子顺着弯箭头回到第一坑。想想先从哪里播。'},
    {type:'care',title:'在小院里说晚安',voice:'pillow',animal:'rabbit',lampColor:'#ccdab0',
      brief:'给小兔放好枕头、盖上被子，让花圃边的小灯也休息。'}
  ];
  const levels=rounds.map((round,index)=>{
    const stationIndex=Math.floor(index/5);
    return {id:day*20+index+1,day,index,theme,stationIndex,station:stations[stationIndex],voice:round.type,...round};
  });
  return {theme,stations,levels};
}
module.exports={seedsChapter};

},
"src/chapter-slides.js":function(require,module,exports){
function slidesChapter(day) {
  const theme='滑片橱窗';
  const stations=['晨光窗台','玩具展柜','花叶画廊','星夜橱窗'];
  const rounds=[
    {type:'windowslide',title:'给星星让个位',voice:'window-slide',cols:2,rows:2,
      startTiles:['moon',null,'leaf','star'],targetTiles:['moon','star','leaf',null],
      brief:'看看小样的星星住在哪一格，点它滑过去。'},
    {type:'find',title:'给窗沿贴三片叶',target:'leaf',items:['leaf','flower','leaf','mushroom','heart','leaf'],
      brief:'在装饰贴里找出叶子，收齐三片。'},
    {type:'trace',title:'描出橱窗的小拱顶',points:[[.10,.70],[.22,.42],[.48,.24],[.73,.39],[.87,.67]],
      brief:'从亮起的星星沿拱顶走一遍。'},
    {type:'bridge',title:'窗角嵌上玻璃花片',items:['triangle','circle','heart'],targets:['heart','triangle','circle'],
      brief:'找到和每个窗角的空洞一样的玻璃片。'},
    {type:'count',title:'窗台摆了几只贝壳',icon:'shell',count:3,choices:[3,2,4],
      brief:'给窗台上的贝壳逐个点名，选出同样多的圆点。'},
    {type:'memory',title:'一双贝壳和一对帽子',cards:['shell','hat','hat','shell'],
      brief:'记住纸片后面的图案，把贝壳和帽子各配成一双。'},
    {type:'clean',title:'透过玻璃看风筝',picture:'kite-hill',patches:8,
      brief:'顺着玻璃上的白雾擦一擦，找找窗外的风筝。'},
    {type:'puzzle',title:'拼起展柜里的小火车',picture:'toy-station',cols:2,rows:2,pieces:[2,0,3,1],
      guideOpacity:.12*(1-7/18),referenceMode:'always',brief:'看看小车站的完整画面，把四块橱窗布景拼起来。'},
    {type:'order',title:'把海星徽章排一排',icon:'star',sizes:[34+2*(10-5*8/18),34+(10-5*8/18),34],
      brief:'先点最小的星形徽章，再按大小摆齐。'},
    {type:'windowslide',title:'把海边挪进橱窗',voice:'window-slide',cols:2,rows:2,
      startTiles:[null,'fish','boat','shell'],targetTiles:['boat','fish','shell',null],
      brief:'先看看小船和贝壳该去哪里。每次只能向旁边的空格滑。'},
    {type:'spot',title:'两扇海景窗的变化',left:['boat','shell','leaf','moon','fish','star'],
      right:['boat','shell','flower','moon','fish','heart'],differences:[2,5],brief:'仔细看看两扇窗，找出两处不同。'},
    {type:'layers',title:'小兔身旁的玻璃贴画',voice:'fresh-layers',elements:['flower','rabbit','leaf'],targetOrder:[2,0,1],
      brief:'看哪片叶和哪朵花被挡住，把三张贴画按前后叠起来。'},
    {type:'pattern',title:'接好星月窗边饰',voice:'pattern-gap',cycle:['star','moon','moon'],
      series:['star','moon','moon','star','moon'],gapIndex:4,answer:'moon',choices:['flower','moon','star'],
      brief:'对照窗框两端的星月花边，看看中间缺了哪一块。'},
    {type:'ribboncut',title:'给三扇窗配挂绳',voice:'ribbon-cut',units:8,orderLengths:[2,3,3],ribbonColor:'#9dbeb4',
      brief:'对照挂绳小样，剪出两条一样长的和一条短一些的。'},
    {type:'mirror',title:'补好另一半花玻璃',voice:'fresh-mirror',cols:3,rows:2,sourceCells:[0,4,5],
      brief:'找准镜线另一边的格子，补全玻璃上的花纹。'},
    {type:'commands',title:'摆好小车的送货路线',voice:'fresh-commands',cols:3,rows:3,start:6,end:2,blocked:[4,5],maxCommands:4,initialCommands:['up'],
      brief:'从左下角出发，绕过树，把小车开到星星旁。'},
    {type:'hide',title:'撤展时收走了什么',shown:['shell','boat','tree','rabbit'],hiddenIndex:2,choices:['fish','tree','flower'],
      brief:'看清柜上的四件展品，准备好再找收走的那一件。'},
    {type:'sequence',title:'橱窗晚灯依次亮',guidedSequence:false,colors:['yellow','blue','green','coral'],
      sequence:['blue','coral','green','blue'],brief:'先看哪几盏灯先后亮起，再照着点。'},
    {type:'windowslide',title:'借一格摆好小花园',voice:'window-slide',cols:3,rows:2,
      startTiles:[null,'star','flower','tree','heart','leaf'],targetTiles:['tree','flower','leaf','heart','star',null],
      brief:'把花园摆成小样。每滑一下，下一片可以去的空格也会挪动。'},
    {type:'care',title:'星窗边小熊睡了',voice:'pillow',animal:'bear',lampColor:'#c8dac7',
      brief:'放好小枕头，给小熊盖被子，再关掉窗边的灯。'}
  ];
  const levels=rounds.map((round,index)=>{
    const stationIndex=Math.floor(index/5);
    return {id:day*20+index+1,day,index,theme,stationIndex,station:stations[stationIndex],voice:round.type,...round};
  });
  return {theme,stations,levels};
}
module.exports={slidesChapter};

},
"src/chapter-magnets.js":function(require,module,exports){
function magnetsChapter(day) {
  const theme = '月光磁力台';
  const stations = ['星标轨道', '磁片小屋', '双轨车间', '月台灯房'];
  const rounds = [
    {type:'moonmagnet', title:'把小车吸到星星', voice:'moon-magnet', trackSize:3,
      leftPoles:['red'], startPositions:[1], targetPositions:[0], brief:'车头是红圆点。用左边的磁铁，让小车向星星靠近。'},
    {type:'find', title:'收集轨旁的圆月票', target:'moon',
      items:['shell','moon','planet','moon','star','leaf'], brief:'看清月亮票的形状，把它们从轨道旁找出来。'},
    {type:'trace', title:'描好月台屋顶线', points:[[.09,.66],[.30,.28],[.50,.16],[.69,.30],[.90,.68]],
      brief:'沿亮点画过屋檐，画出月台的小屋顶。'},
    {type:'listen', title:'谁在轨道棚里等车', voice:'listen-duck', answer:'duck', choices:['cat','dog','duck'],
      brief:'听听是谁在棚里叫，再点点这位小客人。'},
    {type:'rotate', title:'扶正信号磁贴', icons:['lighthouse','fish','rocket'], rotations:[2,1,3],
      brief:'看上面的小图，点磁贴，把图案转正。'},
    {type:'memory', title:'车票找同伴', cards:['satellite','kite','kite','satellite'],
      brief:'卫星票和风筝票各有一对，把一样的找出来。'},
    {type:'sort', title:'整理站长的抽屉', categories:['toy','clothes'],
      items:[{icon:'hat',category:'clothes'},{icon:'kite',category:'toy'},{icon:'sock',category:'clothes'},{icon:'train',category:'toy'}],
      brief:'把站长的衣物放进衣篮，把玩具放进玩具篮。'},
    {type:'clean', title:'擦开灯房的一扇窗', picture:'block-castle', patches:7,
      brief:'擦去玻璃上的雾，看看灯房外的积木城堡。'},
    {type:'order', title:'星球徽章排队', icon:'planet', sizes:[37+2*(10-5*8/18),37,37+(10-5*8/18)],
      brief:'先点最小的星球徽章，再找大一点的。'},
    {type:'moonmagnet', title:'两辆小车各自到站', voice:'moon-magnet', trackSize:4,
      leftPoles:['red','blue'], startPositions:[1,2], targetPositions:[3,0],
      brief:'看看两辆车朝左的磁极，一次用磁，两辆车会往不同的方向走。'},
    {type:'bridge', title:'把站台踏板合上', targets:['square','triangle','circle','star'],
      items:['star','circle','square','triangle'], brief:'照着站台上空位的轮廓，给每个空位配一块踏板。'},
    {type:'spot', title:'找出行李牌哪里变了', left:['hat','train','moon','kite','shell','rocket'],
      right:['hat','boat','moon','kite','star','rocket'],differences:[1,4],
      brief:'从两块行李板上，找出变了图案的那两对。'},
    {type:'layers', title:'灯房窗前的布景', voice:'fresh-layers', elements:['rabbit','leaf','flower'],targetOrder:[1,0,2],
      brief:'看哪一片挡住哪一片，照着小样叠好三层布景。'},
    {type:'pattern', title:'补上车棚的磁贴花边', voice:'pattern-gap', cycle:['rocket','train','boat'],
      series:['rocket','train','boat','rocket','boat'],gapIndex:4,answer:'train',choices:['boat','rocket','train'],
      brief:'看火箭、火车和小船怎样轮流排，把中间空着的磁贴补好。'},
    {type:'puzzle', title:'拼好车窗外的风景', voice:'puzzle-challenge', picture:'picnic',cols:3,rows:2,
      pieces:[3,5,2,0,4,1],referenceMode:'on-demand',guideOpacity:.12*(1-14/18),
      brief:'看看完整图，对照野餐布和草地的边缘，把车窗画拼好。'},
    {type:'commands', title:'小车绕树去送灯', voice:'fresh-commands',cols:3,rows:3,start:6,end:2,blocked:[4,7],maxCommands:4,initialCommands:['up'],
      brief:'看好树和星星的位置，安排小车出发的方向。'},
    {type:'hide', title:'灯房里少了哪件东西', shown:['lighthouse','train','apple','kite'],hiddenIndex:1,choices:['boat','kite','train'],
      brief:'看好站长拿出来的四样东西，准备好了再猜少了哪件。'},
    {type:'sequence', title:'月台的四声灯号',guidedSequence:false,colors:['coral','green','blue','yellow'],
      sequence:['green','blue','green','yellow'],brief:'先看完灯号，再按刚才的顺序把灯点亮。'},
    {type:'moonmagnet', title:'借挡块把两车对齐',voice:'moon-magnet',trackSize:4,leftPoles:['red','blue'],
      startPositions:[1,1],targetPositions:[2,1], brief:'有一辆要先停在挡块旁，等另一辆走到合适的位置，再一起回到星星上。'},
    {type:'care',title:'月台小熊下班啦',voice:'pillow',animal:'bear',lampColor:'#b6c1d2',
      brief:'帮小熊放好枕头，盖上被子，熄掉月台的晚安灯。'}
  ];
  const levels = rounds.map((round,index) => {
    const stationIndex=Math.floor(index/5);
    return {id:day*20+index+1,day,index,theme,stationIndex,station:stations[stationIndex],voice:round.type,...round};
  });
  return {theme,stations,levels};
}
module.exports = {magnetsChapter};

},
"src/chapter-gears.js":function(require,module,exports){
function gearsChapter(day){
  const theme='齿轮花园',stations=['向阳花窗','园丁工具棚','温室灌溉台','夜开花房'];
  const rounds=[
    {type:'geartrain',voice:'gear-train',title:'转开第一扇花窗',startAngles:[0,1],driveWheels:[0],flowerWheels:[1],clutch:false,
      brief:'点左边有把手的齿轮，看右边的花朝着另一边转，直到花朵碰到小太阳。'},
    {type:'find',title:'捡回风吹落的花牌',target:'flower',items:['tree','flower','leaf','flower','strawberry'],
      brief:'叶子和果实先留下，把落下来的花朵牌找回来。'},
    {type:'bridge',title:'搭好花园门前的小桥',targets:['heart','circle','square'],items:['circle','square','heart'],
      brief:'三块桥板花纹不同，看好空位里的形状，把桥板搭稳。'},
    {type:'trace',title:'给藤架牵一根弯线',points:[[.10,.68],[.30,.47],[.44,.24],[.67,.27],[.85,.51]],
      brief:'从第一颗星走到藤架顶，再往下拐，带着藤蔓爬过架子。'},
    {type:'rotate',title:'扶正风里的路标',icons:['rabbit','lighthouse','kite'],rotations:[3,2,1],
      brief:'风吹歪了园丁的三张指示牌，对照上面的小图把它们转正。'},
    {type:'order',title:'把浇水的壶嘴排齐',icon:'springdrop',sizes:[36+2*(10-5*5/18),36,36+(10-5*5/18)],
      brief:'壶嘴滴下的水珠大小不一样。先点最小的，再一点点往大排。'},
    {type:'spot',title:'谁把花名牌交换了',left:['flower','kite','leaf','rabbit','heart','moon'],
      right:['flower','kite','strawberry','rabbit','heart','star'],differences:[2,5],
      brief:'把两排花名牌一对一比，找出被换走图案的两对。'},
    {type:'printmask',voice:'studio-print',title:'盖出工具棚的三叶标记',cols:2,rows:2,plates:[[0,1],[2],[3],[1,3]],targetCells:[0,1,2],
      brief:'对照小样选印章，印出三个有颜色的格子，把右下角留白。'},
    {type:'memory',title:'收好成对的种球袋',cards:['mushroom','springdrop','springdrop','mushroom'],
      brief:'记住蘑菇和水滴的位置，把同图的袋签找成两对。'},
    {type:'geartrain',voice:'gear-train',title:'三只轮子送两朵花',startAngles:[0,2,2],driveWheels:[0,1],flowerWheels:[1,2],clutch:false,
      brief:'两个轮子上都开着花。点带把手的轮子，让两朵花一块儿对准各自的小太阳。'},
    {type:'glide',voice:'ice-glide',title:'企鹅滑过冻住的浅池',cols:3,rows:3,rocks:[4],start:0,end:8,
      brief:'池水冻住了，企鹅会一直滑到边上。借两条池岸拐到星星那里。'},
    {type:'ribboncut',voice:'ribbon-cut',title:'给花枝扎三个支架',units:7,orderLengths:[1,4,2],ribbonColor:'#d29a74',
      brief:'三根支架需要短、中、长三段绑带，照着样带选剪口。'},
    {type:'pattern',voice:'pattern-gap',title:'温室花砖少了一块',cycle:['springdrop','flower','leaf'],
      series:['springdrop','flower','leaf','flower','leaf'],gapIndex:3,answer:'springdrop',choices:['leaf','flower','springdrop'],
      brief:'水滴、花和叶子轮流出现；中间缺了一块，看看两边再补上。'},
    {type:'pour',voice:'spring-pour',title:'三杯露水留到明天',capacities:[5,3,2],startWater:[2,1,2],goalWater:[1,3,1],
      brief:'一只杯子倒到另一只满了就停，试着让三处水面一起碰到刻线。'},
    {type:'puzzle',voice:'puzzle-challenge',title:'装回温室水车画',picture:'spring-wheel',cols:3,rows:2,pieces:[2,4,1,5,0,3],
      referenceMode:'on-demand',guideOpacity:.12*(1-14/18),brief:'看过完整图，把水轮和两岸的线接起来，拼好六块画板。'},
    {type:'hide',title:'园丁把哪样装回包里',shown:['mushroom','leaf','shell','hat'],hiddenIndex:3,choices:['hat','leaf','heart'],
      brief:'记住园丁的四件东西，等你准备好了，再找装回包里的那件。'},
    {type:'seedsow',voice:'seed-sow',title:'让花籽绕一圈落床',startPits:[0,2,1,1],targetPits:[2,0,2,0],
      brief:'从选中的坑往前播，每坑落一颗。想想先拿哪一把，才能播成小样。'},
    {type:'sequence',title:'记住花房的关灯暗号',guidedSequence:false,colors:['yellow','green','coral','blue'],
      sequence:['yellow','green','blue','green'],brief:'看完小伙伴的示范，再把四下晚灯信号按顺序点出来。'},
    {type:'geartrain',voice:'gear-train',title:'让错开的花都向阳',startAngles:[0,2,1],driveWheels:[0,2],flowerWheels:[1,2],clutch:true,
      brief:'连着转时两朵花会错开。拉开右轮，分别调花，再看看它们有没有一起朝上。'},
    {type:'care',voice:'pillow',title:'花窗下的小兔晚安',animal:'rabbit',lampColor:'#d6c6a9',
      brief:'替小兔摆正枕头，轻轻盖被子，让花房的灯和它一起休息。'}
  ];
  return {theme,stations,levels:rounds.map((round,index)=>({id:day*20+index+1,day,index,theme,
    stationIndex:Math.floor(index/5),station:stations[Math.floor(index/5)],voice:round.type,...round}))};
}
module.exports={gearsChapter};

},
"src/chapter-bubbles.js":function(require,module,exports){
function bubblesChapter(day) {
  const theme='泡泡合成铺', stations=['泡圈柜台','彩虹试验桌','水纹印花室','星泡摇篮'];
  const rounds=[
    {type:'bubblemerge',title:'两颗小泡碰一碰',voice:'bubble-merge',bubbles:[1,1],targetTier:2,mergesNeeded:1,
      brief:'点一个小泡，再点挨着它的一样大的泡泡，看看它们变成什么。'},
    {type:'trace',title:'弯一把吹泡圈',points:[[.14,.80],[.37,.59],[.42,.25],[.68,.19],[.77,.50],[.50,.80]],
      brief:'从手柄开始，沿亮点绕出圆弧，画好一把吹泡圈。'},
    {type:'find',title:'给水滴瓶贴标签',target:'springdrop',items:['shell','springdrop','leaf','springdrop','heart','moon'],
      brief:'从混在一起的图案里，找出水滴形的标签。'},
    {type:'spot',title:'谁动了柜台的印章',left:['springdrop','duck','heart','shell'],right:['springdrop','duck','moon','shell'],differences:[2],
      brief:'两排印章只有一对不同，找一找它们藏在哪里。'},
    {type:'memory',title:'捞起成对的浮牌',cards:['springdrop','duck','duck','springdrop'],
      brief:'看看翻出的图案，把两张水滴牌和两张小鸭牌分别找齐。'},
    {type:'listen',title:'水盆边传来谁的声音',voice:'listen-dog',answer:'dog',choices:['cat','duck','dog'],
      brief:'听听叫声，给在水盆边等着的客人开门。'},
    {type:'rotate',title:'摆正三张吹泡说明图',icons:['duck','fish','lighthouse'],rotations:[3,2,3],
      brief:'看看小样的方向，把说明板上的三张图一张张摆正。'},
    {type:'order',title:'从小水滴排到大水滴',icon:'springdrop',sizes:[36+(10-5*7/18),36+2*(10-5*7/18),36],
      brief:'比较三个水滴印，从最小的一个开始点。'},
    {type:'bridge',title:'接通泡泡池的小桥',targets:['heart','triangle','circle','moon'],items:['moon','circle','heart','triangle'],
      brief:'看清泡泡池上四个空位的图案，把相同图案的桥板接好。'},
    {type:'bubblemerge',title:'借一颗中泡继续合',voice:'bubble-merge',bubbles:[1,1,2,1],targetTier:3,mergesNeeded:2,
      brief:'先让小泡长大，再看看托盘上新挨到一起的是哪两颗。'},
    {type:'pour',title:'给三个泡泡瓶分水',voice:'spring-pour',capacities:[5,4,2],startWater:[5,0,0],goalWater:[1,2,2],
      brief:'选一个瓶，再选要倒入的瓶，让水面分别停在标线上。'},
    {type:'pattern',title:'水滴瓶上的环形花带',voice:'pattern-gap',cycle:['springdrop','fish','shell'],
      series:['springdrop','fish','shell','springdrop','shell'],gapIndex:4,answer:'fish',choices:['shell','fish','springdrop'],
      brief:'跟着水滴、小鱼、贝壳的次序，补上中间空着的印花。'},
    {type:'ribboncut',title:'裁出三根瓶口系带',voice:'ribbon-cut',units:7,orderLengths:[2,3,2],ribbonColor:'#9cb9cd',
      brief:'照三张小样剪系带。中间的一段最长，两头一样长。'},
    {type:'domino',title:'把池底的小路接通',voice:'domino-chain',startMark:'fish',
      tiles:[['moon','springdrop'],['shell','fish'],['springdrop','shell']],
      brief:'从小鱼出发，选木片、转方向，接起来的两个图案要一样。'},
    {type:'puzzle',title:'浮起来的小船图',voice:'puzzle-challenge',picture:'boat',cols:3,rows:2,pieces:[5,2,4,1,0,3],
      referenceMode:'on-demand',guideOpacity:.12*(1-14/18),brief:'先看小船的样子，再照船帆和水纹把六片图拼好。'},
    {type:'hide',title:'水面上少了谁',shown:['springdrop','shell','fish','duck'],hiddenIndex:2,choices:['duck','boat','fish'],
      brief:'记住水面上的四种图案，准备好再藏。哪一种不见了？'},
    {type:'mirror',title:'补出水面另一侧的星光',voice:'fresh-mirror',cols:3,rows:2,sourceCells:[0,1,3,5],
      brief:'先看星星离镜线有多远，再把每一颗放到另一侧对应的位置。'},
    {type:'sequence',title:'池畔的彩灯口令',guidedSequence:false,colors:['coral','yellow','green','blue'],
      sequence:['blue','yellow','blue','green'],brief:'看灯光怎样一下一下亮起来，再照刚才的先后点亮它们。'},
    {type:'bubblemerge',title:'让四个小泡长成星泡',voice:'bubble-merge',bubbles:[1,1,1,1,2,2],targetTier:4,mergesNeeded:5,
      brief:'相邻同样大的泡泡可以合起来。给两边都留个同伴，看看最后会不会冒出一颗星泡。'},
    {type:'care',title:'吹泡铺的小兔睡了',voice:'pillow',animal:'rabbit',lampColor:'#a9d3cf',
      brief:'给收好泡泡的小兔送枕头、盖被子，再熄灯说晚安。'}
  ];
  return {theme,stations,levels:rounds.map((round,index)=>{
    const stationIndex=Math.floor(index/5);
    return {id:day*20+index+1,day,index,theme,stationIndex,station:stations[stationIndex],voice:round.type,...round};
  })};
}
module.exports={bubblesChapter};

},
"src/chapter-pond.js":function(require,module,exports){
function pondChapter(day){
 const theme='荷叶跳跳塘', stations=['第一片荷叶','青蛙渡口','芦苇观察站','月下归塘'];
 const rounds=[
  {type:'peghop',title:'一跳到花叶',voice:'peg-hop',cols:3,rows:1,frogs:[0,1],homePad:2,
   brief:'点左边的小青蛙，让它越过同伴，跳上开花的空叶。'},
  {type:'find',title:'把吹散的叶子捡回来',target:'leaf',items:['shell','leaf','springdrop','leaf','flower'],
   brief:'水滴和花朵先留下，把两片叶子找出来。'},
  {type:'trace',title:'沿着青蛙的跳线走',points:[[.10,.65],[.31,.27],[.53,.60],[.72,.32],[.91,.61]],
   brief:'从亮星开始，沿着一上一下的跳线连到岸边。'},
  {type:'sort',title:'分好渡口的行李',categories:['toy','clothes'],items:[{icon:'sock',category:'clothes'},{icon:'block',category:'toy'},{icon:'kite',category:'toy'},{icon:'shirt',category:'clothes'}],
   brief:'沿岸捡到的衣物和玩具混在一起。分进两个篮子再送回去。'},
  {type:'rotate',title:'扶正池塘木牌',icons:['duck','boat','mushroom'],rotations:[1,3,2],
   brief:'看看三块木牌上谁歪了，让船、鸭子和蘑菇都朝上。'},
  {type:'bridge',title:'搭一条木板浮桥',targets:['moon','square','triangle'],items:['triangle','moon','square'],
   brief:'浮桥空了三块，照着空位里的形状把桥板放回去。'},
  {type:'memory',title:'找回两对渡口徽章',cards:['boat','heart','heart','boat'],
   brief:'翻过渡船徽章，记住小船和爱心各自的伙伴。'},
  {type:'order',title:'池塘的三只小鸭',icon:'duck',sizes:[32+2*(10-5*7/18),32+(10-5*7/18),32],
   brief:'小鸭子要下水，从最小的开始，让它们按大小排队。'},
  {type:'spot',title:'看两岸的渡船旗',left:['duck','moon','leaf','boat','springdrop','fish'],right:['duck','moon','flower','boat','springdrop','shell'],differences:[2,5],
   brief:'两排渡船旗看起来很像，找出图案变了的两对。'},
  {type:'peghop',title:'沿一排荷叶连跳',voice:'peg-hop',cols:5,rows:1,frogs:[0,1,3],homePad:4,
   brief:'越过第一只同伴后不要停，找下一片空叶，一路跳到小花。'},
  {type:'layers',title:'藏在芦苇后的朋友',voice:'fresh-layers',elements:['duck','leaf','fish'],targetOrder:[2,0,1],
   brief:'看看哪一层被挡住了，照着小样摆好池塘布景。'},
  {type:'ribboncut',title:'给三艘叶船裁缆绳',voice:'ribbon-cut',units:8,orderLengths:[3,1,4],ribbonColor:'#80a993',
   brief:'码头的小样一长一短。找对两个剪口，让三段都能对上。'},
  {type:'pattern',title:'补上水纹木栏的花纹',voice:'pattern-gap',cycle:['leaf','leaf','springdrop'],series:['leaf','leaf','springdrop','leaf','springdrop'],gapIndex:4,answer:'leaf',choices:['springdrop','fish','leaf'],
   brief:'两片叶子接一滴水。看看缺口的两边，给中间补上花纹。'},
  {type:'domino',title:'摆好上岸路的路牌',voice:'domino-chain',startMark:'leaf',tiles:[['springdrop','fish'],['shell','leaf'],['shell','fish']],
   brief:'从叶子开始接路牌。翻一翻路牌，让相碰的两个图案一样。'},
  {type:'puzzle',title:'拼回码头的小船画',voice:'puzzle-challenge',picture:'boat',cols:3,rows:2,pieces:[1,4,2,0,5,3],referenceMode:'on-demand',guideOpacity:.12*(1-14/18),
   brief:'找船的边缘和水面的接线，拼好六块画。想看小船原来的样子，就点看完整图。'},
  {type:'hide',title:'哪件渡口信物藏起来了',shown:['boat','mushroom','moon','leaf'],hiddenIndex:2,choices:['leaf','moon','strawberry'],
   brief:'记好四件信物，准备好再藏起来。少的是哪一件？'},
  {type:'commands',title:'小车绕过芦苇送灯',voice:'fresh-commands',cols:3,rows:3,start:8,end:0,blocked:[4,1],maxCommands:4,initialCommands:['left'],
   brief:'第一步已经安排好，接着补方向。带着灯绕过树，送到星星旁。'},
  {type:'sequence',title:'听着水边灯号找家',guidedSequence:false,colors:['green','blue','coral','yellow'],sequence:['blue','green','yellow','blue'],
   brief:'先看岸边的灯怎样亮，轮到你时，把四下信号原样点回来。'},
  {type:'peghop',title:'换方向跳回花叶',voice:'peg-hop',cols:4,rows:3,frogs:[0,1,3,5,8],homePad:10,
   brief:'横着跳，也能竖着跳。先看看下一跳还要借哪只同伴，让最后一只留在花叶上。'},
  {type:'care',title:'芦苇小屋熄灯了',voice:'pillow',animal:'rabbit',lampColor:'#c5d3b6',
   brief:'小兔听了一晚蛙鸣，帮它放枕头、盖好被子，留一屋安静。'}
 ];
 return {theme,stations,levels:rounds.map((r,index)=>{const stationIndex=Math.floor(index/5);return {id:day*20+index+1,day,index,theme,stationIndex,station:stations[stationIndex],voice:r.type,...r};})};
}
module.exports={pondChapter};

},
"src/chapter-sieves.js":function(require,module,exports){
function sievesChapter(day){
  const theme='沙滩筛宝铺',stations=['潮线拾贝','遮阳棚下','沙纹印台','月光藏贝阁'];
  const rounds=[
    {type:'shellsieve',title:'小贝壳漏下来',voice:'shell-sieve',shells:[2,1,2,1],panTargets:[2,1],
      brief:'让两枚小贝壳一起穿过筛孔，看看留在原盘里的是什么。'},
    {type:'find',title:'潮线里的扇贝',target:'shell',items:['shell','leaf','fish','shell','springdrop'],
      brief:'退潮后，哪些是扇贝？把它们从水滴、小鱼和叶子中找出来。'},
    {type:'trace',title:'追着浪尖描沙纹',points:[[.11,.65],[.27,.26],[.43,.52],[.63,.21],[.86,.58]],
      brief:'从第一颗星星出发，不抬手也能画出一条有两座浪尖的线。'},
    {type:'bridge',title:'走过潮沟的小桥',targets:['triangle','heart','square'],items:['square','triangle','heart'],
      brief:'沙沟里的桥少了三块。对准各自的图案，把三块桥板搭回去。'},
    {type:'order',title:'给扇贝排展位',icon:'shell',sizes:[38+2*(10-5*4/18),38+(10-5*4/18),38],
      brief:'三枚扇贝按大小展出，先点最小的，再点中等的和最大的。'},
    {type:'listen',title:'棚外是谁在叫',choices:['duck','cat','rabbit'],answer:'duck',voice:'listen-duck',
      brief:'有位小客人在帘子外叫，听声音把它找出来。'},
    {type:'layers',title:'沙滩剪影的前和后',voice:'fresh-layers',elements:['shell','boat','leaf'],targetOrder:[1,2,0],
      brief:'一张剪影挡住另一张。对照小图，从最后面的那张开始叠。'},
    {type:'rotate',title:'扶起海风吹歪的路牌',icons:['lighthouse','boat','fish'],rotations:[2,3,1],
      brief:'棚外的方向牌吹歪了，把灯塔、小船和小鱼都转正。'},
    {type:'memory',title:'配好沙滩上的鞋印牌',cards:['hat','shell','shell','hat'],
      brief:'翻出一顶帽子或一枚扇贝，记住它，再找到另一张同图的牌。'},
    {type:'shellsieve',title:'把漏下来的再筛一次',voice:'shell-sieve',shells:[1,3,2,1,3],panTargets:[3,2,1],
      brief:'先留住大贝壳，再选漏到第二盘的贝壳筛一次，让每盘都和样品一样。'},
    {type:'printmask',title:'给筛宝铺印一枚角章',voice:'studio-print',cols:2,rows:2,plates:[[0],[0,2],[3],[1,3]],targetCells:[0,2,3],
      brief:'印出来要像角章：左边两格和右下角有颜色，右上角要留白。'},
    {type:'pattern',title:'潮池缎带漏了一格',voice:'pattern-gap',cycle:['shell','fish','star'],
      series:['shell','fish','star','fish','star'],gapIndex:3,answer:'shell',choices:['fish','shell','star'],
      brief:'扇贝、小鱼和星星在缎带上轮流出现，观察两边补上中间的空位。'},
    {type:'framephoto',title:'拍一张鱼和贝壳的竖照',voice:'camera-frame',cols:4,rows:3,frame:[2,1],startFrame:[0,0],rotatable:true,
      subjects:['boat','duck','fish',null,'leaf',null,'shell',null,'shell','hat','heart','boat'],wanted:['fish','shell'],
      brief:'小鱼和扇贝在上下两格。转动相框，把它们一起拍下。'},
    {type:'hide',title:'哪块招牌收进了棚',shown:['fish','lighthouse','shell','boat'],hiddenIndex:1,choices:['shell','lighthouse','moon'],
      brief:'先记好四块海边的招牌，准备好了再盖住，猜哪一块被收走了。'},
    {type:'puzzle',title:'还原岸边的灯塔',voice:'puzzle-challenge',picture:'lighthouse',cols:3,rows:2,pieces:[4,1,5,2,0,3],
      referenceMode:'on-demand',guideOpacity:.12*(1-14/18),brief:'找找塔身和岸边的线，把六片接成完整的灯塔图。'},
    {type:'commands',title:'运贝小车进藏贝阁',voice:'fresh-commands',cols:3,rows:3,start:3,end:5,blocked:[4,6],maxCommands:4,initialCommands:['up'],
      brief:'小车的路被树挡住了，看看上面的空路，排好方向把贝壳送到星星边。'},
    {type:'domino',title:'连起藏贝箱的图案锁',voice:'domino-chain',startMark:'shell',tiles:[['boat','moon'],['fish','shell'],['moon','fish']],
      brief:'从贝壳图案出发，看露出的牌尾，把三张牌接好。'},
    {type:'sequence',title:'沿潮线亮起的四盏灯',guidedSequence:false,colors:['green','coral','blue','yellow'],sequence:['coral','blue','yellow','blue'],
      brief:'先看清四下灯光，关灯后照着刚才的顺序点亮它们。'},
    {type:'shellsieve',title:'让四盘贝壳各就各位',voice:'shell-sieve',shells:[3,1,4,2,1,3],panTargets:[4,2,3,1],
      brief:'中等和小贝壳先落到空盘，接下来两盘都还要再筛。按样品留下四种大小。'},
    {type:'care',title:'在海浪声里说晚安',voice:'pillow',animal:'rabbit',lampColor:'#a4c3c9',
      brief:'替小兔放枕头、盖被子，轻轻熄灯，让沙滩的铺子也休息。'}
  ];
  return {theme,stations,levels:rounds.map((r,index)=>({id:day*20+index+1,day,index,theme,stationIndex:Math.floor(index/5),station:stations[Math.floor(index/5)],voice:r.type,...r}))};
}
module.exports={sievesChapter};

},
"src/chapter-cakes.js":function(require,module,exports){
function cakesChapter(day){
  const theme='翻翻点心车',stations=['开张小窗口','草莓备料台','点心包装桌','月下外卖车'];
  const rounds=[
    {type:'cakeflip',title:'上下换个位置',voice:'cake-flip',cakes:['leaf','heart'],order:['heart','leaf'],
      brief:'小样上面是爱心。点最下面的铲子，把两片点心一起翻过来。'},
    {type:'find',title:'挑出鲜红的草莓',target:'strawberry',items:['apple','strawberry','flower','strawberry','leaf','strawberry'],
      brief:'小车要做草莓夹心。从备料盘里挑出草莓，把苹果留下。'},
    {type:'order',title:'小蛋糕排队进盒',icon:'cupcake',sizes:[35+(10-5*2/18),35+2*(10-5*2/18),35],
      brief:'小盒放小蛋糕，大盒放大蛋糕。从最小的点起。'},
    {type:'trace',title:'给蛋糕挤上奶油花边',points:[[.10,.54],[.24,.24],[.44,.60],[.62,.31],[.82,.51]],
      brief:'从亮星星开始，顺着高低起伏的点连一条奶油花边。'},
    {type:'share',title:'给窗口的伙伴送点心',recipients:['duck','bear','rabbit'],needs:[1,1,2],gifts:['cupcake','cupcake','cupcake','cupcake'],
      brief:'看看三个盘子上的圆点，让每位客人都拿够自己要的点心。'},
    {type:'spot',title:'两份菜单哪里改了',left:['heart','strawberry','leaf','star'],right:['heart','apple','leaf','star'],differences:[1],
      brief:'一张菜单换了水果口味，对照另一张找出变了的那一对。'},
    {type:'memory',title:'找成对的装饰纸签',cards:['cupcake','leaf','leaf','cupcake'],
      brief:'记得蛋糕和叶子的纸签在哪里吗？给它们各找一个同伴。'},
    {type:'rotate',title:'把歪掉的取餐牌扶正',icons:['cupcake','rabbit','duck'],rotations:[1,2,3],
      brief:'取餐牌歪向了不同方向。让小蛋糕和客人都站正。'},
    {type:'balance',title:'称出一样重的一包点心',target:6,weights:[2,4],
      brief:'看看左边的点心有多重，给右边配上砝码，再点称好了。'},
    {type:'cakeflip',title:'把星星从底下翻上来',voice:'cake-flip',cakes:['heart','leaf','star'],order:['star','heart','leaf'],
      brief:'三张饼只翻一次还不够。试试把上面两张翻过来，再看最大的铲子能做什么。'},
    {type:'printmask',title:'给包装纸印个斜角',voice:'studio-print',cols:2,rows:2,plates:[[1,3],[0],[0,3],[2]],targetCells:[0,2,3],
      brief:'让左上、左下、右下都有颜色，右上留白。想想哪两枚章能拼出小样。'},
    {type:'pattern',title:'补好封盒贴纸的花边',voice:'pattern-gap',cycle:['heart','strawberry','cupcake'],series:['heart','strawberry','heart','strawberry','cupcake'],gapIndex:2,answer:'cupcake',choices:['cupcake','heart','strawberry'],
      brief:'爱心、草莓、蛋糕轮流来。看看缺口两边，补上中间少的贴纸。'},
    {type:'ribboncut',title:'给长短餐盒剪扎带',voice:'ribbon-cut',units:8,orderLengths:[2,5,1],ribbonColor:'#d49db1',
      brief:'最长的扎带放在中间，最短的留到最后。照小样找切口再剪。'},
    {type:'framephoto',title:'给来取点心的伙伴合影',voice:'camera-frame',cols:4,rows:3,frame:[2,1],startFrame:[0,0],rotatable:true,
      subjects:['hat','bear','cupcake',null,'leaf','cat','rabbit','duck','heart','leaf','penguin','star'], wanted:['rabbit','penguin'],
      brief:'小兔和企鹅上下挨着。挪一挪、转一转相框，只拍到它们两个。'},
    {type:'puzzle',title:'拼出外卖要送去的草地',voice:'puzzle-challenge',picture:'picnic',cols:3,rows:2,pieces:[5,0,2,4,1,3],referenceMode:'on-demand',guideOpacity:.12*(1-14/18),
      brief:'野餐邀请画分成了六块。沿着草地和餐布的线索，把地点拼出来。'},
    {type:'hide',title:'哪件备餐物被收进盒里',shown:['apple','cupcake','strawberry','hat'],hiddenIndex:1,choices:['hat','cupcake','star'],
      brief:'看看台上的四样东西。准备好就盖住，找出伙伴收走的那件。'},
    {type:'commands',title:'绕开树送到野餐桌',voice:'fresh-commands',cols:3,rows:3,start:7,end:1,blocked:[4,3],maxCommands:4,initialCommands:['right'],
      brief:'小车要绕开树，从右边给星星送点心。排好方向后让它出发。'},
    {type:'sequence',title:'记住打烊前的车灯信号',guidedSequence:false,colors:['yellow','blue','coral','green'],sequence:['yellow','coral','green','yellow'],
      brief:'先仔细看车灯亮起的四下信号，轮到你时照着点亮。'},
    {type:'cakeflip',title:'翻出四层夜宵小样',voice:'cake-flip',cakes:['leaf','heart','star','flower'],order:['flower','heart','star','leaf'],
      brief:'中间的图案看着已经一样了，上下却相反。试着先挪开它们，再整叠翻回去。'},
    {type:'care',title:'餐车收摊说晚安',voice:'pillow',animal:'rabbit',lampColor:'#ecc0ac',brief:'餐车忙完啦。帮小兔摆枕头，盖好被子，让小灯也歇一歇。'}
  ];
  return {theme,stations,levels:rounds.map((r,index)=>({id:day*20+index+1,day,index,theme,stationIndex:Math.floor(index/5),station:stations[Math.floor(index/5)],voice:r.type,...r}))};
}
module.exports={cakesChapter};

},
"src/chapter-beds.js":function(require,module,exports){
function bedsChapter(day){
  const theme='花圃配色师',stations=['小径入口','种苗展台','花窗长廊','落日花房'];
  const rounds=[
    {type:'flowerbeds',voice:'flower-beds',title:'给隔壁种一朵不同的花',cols:2,seeds:2,fixed:[1,0],brief:'看看左边定好的圆瓣花。给旁边的泥地挑一朵不一样的花。'},
    {type:'find',title:'开园先领小花签',target:'flower',items:['leaf','flower','springdrop','flower','shell','leaf'],brief:'把写着花朵的签子都挑出来，叶子和水滴先留下。'},
    {type:'trace',title:'给小花接滴水管',points:[[.10,.31],[.32,.30],[.32,.63],[.65,.64],[.80,.43]],brief:'从第一颗星开始描，带着水管拐两个弯，把水引到花丛。'},
    {type:'bridge',title:'花坛前的独木桥',targets:['circle','heart','triangle'],items:['heart','circle','triangle'],brief:'花坛前的桥缺了三块。看看空位上的花纹，再放上同样的桥板。'},
    {type:'sort',title:'把游园用品送回篮子',categories:['clothes','toy'],items:[{icon:'hat',category:'clothes'},{icon:'kite',category:'toy'},{icon:'sock',category:'clothes'},{icon:'train',category:'toy'}],brief:'帽子、袜子放进衣物篮，风筝和火车放到玩具篮。'},
    {type:'rotate',title:'扶正苗床的三张插牌',icons:['flower','strawberry','mushroom'],rotations:[2,1,3],brief:'风把花苗和果苗的牌子吹歪了。对着小图，转到正方向。'},
    {type:'order',title:'果苗的大小标本',icon:'strawberry',sizes:[39+(10-5*6/18),39+2*(10-5*6/18),39],brief:'比较三颗草莓标本，先点最小的，再从小到大点完。'},
    {type:'spot',title:'哪两张苗圃目录印错了',left:['flower','mushroom','leaf','springdrop','hat','star'],right:['heart','mushroom','leaf','moon','hat','star'],differences:[0,3],brief:'一对一比较印好的目录，把两处不一样的图案都指出来。'},
    {type:'memory',title:'给育苗盆找一对标签',cards:['flower','hat','hat','flower'],brief:'翻开标签，给花朵和遮阳帽各找一张一模一样的。'},
    {type:'flowerbeds',voice:'flower-beds',title:'隔着角可以种一样的',cols:2,seeds:2,fixed:[2,0,0,0],brief:'四块地里有一块已经开花。隔着角可以一样，挨一条边的花要不一样。'},
    {type:'seedsow',voice:'seed-sow',title:'分一圈花籽再分一圈',startPits:[2,0,1,3],targetPits:[0,2,3,1],brief:'点一坑花籽，顺着箭头每坑送一颗，让泥坑里的花籽和小样对上。'},
    {type:'printmask',voice:'studio-print',title:'给花盆印一枚嫩芽章',cols:2,rows:2,plates:[[0,3],[1],[2,3],[0,2]],targetCells:[0,1,3],brief:'小样的左下角是空的。选两枚印章，印出其余三个彩格。'},
    {type:'pattern',voice:'pattern-gap',title:'花窗上少了一片叶',cycle:['flower','leaf','leaf'],series:['flower','leaf','leaf','flower','leaf'],gapIndex:4,answer:'leaf',choices:['leaf','springdrop','flower'],brief:'一朵花配两片叶子。看看中间空出来的位置，补上缺的那一片。'},
    {type:'framephoto',voice:'camera-frame',title:'把花窗的小客人拍进相框',cols:4,rows:3,frame:[2,1],startFrame:[2,0],rotatable:true,subjects:['tree','star','duck','moon','flower','leaf','boat','shell','rabbit','fish','kite','hat'],wanted:['flower','rabbit'],brief:'小兔坐在花朵下方。转动相框，把它俩一起拍下。'},
    {type:'puzzle',voice:'puzzle-challenge',title:'拼回花园里的小路',picture:'garden',cols:3,rows:2,pieces:[3,1,4,0,5,2],referenceMode:'on-demand',guideOpacity:.12*(1-14/18),brief:'看看完整的花园画，再对着边缘拼好六块，把画挂在花房。'},
    {type:'hide',title:'花房关门前少了谁',shown:['flower','strawberry','hat','duck'],hiddenIndex:2,choices:['shell','hat','duck'],brief:'先记住花房门口的四样东西，等你点准备好，再猜猜少了谁。'},
    {type:'pour',voice:'spring-pour',title:'给三杯花露留下刻线',capacities:[5,3,2],startWater:[5,0,0],goalWater:[4,1,0],brief:'选一杯花露，再点接水的杯子，让三只杯子的水位分别对上自己的线。'},
    {type:'sequence',title:'记住花房闭园的灯号',guidedSequence:false,colors:['blue','yellow','green','coral'],sequence:['green','blue','yellow','coral'],brief:'先看小伙伴点完四下花房灯，再照着刚才的次序点回来。'},
    {type:'flowerbeds',voice:'flower-beds',title:'给两排花圃选邻居',cols:3,seeds:3,fixed:[1,0,2,0,0,0],brief:'两头的花已经定好。中间一块同时挨着两种花，想想它还可以种哪一种。'},
    {type:'care',voice:'pillow',title:'园丁小兔收好花铲啦',animal:'rabbit',lampColor:'#d0c9ae',brief:'给小兔摆好枕头、盖上被子。轻轻关灯，让它歇一会。'}
  ];
  return {theme,stations,levels:rounds.map((r,index)=>({id:day*20+index+1,day,index,theme,stationIndex:Math.floor(index/5),station:stations[Math.floor(index/5)],voice:r.type,...r}))};
}
module.exports={bedsChapter};

},
"src/chapter-bays.js":function(require,module,exports){
function baysChapter(day){
  const theme='彩溪连连湾',stations=['旗边浅滩','水纹小亭','转弯小码头','芦苇夜湾'];
  const rounds=[
    {type:'colorbay',title:'让旗边的水接起来',voice:'color-bay',cols:3,tones:2,waters:[1,2,2],flag:0,brief:'小旗在蓝水里。点绿叶水，让旁边相连的两格也流进小湾。'},
    {type:'find',title:'取出漂到浅滩的小船',target:'boat',items:['duck','boat','fish','boat','leaf','boat'],brief:'沿着浅滩找找，点出每一艘漂到这里的小船。'},
    {type:'clean',title:'擦开船亭的雾窗',picture:'spring-wheel',patches:5,brief:'船亭的窗蒙着雾。用手擦开，看看水边的大水车。'},
    {type:'trace',title:'顺着弯河放纸船',points:[[.09,.34],[.29,.30],[.44,.67],[.67,.70],[.86,.41]],brief:'沿着亮星星划过河弯，先往下拐，再回到岸边。'},
    {type:'sort',title:'收好游船等候处的物品',categories:['toy','clothes'],items:[{icon:'train',category:'toy'},{icon:'shirt',category:'clothes'},{icon:'sock',category:'clothes'},{icon:'block',category:'toy'}],brief:'衣服和玩具不能放错。看看篮子上的标志，再把四件物品送回家。'},
    {type:'rotate',title:'把亭柱上的景物牌扶正',icons:['boat','duck','tree'],rotations:[3,1,2],brief:'三个景物牌歪向不同方向，看看图标，转正它们。'},
    {type:'order',title:'小鱼排队过浅水',icon:'fish',sizes:[38+2*(10-5*6/18),38+(10-5*6/18),38],brief:'小鱼准备过浅滩，先找最小的一条，再找稍大的和最大的。'},
    {type:'memory',title:'凑齐一双船票印记',cards:['springdrop','boat','boat','springdrop'],brief:'翻看船票背面的记号，把两艘船和两滴水各自配成一对。'},
    {type:'spot',title:'核对换了两面旗的船队',left:['boat','leaf','duck','heart','fish','star'],right:['boat','leaf','shell','heart','fish','moon'],differences:[2,5],brief:'从两幅船旗图里找出换了图案的两对。'},
    {type:'colorbay',title:'沿绿水转过小弯',voice:'color-bay',cols:3,tones:3,waters:[1,2,2,2,2,3],flag:0,brief:'小旗还没挨着金星水。先找小湾能接进来的水色，再看看湾边碰到了谁。'},
    {type:'peghop',title:'小青蛙拐弯去巡湾',voice:'peg-hop',cols:3,rows:3,frogs:[0,1,5],homePad:8,brief:'先看看哪两只同伴能帮你转弯，沿荷叶跳到右下的小花旁。'},
    {type:'pattern',title:'码头栏杆漏了一枚船牌',voice:'pattern-gap',cycle:['boat','leaf','shell'],series:['boat','leaf','shell','leaf','shell'],gapIndex:3,answer:'boat',choices:['leaf','shell','boat'],brief:'小船、叶子、贝壳反复出现，补上中间缺的一枚。'},
    {type:'framephoto',title:'给码头两位船客拍照',voice:'camera-frame',cols:4,rows:3,frame:[2,1],startFrame:[0,1],rotatable:true,
      subjects:['leaf','boat','duck','star','heart','hat','fish','rabbit','shell','kite','tree','moon'],wanted:['duck','fish'],brief:'小鸭和鱼是这次的船客。把相框挪到它们身边，竖起来正好一起入镜。'},
    {type:'pour',title:'留下三杯做水纹观察的溪水',voice:'spring-pour',capacities:[6,4,2],startWater:[6,0,0],goalWater:[2,2,2],brief:'先选有水的杯子，再点接水的杯子，照刻线给三只杯子各留一些溪水。'},
    {type:'puzzle',title:'拼回航道边的灯塔',voice:'puzzle-challenge',picture:'lighthouse',cols:3,rows:2,pieces:[3,5,1,4,2,0],referenceMode:'on-demand',guideOpacity:.12*(1-14/18),brief:'看灯塔和海岸交接的地方，拼回六片画。要找线索时可以看完整图。'},
    {type:'hide',title:'哪样行李离开了小码头',shown:['shell','boat','hat','leaf'],hiddenIndex:2,choices:['shell','hat','springdrop'],brief:'看看四件行李，准备好再藏起来，指出不见的那件。'},
    {type:'domino',title:'把夜湾浮标接成一串',voice:'domino-chain',startMark:'boat',tiles:[['shell','leaf'],['heart','boat'],['heart','shell']],brief:'从小船图案开始，选牌再转好方向，把相同的图案接在一起。'},
    {type:'sequence',title:'记住巡湾小艇的四下灯号',guidedSequence:false,colors:['yellow','green','blue','coral'],sequence:['green','yellow','coral','blue'],brief:'先看巡湾灯一盏一盏亮起来，再按顺序点回这四个灯号。'},
    {type:'colorbay',title:'把隔开的水湾连成一片',voice:'color-bay',cols:4,tones:3,waters:[1,2,2,3,3,1,3,2,3,1,2,1],flag:0,brief:'隔着别的水色，远处的小湾还接不进来。沿小旗的湾边换色，绕过河弯，连起整片水。'},
    {type:'care',title:'夜湾船屋关灯了',voice:'pillow',animal:'rabbit',lampColor:'#a4d4d0',brief:'小兔要在船屋睡了，放好枕头，盖上被子，轻轻关灯。'}
  ];
  return {theme,stations,levels:rounds.map((r,index)=>({id:day*20+index+1,day,index,theme,stationIndex:Math.floor(index/5),station:stations[Math.floor(index/5)],voice:r.type,...r}))};
}
module.exports={baysChapter};

},
"src/chapter-routes.js":function(require,module,exports){
function routesChapter(day){
 const theme='一笔送星邮局',stations=['邮局柜台','晨星收发室','山坡转运站','最后一班邮车'];
 const rounds=[
  {type:'starroute',voice:'star-route',title:'第一封信送到隔壁',posts:[[632,364],[986,364]],roads:[[0,1]],startPost:0,
   brief:'小邮筒和隔壁的星站之间有封信，点点星站，把信带过去。'},
  {type:'find',title:'挑出盖好星章的信',target:'star',items:['moon','heart','star','kite','star','flower'],
   brief:'只有星星图案的信要搭晨班车，把它们挑出来。'},
  {type:'bridge',title:'修好投递员的小桥',targets:['triangle','circle','heart'],items:['circle','heart','triangle'],
   brief:'过河小桥少了三块。看看空位的花纹，配上三块桥板。'},
  {type:'trace',title:'描好山坡的邮线',points:[[.10,.70],[.29,.49],[.44,.64],[.61,.33],[.86,.22]],
   brief:'从河湾沿着星点走。描过小坡，再一路上到山口。'},
  {type:'printmask',voice:'studio-print',title:'给挂号信盖两格邮戳',cols:2,rows:2,plates:[[0],[1,3],[2,3]],targetCells:[1,3],
   brief:'挂号信要盖一道竖印。右边两格有颜色，左边两格要留白。'},
  {type:'order',title:'按大小装好邮车车轮',icon:'star',sizes:[37+2*(10-5*5/18),37+(10-5*5/18),37],
   brief:'把印在邮车轮上的星形标记从小到大点一遍。'},
  {type:'spot',title:'核对改了收件人的标签',left:['leaf','hat','kite','boat','duck','moon'],right:['leaf','shell','kite','boat','duck','heart'],differences:[1,5],
   brief:'对照两列标签，今天有两对收件图案变了。'},
  {type:'rotate',title:'摆正晨班车的标牌',icons:['hat','train','lighthouse'],rotations:[1,2,3],
   brief:'三张快递标牌朝向不同，把帽子、火车和灯塔转正。'},
  {type:'memory',title:'配齐同图的挂号牌',cards:['hat','boat','boat','hat'],
   brief:'每份挂号信都配有两张同图小牌，翻一翻，找到每张的另一半。'},
  {type:'starroute',voice:'star-route',title:'绕一圈送回邮局',posts:[[604,415],[805,298],[1008,415]],roads:[[0,1],[1,2],[2,0]],startPost:0,
   brief:'三条路各有一封信。绕着三角星站走一圈，最后可以回到邮筒。'},
  {type:'domino',voice:'domino-chain',title:'接通转运站的木牌',startMark:'kite',tiles:[['shell','heart'],['leaf','kite'],['shell','leaf']],
   brief:'从风筝牌尾出发，把相同的图案接在一起；需要时掉换木牌的两头。'},
  {type:'pattern',voice:'pattern-gap',title:'补好邮袋的封条',cycle:['hat','star','leaf'],series:['hat','star','leaf','hat','leaf'],gapIndex:4,answer:'star',choices:['leaf','hat','star'],
   brief:'帽子、星和叶子轮流排在封条上。看看中间的缺口，补上一枚。'},
  {type:'ribboncut',voice:'ribbon-cut',title:'裁三条扎邮袋的带子',units:8,orderLengths:[4,1,3],ribbonColor:'#b3846c',
   brief:'照着小样剪三段扎带。最长的一段留给大邮袋，最短的排在中间。'},
  {type:'layers',voice:'fresh-layers',title:'照着样片摆山坡明信片',elements:['tree','boat','rabbit'],targetOrder:[0,2,1],
   brief:'谁在前面，谁被遮住了？把风景和小兔叠成样片里的明信片。'},
  {type:'puzzle',voice:'puzzle-challenge',title:'拼回港口收信图',picture:'lighthouse',cols:3,rows:2,pieces:[5,3,1,0,4,2],referenceMode:'on-demand',guideOpacity:.12*(1-14/18),
   brief:'给灯塔送信要用这张图。对照岸线和塔身，把六块拼回去。'},
  {type:'hide',title:'哪枚印章装进邮包了',shown:['kite','shell','leaf','lighthouse'],hiddenIndex:0,choices:['boat','leaf','kite'],
   brief:'看清柜台上的四枚印章，准备好了再盖住，猜一猜装走了哪枚。'},
  {type:'commands',voice:'fresh-commands',title:'邮车绕树进站',cols:3,rows:3,start:0,end:2,blocked:[1,6],initialCommands:['down'],maxCommands:4,
   brief:'星星就在右边，可是近路被树堵住了。先从下面绕过去，再回到上面的车站。'},
  {type:'sequence',title:'看灯号发出末班车',guidedSequence:false,colors:['blue','green','yellow','coral'],sequence:['coral','green','yellow','green'],
   brief:'先看完发车台亮起的四下灯号，再照着原来的先后点亮。'},
  {type:'starroute',voice:'star-route',title:'过桥前先送完这边',posts:[[681,366],[510,302],[510,431],[931,366],[1102,302],[1102,431]],roads:[[0,1],[1,2],[2,0],[0,3],[3,4],[4,5],[5,3]],startPost:0,
   brief:'两片街区只有一座桥，桥不能走第二次。先想想这边有没有漏下的信，再渡过去。'},
  {type:'care',voice:'pillow',title:'邮局小兔下班啦',animal:'rabbit',lampColor:'#e7c596',
   brief:'最后一封信送到了。给忙了一天的小兔放好枕头、盖被子，再把灯关上。'}
 ];
 return {theme,stations,levels:rounds.map((r,index)=>({id:day*20+index+1,day,index,theme,stationIndex:Math.floor(index/5),station:stations[Math.floor(index/5)],voice:r.type,...r}))};
}
module.exports={routesChapter};

},
"src/chapter-lamps.js":function(require,module,exports){
function lampsChapter(day){
 const theme='萤灯开关屋',stations=['萤火门廊','纸灯修补台','窗边小工坊','屋顶看星台'];
 const rounds=[
  {type:'lamptoggle',voice:'lamp-toggle',title:'给门廊的月灯插上线',sources:['battery'],ports:['moon','spare'],lamps:['moon'],brief:'选电池伸出的线头，再点月亮灯的插座。看看哪根线把光送进了灯里。'},
  {type:'find',title:'捡起小屋的星灯罩',target:'star',items:['star','shell','moon','leaf','star','star'],brief:'门廊上掉下几枚星形灯罩。沿着桌面，把星星全挑出来。'},
  {type:'bridge',title:'搭回进屋的栈桥',targets:['square','triangle','circle'],items:['circle','square','triangle'],brief:'门外栈桥有三个空位，看花纹把桥板补回去。'},
  {type:'trace',title:'沿亮点挂串灯线',points:[[.12,.29],[.29,.54],[.49,.28],[.68,.55],[.87,.29]],brief:'从第一颗亮星慢慢划过去，让灯线在两个挂钩之间垂下来。'},
  {type:'rotate',title:'把灯罩的窗花转正',icons:['mushroom','boat','heart'],rotations:[2,3,1],brief:'蘑菇、小船和爱心各朝着不同方向。转一转，扶正窗花。'},
  {type:'order',title:'月牙灯罩从小排到大',icon:'moon',sizes:[34+(10-5*5/18),34+2*(10-5*5/18),34],brief:'三只月牙灯罩准备上架，从最小的开始，一只一只点。'},
  {type:'spot',title:'窗灯图纸哪两处换了',left:['leaf','star','heart','moon','hat','kite'],right:['flower','star','heart','moon','boat','kite'],differences:[0,4],brief:'把两张纸灯图比一比，找出换了图案的两对窗格。'},
  {type:'memory',title:'给关灯牌找另一半',cards:['strawberry','moon','moon','strawberry'],brief:'翻过草莓牌和月牙牌，再翻一张，找出它们成对的伙伴。'},
  {type:'balance',title:'给两边灯篮配平',target:8,weights:[5,3],brief:'一边灯篮里有点心。给另一边添砝码，看看天平什么时候不再歪。'},
  {type:'lamptoggle',voice:'lamp-toggle',title:'带电的线才能点灯',sources:['battery','hub'],ports:['hub','moon','spare'],lamps:['moon'],brief:'方头插在方孔里，圆头插在灯旁。只接好灯线还不够，小盒子要先收到电池的光。'},
  {type:'layers',voice:'fresh-layers',title:'叠一张萤灯纸影',elements:['moon','leaf','rabbit'],targetOrder:[2,1,0],brief:'对照小样，把月牙、叶子和小兔摆到合适的前后位置。'},
  {type:'printmask',voice:'studio-print',title:'给纸灯印出缺角的窗',cols:2,rows:2,plates:[[0,2],[1],[0,3],[2,3]],targetCells:[0,1,2],brief:'小样右下角留白。把两枚合适的印章套在一起，试着印出窗格。'},
  {type:'pattern',voice:'pattern-gap',title:'补回串灯的星月花纹',cycle:['moon','moon','star'],series:['moon','moon','star','moon','star'],gapIndex:4,answer:'moon',choices:['star','moon','heart'],brief:'两枚月牙接一颗星星。看两头的花纹，把中间缺的那枚补上。'},
  {type:'ribboncut',voice:'ribbon-cut',title:'把灯笼挂带裁成三段',units:9,orderLengths:[2,4,3],ribbonColor:'#bd954c',brief:'看看三段不同长的样带，找到两个剪口，把一根长带分给三盏灯。'},
  {type:'puzzle',voice:'puzzle-challenge',title:'装回夜航灯塔的玻璃画',picture:'lighthouse',cols:3,rows:2,pieces:[4,2,1,3,5,0],referenceMode:'on-demand',guideOpacity:.12*(1-14/18),brief:'对照塔顶、塔身和岸边，把六块玻璃画装回窗里。需要时可以看完整图。'},
  {type:'hide',title:'谁收走了窗台上的装饰',shown:['shell','hat','moon','mushroom'],hiddenIndex:2,choices:['heart','moon','shell'],brief:'记好窗台上的四样装饰，准备好再藏起来。哪件没有留在窗台？'},
  {type:'domino',voice:'domino-chain',title:'把星台门闩接起来',startMark:'moon',tiles:[['heart','kite'],['leaf','moon'],['heart','leaf']],brief:'从月牙一头开始，翻好每块连接片，让相同图案首尾接起来。'},
  {type:'sequence',title:'记住伙伴的四下试灯',guidedSequence:false,colors:['yellow','coral','green','blue'],sequence:['green','blue','yellow','green'],brief:'先看伙伴怎样试灯。灯暗下来后，按刚才的顺序点四下。'},
  {type:'lamptoggle',voice:'lamp-toggle',title:'一块电池点亮两盏萤灯',sources:['battery','hub','hub'],ports:['hub','moon','star','spare'],lamps:['moon','star'],brief:'一块电池只有一根线。接上分线盒，让两条支线各去点亮一盏灯。线接到空架上，灯不会亮。'},
  {type:'care',voice:'pillow',title:'留盏小夜灯说晚安',animal:'rabbit',lampColor:'#efcd80',brief:'小兔收好灯罩准备睡觉。放枕头、盖好被子，轻轻关灯。'}
 ];
 return {theme,stations,levels:rounds.map((r,index)=>{const stationIndex=Math.floor(index/5);return {id:day*20+index+1,day,index,theme,stationIndex,station:stations[stationIndex],voice:r.type,...r};})};
}
module.exports={lampsChapter};

},
"src/chapter-beads.js":function(require,module,exports){
function beadsChapter(day){
 const theme='落珠拼画坊',stations=['落珠试台','彩珠陈列架','穿线装框桌','小画展厅'];
 const rounds=[
  {type:'beaddrop',voice:'bead-drop',title:'两颗珠找展位',beads:[1,2],targetCols:[[2],[1]],
   brief:'金圈里的圆点珠先来。看看小样，左边和右边各该接住哪颗珠？'},
  {type:'find',title:'取出有爱心记号的珠袋',target:'heart',items:['flower','heart','star','heart','moon','leaf'],
   brief:'这幅小画要用爱心珠袋。看袋上的记号，把爱心都找出来。'},
  {type:'rotate',title:'把三个珠盒标牌扶正',icons:['fish','hat','lighthouse'],rotations:[3,1,2],
   brief:'三个标牌各歪向不同方向，让小鱼、帽子和灯塔都朝上。'},
  {type:'trace',title:'顺着珠点描吊绳',points:[[.10,.26],[.29,.48],[.47,.71],[.68,.51],[.85,.30]],
   brief:'沿着吊绳的亮点，从左边垂下来，再从另一边提上去。'},
  {type:'sort',title:'清点试玩桌上的物品',categories:['toy','clothes'],items:[{icon:'sock',category:'clothes'},{icon:'train',category:'toy'},{icon:'kite',category:'toy'},{icon:'hat',category:'clothes'}],
   brief:'把桌边的小火车、风筝送回玩具篮，把帽子和袜子放进衣物篮。'},
  {type:'order',title:'海星珠扣排排站',icon:'star',sizes:[43+(10-5*5/18),43,43+2*(10-5*5/18)],
   brief:'展板上的三颗星星珠扣大小不同，从最小的开始依次点。'},
  {type:'spot',title:'哪两张珠袋标签贴错了',left:['moon','fish','star','duck','heart','flower'],right:['leaf','fish','star','duck','shell','flower'],differences:[0,4],
   brief:'两排珠袋标签须一一对应。把换了图案的两对指出来。'},
  {type:'memory',title:'把成双的珠画封签找齐',cards:['fish','kite','kite','fish'],
   brief:'记住小鱼和风筝的藏处，各找出两张同图的封签。'},
  {type:'bridge',title:'把展架前的桥板嵌稳',targets:['square','heart','moon'],items:['heart','square','moon'],
   brief:'珠盒要送过小桥，对照三个缺口，让每块桥板嵌在同形的位置。'},
  {type:'beaddrop',voice:'bead-drop',title:'给底珠戴星帽',beads:[1,2,3],targetCols:[[1,3],[2]],
   brief:'先接好下面的珠，再看小样，让星星珠落在正确的底珠上。'},
  {type:'layers',voice:'fresh-layers',title:'给立体珠画叠衬纸',elements:['star','leaf','duck'],targetOrder:[1,2,0],
   brief:'叶子、小鸭和星片谁盖着谁？看小样，一层一层叠好衬纸。'},
  {type:'ribboncut',voice:'ribbon-cut',title:'给三幅珠画裁挂带',units:8,orderLengths:[1,3,4],ribbonColor:'#af9789',
   brief:'左边的小画用最短的带，右边的大画用最长的。照着小样选剪口。'},
  {type:'pattern',voice:'pattern-gap',title:'补好展框中间的花珠',cycle:['star','shell','heart'],series:['star','shell','heart','star','heart'],gapIndex:4,answer:'shell',choices:['heart','star','shell'],
   brief:'星星、贝壳、爱心反复出现。看看中间的缺口，少了哪一枚？'},
  {type:'framephoto',voice:'camera-frame',title:'给珠扣样本拍目录照',cols:4,rows:3,frame:[2,1],startFrame:[0,0],rotatable:true,
   subjects:['moon','duck','star','boat','leaf','fish','heart','train','rabbit','hat','kite','shell'],wanted:['star','heart'],
   brief:'星星和爱心在上下两格，把相框转个方向，把这对样本一起装进去。'},
  {type:'puzzle',voice:'puzzle-challenge',title:'拼好珠画展的树屋封面',picture:'treehouse',cols:3,rows:2,pieces:[4,2,0,5,3,1],referenceMode:'on-demand',guideOpacity:.12*(1-14/18),
   brief:'先看清屋顶和树干，转到拼片里找到相接的边，把六片封面拼好。'},
  {type:'hide',title:'哪一枚胸针收进了匣子',shown:['moon','heart','fish','strawberry'],hiddenIndex:2,choices:['leaf','fish','heart'],
   brief:'先看清陈列的四枚胸针，准备好再合匣，找出少了哪枚。'},
  {type:'colorbay',voice:'color-bay',title:'给水纹玻璃画接上水湾',cols:3,tones:3,flag:2,waters:[3,2,1,2,3,3,1,2,1],
   brief:'给小旗的水面换颜色，让接在一起的水纹慢慢连成整幅。'},
  {type:'sequence',title:'照展厅的关灯暗号点灯',guidedSequence:false,colors:['coral','blue','green','yellow'],sequence:['green','yellow','blue','green'],
   brief:'先看清四下灯号，等示范结束，照着顺序再点亮一遍。'},
  {type:'beaddrop',voice:'bead-drop',title:'给下一颗星珠留底座',beads:[1,3,1,2,2,3],targetCols:[[1,2],[1,3],[2,3]],
   brief:'两列下面都缺圆点珠。看看下一颗是星星，先把圆点珠放在哪里才接得住它？'},
  {type:'care',voice:'pillow',title:'珠画坊关门说晚安',animal:'rabbit',lampColor:'#b8bfa5',
   brief:'把展品收好，替小兔摆枕头、盖被子，轻轻熄灭小灯。'}
 ];
 return {theme,stations,levels:rounds.map((r,index)=>{const stationIndex=Math.floor(index/5);return {id:day*20+index+1,day,index,theme,stationIndex,station:stations[stationIndex],voice:r.type,...r};})};
}
module.exports={beadsChapter};

},
"src/chapter-lights.js":function(require,module,exports){
function lightsChapter(day){
 const theme='月光转镜台',stations=['月台上的第一道光','镜框修补铺','星光信号塔','夜航看台'];
 const rounds=[
  {type:'lightbend',voice:'light-bend',title:'月光往上拐',cols:3,rows:3,moonCell:3,starCell:1,mirrors:[4],angles:[1],brief:'光现在往下跑。点一下镜子，让光拐向上面的星星。'},
  {type:'find',title:'找齐落进草里的月牙',target:'moon',items:['heart','moon','flower','moon','star','moon'],brief:'星星和花朵都留在原地，把散落的月牙找回来。'},
  {type:'trace',title:'描出月台的弯栏杆',points:[[.12,.65],[.27,.37],[.5,.22],[.72,.36],[.88,.67]],brief:'从第一颗星开始，沿着栏杆上到高处，再回到另一端。'},
  {type:'bridge',title:'修好去镜台的小桥',targets:['triangle','moon','circle'],items:['circle','triangle','moon'],brief:'桥上有圆、月牙和三角形的缺口。看着形状把桥板嵌进去。'},
  {type:'rotate',title:'风吹歪了看台插画',icons:['lighthouse','duck','hat'],rotations:[1,2,3],brief:'观察灯塔的塔顶、小鸭的脑袋和帽檐，把歪掉的画都扶正。'},
  {type:'memory',title:'镜盒里成双的小物',cards:['shell','moon','moon','shell'],brief:'先看看翻开的镜盒里藏了什么，分别找齐两枚贝壳和两弯月牙。'},
  {type:'order',title:'挑三只大小不同的风筝',icon:'kite',sizes:[41+2*(10-5*6/18),41,41+(10-5*6/18)],brief:'三只风筝要依次飞过月亮。先点最小的，最后放最大的。'},
  {type:'spot',title:'镜框上的两处小差别',left:['moon','leaf','heart','shell','hat','star'],right:['moon','leaf','fish','shell','kite','star'],differences:[2,4],brief:'两张镜框花纹图有两处变化，把它们一对一对找出来。'},
  {type:'share',title:'分给巡夜伙伴的小点心',recipients:['rabbit','duck','bear'],needs:[2,1,2],gifts:['strawberry','strawberry','strawberry','strawberry','strawberry'],brief:'小伙伴需要的草莓不一样多。看盘子里的圆点，给每位分够。'},
  {type:'lightbend',voice:'light-bend',title:'转两面镜送光到远端',cols:4,rows:3,moonCell:0,starCell:11,mirrors:[1,9],angles:[0,0],brief:'先让光往下跑到第二面小镜子，再想想怎样让它转向右边。'},
  {type:'layers',voice:'fresh-layers',title:'叠一扇月下船影',elements:['leaf','moon','boat'],targetOrder:[1,2,0],brief:'叶子、小船和月牙互相遮住了哪些地方？按小样叠好。'},
  {type:'printmask',voice:'studio-print',title:'印一面信号塔小旗',cols:2,rows:2,plates:[[0,3],[1,2],[0],[2,3]],targetCells:[0,1,2],brief:'印章不能盖到右下角。照小旗样子，让另外三格都有颜色。'},
  {type:'pattern',voice:'pattern-gap',title:'镜台灯带缺了一格',cycle:['moon','shell','star'],series:['moon','shell','star','shell','star'],gapIndex:3,answer:'moon',choices:['star','moon','shell'],brief:'月牙、贝壳和星星轮流出现，看看中间少了哪一个。'},
  {type:'framephoto',voice:'camera-frame',title:'拍下月亮和灯塔',cols:4,rows:3,frame:[2,1],startFrame:[1,0],rotatable:true,subjects:['duck','kite','star','leaf','heart','hat','fish','moon','rabbit','shell','boat','lighthouse'],wanted:['moon','lighthouse'],brief:'小灯塔在月亮下面，把相框竖过来，让两样都进照片。'},
  {type:'puzzle',voice:'puzzle-challenge',title:'转镜台上的月轮画',picture:'moon-wheel',cols:3,rows:2,pieces:[3,5,0,2,1,4],referenceMode:'on-demand',guideOpacity:.12*(1-14/18),brief:'找出画面上圆弧的接缝，把散开的六块拼片变成月轮画。'},
  {type:'hide',title:'看台上的哪件东西藏了',shown:['kite','lighthouse','hat','star'],hiddenIndex:0,choices:['moon','hat','kite'],brief:'先记住看台上的四件东西。准备好再藏起来，找找少了哪一样。'},
  {type:'commands',voice:'fresh-commands',title:'绕开树把小镜送上台',cols:3,rows:3,start:8,end:0,blocked:[4,6],maxCommands:4,initialCommands:['up'],brief:'第一步已经朝上了。让小车再绕过树，把小镜送到星星旁。'},
  {type:'sequence',title:'记住四下夜航信号',guidedSequence:false,colors:['green','yellow','blue','coral'],sequence:['yellow','green','yellow','coral'],brief:'看完伙伴闪出的信号，等它停下来，再照着按四下。'},
  {type:'lightbend',voice:'light-bend',title:'月光绕过三道弯',cols:5,rows:3,moonCell:10,starCell:14,mirrors:[12,2,4],angles:[1,1,0],brief:'月牙和星星都在下面。观察光走到了哪面镜子，让光从上面绕一圈再照回来。'},
  {type:'care',voice:'pillow',title:'月台小屋熄灯啦',animal:'rabbit',lampColor:'#cacadd',brief:'夜航信号送完了，帮小兔放枕头、盖好被子，再把小灯熄掉。'}
 ];
 return {theme,stations,levels:rounds.map((r,index)=>{const stationIndex=Math.floor(index/5);return {id:day*20+index+1,day,index,theme,stationIndex,station:stations[stationIndex],voice:r.type,...r};})};
}
module.exports={lightsChapter};

},
"src/chapter-cups.js":function(require,module,exports){
function cupsChapter(day){
 const theme='星星躲猫猫',stations=['星星魔术台','观众席','魔术道具屋','压轴小剧场'];
 const rounds=[
  {type:'cupchase',voice:'cup-chase',title:'两只杯子换个座',cups:2,starAt:0,swaps:[[0,1]],brief:'看清星星在哪只杯子下面，跟着它换一次位置。'},
  {type:'find',title:'找齐魔术师的帽子',target:'hat',items:['rabbit','hat','shell','hat','heart','hat'],brief:'小兔藏进了哪几顶帽子？把帽子都找出来。'},
  {type:'trace',title:'描出小兔的跳台',points:[[.10,.72],[.23,.36],[.44,.22],[.68,.48],[.86,.27]],brief:'从左边的亮星出发，先爬高，再往下滑，最后跳上小舞台。'},
  {type:'sort',title:'收好换装台上的物品',categories:['toy','clothes'],items:[{icon:'hat',category:'clothes'},{icon:'block',category:'toy'},{icon:'shirt',category:'clothes'},{icon:'kite',category:'toy'}],brief:'帽子和衬衣放进衣物篮，积木和风筝去玩具篮。'},
  {type:'bridge',title:'把桥板搭到观众席',targets:['heart','triangle','moon'],items:['moon','heart','triangle'],brief:'看清桥板的月牙、爱心和三角形，给观众补好过桥的路。'},
  {type:'order',title:'舞台边的三只魔术帽',icon:'hat',sizes:[37+(10-5*5/18),37,37+2*(10-5*5/18)],brief:'表演用的三顶帽子，先拿最小的，再按大小排好。'},
  {type:'memory',title:'配好双人票的暗号',cards:['rabbit','hat','hat','rabbit'],brief:'同伴的入场票藏着相同的暗号，翻开票找到两对。'},
  {type:'rotate',title:'扶正三只倒立的玩偶',icons:['duck','rabbit','penguin'],rotations:[2,3,1],brief:'小鸭、小兔和企鹅各歪向哪边？看着上面的小图，转到头朝上。'},
  {type:'spot',title:'幕布后的两处变化',left:['rabbit','kite','hat','apple','moon','heart'],right:['rabbit','tree','hat','apple','moon','star'],differences:[1,5],brief:'再拉开幕布，哪些图案和刚刚不一样了？找出变过的两处。'},
  {type:'cupchase',voice:'cup-chase',title:'跟着星星换两次',cups:3,starAt:0,swaps:[[0,2],[1,2]],brief:'看着藏星星的杯子从旁边绕过，再跟它换一次位置。'},
  {type:'printmask',voice:'studio-print',title:'印上小剧场的门票章',cols:2,rows:2,plates:[[0,3],[1,3],[2],[0,1]],targetCells:[0,2,3],brief:'右上角要留白，看看选哪两块印章能盖出门票上的图案。'},
  {type:'layers',voice:'fresh-layers',title:'把小兔藏到魔术帽后',elements:['flower','rabbit','hat'],targetOrder:[1,2,0],brief:'看清小样里哪张在前面，先放最里面的，再把花和帽子叠上去。'},
  {type:'pattern',voice:'pattern-gap',title:'补齐中间那枚帽徽',cycle:['rabbit','hat','star'],series:['rabbit','hat','rabbit','hat','star'],gapIndex:2,answer:'star',choices:['hat','star','rabbit'],brief:'小兔、帽子、星星轮流出现。看完两边再补上中间缺的那枚。'},
  {type:'ribboncut',voice:'ribbon-cut',title:'裁好幕布的三根拉绳',units:8,orderLengths:[2,2,4],ribbonColor:'#a080b6',brief:'两边的小幕布用一样短的绳子，最后留一根长绳拉开大幕。'},
  {type:'puzzle',voice:'puzzle-challenge',title:'拼出魔术师的星空幕布',picture:'moon-wheel',cols:3,rows:2,pieces:[1,5,4,3,0,2],referenceMode:'on-demand',guideOpacity:.12*(1-14/18),brief:'沿着摩天轮的圆圈拼出夜晚的舞台背景。看不清时点看完整图。'},
  {type:'hide',title:'哪件道具被变走了',shown:['hat','rabbit','shell','strawberry'],hiddenIndex:2,choices:['shell','apple','hat'],brief:'记住四件小道具，手准备好再藏起来。哪一件不见了？'},
  {type:'commands',voice:'fresh-commands',title:'绕过花园送演出服',cols:3,rows:3,start:8,end:0,blocked:[4,7],initialCommands:['up'],maxCommands:4,brief:'小车已经准备往上走，补好后面的方向，绕开树到达星星。'},
  {type:'sequence',title:'记下谢幕的四次闪光',guidedSequence:false,colors:['coral','yellow','green','blue'],sequence:['yellow','blue','green','blue'],brief:'看清幕布上四下灯光，等它们熄灭后照原来的顺序点一遍。'},
  {type:'cupchase',voice:'cup-chase',title:'星星也会停一停',cups:3,starAt:1,swaps:[[0,1],[1,2],[0,2]],brief:'有一次只有旁边的两只杯子在动。盯住藏星星的那只，最后揭开它。'},
  {type:'care',voice:'pillow',title:'魔术小兔谢幕啦',animal:'rabbit',lampColor:'#e8cfbf',brief:'把小枕头和被子给小兔摆好，关灯让它睡个好觉。'}
 ];
 return {theme,stations,levels:rounds.map((r,index)=>{const stationIndex=Math.floor(index/5);return {id:day*20+1+index,day,index,theme,stationIndex,station:stations[stationIndex],voice:r.type,...r};})};
}
module.exports={cupsChapter};

},
"src/chapter-kites.js":function(require,module,exports){
function kitesChapter(day){
 const theme='风筝解线场',stations=['迎风草坡','放线亭','长尾工坊','日落收线台'];
 const rounds=[
  {type:'kiteuntangle',voice:'kite-untangle',title:'解开天上的红结',kites:[[638,258],[970,258]],spools:[[638,435],[970,435]],reels:[1,0],brief:'两根线绞在一起了。把下面两只线轴交换，看看红结去哪儿了。'},
  {type:'find',title:'收回草里的小风筝',target:'kite',items:['leaf','kite','hat','kite','springdrop'],brief:'草地上留下了帽子、叶子和风筝。把风筝挑出来。'},
  {type:'rotate',title:'把风向牌挂正',icons:['kite','train','tree'],rotations:[2,1,3],brief:'小风筝、树和火车各歪向哪边？转到和上面的小牌一样。'},
  {type:'trace',title:'描出一阵回旋风',points:[[.12,.35],[.26,.62],[.55,.68],[.82,.43],[.66,.20],[.47,.27]],brief:'从亮星出发，顺着风绕一个小圈，再拐回来。'},
  {type:'bridge',title:'把桥板送到放线亭',targets:['triangle','heart','moon'],items:['heart','moon','triangle'],brief:'往放线亭去的小桥有三个缺口。照图案把桥板搭回去。'},
  {type:'order',title:'从小到大放纸鸢',icon:'kite',sizes:[38+(10-5*5/18),38,38+2*(10-5*5/18)],brief:'让最小的风筝先飞，再放大一点的，最后放最大的。'},
  {type:'memory',title:'找好成双的尾穗',cards:['leaf','kite','kite','leaf'],brief:'翻开两对尾穗牌，把叶子和风筝各自配好。'},
  {type:'share',title:'分给伙伴的草坡野餐',recipients:['turtle','rabbit','penguin'],needs:[2,2,1],gifts:['sandwich','sandwich','sandwich','sandwich','sandwich'],brief:'看看每位小伙伴的圆点，把野餐三明治分给大家。'},
  {type:'spot',title:'谁动了风筝登记簿',left:['duck','heart','kite','moon','hat','star'],right:['duck','flower','kite','moon','shell','star'],differences:[1,4],brief:'两张登记图上哪两处变了？一对对比一比。'},
  {type:'kiteuntangle',voice:'kite-untangle',title:'斜坡上的三个线轴',kites:[[542,287],[808,244],[1051,279]],spools:[[564,443],[791,438],[1066,442]],reels:[2,0,1],brief:'风筝有高有低，红结藏在中间。交换线轴，让三根线都分开。'},
  {type:'layers',voice:'fresh-layers',title:'给风筝贴一扇花窗',elements:['kite','flower','moon'],targetOrder:[1,2,0],brief:'看小样里月亮和风筝挡住了谁，按前后顺序把三层贴纸叠好。'},
  {type:'ribboncut',voice:'ribbon-cut',title:'裁出燕子风筝的尾带',units:8,orderLengths:[3,4,1],ribbonColor:'#6aa793',brief:'三条尾带中间最长，末尾最短。对着小样找好剪口。'},
  {type:'pattern',voice:'pattern-gap',title:'补上尾巴中间的铃铛牌',cycle:['kite','heart','leaf'],series:['kite','heart','leaf','kite','leaf'],gapIndex:4,answer:'heart',choices:['leaf','heart','kite'],brief:'风筝、爱心和叶子一遍遍轮流挂，补齐中间少的一块。'},
  {type:'framephoto',voice:'camera-frame',title:'拍下树梢旁的小风筝',cols:4,rows:3,frame:[2,1],startFrame:[0,0],rotatable:true,subjects:['star','rabbit','moon','duck','flower','leaf','kite','heart','boat','sock','tree','hat'],wanted:['kite','tree'],brief:'找到风筝和树梢，想想横着拍还是竖着拍能让它们一起入镜。'},
  {type:'puzzle',voice:'puzzle-challenge',title:'拼好放飞山坡的照片',picture:'kite-hill',cols:3,rows:2,pieces:[5,3,1,4,0,2],referenceMode:'on-demand',guideOpacity:.12*(1-14/18),brief:'对照天空和山坡的接缝，拼出风筝起飞的地方。'},
  {type:'hide',title:'收线袋里少了什么',shown:['kite','leaf','shell','strawberry'],hiddenIndex:1,choices:['heart','leaf','shell'],brief:'把四件小东西记在心里，准备好了再藏，找出少的那件。'},
  {type:'domino',voice:'domino-chain',title:'把尾穗图案串成一条',startMark:'kite',tiles:[['star','duck'],['heart','kite'],['duck','heart']],brief:'从小风筝开始，把图案一样的两头接上。留意哪张需要调头。'},
  {type:'sequence',title:'回家的四下灯号',guidedSequence:false,colors:['blue','green','yellow','coral'],sequence:['blue','coral','blue','yellow'],brief:'先看收线台怎样亮灯，再按刚才的先后顺序把四下灯号点回来。'},
  {type:'kiteuntangle',voice:'kite-untangle',title:'绕开钉住的中间轴',kites:[[499,242],[663,239],[799,241],[961,275],[1107,261]],spools:[[495,425],[662,447],[785,421],[964,444],[1111,421]],reels:[1,3,2,4,0],fixed:2,brief:'中间轴钉住了。跟着每根线找红结，换动两旁的线轴解开它。'},
  {type:'care',title:'草坡小兔收好风筝啦',voice:'pillow',animal:'rabbit',lampColor:'#e1c6a5',brief:'小兔把线轴都收好啦。放下枕头、盖好被子，轻轻关灯。'}
 ];
 return {theme,stations,levels:rounds.map((r,index)=>{const stationIndex=Math.floor(index/5);return {id:day*20+index+1,day,index,theme,stationIndex,station:stations[stationIndex],voice:r.type,...r};})};
}
module.exports={kitesChapter};

},
"src/chapter-buses.js":function(require,module,exports){
function busesChapter(day){
 const theme='小小登车站',stations=['晨光候车亭','行李寄存台','山路换乘站','月亮末班车'];
 const rounds=[
  {type:'queuebus',title:'两队各来一位',voice:'queue-bus',queues:[['bear'],['duck']],seats:['duck','bear'],brief:'先看亮框座位上的小鸭，再让小熊入座。'},
  {type:'find',title:'捡起散落的小车票',target:'train',items:['train','boat','train','rocket','train','kite'],brief:'几张车票掉在站台上，找回所有带火车图案的票。'},
  {type:'rotate',title:'旋正候车亭的歪招牌',icons:['train','tree','rabbit'],rotations:[3,2,1],brief:'看看倒着的树和歪掉的图案，把三块站牌转回正方向。'},
  {type:'trace',title:'沿站台引线拐进车道',points:[[.13,.24],[.30,.24],[.48,.42],[.48,.78],[.71,.78],[.88,.57]],brief:'跟着星点走过短直道，拐个弯再进车道。'},
  {type:'bridge',title:'铺好进站的小木桥',targets:['moon','circle','triangle'],items:['circle','triangle','moon'],brief:'前方木桥少了三块，看清每块桥板的形状再放下。'},
  {type:'sort',title:'分开行李箱中的物品',categories:['toy','clothes'],items:[{icon:'block',category:'toy'},{icon:'shirt',category:'clothes'},{icon:'kite',category:'toy'},{icon:'hat',category:'clothes'}],brief:'把帽子和上衣收去衣物篮子，风筝和积木放进玩具篮子。'},
  {type:'order',title:'按大小找出三只车轮',icon:'circle',sizes:[38+2*(10-5*6/18),38,38+(10-5*6/18)],brief:'维修站的圆轮有大有小，按从小到大的顺序点。'},
  {type:'memory',title:'找齐寄存牌的另一半',cards:['train','mushroom','mushroom','train'],brief:'两枚火车牌、两枚蘑菇牌，记住位置后把它们配对。'},
  {type:'spot',title:'两张站点图有变化',left:['tree','train','postbox','kite','apple','boat'],right:['tree','train','lighthouse','kite','hat','boat'],differences:[2,4],brief:'拿两张图一一对照，哪两个站点的图案换了？'},
  {type:'queuebus',title:'接上两排换车的伙伴',voice:'queue-bus',queues:[['duck','rabbit'],['bear','cat']],seats:['duck','bear','rabbit','cat'],brief:'每上一位，后面的伙伴就向前走。亮框里的乘客现在在哪一队？'},
  {type:'layers',title:'贴好山路车窗画',voice:'fresh-layers',elements:['tree','train','moon'],targetOrder:[2,1,0],brief:'透过车窗看月亮、火车和树。仔细看谁遮住了谁，从最远的一层贴起。'},
  {type:'printmask',title:'盖上换乘的小票章',voice:'studio-print',cols:2,rows:2,plates:[[1,2],[0,3],[1,3],[0]],targetCells:[0,1,2],brief:'把右下角留给检票员，选印章让其他三格都有印记。'},
  {type:'pattern',title:'接好站台的连续标志',voice:'pattern-gap',cycle:['train','tree','postbox'],series:['train','tree','postbox','train','postbox'],gapIndex:4,answer:'tree',choices:['postbox','train','tree'],brief:'火车、树、邮筒总是这样排。找一找中间少了哪一个。'},
  {type:'framephoto',title:'拍下站旁的邮筒和树',voice:'camera-frame',cols:4,rows:3,frame:[2,1],startFrame:[0,1],rotatable:true,subjects:['moon','rabbit','shell','postbox','train','star','duck','tree','flower','heart','boat','kite'],wanted:['postbox','tree'],brief:'邮筒和树上下挨在一起。转动相框，把两个站点都拍进去。'},
  {type:'puzzle',voice:'puzzle-challenge',title:'拼回被风吹散的车站画',picture:'toy-station',cols:3,rows:2,pieces:[5,3,1,0,2,4],referenceMode:'on-demand',guideOpacity:.12*(1-14/18),brief:'看清车身和站台的边线，六片拼回一张车站画。'},
  {type:'hide',title:'收起的是哪件随身物',shown:['hat','postbox','train','shell'],hiddenIndex:3,choices:['train','star','shell'],brief:'看清车票上的四种标记，准备好再盖住，选出消失的那种。'},
  {type:'domino',voice:'domino-chain',title:'让三张通票首尾接上',startMark:'train',tiles:[['star','leaf'],['moon','train'],['leaf','moon']],brief:'从火车图案开始，翻转票片，把碰在一起的两端拼成同一图案。'},
  {type:'sequence',title:'记住末班车的四声灯号',guidedSequence:false,colors:['yellow','coral','green','blue'],sequence:['coral','green','coral','yellow'],brief:'先看清发车灯的四下变化，再照着记住的次序点一遍。'},
  {type:'queuebus',title:'哪只小兔先上车',voice:'queue-bus',queues:[['rabbit','duck','bear'],['rabbit','cat','penguin']],seats:['rabbit','cat','rabbit','duck','penguin','bear'],brief:'两队前面都是小兔，下一位是小猫。让哪只小兔先上，才能让小猫跟上呢？'},
  {type:'care',voice:'pillow',title:'小兔到家睡觉啦',animal:'rabbit',lampColor:'#bed3d6',brief:'末班车到家了。放好枕头，盖好被子，轻轻关灯和小兔说晚安。'}
 ];
 return {theme,stations,levels:rounds.map((r,index)=>{const stationIndex=Math.floor(index/5);return {id:day*20+index+1,day,index,theme,stationIndex,station:stations[stationIndex],voice:r.type,...r};})};
}
module.exports={busesChapter};

},
"src/chapter-cars.js":function(require,module,exports){
function carsChapter(day){
 const theme='停车场让一让',stations=['晨光小车库','树荫停车区','环城小车道','星光出口'];
 const red={axis:'x',lane:1,start:0,length:2};
 const van=(lane,start)=>({axis:'y',lane,start,length:2});
 const car=(lane,start)=>({axis:'x',lane,start,length:2});
 const rounds=[
  {type:'carjam',voice:'car-jam',title:'给红车让条路',cols:4,rows:4,cars:[red,van(2,1)],brief:'点蓝车，再点它下面的亮格。路通了，把红车开到最右边。'},
  {type:'find',title:'认出小车钥匙牌',target:'car',items:['car','train','hat','car','boat'],brief:'两把钥匙挂着小汽车牌。仔细看看，别拿成火车那一把。'},
  {type:'trace',title:'画出拐弯的停车线',points:[[.10,.27],[.33,.27],[.53,.53],[.53,.85],[.82,.85]],brief:'从亮星出发，沿着白线拐个弯，画到车位尽头。'},
  {type:'rotate',title:'挂好车库的指路牌',icons:['car','postbox','tree'],rotations:[1,3,2],brief:'小汽车、邮筒和树的牌子歪了。照着小图把它们转正。'},
  {type:'bridge',title:'搭好出库的小桥',targets:['star','triangle','square'],items:['square','star','triangle'],brief:'过桥就到树荫下。找出星星、三角和方块桥板，填好三个缺口。'},
  {type:'order',title:'小车排队进树荫',icon:'car',sizes:[35+2*(10-5*5/18),35,35+(10-5*5/18)],brief:'三辆车都来找阴凉，先让最小的进来，再按大小排好队。'},
  {type:'memory',title:'配对树下的停车牌',cards:['car','tree','tree','car'],brief:'车牌找车牌，树牌找树牌。记住翻过来的图案在哪儿。'},
  {type:'share',title:'给小司机分苹果',recipients:['bear','rabbit','turtle'],needs:[2,1,2],gifts:['apple','apple','apple','apple','apple'],brief:'看座位前的小圆点，给每位小司机送去刚好够吃的苹果。'},
  {type:'spot',title:'停车票上哪里变了',left:['tree','car','hat','postbox','leaf','moon'],right:['tree','car','flower','postbox','star','moon'],differences:[2,4],brief:'两张停车票各有六幅小图。对着看，找出改了图案的两处。'},
  {type:'carjam',voice:'car-jam',title:'两辆小车轮流让路',cols:5,rows:4,cars:[red,van(2,0),van(3,1)],brief:'两辆竖着的小车都挡住了路。看看各自要往下挪多远，红车才能开出去。'},
  {type:'layers',voice:'fresh-layers',title:'贴一幅环城路风景',elements:['tree','car','postbox'],targetOrder:[2,0,1],brief:'看看小车挡住了谁，邮筒又在谁后面。照着小样，从后往前贴。'},
  {type:'framephoto',voice:'camera-frame',title:'拍下树旁的红车',cols:4,rows:3,frame:[2,1],startFrame:[0,0],rotatable:true,subjects:['heart','train','moon','boat','duck','car','star','flower','postbox','tree','leaf','kite'],wanted:['car','tree'],brief:'树和小车上下挨着。移动取景框，再转个方向，把它们一起拍下来。'},
  {type:'pattern',voice:'pattern-gap',title:'补好环城路护栏',cycle:['car','tree','tree'],series:['car','tree','tree','car','tree'],answer:'tree',gapIndex:4,choices:['tree','car','star'],brief:'一辆车、两棵树，护栏上的图案反复出现。补上中间空着的那块。'},
  {type:'domino',voice:'domino-chain',title:'把路标接到邮筒旁',startMark:'car',tiles:[['star','postbox'],['leaf','car'],['star','leaf']],brief:'从小汽车出发，试着把路标调个头，让相同的图案挨在一起。'},
  {type:'puzzle',voice:'puzzle-challenge',title:'拼出车窗外的灯桥',picture:'lamp-bridge',cols:3,rows:2,pieces:[3,5,1,4,2,0],referenceMode:'on-demand',guideOpacity:.12*(1-14/18),brief:'找到桥面接起来的地方，再比一比灯光，拼回车窗外的六块夜景。'},
  {type:'hide',title:'后座上少了什么',shown:['hat','car','apple','leaf'],hiddenIndex:1,choices:['apple','leaf','car'],brief:'记住后座上的四样东西。准备好再藏，看看哪一样不见了。'},
  {type:'commands',voice:'fresh-commands',title:'绕过路树接伙伴',cols:3,rows:3,start:6,end:2,blocked:[4,8],maxCommands:4,initialCommands:['up'],brief:'第一步向上。接着排好方向，绕开路树，让车停在星星那里。'},
  {type:'sequence',title:'记住出口的闪灯顺序',guidedSequence:false,colors:['green','yellow','coral','blue'],sequence:['yellow','coral','yellow','blue'],brief:'出口的灯会闪四下，有一盏亮了两回。看完再照着点一遍。'},
  {type:'carjam',voice:'car-jam',title:'谁先挪出空车位',cols:6,rows:4,cars:[red,van(2,0),van(4,1),car(2,1),car(3,4)],brief:'竖车下面还有车。先想想横车该停在哪里，才能给两辆竖车都腾出位置。'},
  {type:'care',title:'车库熄灯小熊晚安',voice:'pillow',animal:'bear',lampColor:'#efcf9b',brief:'小车都停好啦。帮小熊放好枕头、盖上被子，再关掉床边的小灯。'}
 ];
 return {theme,stations,levels:rounds.map((r,index)=>{const stationIndex=Math.floor(index/5);return {id:day*20+index+1,day,index,theme,stationIndex,station:stations[stationIndex],voice:r.type,...r};})};
}
module.exports={carsChapter};

},
"src/chapter-islands.js":function(require,module,exports){
function islandsChapter(day){
 const theme='海岛点灯人',stations=['海星浅滩','白帆栈桥','海风瞭望台','七帆夜港'];
 const step=10-5*5/18;
 const rounds=[
  {type:'islandlamp',voice:'island-lamp',title:'一束光找三条船',cols:3,rows:3,islands:[0,4],boats:[1,3,5],rocks:[],limit:1,
   brief:'灯光能往上下左右照。点一座小岛，试着让三条船一起亮起来。'},
  {type:'find',title:'潮水送来的小海星',target:'starfish',items:['starfish','shell','fish','starfish','octopus','starfish'],
   brief:'退潮啦，贝壳和小鱼还在沙滩上。找出三只小海星。'},
  {type:'trace',title:'沿着潮线去看海',points:[[.10,.68],[.27,.56],[.41,.26],[.62,.26],[.74,.49],[.90,.56]],
   brief:'跟着亮星星，沿沙滩边的弯弯水线走到另一头。'},
  {type:'rotate',title:'扶正海边的三块路牌',icons:['octopus','lighthouse','boat'],rotations:[2,1,3],
   brief:'风吹歪了路牌。转一转，让章鱼的脚朝下，塔尖和船帆朝上。'},
  {type:'bridge',title:'跨过浅滩的小水沟',targets:['moon','heart','triangle'],items:['heart','triangle','moon'],
   brief:'爱心、三角形和月牙各有一个缺口，把三块踏板放回去。'},
  {type:'order',title:'三座灯塔排排站',icon:'lighthouse',sizes:[37+step,37+2*step,37],
   brief:'船长想把灯塔从小到大画进航海本，先点最小的一座。'},
  {type:'memory',title:'翻开栈桥上的贝壳牌',cards:['shell','starfish','starfish','shell'],
   brief:'两枚贝壳和两只海星躲在牌后面，把相同的两张找出来。'},
  {type:'spot',title:'栈桥的两面信号旗',left:['lighthouse','boat','starfish','fish','shell','moon'],right:['lighthouse','duck','starfish','fish','octopus','moon'],differences:[1,4],
   brief:'两面旗的图案看着很像。仔细对一对，找出变了的两处。'},
  {type:'share',title:'给小船员分橘子',recipients:['penguin','duck','cat'],needs:[1,2,2],gifts:Array(5).fill('orange'),
   brief:'船员们的盘子里有小圆点。一个圆点放一个橘子，让三位船员都分够。'},
  {type:'islandlamp',voice:'island-lamp',title:'礁石两边都要亮',cols:5,rows:3,islands:[3,7,10,14],boats:[5,8,9,11,13],rocks:[6],limit:2,
   brief:'两座灯塔要照顾五条船。石头会挡住光，想想左边的小船能从哪边见到光。'},
  {type:'layers',voice:'fresh-layers',title:'瞭望台的海景画',elements:['lighthouse','boat','moon'],targetOrder:[2,0,1],
   brief:'月牙、灯塔和白帆，谁挡住了谁？照着小样，从最远的那层开始贴。'},
  {type:'ribboncut',voice:'ribbon-cut',title:'给风向旗剪三条飘带',units:8,orderLengths:[2,1,5],ribbonColor:'#ec967c',
   brief:'比一比三条飘带的小样。看好格子，选出两个剪口再下剪刀。'},
  {type:'pattern',voice:'pattern-gap',title:'补齐海风吹落的旗花',cycle:['starfish','shell','fish'],series:['starfish','shell','fish','starfish','fish'],gapIndex:4,answer:'shell',choices:['fish','shell','starfish'],
   brief:'海星、贝壳、小鱼轮流出现。看前面一组，补上中间少掉的图案。'},
  {type:'framephoto',voice:'camera-frame',title:'给灯塔和帆船拍合影',cols:4,rows:3,frame:[2,1],startFrame:[0,1],rotatable:true,
   subjects:['shell','starfish','lighthouse','moon','duck','fish','boat','octopus','leaf','star','heart','tree'],wanted:['lighthouse','boat'],
   brief:'灯塔下面就是小船。转动相框，让它们一起出现在照片里。'},
  {type:'puzzle',voice:'puzzle-challenge',title:'拼好礁岸上的灯塔',picture:'lighthouse',cols:3,rows:2,pieces:[4,0,5,2,3,1],referenceMode:'on-demand',guideOpacity:.12*(1-14/18),
   brief:'对准塔身的条纹和海岸线，把六片图拼好。想看原样就点「看完整图」。'},
  {type:'hide',title:'船舱里的纪念章少了一枚',shown:['starfish','boat','shell','lighthouse'],hiddenIndex:0,choices:['shell','fish','starfish'],
   brief:'记好四枚纪念章上的图案，准备好再盖住。哪一枚被船长收走了？'},
  {type:'domino',voice:'domino-chain',title:'接通夜港的浮标',startMark:'lighthouse',tiles:[['fish','boat'],['shell','lighthouse'],['shell','fish']],
   brief:'从灯塔出发，把三块浮标牌接成一串。图案在另一头时，记得把牌转过来。'},
  {type:'sequence',title:'听清领航船的四下灯号',guidedSequence:false,colors:['coral','green','yellow','blue'],sequence:['yellow','blue','yellow','coral'],
   brief:'留心领航船的信号，有一盏灯会亮两次。等它闪完，再按顺序点回来。'},
  {type:'islandlamp',voice:'island-lamp',title:'三座灯塔送七帆回家',cols:6,rows:4,islands:[1,3,8,9,12,17,22],boats:[2,4,6,11,13,21,23],rocks:[10,14],limit:3,
   brief:'只有三座灯塔。先找被礁石挡住的船，再看看哪座岛可以照到几条还没亮的船。'},
  {type:'care',voice:'pillow',title:'听着海浪说晚安',animal:'rabbit',lampColor:'#aacddd',
   brief:'七条小船都进港了。帮小兔放好枕头，盖上被子，关掉小灯，听着海浪睡吧。'}
 ];
 return {theme,stations,levels:rounds.map((r,index)=>{
  const stationIndex=Math.floor(index/5);
  return {id:day*20+index+1,day,index,theme,stationIndex,station:stations[stationIndex],voice:r.type,...r};
 })};
}
module.exports={islandsChapter};

},
"src/chapter-levers.js":function(require,module,exports){
function leversChapter(day){
 const theme='小熊跷跷板',stations=['草地游乐场','树荫点心铺','林间照相馆','晚风小木台'];
 const step=10-5*5/18;
 const rounds=[
  {type:'bearlever',voice:'bear-lever',title:'小鸭坐近还是坐远',span:2,bear:-1,riders:[{kind:'duck',weight:1,start:0}],
   brief:'小熊坐着不动。点小鸭，再点右边的空座。小鸭轻，坐远一点会怎样？'},
  {type:'find',title:'找齐小鸭的入场牌',target:'duck',items:['duck','turtle','leaf','duck','rabbit'],
   brief:'小鸭把两张入场牌落在草地上了。找找哪两张画着鸭子。'},
  {type:'rotate',title:'扶正游乐场的路牌',icons:['bear','duck','tree'],rotations:[1,2,3],
   brief:'小熊、小鸭和树都歪了。转一转，让大家都站直。'},
  {type:'trace',title:'走过高低木桩',points:[[.10,.73],[.26,.45],[.42,.23],[.58,.23],[.74,.45],[.90,.73]],
   brief:'从亮星星出发，一步步爬上木桩，再从另一头走下来。'},
  {type:'bridge',title:'搭桥去吃点心',targets:['star','moon','circle'],items:['moon','circle','star'],
   brief:'星星、月牙和圆形各缺一块。看清桥上的缺口，把木板搭好。'},
  {type:'order',title:'给小熊挑野餐帽',icon:'hat',sizes:[36+step,36+2*step,36],
   brief:'小熊带来三顶大小不同的帽子。先挑最小的，再从小到大排好。'},
  {type:'share',title:'分完树下的五颗草莓',recipients:['duck','bear','turtle'],needs:[1,2,2],gifts:Array(5).fill('strawberry'),
   brief:'小鸭、小熊和小龟都饿了。照着盘子里的圆点分草莓，刚好分完。'},
  {type:'spot',title:'谁换了野餐垫上的图案',left:['bear','hat','leaf','duck','strawberry','tree'],right:['bear','mushroom','leaf','duck','strawberry','flower'],differences:[1,5],
   brief:'两张野餐垫只有两处不同。看看右边哪两个图案换了。'},
  {type:'layers',voice:'fresh-layers',title:'树下的小熊贴画',elements:['tree','bear','mushroom'],targetOrder:[0,2,1],
   brief:'对照小样看看谁挡住了谁。从最后面那层开始，把树、蘑菇和小熊贴好。'},
  {type:'bearlever',voice:'bear-lever',title:'给小兔和小鸭都留座',span:3,bear:-2,riders:[{kind:'rabbit',weight:2,start:0},{kind:'duck',weight:1,start:0}],
   brief:'小兔和小熊一样重，小鸭轻一些。试试谁坐近、谁坐远，让两位都坐好。'},
  {type:'hide',title:'哪位伙伴躲到树后了',shown:['turtle','duck','rabbit','bear'],hiddenIndex:2,choices:['bear','rabbit','turtle'],
   brief:'照相前来玩捉迷藏。记好四位伙伴，再看看谁悄悄躲起来了。'},
  {type:'domino',voice:'domino-chain',title:'接起合影的花边',startMark:'bear',tiles:[['rabbit','duck'],['turtle','rabbit'],['duck','bear']],
   brief:'从小熊那端出发。把相同的动物接在一起，方向不对就把牌调个头。'},
  {type:'pattern',voice:'pattern-gap',title:'补齐相册中间的小脚印',cycle:['duck','rabbit','turtle'],series:['duck','rabbit','turtle','rabbit','turtle'],gapIndex:3,answer:'duck',choices:['rabbit','turtle','duck'],
   brief:'三位伙伴轮流在相册上盖章。顺着图案往下看，中间空着的地方该轮到谁？'},
  {type:'framephoto',voice:'camera-frame',title:'给小熊和小鸭拍张竖照',cols:4,rows:3,frame:[2,1],startFrame:[0,0],rotatable:true,
   subjects:['hat','tree','leaf','rabbit','star','flower','turtle','bear','heart','moon','kite','duck'],wanted:['bear','duck'],
   brief:'小鸭正好在小熊下面。移动取景框，转个方向，让两位一起入镜。'},
  {type:'puzzle',voice:'puzzle-challenge',title:'拼回林间树屋的照片',picture:'treehouse',cols:3,rows:2,pieces:[2,5,4,0,3,1],referenceMode:'on-demand',guideOpacity:.12*(1-14/18),
   brief:'顺着枝叶和屋顶的边线，拼回六块照片。需要提醒就点「看完整图」。'},
  {type:'memory',title:'翻出木台上的三对搭档',cards:['rabbit','duck','turtle','duck','turtle','rabbit'],
   brief:'小兔、小鸭和小龟都有一位搭档。记好翻过的牌，把三对伙伴找齐。'},
  {type:'commands',voice:'fresh-commands',title:'绕过树丛送来小木凳',cols:3,rows:3,start:0,end:8,blocked:[1,7],maxCommands:4,initialCommands:['down'],
   brief:'送凳子的小车先往下走。只剩三步，想想在哪里转弯才能开到星星旁。'},
  {type:'sequence',title:'记住木台边的四下灯号',guidedSequence:false,colors:['yellow','blue','coral','green'],sequence:['coral','yellow','blue','coral'],
   brief:'天暗了，木台边的灯闪了四下。记住先后顺序，再照着点一遍。'},
  {type:'bearlever',voice:'bear-lever',title:'三位伙伴换座啦',span:4,bear:-2,riders:[{kind:'rabbit',weight:2,start:4},{kind:'duck',weight:1,start:2},{kind:'turtle',weight:3,start:-4}],
   brief:'小熊坐着不动，另外三位都能换座。看看谁那边低，试着让重的伙伴靠近中间。'},
  {type:'care',title:'和小熊说声晚安',voice:'pillow',animal:'bear',lampColor:'#f2cf97',
   brief:'跷跷板停稳了，小熊也困了。放好枕头，盖上被子，轻轻关灯。'}
 ];
 return {theme,stations,levels:rounds.map((r,index)=>{
  const stationIndex=Math.floor(index/5);
  return {id:day*20+index+1,day,index,theme,stationIndex,station:stations[stationIndex],voice:r.type,...r};
 })};
}
module.exports={leversChapter};

},
"src/chapter-sweets.js":function(require,module,exports){
function sweetsChapter(day){
 const theme='糖果消消站',stations=['果香小摊','糖霜小屋','彩纸包装台','月光礼物车'];
 const step=10-5*3/18;
 const rounds=[
  {type:'sweetclear',voice:'sweet-clear',title:'一口袋圆糖和方糖',cols:3,rows:2,sweets:[1,1,2,1,2,2],
   brief:'点一颗红圆糖，和它连着的圆糖都会收起来。再点蓝方糖试试。'},
  {type:'find',title:'挑出草莓味的标签',target:'strawberry',items:['apple','strawberry','pear','orange','strawberry'],
   brief:'两罐糖都要贴草莓标签。找出两颗带着小绿叶的草莓。'},
  {type:'trace',title:'画一根弯头糖棒',points:[[.36,.83],[.36,.48],[.42,.16],[.59,.12],[.69,.43]],
   brief:'从糖棒底下的亮星星出发，往上走，再弯出一个小钩子。'},
  {type:'order',title:'梨子模具排好队',icon:'pear',sizes:[36+step,36,36+2*step],
   brief:'三个梨子模具大小不一样。先点最小的，再点大一点的。'},
  {type:'bridge',title:'搭好通往糖屋的桥',targets:['heart','star','square'],items:['square','heart','star'],
   brief:'过了小桥就到糖屋啦。把爱心、星星和方块放回一样的缺口。'},
  {type:'rotate',title:'把糖屋的招牌转正',icons:['pear','cupcake','strawberry'],rotations:[2,3,1],
   brief:'看一看旁边的小样。转动三块招牌，让梨把儿和草莓叶都朝上。'},
  {type:'memory',title:'翻一翻点心盒盖',cards:['cupcake','strawberry','strawberry','cupcake'],
   brief:'两只盒盖上画着小蛋糕，两只画着草莓。翻开来，给它们配成对。'},
  {type:'spot',title:'哪两枚糖霜印变了',left:['strawberry','heart','pear','cupcake','star','apple'],right:['strawberry','heart','banana','cupcake','star','orange'],differences:[2,5],
   brief:'两盘糖霜印里有两处不一样。一个个对照，点出右边变了的图案。'},
  {type:'share',title:'分好新烤的小蛋糕',recipients:['cat','rabbit','penguin'],needs:[2,2,1],gifts:Array(5).fill('cupcake'),
   brief:'小伙伴带着盘子来啦。数一数盘子里的圆点，每个点送一块小蛋糕。'},
  {type:'sweetclear',voice:'sweet-clear',title:'让两颗圆糖靠在一起',cols:3,rows:3,sweets:[1,3,1,2,2,3,2,2,3],
   brief:'看看蓝方糖上面有什么。先收哪一片，才能让两颗红圆糖碰到一起？'},
  {type:'layers',voice:'fresh-layers',title:'叠出礼盒封面',elements:['strawberry','leaf','cupcake'],targetOrder:[1,2,0],
   brief:'看看小样，哪张贴纸盖住了另一张？先贴最底下的，再一层层往上加。'},
  {type:'ribboncut',voice:'ribbon-cut',title:'给糖袋剪三根带子',units:7,orderLengths:[1,5,1],ribbonColor:'#d06581',
   brief:'长带子扎袋口，两根短带子装饰袋角。对着小样选好两个剪口，再剪开。'},
  {type:'pattern',voice:'pattern-gap',title:'补好糖纸的水果边',cycle:['orange','pear','strawberry'],series:['orange','pear','strawberry','orange','strawberry'],gapIndex:4,answer:'pear',choices:['strawberry','orange','pear'],
   brief:'糖纸上的水果轮流排队。看看前面三个的次序，把中间空着的图案补好。'},
  {type:'framephoto',voice:'camera-frame',title:'给水果礼盒拍张照',cols:4,rows:3,frame:[2,1],startFrame:[0,0],rotatable:true,
   subjects:['star','hat','heart','leaf','flower','apple','pear','cupcake','orange','moon','strawberry','banana'],wanted:['pear','strawberry'],
   brief:'梨子和草莓上下挨着。挪一挪相框，转个方向，只把这两样拍进去。'},
  {type:'puzzle',voice:'puzzle-challenge',title:'拼好果园送来的农场画',picture:'farm',cols:3,rows:2,pieces:[4,5,3,1,0,2],referenceMode:'on-demand',guideOpacity:.12*(1-14/18),
   brief:'礼盒里还有一张农场画。找一找风车和小路的边，把六片画拼起来。'},
  {type:'hide',title:'礼物车里少了哪样点心',shown:['pear','cupcake','sandwich','strawberry'],hiddenIndex:2,choices:['cupcake','sandwich','pear'],
   brief:'记好车上的四样点心。准备好再藏，看看小伙伴带走了哪一样。'},
  {type:'domino',voice:'domino-chain',title:'接上糖车的水果车厢',startMark:'pear',tiles:[['orange','apple'],['strawberry','pear'],['orange','strawberry']],
   brief:'从梨子车头开始接车厢。两头的水果要一样，接不上就把车厢掉个头。'},
  {type:'sequence',title:'记住糖车的四下灯光',guidedSequence:false,colors:['yellow','blue','coral','green'],sequence:['blue','green','blue','coral'],
   brief:'礼物车开到家门口会闪四下灯。先看示范，再把刚才的灯号点一遍。'},
  {type:'sweetclear',voice:'sweet-clear',title:'收好最后一盘星星糖',cols:4,rows:4,sweets:[4,1,3,1,4,1,1,3,1,2,2,3,3,2,1,4],
   brief:'右边有颗红圆糖想落下来。先帮它找伙伴，再看看空出来的地方会挪来哪些糖。'},
  {type:'care',voice:'pillow',title:'糖车到家小猫晚安',animal:'cat',lampColor:'#f6bcac',
   brief:'礼物送完啦。给小猫放好枕头，盖上被子，轻轻关掉小灯。'}
 ];
 return {theme,stations,levels:rounds.map((r,index)=>{
  const stationIndex=Math.floor(index/5);
  return {id:day*20+index+1,day,index,theme,stationIndex,station:stations[stationIndex],voice:r.type,...r};
 })};
}
module.exports={sweetsChapter};

},
"src/chapter-cubes.js":function(require,module,exports){
function cubesChapter(day){
 const theme='翻滚方块岛',stations=['积木小码头','方砖吊桥','海边积木城','星光灯塔'];
 const step=10-5*2/18;
 const rounds=[
  {type:'starcube',voice:'star-cube',title:'翻个身，星星出来啦',cols:2,rows:1,start:0,end:1,starFace:2,
   brief:'星星躲在左边。点右边的小旗，让方块翻个身，看看星星跑到哪儿了。'},
  {type:'find',title:'找出方方的船票',target:'square',items:['triangle','square','star','circle','square'],
   brief:'上岛要用方船票。找找两张四个角、四条边一样长的票。'},
  {type:'order',title:'小船挨个靠岸',icon:'boat',sizes:[39+2*step,39,39+step],
   brief:'小船要从窄窄的水道进港。先点最小的船，再点大一点的。'},
  {type:'trace',title:'沿着石阶登上小岛',points:[[.08,.78],[.32,.78],[.32,.47],[.58,.47],[.58,.16],[.86,.16]],
   brief:'从左下角的亮星星出发。顺着石阶走一段，爬一层，再走一段。'},
  {type:'sort',title:'把船上的行李卸下来',categories:['toy','fruit'],items:[{icon:'block',category:'toy'},{icon:'orange',category:'fruit'},{icon:'apple',category:'fruit'},{icon:'kite',category:'toy'}],
   brief:'积木和风筝送进玩具篮，苹果和橙子送进水果篮。'},
  {type:'bridge',title:'嵌好吊桥的三块踏板',targets:['square','star','triangle'],items:['star','triangle','square'],
   brief:'踏板上有方形、星形和三角形的洞。把三块木板送到合适的洞里。'},
  {type:'rotate',title:'转正桥头的航标牌',icons:['lighthouse','boat','penguin'],rotations:[2,1,3],
   brief:'风把三块牌子吹歪了。看清灯塔顶、船帆和企鹅的头，把牌子转正。'},
  {type:'spot',title:'吊桥两头的浮雕',left:['square','boat','shell','star','fish','lighthouse'],right:['square','boat','moon','star','triangle','lighthouse'],differences:[2,4],
   brief:'两边的木牌原来一模一样。对着找一找，哪两处图案变了？'},
  {type:'share',title:'给修桥队分橙子',recipients:['turtle','penguin','duck'],needs:[2,1,2],gifts:Array(5).fill('orange'),
   brief:'修桥的小伙伴来歇脚。看看每个盘子有几个圆点，给每个点放一个橙子。'},
  {type:'starcube',voice:'star-cube',title:'转个弯到桥那头',cols:3,rows:2,start:0,end:5,starFace:4,
   brief:'看看星星藏在哪一面。先往右滚还是先往下滚，才能到小旗时让星星朝上？'},
  {type:'mirror',voice:'fresh-mirror',title:'补好城门另一半的星纹',cols:3,rows:2,sourceCells:[0,2,3,4],
   brief:'城门两边的星星像照镜子。看看每颗星离中间有多远，补好另一边。'},
  {type:'pattern',voice:'pattern-gap',title:'城墙中间少了哪块砖',cycle:['square','shell','triangle'],series:['square','shell','triangle','square','triangle'],gapIndex:4,answer:'shell',choices:['triangle','shell','square'],
   brief:'方块、贝壳、三角轮流排队。看看中间缺的那格，该嵌哪块花砖？'},
  {type:'framephoto',voice:'camera-frame',title:'拍下城楼上的两位哨兵',cols:4,rows:3,frame:[2,1],startFrame:[0,0],rotatable:true,
   subjects:['boat','star','leaf','moon','heart','fish','shell','duck','tree','kite','square','penguin'],wanted:['duck','penguin'],
   brief:'小鸭和企鹅一个站在楼上，一个站在楼下。把相框竖起来，让它们一起入镜。'},
  {type:'domino',voice:'domino-chain',title:'接通从城门到海边的小路',startMark:'square',tiles:[['boat','shell'],['triangle','square'],['triangle','shell']],
   brief:'从方块城门出发，接到小船边。图案相同的两头才能挨着，试试把牌掉个头。'},
  {type:'puzzle',voice:'puzzle-challenge',title:'拼一张积木城全景图',picture:'block-castle',cols:3,rows:2,pieces:[5,3,0,4,1,2],referenceMode:'on-demand',guideOpacity:.12*(1-14/18),
   brief:'对齐城墙和塔尖，把六块图拼成一座城。想看原来的样子，就点「看完整图」。'},
  {type:'memory',title:'配齐夜航船的三对标记',cards:['lighthouse','boat','shell','boat','shell','lighthouse'],
   brief:'船要出发了。记住灯塔、小船和贝壳藏在哪里，把三对标记都找出来。'},
  {type:'commands',voice:'fresh-commands',title:'给灯塔送去备用灯泡',cols:3,rows:3,start:2,end:8,blocked:[5,6],maxCommands:4,initialCommands:['left'],
   brief:'小车先往左开一格。排好剩下三步，让它绕过石头，把灯泡送到星星那里。'},
  {type:'sequence',title:'照着四下灯号回信',guidedSequence:false,colors:['blue','yellow','coral','green'],sequence:['yellow','green','coral','blue'],
   brief:'灯塔给小船发来了四下灯号。看完再点，按同样的顺序闪给它看。'},
  {type:'starcube',voice:'star-cube',title:'绕一圈，把星星送上塔顶',cols:3,rows:3,start:6,end:8,starFace:3,
   brief:'小旗就在右边，直走星星却会躲到侧面。试试先绕个小方圈，再去小旗那里。'},
  {type:'care',voice:'pillow',title:'灯塔下的小企鹅睡了',animal:'penguin',lampColor:'#f0ca89',
   brief:'星星在塔顶值夜。给小企鹅放好枕头，盖好被子，轻轻关掉床头灯。'}
 ];
 return {theme,stations,levels:rounds.map((r,index)=>{
  const stationIndex=Math.floor(index/5);
  return {id:day*20+index+1,day,index,theme,stationIndex,station:stations[stationIndex],voice:r.type,...r};
 })};
}
module.exports={cubesChapter};

},
"src/chapter-skies.js":function(require,module,exports){
function skiesChapter(day){
 const theme="积木天际线",stations=["积木小街","树梢露台","城堡工坊","星光楼顶"];
 const step=10-5*5/18;
 const rounds=[
  {type:"skyblocks",voice:"sky-blocks",title:"小街上第一对邻居",cols:2,rows:1,maxHeight:2,startHeights:[0,1],front:[1,2],side:[2],
   brief:"左边是空地，右边已经有一层。点一点，让两栋小楼都长到图样那么高。"},
  {type:"find",title:"找出盖楼的积木",target:"block",items:["train","block","ball","kite","block"],
   brief:"小火车送来的玩具里，哪两件是盖楼用的积木？"},
  {type:"trace",title:"沿屋檐画两个尖顶",points:[[.09,.7],[.28,.34],[.47,.7],[.69,.15],[.91,.7]],
   brief:"从最左边的星星出发，先画矮屋顶，再画高屋顶。"},
  {type:"rotate",title:"把街角的三块招牌转正",icons:["lighthouse","train","rocket"],rotations:[1,3,2],
   brief:"看看小图，转动灯塔、火车和火箭的牌子，让它们都站稳。"},
  {type:"bridge",title:"补上楼间的空中走廊",targets:["square","moon","triangle"],items:["moon","triangle","square"],
   brief:"从小街去露台要走空中桥。把带着图案的三块板送回相同的缺口。"},
  {type:"order",title:"给露台上的树排排队",icon:"tree",sizes:[37+2*step,37,37+step],
   brief:"小树种成一排就像一架小楼梯。先点最小的，再慢慢变大。"},
  {type:"spot",title:"两张露台图哪里变了",left:["tree","kite","block","train","flower","ball"],right:["tree","rocket","block","train","leaf","ball"],differences:[1,4],
   brief:"从两边的树开始往后看。哪两个位置换了图案？"},
  {type:"memory",title:"凑齐两对屋顶风筝牌",cards:["kite","rocket","rocket","kite"],
   brief:"一对画风筝，一对画火箭。记住它们各自藏在哪里。"},
  {type:"layers",voice:"fresh-layers",title:"树梢后面露出塔尖",elements:["tree","lighthouse","kite"],targetOrder:[1,0,2],
   brief:"看看哪张贴纸在最前面。先放最远的，再贴上挡住它的两张。"},
  {type:"skyblocks",voice:"sky-blocks",title:"两排小楼谁更高",cols:2,rows:2,maxHeight:2,startHeights:[0,0,0,0],front:[2,1],side:[1,2],
   brief:"从正面看，前后两栋只比最高处。再从左边看看，哪一排该高一些？"},
  {type:"hide",title:"工坊搬走了哪样玩具",shown:["block","train","ball","kite"],hiddenIndex:1,choices:["ball","kite","train"],
   brief:"记住四样玩具。等搬走一件，看看桌上少了什么。"},
  {type:"printmask",voice:"studio-print",title:"印出城堡的三扇亮窗",cols:2,rows:2,plates:[[0,2],[1,3],[0,1],[2,3]],targetCells:[1,2,3],
   brief:"左上角的窗户睡着了。挑两枚印章，让另外三扇窗亮起来。"},
  {type:"pattern",voice:"pattern-gap",title:"城墙上缺了一面小旗",cycle:["block","rocket","star"],series:["block","rocket","star","block","star"],gapIndex:4,answer:"rocket",choices:["star","block","rocket"],
   brief:"积木、火箭、星星轮流出现。城墙中间空出来的小旗该画什么？"},
  {type:"domino",voice:"domino-chain",title:"把积木路接到城门边",startMark:"block",tiles:[["rocket","train"],["star","rocket"],["train","block"]],
   brief:"从积木图案开始铺路。让相同的图案碰在一起，接不上就把路牌掉个头。"},
  {type:"puzzle",voice:"puzzle-challenge",title:"拼出楼下的火车站",picture:"toy-station",cols:3,rows:2,pieces:[3,5,1,4,0,2],referenceMode:"on-demand",guideOpacity:.12*(1-14/18),
   brief:"车站的画分成了六块。找找屋顶和铁轨的位置，想再看一眼就点「看完整图」。"},
  {type:"framephoto",voice:"camera-frame",title:"从楼顶拍下飞天火箭",cols:4,rows:3,frame:[2,1],startFrame:[0,1],rotatable:true,
   subjects:["tree","kite","moon","star","ball","flower","planet","rocket","block","train","heart","car"],wanted:["rocket","star"],
   brief:"星星在火箭正上方。把相框转成竖的，再把它们一起拍下来。"},
  {type:"commands",voice:"fresh-commands",title:"小车绕树送星灯",cols:3,rows:3,start:6,end:2,blocked:[0,5],maxCommands:4,initialCommands:["up"],
   brief:"小车从左下角出发，第一步已经排好。再排三个箭头，绕开树走到星星那儿。"},
  {type:"sequence",title:"学一学屋顶的闪灯暗号",guidedSequence:false,colors:["coral","green","yellow","blue"],sequence:["green","yellow","green","blue"],
   brief:"屋顶的灯闪了四下，有一盏亮了两次。记住顺序，再照着点一遍。"},
  {type:"skyblocks",voice:"sky-blocks",title:"搭出夜空下的高高低低",cols:3,rows:2,maxHeight:3,startHeights:[0,0,0,0,0,0],front:[2,1,3],side:[3,2],
   brief:"哪一排能搭三层？看看正面和左边的图样，让高楼和矮楼都找到自己的位置。"},
  {type:"care",title:"小楼里的小狗睡着了",voice:"pillow",animal:"dog",lampColor:"#b1bee9",
   brief:"小街上安静下来啦。给小狗放好枕头、盖好被子，再关掉最后一盏灯。"}
 ];
 return {theme,stations,levels:rounds.map((r,index)=>{
  const stationIndex=Math.floor(index/5);
  return {id:day*20+index+1,day,index,theme,stationIndex,station:stations[stationIndex],voice:r.type,...r};
 })};
}
module.exports={skiesChapter};

},
"src/chapter-locks.js":function(require,module,exports){
function locksChapter(day){
 const theme='运河升船闸',stations=['柳湾小船坞','水獭渡口','运河水站','星光高码头'];
 const step=10-5*3/18;
 const rounds=[
  {type:'lockboat',voice:'canal-lock',title:'坐着小船上台阶',left:1,right:2,startBoat:1,startWater:1,startGate:'closed',
   brief:'小船已经在闸里啦。升一次水，和右边一样高了，就开右闸、开船。'},
  {type:'find',title:'谁在船坞吐泡泡',target:'fish',items:['shell','duck','fish','fish','boat'],
   brief:'仔细看看船边，找出两条会吐泡泡的小鱼。'},
  {type:'trace',title:'画出船坞的斜坡',points:[[.08,.74],[.3,.74],[.5,.43],[.7,.13],[.91,.13]],
   brief:'从左下角的亮星星出发，顺着斜坡爬到高高的岸上。'},
  {type:'order',title:'小鸭排队下水啦',icon:'duck',sizes:[36+step,36+2*step,36],
   brief:'让最小的鸭宝宝先下水，接着点大一点的，最后点最大的。'},
  {type:'bridge',title:'搭起船坞的跳板',targets:['fish','moon','shell'],items:['shell','fish','moon'],
   brief:'跳板上有三个缺口。认清小鱼、月亮和贝壳，把木板放回去。'},
  {type:'hide',title:'渡口谁躲进了芦苇丛',shown:['turtle','cat','duck','penguin'],hiddenIndex:0,choices:['duck','turtle','penguin'],
   brief:'先看看渡口的四位小伙伴。记住以后，找出躲进芦苇丛的那一位。'},
  {type:'sort',title:'分好渡口的两篮货',categories:['fruit','toy'],items:[{icon:'ball',category:'toy'},{icon:'pear',category:'fruit'},{icon:'kite',category:'toy'},{icon:'orange',category:'fruit'}],
   brief:'梨子和橙子装进水果篮，皮球和风筝放进玩具篮。'},
  {type:'spot',title:'渡口招牌悄悄变了',left:['boat','duck','leaf','shell','fish','star'],right:['boat','duck','moon','shell','turtle','star'],differences:[2,4],
   brief:'渡口两头各有一块招牌。对着看一看，哪两个地方画得不一样？'},
  {type:'share',title:'给渡口的水手分梨子',recipients:['penguin','turtle','duck'],needs:[1,2,2],gifts:Array(5).fill('pear'),
   brief:'水手们来吃点心啦。每个盘子里有几个圆点，就分给它几只梨。'},
  {type:'lockboat',voice:'canal-lock',title:'小船跟着水面往下降',left:2,right:1,startBoat:0,startWater:2,startGate:'left',
   brief:'左闸开着，先开船进闸。关好左闸才能降水，让小船去低处的渡口。'},
  {type:'mirror',voice:'fresh-mirror',title:'水站两边的星星窗',cols:3,rows:2,sourceCells:[0,1,4,5],
   brief:'把中间的线当作镜子。看好左边的四颗星，在右边点出它们的倒影。'},
  {type:'pattern',voice:'pattern-gap',title:'接上水管中间的花纹',cycle:['duck','fish','shell'],series:['duck','fish','shell','duck','shell'],gapIndex:4,answer:'fish',choices:['shell','duck','fish'],
   brief:'小鸭、小鱼、贝壳轮着来。看看水管中间空着的那一格，少了谁？'},
  {type:'pour',voice:'spring-pour',title:'借三个量杯试水位',capacities:[5,4,3],startWater:[5,0,0],goalWater:[4,1,0],
   brief:'让大杯留下四格水，中杯留一格，小杯空着。试试借小杯把多的水倒回来。'},
  {type:'domino',voice:'domino-chain',title:'从小鱼标记接到水站灯塔',startMark:'fish',tiles:[['lighthouse','boat'],['shell','fish'],['shell','boat']],
   brief:'从小鱼开始，让相同图案挨在一起。哪块牌要掉个头，才能一路接到灯塔？'},
  {type:'framephoto',voice:'camera-frame',title:'给水站的两位船长合影',cols:4,rows:3,frame:[2,1],startFrame:[0,0],rotatable:true,
   subjects:['fish','star','leaf','shell','boat','heart','turtle','kite','flower','moon','duck','tree'],wanted:['turtle','duck'],
   brief:'小乌龟在小鸭上面。把相框竖起来，移到两位船长那里，别把别人拍进去。'},
  {type:'memory',title:'找齐高码头的三对船票',cards:['duck','shell','boat','duck','shell','boat'],
   brief:'小鸭、贝壳和帆船各有两张票。翻一翻，把三对船票都配好。'},
  {type:'commands',voice:'fresh-commands',title:'从高码头把缆绳送下去',cols:3,rows:3,start:2,end:6,blocked:[1,7],maxCommands:4,initialCommands:['down'],
   brief:'小车从右上角出发，第一步已经向下。再排三步，绕过障碍，把缆绳送到星星那里。'},
  {type:'sequence',title:'记住闸楼的四下灯号',guidedSequence:false,colors:['green','blue','yellow','coral'],sequence:['coral','blue','yellow','coral'],
   brief:'闸楼发来四下灯号。听好，看清第一盏和最后一盏，再照着顺序点亮。'},
  {type:'lockboat',voice:'canal-lock',title:'先接小船，再送上高码头',left:1,right:3,startBoat:0,startWater:3,startGate:'closed',
   brief:'小船在左边低处等你，闸里的水却很高。先让小船进闸，再把它送到右边的小旗旁。'},
  {type:'care',voice:'pillow',title:'水手小鸭在船舱里睡着了',animal:'duck',lampColor:'#9cdedb',
   brief:'小船靠好岸了。给小鸭放好枕头，盖上被子，轻轻关掉船舱里的灯。'}
 ];
 return {theme,stations,levels:rounds.map((r,index)=>{
  const stationIndex=Math.floor(index/5);
  return {id:day*20+index+1,day,index,theme,stationIndex,station:stations[stationIndex],voice:r.type,...r};
 })};
}
module.exports={locksChapter};

},
"src/chapter-clocks.js":function(require,module,exports){
function clocksChapter(day){
 const theme='瓢虫花钟',stations=['露珠草地','蘑菇小桥','花环小铺','月下花园'];
 const step=10-5*3/18;
 const rounds=[
  {type:'flowerclock',voice:'flower-clock',title:'瓢虫的第一对小花',size:6,start:0,cards:[1,2],flowers:[2,3],thorns:[],
   brief:'从瓢虫身边顺着箭头数。先跳几步能落在第一朵花上？每张卡只能用一次。'},
  {type:'find',title:'找一对带露珠的小花',target:'flower',items:['flower','leaf','mushroom','flower','tree'],
   brief:'露珠躲在花心里。草地上有两朵小花，把它们都找出来吧。'},
  {type:'trace',title:'画出瓢虫飞过的拱门',points:[[.12,.8],[.22,.37],[.48,.16],[.74,.35],[.87,.79]],
   brief:'从左边草尖飞起来，经过最高的那颗星，再落到右边的草尖。'},
  {type:'order',title:'小蘑菇排到大蘑菇',icon:'mushroom',sizes:[38+step,38+step*2,38],
   brief:'三把蘑菇伞要排成一队。先点最小的，再点大一点的。'},
  {type:'rotate',title:'扶正风吹歪的小木牌',icons:['mushroom','tree','rabbit'],rotations:[3,2,3],
   brief:'看看旁边的小图，把蘑菇伞、小树和兔耳朵都转到朝上。'},
  {type:'bridge',title:'补好蘑菇桥的三个洞',targets:['heart','moon','circle'],items:['moon','circle','heart'],
   brief:'月牙、圆形和爱心各有一个家。让每块桥板都对准自己的洞。'},
  {type:'spot',title:'桥上的花纹变了两处',left:['mushroom','tree','leaf','flower','rabbit','heart'],right:['mushroom','carrot','leaf','flower','rabbit','star'],differences:[1,5],
   brief:'桥的两边刻着花纹。看一看，右边哪两个图案和左边不一样？'},
  {type:'hide',title:'小兔带走了哪件礼物',shown:['leaf','flower','mushroom','carrot'],hiddenIndex:2,choices:['leaf','mushroom','flower'],
   brief:'记好桥边的四件礼物。等小兔带走一件，再把少的那件找出来。'},
  {type:'layers',voice:'fresh-layers',title:'桥边的蘑菇明信片',elements:['leaf','mushroom','flower'],targetOrder:[1,2,0],
   brief:'哪张贴纸被挡住了？看看小样，从最后面开始贴，一层层叠起来。'},
  {type:'flowerclock',voice:'flower-clock',title:'绕到花钟的另一边',size:7,start:4,cards:[1,2,3],flowers:[6,2,3],thorns:[],
   brief:'顺着箭头跳，经过最上面还能接着数。想一想，三张卡怎样排才能采齐三朵花？'},
  {type:'ribboncut',voice:'ribbon-cut',title:'给花环剪两条短穗和长带',units:8,orderLengths:[1,6,1],ribbonColor:'#c95c88',
   brief:'长带绕花环，两条一样短的穗子挂两边。照着小样选两个剪口再剪。'},
  {type:'pattern',voice:'pattern-gap',title:'花环中间掉了什么',cycle:['mushroom','leaf','flower'],series:['mushroom','leaf','flower','leaf','flower'],gapIndex:3,answer:'mushroom',choices:['leaf','flower','mushroom'],
   brief:'蘑菇、叶子和花朵轮流出现。看看中间的空位，该放回哪一种？'},
  {type:'memory',title:'给小铺的吊牌配对',cards:['flower','mushroom','carrot','mushroom','carrot','flower'],
   brief:'把花朵、蘑菇和胡萝卜的吊牌翻出来。两张一样的配成一对。'},
  {type:'flowerbeds',voice:'flower-beds',title:'在花环小铺门口种花',cols:3,seeds:3,fixed:[0,1,0,2,0,2],
   brief:'三朵花已经种好。看看每块空地旁边的花，挨着一条边的要种得不一样。'},
  {type:'puzzle',voice:'puzzle-challenge',title:'拼好花园的六块画片',picture:'garden',cols:3,rows:2,pieces:[2,4,5,0,3,1],referenceMode:'on-demand',guideOpacity:.12*(1-14/18),
   brief:'帮小兔拼好花园。想看原画就点「看完整图」。'},
  {type:'domino',voice:'domino-chain',title:'从叶子铺到月亮',startMark:'leaf',tiles:[['moon','mushroom'],['flower','leaf'],['mushroom','flower']],
   brief:'从叶子出发，让一样的图案挨在一起。把路牌掉个头，接出一条通往月亮的小路。'},
  {type:'framephoto',voice:'camera-frame',title:'拍下小兔和头顶的花',cols:4,rows:3,frame:[2,1],startFrame:[0,0],rotatable:true,
   subjects:['moon','carrot','tree','heart','star','mushroom','leaf','flower','apple','kite','pear','rabbit'],wanted:['flower','rabbit'],
   brief:'小兔坐在花朵下面。把相框挪过去，转个方向，只把它们俩装进照片。'},
  {type:'sequence',title:'记住萤火虫的四下暗号',guidedSequence:false,colors:['green','blue','coral','yellow'],sequence:['coral','blue','coral','green'],
   brief:'萤火虫闪了四下，第一下和第三下颜色一样。看完后照着顺序点一遍。'},
  {type:'flowerclock',voice:'flower-clock',title:'跳过尖刺采齐月光花',size:8,start:0,cards:[1,2,3,4],flowers:[2,3,5],thorns:[1],
   brief:'尖刺能跳过，不能停。四张卡要采三朵花，记得留一步在空叶子上歇歇脚。'},
  {type:'care',voice:'pillow',title:'小兔枕着花香睡着了',animal:'rabbit',lampColor:'#f0bbcf',
   brief:'瓢虫收起翅膀，小兔也困啦。放好枕头，盖上被子，轻轻关掉小灯。'}
 ];
 return {theme,stations,levels:rounds.map((r,index)=>{
  const stationIndex=Math.floor(index/5);
  return {id:day*20+index+1,day,index,theme,stationIndex,station:stations[stationIndex],voice:r.type,...r};
 })};
}
module.exports={clocksChapter};

},
"src/adventure-layout.js":function(require,module,exports){
const {DAYS,UI}=require('./layout'),{CHAPTERS}=require('./adventure-data');
const AUI={...UI,speaker:{x:330,y:619,w:76,h:72},next:{x:950,y:619,w:270,h:72},story:{x:400,y:515,w:230,h:82},library:{x:650,y:515,w:260,h:82},recommend:{x:930,y:515,w:290,h:82},again:{x:665,y:619,w:260,h:72},finish:{x:950,y:619,w:270,h:72},field:{x:440,y:245,w:730,h:315}};
const box=(x,y,w,h,kind,value)=>({x,y,w,h,kind,value});
function layout(s,free){
 const m={cards:DAYS.slice(0,CHAPTERS.length),items:[],targets:[],palette:[],colors:[],field:AUI.field};if(s.active===null)return m;
 const r=s.chapters[s.active].run,mode=CHAPTERS[s.active].mode;if(!r)return m;
 if(mode==='sea'){
  if(r.step===0)m.items=[0,1,2].map(i=>box(450+i*185,340,160,145,'choose',i));
  if(r.step===1)m.items=[0,1,2].map(i=>box(455+i*225,365,210,100,'mark',i));
  if(r.step===2){m.items=[box(445,405,165,110,'carry',0)];m.targets=[box(1010,275,205,220,'mark',0)];}
  if(r.step===3)m.items=[box(860,315,170,145,'mark',0)];
 }
 if(mode==='snow'){
  if(r.step===0)m.items=[0,1,2].map(i=>box(445+i*175,405,155,100,'choose',i));
  if(r.step===1){m.items=[box(480,430,155,100,'carry',0)];m.targets=[box(830,260,245,290,'mark',0)];}
  if(r.step===2)m.items=[0,1].map(i=>box(485+i*360,270,290,230,'choose',i));
  if(r.step===3)m.items=[box(1030,310,145,180,'mark',0)];
 }
 if(mode==='kite'){
  if(r.step===0)m.items=[0,1,2].map(i=>box(440+i*245,270,215,240,'choose',i));
  if(r.step===1)m.items=[0,1,2].map(i=>box(455+i*230,310,200,160,'mark',i));
  if(r.step===2)m.items=[box(540,290,100,100,'mark',0),box(760,370,100,100,'mark',1),box(980,290,100,100,'mark',2)];
 }
 if(mode==='space'){
  if(r.step===0)m.items=[0,1,2].map(i=>box(445+i*250,260,215,230,'mark',i));
  if(r.step===1)m.items=[box(810,250,130,105,'mark',0),box(710,410,140,115,'mark',1),box(920,410,140,115,'mark',2)];
 }
 if(mode==='garden'){m.palette=[0,1,2].map(i=>box(435+i*150,160,135,70,'palette',i));m.colors=[0,1,2].map(i=>box(960+i*80,160,65,70,'color',i));}
 if(mode==='park')m.items=[box(425,240,245,290,'mark',0),box(730,370,210,150,'mark',1),box(1020,260,175,245,'mark',2)];
 if(mode==='space'&&r.step===2||mode==='kite'&&r.step===3)m.items=[box((free?.x||840)-80,(free?.y||360)-85,160,170,'fly',0)];
 return m;
}
module.exports={AUI,layout,box};

},
"src/layout.js":function(require,module,exports){
const WIDTH = 1280;
const HEIGHT = 720;
const {CHAPTER_COUNT}=require('./levels');
const UI = {
  back: { x: 26, y: 24, w: 82, h: 62 },
  start: { x: 645, y: 515, w: 410, h: 82 },
  end: { x: 490, y: 608, w: 300, h: 80 },
  parentMenu: { x: 130, y: 24, w: 160, h: 76 },
  mute: { x: 1100, y: 100, w: 146, h: 48 },
  speaker: { x: 1107, y: 623, w: 76, h: 66 },
  next: { x: 865, y: 619, w: 300, h: 76 },
  prevPage: { x: 402, y: 151, w: 135, h: 60 },
  nextPage: { x: 1084, y: 151, w: 135, h: 60 },
  retry: { x: 490, y: 410, w: 300, h: 76 },
};
const CHAPTER_PAGE_SIZE = 10;
const chapterPageCount = Math.ceil(CHAPTER_COUNT / CHAPTER_PAGE_SIZE);

function pageForDay(day) {
  return Math.floor(Math.max(0, day) / CHAPTER_PAGE_SIZE);
}
function daysOnPage(page) {
  const start = page * CHAPTER_PAGE_SIZE;
  return DAYS.slice(start, start + CHAPTER_PAGE_SIZE);
}
function chapterPageDirection(controls, point, page, padding = 0) {
  if (page > 0 && contains(controls.prevPage, point, padding)) return -1;
  if (page + 1 < chapterPageCount && contains(controls.nextPage, point, padding)) return 1;
  return 0;
}
const chapterColumns=CHAPTER_COUNT>8?5:CHAPTER_COUNT>6?4:3;
const chapterStep=828/chapterColumns;
const DAYS = Array.from({ length: CHAPTER_COUNT }, (_, i) => ({
  x: 400 + (i % chapterColumns) * chapterStep,
  y: 220 + Math.floor((i % CHAPTER_PAGE_SIZE) / chapterColumns) * 145,
  w: chapterStep-12,
  h: 128,
  day: i,
}));
function viewportTransform(viewport) {
  const { width, height } = viewport;
  const s = viewport.safeArea || {
    left: 0,
    top: 0,
    right: width,
    bottom: height,
  };
  const left = Math.max(0, s.left || 0),
    top = Math.max(0, s.top || 0);
  const right = Math.min(width, s.right == null ? width : s.right);
  const bottom = Math.min(height, s.bottom == null ? height : s.bottom);
  const fit = (l, t, r, b) => {
    if (r <= l || b <= t) return null;
    const scale = Math.min((r - l) / WIDTH, (b - t) / HEIGHT);
    return { x: l + (r - l - WIDTH * scale) / 2,
      y: t + (b - t - HEIGHT * scale) / 2, scale };
  };
  let content = fit(left, top, right, bottom) || { x: left, y: top, scale: 0.01 };
  const menu = viewport.menuRect;
  if (menu && [menu.left, menu.top, menu.right, menu.bottom].every(Number.isFinite)) {
    const m = { left: menu.left - 8, top: menu.top - 8, right: menu.right + 8, bottom: menu.bottom + 8 };
    const intersects = c => c.x < m.right && c.x + WIDTH * c.scale > m.left
      && c.y < m.bottom && c.y + HEIGHT * c.scale > m.top;
    if (intersects(content)) {
      // 优先利用胶囊旁的横屏空间；短屏才退到胶囊下方，始终等比。
      const options = [fit(left, top, Math.min(right, m.left), bottom),
        fit(Math.max(left, m.right), top, right, bottom),
        fit(left, Math.max(top, m.bottom), right, bottom),
        fit(left, top, right, Math.min(bottom, m.top))].filter(c => c && !intersects(c));
      options.sort((a, b) => b.scale - a.scale);
      if (options.length) content = options[0];
    }
  }
  const { x, y, scale } = content;
  return {
    x,
    y,
    scale,
    width,
    height,
    dpr: Math.min(3, Math.max(1, viewport.dpr || 1)),
    bounds: viewport.fullBleed
      ? { x: -x / scale, y: -y / scale, w: width / scale, h: height / scale }
      : { x: 0, y: 0, w: WIDTH, h: HEIGHT },
  };
}

function toLogical(v, x, y) {
  const point = { x: (x - v.x) / v.scale, y: (y - v.y) / v.scale };
  return point.x >= 0 && point.y >= 0 && point.x <= WIDTH && point.y <= HEIGHT
    ? point
    : null;
}
function contains(rect, point, padding = 0) {
  return (
    !!point &&
    point.x >= rect.x - padding &&
    point.y >= rect.y - padding &&
    point.x <= rect.x + rect.w + padding &&
    point.y <= rect.y + rect.h + padding
  );
}
function inCircle(circle, point, padding = 0) {
  return (
    !!point &&
    Math.hypot(point.x - circle.x, point.y - circle.y) <= circle.r + padding
  );
}
module.exports = {
  CHAPTER_PAGE_SIZE, chapterPageCount, pageForDay, daysOnPage, chapterPageDirection,
  DAYS,
  WIDTH,
  HEIGHT,
  UI,
  viewportTransform,
  toLogical,
  contains,
  inCircle,
};

},
"src/adventure-draw.js":function(require,module,exports){
const p=require('./paint'),{icon}=require('./icons'),fx=require('./feedback-draw'),{backdrop,fillBackdrop}=require('./scene-art'),{AUI}=require('./adventure-layout'),{CHAPTERS,COLORS}=require('./adventure-data'),a=require('./adventure-model'),{PARENT_UI,progressRect}=require('./parent-panel');
const center=r=>({x:r.x+r.w/2,y:r.y+r.h/2});
const sound=ui=>ui.muted?'声音：关':['locked','blocked'].includes(ui.audio?.status)?'点此开声':ui.audio?.status==='error'?'重试声音':'声音：开';
function lamp(ctx,x,y,color,size=70,on=true){p.round(ctx,x-size*.08,y,size*.16,size*.55,4,'#b7a18b');p.round(ctx,x-size*.42,y-size*.50,size*.84,size*.55,18,on?color:'#9ca5b5');p.round(ctx,x-size*.35,y+size*.45,size*.7,10,5,'#c7b096');}
function house(ctx,x,y,color,animal='bear',dark=false){p.round(ctx,x,y+65,300,230,20,'#e9d4b9');ctx.fillStyle='#b8abc1';ctx.beginPath();ctx.moveTo(x-20,y+70);ctx.lineTo(x+150,y-25);ctx.lineTo(x+320,y+70);ctx.fill();p.round(ctx,x+30,y+150,80,145,16,'#bca48c');p.round(ctx,x+160,y+115,110,100,15,dark?'#7e8ba6':color||'#c1d1e3');if(color)lamp(ctx,x+215,y+168,color,57,!dark);icon(ctx,animal,x+100,y+265,115);}
function kite(ctx,x,y,color,size=150){ctx.save();ctx.strokeStyle='#b09a82';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(x,y+size*.5);ctx.bezierCurveTo(x+60,y+size,x-30,y+size,x+30,y+size*1.3);ctx.stroke();ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(x,y-size*.55);ctx.lineTo(x+size*.42,y);ctx.lineTo(x,y+size*.55);ctx.lineTo(x-size*.42,y);ctx.closePath();ctx.fill();ctx.stroke();ctx.beginPath();ctx.moveTo(x,y-size*.5);ctx.lineTo(x,y+size*.5);ctx.moveTo(x-size*.4,y);ctx.lineTo(x+size*.4,y);ctx.stroke();p.star(ctx,x,y,20,'#fff6de');ctx.restore();}
function wheel(ctx,x,y,t=0){ctx.save();ctx.translate(x,y);ctx.rotate(t);ctx.strokeStyle='#a0acc6';ctx.lineWidth=6;ctx.beginPath();ctx.ellipse(0,0,95,95,0,0,Math.PI*2);ctx.stroke();for(let i=0;i<6;i++){const angle=i*Math.PI/3,xx=Math.cos(angle)*95,yy=Math.sin(angle)*95;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(xx,yy);ctx.stroke();p.round(ctx,xx-20,yy-10,40,32,12,COLORS[i%3]);}p.moon(ctx,0,0,24,'#c6cbe5');ctx.restore();ctx.strokeStyle='#a0acc6';ctx.beginPath();ctx.moveTo(x-48,y+148);ctx.lineTo(x,y);ctx.lineTo(x+48,y+148);ctx.stroke();}
function flowerObject(ctx,o,selected=false){if(selected)p.oval(ctx,o.x,o.y+25,45,18,'#f4df9f');if(o.kind===2)lamp(ctx,o.x,o.y,COLORS[o.color],70);else{if(o.kind===1)p.round(ctx,o.x-29,o.y+10,58,48,10,COLORS[o.color]);ctx.strokeStyle='#8fa98a';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(o.x,o.y+35);ctx.lineTo(o.x,o.y-12);ctx.stroke();for(let i=0;i<5;i++)p.oval(ctx,o.x+Math.cos(i*Math.PI*.4)*19,o.y-17+Math.sin(i*Math.PI*.4)*19,13,13,COLORS[o.color]);p.oval(ctx,o.x,o.y-17,12,12,'#fff2bd');}}
function actor(ctx,ui,quiet=false){fx.drawDuo(ctx,ui.images[quiet?ui.hero.bedtime:ui.hero.adventure],{x:16,y:255,w:310,h:335},{...ui,still:ui.still||quiet,companionQuiet:quiet,night:quiet},quiet?ui.hero.bedtime:ui.hero.adventure);p.text(ctx,`${ui.hero.name}陪着小铭`,170,604,22,'#607b91');}
function glow(ctx,r,done,selected=false){p.round(ctx,r.x,r.y,r.w,r.h,22,done?'#dceacc':selected?'#fff0bc':'#f8f2e4',done?'#9cb58a':selected?'#e3c36a':null);if(done)p.text(ctx,'✓',r.x+r.w-20,r.y+22,25,'#6f966a');}
function caption(s){const r=a.current(s),mode=CHAPTERS[s.active].mode;return {
 sea:['选喜欢的灯，再点下一步。','点点三个空位，把木板放好。','拖小船到右边；也可点小船再点小屋。','点点窗户，把小灯送进去。'],
 snow:['选一条喜欢的围巾。','把点心拖给企鹅；也可以点选后再点它。','两条小路都能回家，选喜欢的。','到家啦，点灯陪小企鹅说晚安。'],
 kite:['选一只喜欢的风筝。','点喜欢的点心，带一份或几份都可以。','点三个小结，把风筝线解开。','拖着风筝飞一飞，玩好了就收起来。'],
 space:['三个地方都能探索，先去哪儿都可以。','点飞船上的空位，把零件装好。','拖着飞船飞一飞，玩好了就休息。'],
 garden:['选物件和颜色，再点花园；拖动物件能换位置。'],park:['转轮、小船、月灯都可以点，玩好了就晚安。'],
 }[mode]?.[r.step]||'';}
function playful(ctx,s,ui,result=false){
 const r=a.current(s),c=CHAPTERS[s.active],m=ui.layout,mode=c.mode,marks=r.marks[r.step],color=COLORS[r.choices[0]??0],elapsed=ui.fun?Math.min(1,(ui.time-ui.fun.at)/2400):1,wiggle=elapsed<1?Math.sin(elapsed*Math.PI*2)*55:0;
 if(result){
  if(mode==='quiz'){if(s.active===0){house(ctx,780,260,'#f1cf78','rabbit');for(const x of [470,600,730])lamp(ctx,x,460,'#f1cf78',60);}else if(s.active===3){p.round(ctx,480,350,660,150,24,'#d4b38e');for(const [i,k]of ['strawberry','orange','cupcake','pear'].entries())icon(ctx,k,570+i*150,350+wiggle*.15,95);}else{ctx.strokeStyle='#ae9a81';ctx.lineWidth=6;for(const y of [480,510]){ctx.beginPath();ctx.moveTo(440,y);ctx.lineTo(1190,y);ctx.stroke();}icon(ctx,'train',800+wiggle*2,430,350);}return;}
  if(mode==='sea'){house(ctx,780,250,color);icon(ctx,'boat',560+wiggle,480,190);return;}
  if(mode==='snow'){house(ctx,790,250,'#e6c977','penguin');p.round(ctx,850,473,88,22,10,color);return;}
  if(mode==='space'){icon(ctx,'rocket',830+wiggle,370-wiggle,300);for(const [x,y]of [[560,260],[1100,300],[650,500]])p.star(ctx,x,y,24,'#f5da8d');return;}
  if(mode==='kite'){kite(ctx,880+wiggle,340,color,165);r.marks[1].forEach((v,i)=>icon(ctx,['sandwich','apple','pear'][v],570+i*130,490,80));return;}
 }
 if(mode==='garden'){p.round(ctx,432,242,754,330,30,'#e1e9c9');if(!r.objects.length)p.text(ctx,'这里可以摆你喜欢的花和小灯',810,420,26,'#8a9b79');r.objects.forEach((o,i)=>flowerObject(ctx,ui.dragObject?.index===i?{...o,x:ui.dragObject.x,y:ui.dragObject.y}:o,ui.dragObject?.index===i));if(!result){m.palette.forEach(x=>{p.button(ctx,x,['花朵','花盆','小灯'][x.value],23,r.palette===x.value);});m.colors.forEach(x=>{p.button(ctx,x,'',23,r.color===x.value);const z=center(x);p.oval(ctx,z.x,z.y,19,19,COLORS[x.value]);});}return;}
 if(mode==='park'){wheel(ctx,545,340,ui.fun?.value===0&&elapsed<1?elapsed*Math.PI*2:0);p.oval(ctx,850,480,125,44,'#b5d2df');icon(ctx,'boat',845+(ui.fun?.value===1?wiggle:0),430,170);lamp(ctx,1100,380,'#f3d580',125,r.marks[0].includes(2));if(!result){p.text(ctx,'转转轮',545,555,24);p.text(ctx,'放小船',845,555,24);p.text(ctx,'点月灯',1100,555,24);}return;}
 if(mode==='space'){
  if(r.step===0){m.items.forEach(x=>{glow(ctx,x,marks.includes(x.value));const z=center(x);icon(ctx,['planet','satellite','moon'][x.value],z.x,z.y-45,115);p.text(ctx,['小星球上','小卫星旁','月亮后面'][x.value],z.x,x.y+x.h-24,24);if(marks.includes(x.value))icon(ctx,['triangle','circle','square'][x.value],z.x,x.y+158,42);});}
  if(r.step===1){ctx.save();ctx.globalAlpha=.25+marks.length*.25;icon(ctx,'rocket',875,390,340);ctx.restore();m.items.forEach(x=>{glow(ctx,x,marks.includes(x.value));const z=center(x);icon(ctx,['triangle','circle','square'][x.value],z.x,z.y,55);});}
  if(r.step===2)icon(ctx,'rocket',ui.free?.x||840,ui.free?.y||360,180);return;
 }
 if(mode==='sea'){
  if(r.step===0){house(ctx,950,230,null);m.items.forEach(x=>{glow(ctx,x,false,r.choices[0]===x.value);const z=center(x);lamp(ctx,z.x,z.y,COLORS[x.value],80);});}
  if(r.step===1){p.round(ctx,430,265,780,295,50,'#abcfdc');m.items.forEach(x=>{glow(ctx,x,marks.includes(x.value));p.text(ctx,marks.includes(x.value)?'木板放好啦':'放木板',x.x+x.w/2,x.y+x.h/2,25);});}
  if(r.step===2){p.round(ctx,420,350,790,220,60,'#adcfdd');house(ctx,970,215,null);const z=marks.length?{x:1060,y:480}:ui.carry||{x:530,y:460};icon(ctx,'boat',z.x,z.y,160);lamp(ctx,z.x,z.y-50,color,43);}
  if(r.step===3){house(ctx,700,200,marks.length?color:null);if(!marks.length){p.round(ctx,860,315,170,145,20,'#dfebed');p.text(ctx,'把灯送进去',945,390,24);}else{icon(ctx,'heart',1080,310,60);}}
 }
 if(mode==='snow'){
  if(r.step===0){icon(ctx,'penguin',1050,370,230);if(r.choices[0]!==null)p.round(ctx,984,350,130,30,12,color);m.items.forEach(x=>{glow(ctx,x,false,r.choices[0]===x.value);p.round(ctx,x.x+20,x.y+30,115,26,10,COLORS[x.value]);p.round(ctx,x.x+100,x.y+40,25,48,7,COLORS[x.value]);});}
  if(r.step===1){icon(ctx,'penguin',950,390,240);p.round(ctx,888,370,125,26,12,color);if(!marks.length){const z=ui.carry||{x:557,y:480};icon(ctx,'cupcake',z.x,z.y,95);}else icon(ctx,'heart',1080,295,65);}
  if(r.step===2)m.items.forEach(x=>{glow(ctx,x,false,r.choices[2]===x.value);const z=center(x);if(x.value===0){icon(ctx,'tree',z.x,z.y-30,145);}else lamp(ctx,z.x,z.y-20,'#f2d37c',105);p.text(ctx,['走松树林','走灯光街'][x.value],z.x,x.y+x.h-35,26);});
  if(r.step===3){house(ctx,680,210,'#e8cf81','penguin',!!marks.length);p.round(ctx,740,433,90,22,9,color);if(r.choices[2]===0)icon(ctx,'tree',480,410,170);else lamp(ctx,485,410,'#eacf7c',90);lamp(ctx,1100,400,'#f0d98d',115,!marks.length);}
 }
 if(mode==='kite'){
  if(r.step===0)m.items.forEach(x=>{glow(ctx,x,false,r.choices[0]===x.value);const z=center(x);kite(ctx,z.x,z.y-35,COLORS[x.value],125);});
  if(r.step===1){m.items.forEach(x=>{glow(ctx,x,marks.includes(x.value));const z=center(x);icon(ctx,['sandwich','apple','pear'][x.value],z.x,z.y,105);});p.text(ctx,'喜欢哪份就带哪份，可以带多份',810,540,26);}
  if(r.step===2){kite(ctx,1040,220,color,100);ctx.strokeStyle='#b5a18d';ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(450,460);ctx.bezierCurveTo(720,170,820,580,1110,320);ctx.stroke();m.items.forEach(x=>{if(!marks.includes(x.value)){const z=center(x);p.oval(ctx,z.x,z.y,43,43,'#f6dfaa');p.text(ctx,'∞',z.x,z.y,55,'#ae9479');}else p.text(ctx,'✓',x.x+50,x.y+50,35,'#759b6f');});}
  if(r.step===3)kite(ctx,ui.free?.x||840,ui.free?.y||360,color,150);
 }
}
function panel(ctx,s,legacy,ui){
 fillBackdrop(ctx,'rgba(39,51,88,.43)',ui.bounds);p.round(ctx,260,125,760,490,30,'#fff8e8');p.text(ctx,'家长小面板',640,178,34);p.button(ctx,PARENT_UI.close,'×',32);
 if(ui.panel==='menu'){
  s.chapters.forEach((r,i)=>{const q=progressRect(i,9);p.round(ctx,q.x,q.y,q.w,q.h,15,i===s.active?'#dce9f7':'#edf0f5');p.text(ctx,`第 ${i+1} 章`,q.x+q.w/2,q.y+23,20);p.text(ctx,r.completedAt?'有纪念啦':i<=s.unlocked?'已解锁':'待开启',q.x+q.w/2,q.y+54,17,r.completedAt?'#638b70':'#7b8aa0');});
  p.text(ctx,'原打卡和旧进度都保留在益智练习中',640,398,23,'#71819a');p.button(ctx,PARENT_UI.reset,s.active===null?'先选一个章节':'本章再玩一次',24);p.button(ctx,PARENT_UI.next,a.canUnlock(s,legacy)?`开启第 ${s.unlocked+2} 章`:s.unlocked===8?'九章已全部开启':'下一章暂未开放',24);p.button(ctx,PARENT_UI.story,'益智练习与旧记录',23);p.button(ctx,PARENT_UI.back,'回到冒险',25);
 }else{p.text(ctx,ui.panel==='unlock'?`现在开启第 ${s.unlocked+2} 章吗？`:'重新开始本章冒险吗？',640,285,31);p.text(ctx,'以前的纪念、作品和练习记录都会保留。',640,345,24,'#71819a');p.button(ctx,PARENT_UI.cancel,'取消',27);p.button(ctx,PARENT_UI.confirm,'确认',27);}
}
function render(ctx,s,legacy,ui){
 const r=a.current(s),c=r?CHAPTERS[s.active]:null,quiet=r?.phase==='ended';ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=2;backdrop(ctx,s.active??0,r?Math.min(r.step,3):0,null,ui.bounds);
 if(ui.loading||ui.error){p.text(ctx,ui.error?'图片还没准备好':'小铭和伙伴正在准备',720,320,34);if(ui.error)p.button(ctx,AUI.retry,'重试');}
 else if(!r){actor(ctx,ui);p.text(ctx,'小铭和小伙伴的晚安冒险',800,82,37);p.text(ctx,'解谜 · 听故事 · 自由探索 · 布置自己的小世界',800,145,22);
  ui.layout.cards.forEach((q,i)=>{const rec=s.chapters[i],open=i<=s.unlocked,z=center(q);p.round(ctx,q.x,q.y,q.w,q.h,24,open?'#fff6df':'#e0e5ed');p.text(ctx,`第 ${i+1} 章`,z.x,q.y+22,20);icon(ctx,CHAPTERS[i].icon,q.x+22,q.y+52,28);p.text(ctx,CHAPTERS[i].name,z.x+12,q.y+51,19);p.text(ctx,CHAPTERS[i].kind,z.x,q.y+79,18,'#837b98');p.text(ctx,!open?'请家长开启':rec.run?.phase==='play'?'继续这一段':rec.completedAt?'看纪念 · 再玩':'一起出发',z.x,q.y+108,14,open?'#63886e':'#8793a6');});
  p.button(ctx,AUI.story,'晚安小屋故事',23);p.button(ctx,AUI.library,'益智练习 · 180题',23);p.button(ctx,AUI.recommend,a.canUnlock(s,legacy)?'家长开启下一章':'今晚玩这里',25);p.text(ctx,ui.message||'每个地方都有不同玩法，想休息时随时回来。',810,640,23,'#687c9c');
 }else{
  actor(ctx,ui,quiet);p.text(ctx,c.title,790,63,36);p.text(ctx,c.name+' · '+c.kind,800,116,22,'#6b7d9d');
  if(r.phase==='intro'){p.round(ctx,420,235,760,235,30,'#fff6e1');icon(ctx,c.icon,550,335,120);p.text(ctx,c.name,855,292,36);const lines=c.intro.length>22?[c.intro.slice(0,22),c.intro.slice(22)]:[c.intro];lines.forEach((line,i)=>p.text(ctx,line,890,350+i*40,22));p.button(ctx,AUI.start,'和伙伴一起出发',29);}
  else if(r.phase==='result'||quiet){playful(ctx,s,ui,true);p.round(ctx,420,160,780,65,24,'#fff4da');p.text(ctx,'✓',465,192,31,'#75966e');p.text(ctx,c.memo,810,192,31);if(!quiet){p.text(ctx,ui.message||c.result,810,577,23,'#6e7f86');p.button(ctx,AUI.again,c.mode==='garden'?'继续布置':'再玩一次',26);p.button(ctx,AUI.finish,'轻轻说晚安',27);}else{p.text(ctx,'晚安，小铭。我们的成果会留在这里。',810,640,27);}}
  else{if(c.mode!=='garden')p.text(ctx,c.steps[r.step],810,188,28);playful(ctx,s,ui);p.text(ctx,ui.message||caption(s),810,590,22,'#657c8e');const ok=a.ready(s);p.button(ctx,AUI.next,ok?(r.step===c.steps.length-1?'今晚就这样':c.mode==='space'&&r.step===0?'去装飞船':'一起继续'):'慢慢来，不着急',25);if(!ok){ctx.save();ctx.globalAlpha=.48;p.round(ctx,AUI.next.x,AUI.next.y,AUI.next.w,AUI.next.h,24,'#dce3e9');ctx.restore();}}
  p.button(ctx,AUI.back,'‹',57);if(!quiet)p.button(ctx,AUI.speaker,'听',25);
 }
 p.button(ctx,AUI.parentMenu,'家长',28);if(!quiet)p.button(ctx,AUI.mute,sound(ui),21);if(ui.panel)panel(ctx,s,legacy,ui);
}
module.exports={render,caption};

},
"src/parent-panel.js":function(require,module,exports){
const p=require('./paint');
const model=require('./model');
const {UI,CHAPTER_PAGE_SIZE,chapterPageCount,daysOnPage}=require('./layout');
const {fillBackdrop}=require('./scene-art');
const {version}=require('./version');
const PARENT_UI={
 prevPage:{x:486,y:146,w:72,h:62},
 nextPage:{x:730,y:146,w:72,h:62},
 close:{x:934,y:148,w:66,h:60},
 difficulty:{x:300,y:151,w:175,h:54},
 back:{x:665,y:520,w:300,h:72},
 reset:{x:315,y:430,w:300,h:68},
 next:{x:665,y:430,w:300,h:68},
 cancel:{x:330,y:440,w:280,h:80},
 confirm:{x:670,y:440,w:280,h:80},
 story:{x:315,y:520,w:300,h:72},
};
function entry(ctx){p.button(ctx,UI.parentMenu,'家长',28);}
function displayProgress(s,index){return s.completed[index]+(!s.storyActive&&!s.replay&&index===s.day&&s.completed[index]<20&&model.isComplete(s)?1:0);}
function progressRect(index,count){const cols=count>8?5:count>6?4:3,step=675/cols;return {x:306+index%cols*step,y:220+Math.floor(index%CHAPTER_PAGE_SIZE/cols)*84,w:step-7,h:76};}
function drawPanel(ctx,s,mode,adventureHome=false,bounds,page=0){
 ctx.save();fillBackdrop(ctx,'rgba(39,51,88,.42)',bounds);
 p.round(ctx,260,125,760,490,30,'#fff8e8');
 const pagedMenu=mode==='menu'&&!s.replay&&!s.storyActive&&chapterPageCount>1;
 if(pagedMenu){
  if(page>0)p.button(ctx,PARENT_UI.prevPage,'‹',34);
  if(page+1<chapterPageCount)p.button(ctx,PARENT_UI.nextPage,'›',34);
  p.text(ctx,`进度 ${page+1}/${chapterPageCount} 页`,643,178,26);
 }else p.text(ctx,mode==='difficulty'?'难度说明':'家长小面板',640,178,34);
 p.text(ctx,`v${version}`,852,180,17,'#71819a');
 p.button(ctx,PARENT_UI.close,'×',32);
 if(mode==='difficulty'){
  p.text(ctx,'组内渐进，各组相近',640,235,29);
  const lines=[
   '每组前19关逐步增加判断难度。',
   '不同组沿用相近曲线，换组主要换主题。',
   '前面参考较多，后面需要自己比较和记忆。',
   '规律从补末尾到补中间，拼图逐渐收起参考。',
   '需要时仍可点提示，不计时、不扣分。',
  ];
  lines.forEach((line,index)=>p.text(ctx,line,640,285+index*42,23,'#63769e'));
  p.text(ctx,'每组第20关晚安收尾',465,556,21,'#71819a');
  p.button(ctx,PARENT_UI.back,'返回家长面板',25);
 }else if(mode==='menu'){
  p.button(ctx,PARENT_UI.difficulty,'难度说明',23);
  if(s.storyActive){
   p.round(ctx,306,230,668,130,22,'#e8eef8');p.text(ctx,'帮小兔准备晚安小屋',640,266,30);
   p.text(ctx,s.story.phase==='ended'?'今晚的小故事完成了':`第 ${s.story.step+1} / 5 件小事，进度会保存`,640,315,24);
   p.text(ctx,'故事与主冒险分别保存',640,398,23,'#71819a');
   p.button(ctx,PARENT_UI.reset,'重玩这个故事',25);p.button(ctx,PARENT_UI.next,'返回主冒险',25);
   p.button(ctx,PARENT_UI.back,s.story.phase==='ended'?'保留晚安画面':'回到故事',25);
  }else if(s.replay){
   p.text(ctx,`正在重玩第 ${s.replay.day+1} 组`,640,270,31);
   p.text(ctx,`已完成 ${s.replay.index+(model.isComplete(s)?1:0)} / 20 关`,640,322,27);
   p.text(ctx,'原有打卡和主线进度会保留',640,385,23,'#71819a');
   p.button(ctx,PARENT_UI.reset,'本组从头重玩',25);p.button(ctx,PARENT_UI.next,'退出重玩',25);
   p.button(ctx,PARENT_UI.story,adventureHome?'大侦探':'五关晚安故事',22);p.button(ctx,PARENT_UI.back,'继续重玩',25);
  }else{
  for(const {day:i} of daysOnPage(page)){
   const {x,y,w,h}=progressRect(i,s.completed.length);p.round(ctx,x,y,w,h,15,i===s.day?'#e0edfb':'#edf0f6');
   p.text(ctx,`第 ${i+1} 组`,x+w/2,y+18,19);p.text(ctx,`${displayProgress(s,i)} / 20 关`,x+w/2,y+42,22);
   p.text(ctx,s.completed[i]===20?'✓ 已打卡':i===s.day?'正在冒险':'尚未完成',x+w/2,y+63,14,s.completed[i]===20?'#54866b':'#7c8ca5');
  }
  p.button(ctx,PARENT_UI.story,adventureHome?'大侦探':'五关晚安故事',22);
  const can=model.needsParent(s),all=s.completed.every(n=>n===20);
  p.text(ctx,can?'本组已完成，可以随时开启下一组':all?'所有章节任务都完成啦':`本组还差 ${20-displayProgress(s,s.day)} 关，完成后再开启下一组`,640,404,21);
  p.button(ctx,PARENT_UI.reset,'重新开始',25);
  if(can)p.button(ctx,PARENT_UI.next,`开始第 ${model.availableDay(s)+1} 组`,26);
  else{p.round(ctx,PARENT_UI.next.x,PARENT_UI.next.y,PARENT_UI.next.w,PARENT_UI.next.h,24,'#e2e6ec');p.text(ctx,all?'已全部通关':'下一组未解锁',815,464,25,'#8793a4');}
  p.button(ctx,PARENT_UI.back,'回到游戏',25);
  }
 }else{
  const reset=mode==='reset-confirm';
  p.text(ctx,s.replay?(reset?'这一组从第1关重新玩吗？':'退出本次重玩吗？'):s.storyActive?(reset?'重新开始这段五关故事？':'返回主冒险吗？'):(reset?'确认清空全部冒险进度？':`现在开始第 ${model.availableDay(s)+1} 组吗？`),640,282,30);
  p.text(ctx,s.replay?'原打卡、其他章节和主线进度都会保留。':s.storyActive?(reset?'只重置故事，主冒险进度会保留。':'故事进度会保存，下次可以继续。'):(reset?'所有打卡和已过关记录都会重新开始。':'已经完成的关卡和打卡会保留。'),640,338,24,'#71819a');
  p.button(ctx,PARENT_UI.cancel,'取消',28);p.button(ctx,PARENT_UI.confirm,s.replay?(reset?'确认重玩':'返回首页'):s.storyActive?(reset?'确认重玩':'返回冒险'):(reset?'确认重新开始':'确认出发'),28);
 }
 ctx.restore();
}
module.exports={PARENT_UI,entry,drawPanel,displayProgress,progressRect};

},
"src/model.js":function(require,module,exports){
const { LEVELS,CHAPTER_COUNT,previousLevels,difficultyPreviousLevels,contentPreviousLevels,openingPreviousLevels } = require("./levels");
const challenge = require("./challenges");
const { localDate, validDate } = require("./calendar");
const legacyV2=require('./legacy-v2');
const legacyV3=require('./legacy-v3');
const story=require('./story-model');
const {REVISION}=require('./difficulty');
const RULE_FIELDS={
  find:['target','items'],bridge:['targets','items'],count:['count','icon','choices'],
  sort:['categories','items'],memory:['cards'],sequence:['colors','sequence'],
  order:['icon','sizes'],care:['animal'],
  maze:['cols','rows','blocked','start','end'],puzzle:['picture','cols','rows','pieces'],
  spot:['left','right','differences'],pattern:['cycle','series','answer','choices','gapIndex'],
  trace:['points'],clean:['picture','patches','variant','answer','choices','reveal','clueCells'],
  rotate:['icons','rotations','variant','road'],share:['gifts','recipients','needs'],
  mix:['colors','recipe','targetColor'],balance:['target','weights'],listen:['answer','choices'],hide:['shown','hiddenIndex','choices'],
};
function stableRule(value){
  if(Array.isArray(value))return value.map(stableRule);
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,stableRule(value[key])]));
  return value;
}
function sameRules(previous,current){
  if(previous&&current&&JSON.stringify(stableRule(previous))===JSON.stringify(stableRule(current)))return true;
  const fields=current&&RULE_FIELDS[current.type];
  return !!previous&&previous.type===current.type&&!!fields&&fields.every(key=>JSON.stringify(stableRule(previous[key]))===JSON.stringify(stableRule(current[key])));
}
// 已按旧题验证后，只转换能证明兼容的关内进度；不影响整组存档。
function migrateChallenge(previous,current,saved) {
  const fresh=challenge.initial(current);
  if(!previous||!challenge.valid(previous,saved))return fresh;
  if(sameRules(previous,current)&&challenge.valid(current,saved))return challenge.resume(current,saved);
  if(previous.type!==current.type)return fresh;
  if(current.type==='memory') {
    const matched=saved.matched.map(index=>{
      const symbol=previous.cards[index],occurrence=previous.cards.slice(0,index).filter(value=>value===symbol).length;
      return current.cards.map((value,i)=>value===symbol?i:-1).filter(i=>i>=0)[occurrence];
    }).filter(Number.isInteger);
    const converted={matched,open:[]};
    return challenge.valid(current,converted)?converted:fresh;
  }
  if(current.type==='maze') {
    const trail=[];
    for(const cell of saved.trail) {
      const converted={cell,trail:[...trail,cell],done:cell===current.end};
      if(!challenge.valid(current,converted))break;
      trail.push(cell);
    }
    return trail.length?{cell:trail[trail.length-1],trail,done:trail[trail.length-1]===current.end}:fresh;
  }
  if(current.type==='order'&&challenge.valid(current,saved))return challenge.resume(current,saved);
  if(current.variant==='road'&&previous.variant==='road'&&JSON.stringify(current.road.edges)===JSON.stringify(previous.road.edges)){
    const converted={...saved,turns:saved.turns.map((v,i)=>!current.road.editable||current.road.editable.includes(i)?v:0)};
    if(challenge.valid(current,converted))return converted;
  }
  if(current.type==='count'&&previous.icon===current.icon){
    const converted={solved:saved.solved};
    if(saved.counted)converted.counted=saved.counted.filter(index=>index<current.count);
    if(challenge.valid(current,converted))return converted;
  }
  if(current.type==='share'&&current.needs&&challenge.valid(current,saved))return challenge.resume(current,saved);
  if(previous.type==='clean'&&current.variant==='clue') {
    const converted={cleared:saved.cleared.slice(),solved:false};
    if(challenge.valid(current,converted))return converted;
  }
  return fresh;
}
function initialState() {
  return {
    v: 7,
    difficultyRevision: REVISION,
    contentRevision: 2,
    scene: "home",
    day: 0,
    completed: Array(CHAPTER_COUNT).fill(0),
    stamps: Array(CHAPTER_COUNT).fill(null),
    heroSeed: null,
    challenge: null,
    muted: false,
    endedDate: null,
    notice: false,
    story: null,
    storyActive: false,
    replay: null,
  };
}
function currentLevel(s) {
  if(s.storyActive&&s.story)return story.level(s.story);
  if(s.replay)return LEVELS[s.replay.day*20+s.replay.index];
  return s.day >= 0 && s.day < CHAPTER_COUNT
    ? LEVELS[s.day * 20 + Math.min(19, s.completed[s.day])]
    : null;
}
function currentChallenge(s){return s.storyActive&&s.story?s.story.challenge:s.replay?s.replay.challenge:s.challenge;}
function viewScene(s){
  if(s.replay&&!s.storyActive)return s.replay.scene;
  if(!s.storyActive||!s.story)return s.scene;
  return s.story.phase==='intro'?'story-intro':s.story.phase==='transition'?'story-transition':s.story.phase;
}
function availableDay(s) {
  const day = s.completed.findIndex((n) => n < 20);
  if (day < 0) return -1;
  return day === 0 || s.completed[day - 1] === 20 ? day : -1;
}
function needsParent(s) {
  if(s.replay)return false;
  return s.completed[s.day] === 20 && availableDay(s) > s.day;
}
function beginChapter(s, day) {
  const l = LEVELS[day * 20 + s.completed[day]];
  return {
    ...s,
    day,
    scene: "play",
    notice: false,
    endedDate: null,
    challenge:
      day === s.day && s.challenge
        ? challenge.resume(l, s.challenge)
        : challenge.initial(l),
  };
}
function progress(s) {
  if(s.storyActive&&s.story)return story.progress(s.story);
  const l = currentLevel(s);
  const c=currentChallenge(s);
  return c ? challenge.progress(l, c) : 0;
}
function goal(s) {
  if(s.storyActive&&s.story)return story.goal(s.story);
  return challenge.goal(currentLevel(s));
}
function isComplete(s) {
  if(s.storyActive&&s.story)return story.complete(s.story);
  return !!currentChallenge(s) && challenge.complete(currentLevel(s), currentChallenge(s));
}
function reduce(s, a, today = localDate()) {
  if(a.type==='storyOpen')return {...s,replay:null,storyActive:true,story:s.story||story.initial(a.seed)};
  if(a.type==='storyClose'||s.storyActive&&a.type==='home')return {...s,scene:'home',storyActive:false};
  if(a.type==='storyRestart'||s.storyActive&&a.type==='reset')return {...s,storyActive:true,story:story.initial(a.seed==null?s.story.heroSeed:a.seed)};
  if(s.storyActive&&s.story){
    if(a.type==='mute')return {...s,muted:!s.muted};
    const names={storyBegin:'begin',storyAdvance:'advance',storyNight:'night'};
    const next=story.reduce(s.story,{...a,type:names[a.type]||a.type},today);
    return next===s.story?s:{...s,story:next};
  }
  if (a.type === "reset") return { ...initialState(), muted: s.muted };
  if (a.type === "mute") return { ...s, muted: !s.muted };
  if (a.type === "home") return { ...s, scene: "home", replay: null };
  if (a.type === 'replayChapter' && s.scene === 'home' && !s.replay) {
    const day=a.day;
    return Number.isInteger(day)&&day>=0&&day<CHAPTER_COUNT&&s.completed[day]===20
      ? {...s,replay:{day,index:0,scene:'play',challenge:challenge.initial(LEVELS[day*20])}}
      : s;
  }
  if(s.replay){
    const r=s.replay,l=currentLevel(s);
    if(a.type==='replayRestart')return {...s,replay:{day:r.day,index:0,scene:'play',challenge:challenge.initial(LEVELS[r.day*20])}};
    if(a.type==='end'&&r.scene==='goodnight')return {...s,replay:{...r,scene:'ended'}};
    if(r.scene!=='play')return s;
    if(a.type==='challenge'){
      const c=challenge.update(l,r.challenge,a.action);
      return c===r.challenge?s:{...s,replay:{...r,challenge:c}};
    }
    if(a.type==='next'&&isComplete(s))return {...s,replay:r.index===19?{...r,scene:'goodnight'}:{...r,index:r.index+1,challenge:challenge.initial(LEVELS[r.day*20+r.index+1])}};
    return s;
  }
  // 一组结束后停留在晚安画面，由家长决定何时开始下一组。
  if (a.type === "parentContinue")
    return needsParent(s) && (["home", "goodnight", "ended"].includes(s.scene) || (s.scene==='play'&&isComplete(s)))
      ? beginChapter(s, availableDay(s))
      : s;
  if (a.type === "dismissNotice") return s.notice ? { ...s, notice: false } : s;
  if (s.scene === "ended") return s;
  if (a.type === "start" && s.scene === "home") {
    const day = availableDay(s, today);
    if (day < 0 || needsParent(s) || (a.day != null && a.day !== day)) return s;
    return beginChapter(s, day);
  }
  if (a.type === "end" && s.scene === "goodnight")
    return { ...s, scene: "ended", endedDate: today };
  if (s.scene !== "play") return s;
  if (a.type === "challenge") {
    const l = currentLevel(s),
      c = challenge.update(l, s.challenge, a.action);
    if (c === s.challenge) return s;
    if (s.completed[s.day] === 19 && challenge.complete(l, c)) {
      if (!validDate(today)) return s;
      const completed = s.completed.slice(),
        stamps = s.stamps.slice();
      completed[s.day] = 20;
      stamps[s.day] = today;
      return { ...s, challenge: c, completed, stamps };
    }
    return { ...s, challenge: c };
  }
  if (a.type === "next" && isComplete(s)) {
    if (s.completed[s.day] === 20) return { ...s, scene: "goodnight" };
    const completed = s.completed.slice();
    completed[s.day]++;
    if (completed[s.day] === 20) {
      const stamps = s.stamps.slice();
      stamps[s.day] = today;
      return { ...s, completed, stamps, challenge: null, scene: "goodnight" };
    }
    return {
      ...s,
      completed,
      challenge: challenge.initial(LEVELS[s.day * 20 + completed[s.day]]),
    };
  }
  return s;
}
function restore(raw, today = localDate()) {
  const fresh = initialState();
  if (raw && raw.v === 1)
    return { ...fresh, muted: raw.muted === true, notice: true };
  if (
    !raw ||
    ![2,3,4,5,6,7].includes(raw.v) ||
    typeof raw.muted !== "boolean" ||
    !Number.isInteger(raw.day) ||
    raw.day < 0 ||
    raw.day >= CHAPTER_COUNT
  )
    return fresh;
  const savedCount=Array.isArray(raw.completed)?raw.completed.length:0;
  if (
    !Array.isArray(raw.completed) ||
    savedCount < 3 || savedCount > CHAPTER_COUNT || (raw.v<5&&savedCount!==3) || raw.day>=savedCount ||
    !raw.completed.every((n) => Number.isInteger(n) && n >= 0 && n <= 20) ||
    !Array.isArray(raw.stamps) ||
    raw.stamps.length !== savedCount
  )
    return fresh;
  for (let i = 0; i < savedCount; i++) {
    if (
      raw.completed[i] === 20
        ? !validDate(raw.stamps[i])
        : raw.stamps[i] !== null
    )
      return fresh;
    if (
      i > 0 &&
      raw.completed[i] > 0 &&
      (raw.completed[i - 1] !== 20 || !raw.stamps[i - 1])
    )
      return fresh;
  }
  raw={...raw,completed:[...raw.completed,...Array(CHAPTER_COUNT-savedCount).fill(0)],stamps:[...raw.stamps,...Array(CHAPTER_COUNT-savedCount).fill(null)]};
  let advancedOnUpgrade=false;
  const legacy=raw.v===2?legacyV2:raw.v===3?legacyV3:raw.v<7?previousLevels:raw.difficultyRevision!==REVISION?difficultyPreviousLevels:raw.contentRevision===2?null:raw.contentRevision===1?openingPreviousLevels:contentPreviousLevels;
  const migrating=!!legacy;
  if(migrating&&raw.completed[raw.day]<20&&raw.challenge!=null){
    const previous=legacy[raw.day*20+raw.completed[raw.day]];
    if(challenge.valid(previous,raw.challenge)&&challenge.complete(previous,raw.challenge)){
      raw={...raw,completed:raw.completed.slice(),stamps:raw.stamps.slice()};
      raw.completed[raw.day]++;
      advancedOnUpgrade=true;
      if(raw.completed[raw.day]===20)raw.stamps[raw.day]=validDate(today)?today:localDate();
    }
  }
  const unfinished = raw.completed.findIndex((n) => n < 20);
  if (unfinished >= 0 && raw.day > unfinished) return fresh;
  if (
    raw.day < (unfinished < 0 ? CHAPTER_COUNT-1 : unfinished) &&
    raw.completed[raw.day] !== 20
  )
    return fresh;
  let c = null;
  if(migrating){
    const l=LEVELS[raw.day*20+Math.min(19,raw.completed[raw.day])];
    const previous=legacy[raw.day*20+Math.min(19,raw.completed[raw.day])];
    c=raw.completed[raw.day]===20?{step:3}:challenge.initial(l);
    if(!advancedOnUpgrade&&raw.completed[raw.day]<20)c=migrateChallenge(previous,l,raw.challenge);
  } else if (raw.challenge != null) {
    const l = LEVELS[raw.day * 20 + Math.min(19, raw.completed[raw.day])];
    if (raw.completed[raw.day] === 20 && !challenge.complete(l, raw.challenge))
      return fresh;
    if (!challenge.valid(l, raw.challenge)) return fresh;
    c = challenge.resume(l, raw.challenge);
  }
  if (raw.completed[raw.day] < 20 && raw.completed[raw.day] > 0 && !c)
    return fresh;
  if (
    raw.endedDate != null &&
    (!validDate(raw.endedDate) || raw.completed[raw.day] !== 20)
  )
    return fresh;
  const restoredStory=story.restore(raw.story);
  const result = {
    ...fresh,
    day: raw.day,
    heroSeed:Number.isInteger(raw.heroSeed)&&raw.heroSeed>=0&&raw.heroSeed<=0xffffffff?raw.heroSeed:null,
    completed: raw.completed.slice(),
    stamps: raw.stamps.slice(),
    challenge: c,
    muted: raw.muted,
    endedDate: raw.endedDate || null,
    notice: migrating||raw.v<5||savedCount<CHAPTER_COUNT,
    story: restoredStory,
    storyActive: raw.storyActive===true&&!!restoredStory,
    scene: raw.completed[raw.day] === 20
      ? raw.endedDate != null ? "ended" : "goodnight"
      : "home",
  };
  const r=raw.replay;
  if(!result.storyActive&&r&&Number.isInteger(r.day)&&r.day>=0&&r.day<CHAPTER_COUNT&&result.completed[r.day]===20&&Number.isInteger(r.index)&&r.index>=0&&r.index<20&&['play','goodnight','ended'].includes(r.scene)){
    const l=LEVELS[r.day*20+r.index];
    const previous=migrating?legacy[r.day*20+r.index]:null;
    if(migrating&&previous&&challenge.valid(previous,r.challenge)&&(r.scene==='play'||r.index===19&&challenge.complete(previous,r.challenge))) {
      if(r.scene==='play'&&challenge.complete(previous,r.challenge)) {
        result.replay=r.index===19
          ?{day:r.day,index:19,scene:'goodnight',challenge:challenge.resume(l,r.challenge)}
          :{day:r.day,index:r.index+1,scene:'play',challenge:challenge.initial(LEVELS[r.day*20+r.index+1])};
      }else result.replay={day:r.day,index:r.index,scene:r.scene,challenge:migrateChallenge(previous,l,r.challenge)};
    }else if(!migrating&&challenge.valid(l,r.challenge)&&(r.scene==='play'||r.index===19&&challenge.complete(l,r.challenge)))
      result.replay={day:r.day,index:r.index,scene:r.scene,challenge:challenge.resume(l,r.challenge)};
  }
  if(result.replay)result.scene='home';
  return result;
}
function voiceKey(s) {
  if(s.storyActive&&s.story)return story.voiceKey(s.story);
  if(s.replay){
    if(['goodnight','ended'].includes(s.replay.scene)||s.replay.index===19&&isComplete(s))return 'goodnight';
    s={...s,scene:s.replay.scene,challenge:s.replay.challenge};
  }
  if (s.scene === "home") return "welcome";
  if (s.scene === "goodnight")
    return s.completed.every((x) => x === 20) ? "finished" : "daycomplete";
  if (s.scene === "ended") return "goodnight";
  if (isComplete(s))
    return currentLevel(s).index === 19
      ? s.completed.every(n=>n===20)
        ? "finished"
        : "daycomplete"
      : "success";
  const l = currentLevel(s);
  if(l.type==='spot' && l.voice==='spot')return 'spot-pair';
  if(l.variant==='clue'&&require('./reasoning-rules').clueReady(l,s.challenge))return 'clue-guess';
  if(l.type==='sequence'&&s.challenge&&s.challenge.mode==='input')return 'sequence-turn';
  if(l.type==='hide')return s.challenge&&s.challenge.mode==='choose'?'hide-choose':'hide-watch';
  return l.type === "care"
    ? ["pillow", "blanket", "lamp"][s.challenge.step]
    : l.voice;
}
module.exports = {
  initialState,
  currentLevel,
  currentChallenge,
  viewScene,
  availableDay,
  needsParent,
  progress,
  goal,
  isComplete,
  reduce,
  restore,
  voiceKey,
};

},
"src/legacy-v2.js":function(require,module,exports){
// 仅用于V2迁移：核实旧当前关是否已完成，防止重复要求通关。
module.exports = [{"type":"find","target":"star","items":["star","circle","star","star"]},{"type":"bridge","targets":["star","circle","triangle"],"items":["star","circle","triangle"]},{"type":"count","count":1,"icon":"star","choices":[2,1,6]},{"type":"sort","categories":["fruit","toy"],"items":[{"category":"toy","icon":"ball"},{"category":"fruit","icon":"pear"},{"category":"fruit","icon":"apple"},{"category":"toy","icon":"block"}]},{"type":"memory","cards":["circle","star","circle","star"]},{"type":"sequence","colors":["blue","coral","yellow","green"],"sequence":["blue","coral"]},{"type":"order","icon":"star","sizes":[28,56,42]},{"type":"find","target":"triangle","items":["triangle","triangle","triangle","circle"]},{"type":"bridge","targets":["circle","triangle","square"],"items":["circle","square","triangle"]},{"type":"count","count":2,"icon":"triangle","choices":[4,2,5]},{"type":"sort","categories":["fruit","clothes"],"items":[{"category":"clothes","icon":"sock"},{"category":"clothes","icon":"hat"},{"category":"fruit","icon":"pear"},{"category":"fruit","icon":"banana"}]},{"type":"memory","cards":["circle","circle","triangle","triangle"]},{"type":"sequence","colors":["blue","coral","yellow","green"],"sequence":["yellow","blue"]},{"type":"order","icon":"square","sizes":[42,56,28]},{"type":"find","target":"moon","items":["triangle","moon","moon","moon"]},{"type":"count","count":3,"icon":"moon","choices":[5,1,3]},{"type":"sort","categories":["fruit","toy"],"items":[{"category":"toy","icon":"ball"},{"category":"fruit","icon":"banana"},{"category":"fruit","icon":"apple"},{"category":"toy","icon":"car"}]},{"type":"memory","cards":["triangle","square","square","triangle"]},{"type":"sequence","colors":["blue","coral","yellow","green"],"sequence":["green","coral"]},{"type":"care","animal":"rabbit"},{"type":"find","target":"circle","items":["circle","circle","square","moon","circle","circle"]},{"type":"bridge","targets":["triangle","square","moon","heart"],"items":["square","triangle","heart","moon"]},{"type":"count","count":2,"icon":"circle","choices":[2,5,1]},{"type":"sort","categories":["toy","clothes"],"items":[{"category":"clothes","icon":"hat"},{"category":"clothes","icon":"sock"},{"category":"toy","icon":"block"},{"category":"toy","icon":"car"},{"category":"toy","icon":"ball"}]},{"type":"memory","cards":["square","square","triangle","moon","moon","triangle"]},{"type":"sequence","colors":["blue","coral","yellow","green"],"sequence":["blue","green","yellow"]},{"type":"order","icon":"circle","sizes":[56,28,42]},{"type":"find","target":"square","items":["square","square","moon","square","heart","square"]},{"type":"bridge","targets":["square","moon","heart","star"],"items":["moon","star","square","heart"]},{"type":"count","count":3,"icon":"square","choices":[2,1,3]},{"type":"sort","categories":["fruit","toy","clothes"],"items":[{"category":"toy","icon":"ball"},{"category":"toy","icon":"car"},{"category":"clothes","icon":"hat"},{"category":"fruit","icon":"apple"},{"category":"fruit","icon":"banana"}]},{"type":"memory","cards":["moon","square","square","moon","heart","heart"]},{"type":"sequence","colors":["blue","coral","yellow","green"],"sequence":["coral","blue","green"]},{"type":"order","icon":"moon","sizes":[28,42,56]},{"type":"find","target":"heart","items":["star","heart","heart","heart","heart","moon"]},{"type":"count","count":4,"icon":"heart","choices":[2,1,4]},{"type":"sort","categories":["fruit","toy","clothes"],"items":[{"category":"fruit","icon":"apple"},{"category":"clothes","icon":"shirt"},{"category":"toy","icon":"block"},{"category":"fruit","icon":"pear"},{"category":"toy","icon":"ball"}]},{"type":"memory","cards":["star","moon","heart","star","moon","heart"]},{"type":"sequence","colors":["blue","coral","yellow","green"],"sequence":["yellow","coral","blue"]},{"type":"care","animal":"bear"},{"type":"find","target":"triangle","items":["triangle","star","circle","triangle","triangle","triangle","heart","triangle"]},{"type":"bridge","targets":["moon","heart","star","circle","triangle"],"items":["star","moon","triangle","heart","circle"]},{"type":"count","count":3,"icon":"triangle","choices":[4,3,2]},{"type":"sort","categories":["fruit","toy","clothes"],"items":[{"category":"clothes","icon":"hat"},{"category":"fruit","icon":"banana"},{"category":"fruit","icon":"apple"},{"category":"clothes","icon":"shirt"},{"category":"toy","icon":"ball"},{"category":"toy","icon":"car"}]},{"type":"memory","cards":["star","heart","moon","star","heart","moon"]},{"type":"sequence","colors":["blue","coral","yellow","green"],"sequence":["green","blue","coral"]},{"type":"order","icon":"triangle","sizes":[54,44,34,24]},{"type":"find","target":"moon","items":["moon","moon","triangle","moon","star","circle","moon","moon"]},{"type":"bridge","targets":["heart","star","circle","triangle","square"],"items":["triangle","square","heart","star","circle"]},{"type":"count","count":4,"icon":"moon","choices":[2,1,4]},{"type":"sort","categories":["fruit","toy","clothes"],"items":[{"category":"toy","icon":"block"},{"category":"toy","icon":"ball"},{"category":"fruit","icon":"pear"},{"category":"fruit","icon":"apple"},{"category":"clothes","icon":"shirt"},{"category":"clothes","icon":"sock"}]},{"type":"memory","cards":["heart","star","star","heart","circle","triangle","triangle","circle"]},{"type":"sequence","colors":["blue","coral","yellow","green"],"sequence":["blue","yellow","green","coral"]},{"type":"order","icon":"heart","sizes":[44,54,34,24]},{"type":"find","target":"star","items":["square","star","triangle","star","moon","star","star","star"]},{"type":"count","count":5,"icon":"star","choices":[3,1,5]},{"type":"sort","categories":["fruit","toy","clothes"],"items":[{"category":"clothes","icon":"sock"},{"category":"toy","icon":"block"},{"category":"toy","icon":"car"},{"category":"fruit","icon":"pear"},{"category":"fruit","icon":"banana"},{"category":"clothes","icon":"hat"}]},{"type":"memory","cards":["circle","square","triangle","square","circle","triangle","star","star"]},{"type":"sequence","colors":["blue","coral","yellow","green"],"sequence":["coral","green","yellow","blue"]},{"type":"care","animal":"dino"}];

},
"src/legacy-v3.js":function(require,module,exports){
module.exports = [
  {
    "id": 1,
    "day": 0,
    "index": 0,
    "type": "find",
    "title": "营地亮灯",
    "theme": "星光森林",
    "stationIndex": 0,
    "station": "星光营地",
    "brief": "找出和目标一样的所有小伙伴。",
    "voice": "intro-1-1",
    "target": "star",
    "items": [
      "star",
      "flower",
      "star",
      "star"
    ],
    "introText": "来到星光营地，找出同样的图案吧！"
  },
  {
    "id": 2,
    "day": 0,
    "index": 1,
    "type": "bridge",
    "title": "铺好木桥",
    "theme": "星光森林",
    "stationIndex": 0,
    "station": "星光营地",
    "brief": "把桥板放进相同图案的空位。",
    "voice": "bridge",
    "targets": [
      "star",
      "circle",
      "triangle"
    ],
    "items": [
      "star",
      "circle",
      "triangle"
    ]
  },
  {
    "id": 3,
    "day": 0,
    "index": 2,
    "type": "count",
    "title": "给小兔送水果",
    "theme": "星光森林",
    "stationIndex": 0,
    "station": "星光营地",
    "brief": "数一数，选择一样多的圆点。",
    "voice": "count",
    "count": 2,
    "icon": "apple",
    "choices": [
      1,
      2,
      6
    ]
  },
  {
    "id": 4,
    "day": 0,
    "index": 3,
    "type": "maze",
    "title": "林间小路",
    "theme": "星光森林",
    "stationIndex": 0,
    "station": "星光营地",
    "brief": "点相邻的安全格，走到小旗那里。",
    "voice": "maze",
    "cols": 3,
    "rows": 3,
    "blocked": [
      4
    ],
    "start": 6,
    "end": 2,
    "solution": [
      6,
      3,
      0,
      1,
      2
    ],
    "companion": "rabbit"
  },
  {
    "id": 5,
    "day": 0,
    "index": 4,
    "type": "puzzle",
    "title": "拼出树屋",
    "theme": "星光森林",
    "stationIndex": 0,
    "station": "星光营地",
    "brief": "对照小图，把拼图片放回原位。",
    "voice": "puzzle",
    "picture": "treehouse",
    "cols": 2,
    "rows": 2,
    "pieces": [
      3,
      2,
      1,
      0
    ]
  },
  {
    "id": 6,
    "day": 0,
    "index": 5,
    "type": "sort",
    "title": "收拾小营地",
    "theme": "星光森林",
    "stationIndex": 1,
    "station": "蘑菇溪桥",
    "brief": "看篮子图案，把物品分类送回家。",
    "voice": "intro-1-2",
    "categories": [
      "fruit",
      "toy"
    ],
    "items": [
      {
        "category": "fruit",
        "icon": "apple"
      },
      {
        "category": "toy",
        "icon": "block"
      },
      {
        "category": "fruit",
        "icon": "pear"
      },
      {
        "category": "toy",
        "icon": "ball"
      }
    ],
    "introText": "来到蘑菇溪桥，把物品分类放好吧！"
  },
  {
    "id": 7,
    "day": 0,
    "index": 6,
    "type": "memory",
    "title": "谁在树后",
    "theme": "星光森林",
    "stationIndex": 1,
    "station": "蘑菇溪桥",
    "brief": "翻开卡片，找到两个一样的图案。",
    "voice": "memory",
    "cards": [
      "apple",
      "flower",
      "apple",
      "flower"
    ]
  },
  {
    "id": 8,
    "day": 0,
    "index": 7,
    "type": "sequence",
    "title": "萤火虫暗号",
    "theme": "星光森林",
    "stationIndex": 1,
    "station": "蘑菇溪桥",
    "brief": "先看彩灯示范，再照着顺序点。",
    "voice": "sequence",
    "colors": [
      "blue",
      "coral",
      "yellow",
      "green"
    ],
    "sequence": [
      "blue",
      "coral"
    ]
  },
  {
    "id": 9,
    "day": 0,
    "index": 8,
    "type": "spot",
    "title": "花园找不同",
    "theme": "星光森林",
    "stationIndex": 1,
    "station": "蘑菇溪桥",
    "brief": "仔细比较，点右边不同的地方。",
    "voice": "spot",
    "left": [
      "flower",
      "apple",
      "tree",
      "rabbit"
    ],
    "right": [
      "flower",
      "apple",
      "rabbit",
      "rabbit"
    ],
    "differences": [
      2
    ]
  },
  {
    "id": 10,
    "day": 0,
    "index": 9,
    "type": "order",
    "title": "给树苗排队",
    "theme": "星光森林",
    "stationIndex": 1,
    "station": "蘑菇溪桥",
    "brief": "从最小的开始，一个一个点。",
    "voice": "order",
    "icon": "tree",
    "sizes": [
      28,
      56,
      42
    ]
  },
  {
    "id": 11,
    "day": 0,
    "index": 10,
    "type": "bridge",
    "title": "石头过小溪",
    "theme": "星光森林",
    "stationIndex": 2,
    "station": "花谷花园",
    "brief": "把桥板放进相同图案的空位。",
    "voice": "intro-1-3",
    "targets": [
      "circle",
      "triangle",
      "square"
    ],
    "items": [
      "triangle",
      "circle",
      "square"
    ],
    "introText": "来到花谷花园，一起把桥板放好吧！"
  },
  {
    "id": 12,
    "day": 0,
    "index": 11,
    "type": "count",
    "title": "准备小点心",
    "theme": "星光森林",
    "stationIndex": 2,
    "station": "花谷花园",
    "brief": "数一数，选择一样多的圆点。",
    "voice": "count",
    "count": 3,
    "icon": "banana",
    "choices": [
      3,
      2,
      6
    ]
  },
  {
    "id": 13,
    "day": 0,
    "index": 12,
    "type": "pattern",
    "title": "星星列队",
    "theme": "星光森林",
    "stationIndex": 2,
    "station": "花谷花园",
    "brief": "看前面的规律，补上最后一个。",
    "voice": "pattern",
    "cycle": [
      "star",
      "moon"
    ],
    "series": [
      "star",
      "moon",
      "star",
      "moon"
    ],
    "answer": "star",
    "choices": [
      "star",
      "apple",
      "flower"
    ]
  },
  {
    "id": 14,
    "day": 0,
    "index": 13,
    "type": "find",
    "title": "找到小花灯",
    "theme": "星光森林",
    "stationIndex": 2,
    "station": "花谷花园",
    "brief": "找出和目标一样的所有小伙伴。",
    "voice": "find",
    "target": "flower",
    "items": [
      "flower",
      "flower",
      "tree",
      "flower"
    ]
  },
  {
    "id": 15,
    "day": 0,
    "index": 14,
    "type": "memory",
    "title": "玩偶好朋友",
    "theme": "星光森林",
    "stationIndex": 2,
    "station": "花谷花园",
    "brief": "翻开卡片，找到两个一样的图案。",
    "voice": "memory",
    "cards": [
      "tree",
      "tree",
      "apple",
      "apple"
    ]
  },
  {
    "id": 16,
    "day": 0,
    "index": 15,
    "type": "maze",
    "title": "回家的小径",
    "theme": "星光森林",
    "stationIndex": 3,
    "station": "伙伴小屋",
    "brief": "点相邻的安全格，走到小旗那里。",
    "voice": "intro-1-4",
    "cols": 4,
    "rows": 3,
    "blocked": [
      1,
      5
    ],
    "start": 8,
    "end": 3,
    "solution": [
      8,
      9,
      10,
      6,
      2,
      3
    ],
    "companion": "rabbit",
    "introText": "来到伙伴小屋，沿安全的小路前进吧！"
  },
  {
    "id": 17,
    "day": 0,
    "index": 16,
    "type": "sort",
    "title": "衣服回小屋",
    "theme": "星光森林",
    "stationIndex": 3,
    "station": "伙伴小屋",
    "brief": "看篮子图案，把物品分类送回家。",
    "voice": "sort",
    "categories": [
      "clothes",
      "toy"
    ],
    "items": [
      {
        "category": "toy",
        "icon": "car"
      },
      {
        "category": "clothes",
        "icon": "sock"
      },
      {
        "category": "clothes",
        "icon": "hat"
      },
      {
        "category": "toy",
        "icon": "block"
      }
    ]
  },
  {
    "id": 18,
    "day": 0,
    "index": 17,
    "type": "sequence",
    "title": "月亮灯密码",
    "theme": "星光森林",
    "stationIndex": 3,
    "station": "伙伴小屋",
    "brief": "先看彩灯示范，再照着顺序点。",
    "voice": "sequence",
    "colors": [
      "blue",
      "coral",
      "yellow",
      "green"
    ],
    "sequence": [
      "yellow",
      "blue"
    ]
  },
  {
    "id": 19,
    "day": 0,
    "index": 18,
    "type": "order",
    "title": "摆好小枕头",
    "theme": "星光森林",
    "stationIndex": 3,
    "station": "伙伴小屋",
    "brief": "从最小的开始，一个一个点。",
    "voice": "order",
    "icon": "pillow",
    "sizes": [
      56,
      42,
      28
    ]
  },
  {
    "id": 20,
    "day": 0,
    "index": 19,
    "type": "care",
    "title": "小兔睡着啦",
    "theme": "星光森林",
    "stationIndex": 3,
    "station": "伙伴小屋",
    "brief": "放好枕头、盖被子，再关掉灯。",
    "voice": "pillow",
    "animal": "rabbit"
  },
  {
    "id": 21,
    "day": 1,
    "index": 0,
    "type": "puzzle",
    "title": "修好小帆船",
    "theme": "月亮海湾",
    "stationIndex": 0,
    "station": "贝壳浅滩",
    "brief": "对照小图，把拼图片放回原位。",
    "voice": "intro-2-1",
    "picture": "boat",
    "cols": 2,
    "rows": 2,
    "pieces": [
      0,
      3,
      2,
      1
    ],
    "introText": "来到贝壳浅滩，一起把画面拼完整吧！"
  },
  {
    "id": 22,
    "day": 1,
    "index": 1,
    "type": "find",
    "title": "捡起小贝壳",
    "theme": "月亮海湾",
    "stationIndex": 0,
    "station": "贝壳浅滩",
    "brief": "找出和目标一样的所有小伙伴。",
    "voice": "find",
    "target": "shell",
    "items": [
      "shell",
      "lighthouse",
      "shell",
      "shell",
      "boat",
      "shell"
    ]
  },
  {
    "id": 23,
    "day": 1,
    "index": 2,
    "type": "maze",
    "title": "穿过浅水湾",
    "theme": "月亮海湾",
    "stationIndex": 0,
    "station": "贝壳浅滩",
    "brief": "点相邻的安全格，走到小旗那里。",
    "voice": "maze",
    "cols": 4,
    "rows": 3,
    "blocked": [
      2,
      6,
      8
    ],
    "start": 0,
    "end": 11,
    "solution": [
      0,
      4,
      5,
      9,
      10,
      11
    ],
    "companion": "bear"
  },
  {
    "id": 24,
    "day": 1,
    "index": 3,
    "type": "count",
    "title": "小鱼来点名",
    "theme": "月亮海湾",
    "stationIndex": 0,
    "station": "贝壳浅滩",
    "brief": "数一数，选择一样多的圆点。",
    "voice": "count",
    "count": 3,
    "icon": "fish",
    "choices": [
      3,
      2,
      5
    ]
  },
  {
    "id": 25,
    "day": 1,
    "index": 4,
    "type": "spot",
    "title": "海滩找不同",
    "theme": "月亮海湾",
    "stationIndex": 0,
    "station": "贝壳浅滩",
    "brief": "仔细比较，点右边不同的地方。",
    "voice": "spot",
    "left": [
      "shell",
      "fish",
      "starfish",
      "boat",
      "lighthouse",
      "pear"
    ],
    "right": [
      "shell",
      "boat",
      "starfish",
      "boat",
      "pear",
      "pear"
    ],
    "differences": [
      4,
      1
    ]
  },
  {
    "id": 26,
    "day": 1,
    "index": 5,
    "type": "sort",
    "title": "码头大扫除",
    "theme": "月亮海湾",
    "stationIndex": 1,
    "station": "热闹码头",
    "brief": "看篮子图案，把物品分类送回家。",
    "voice": "intro-2-2",
    "categories": [
      "fruit",
      "toy",
      "clothes"
    ],
    "items": [
      {
        "category": "fruit",
        "icon": "banana"
      },
      {
        "category": "toy",
        "icon": "block"
      },
      {
        "category": "clothes",
        "icon": "sock"
      },
      {
        "category": "toy",
        "icon": "car"
      },
      {
        "category": "fruit",
        "icon": "pear"
      }
    ],
    "introText": "来到热闹码头，把物品分类放好吧！"
  },
  {
    "id": 27,
    "day": 1,
    "index": 6,
    "type": "memory",
    "title": "海洋好朋友",
    "theme": "月亮海湾",
    "stationIndex": 1,
    "station": "热闹码头",
    "brief": "翻开卡片，找到两个一样的图案。",
    "voice": "memory",
    "cards": [
      "starfish",
      "lighthouse",
      "boat",
      "lighthouse",
      "starfish",
      "boat"
    ]
  },
  {
    "id": 28,
    "day": 1,
    "index": 7,
    "type": "bridge",
    "title": "搭起小栈桥",
    "theme": "月亮海湾",
    "stationIndex": 1,
    "station": "热闹码头",
    "brief": "把桥板放进相同图案的空位。",
    "voice": "bridge",
    "targets": [
      "triangle",
      "square",
      "moon",
      "heart"
    ],
    "items": [
      "square",
      "heart",
      "moon",
      "triangle"
    ]
  },
  {
    "id": 29,
    "day": 1,
    "index": 8,
    "type": "pattern",
    "title": "贝壳花边",
    "theme": "月亮海湾",
    "stationIndex": 1,
    "station": "热闹码头",
    "brief": "看前面的规律，补上最后一个。",
    "voice": "pattern",
    "cycle": [
      "shell",
      "shell",
      "fish"
    ],
    "series": [
      "shell",
      "shell",
      "fish",
      "shell",
      "shell"
    ],
    "answer": "fish",
    "choices": [
      "shell",
      "fish",
      "starfish"
    ]
  },
  {
    "id": 30,
    "day": 1,
    "index": 9,
    "type": "sequence",
    "title": "灯塔的信号",
    "theme": "月亮海湾",
    "stationIndex": 1,
    "station": "热闹码头",
    "brief": "先看彩灯示范，再照着顺序点。",
    "voice": "sequence",
    "colors": [
      "blue",
      "coral",
      "yellow",
      "green"
    ],
    "sequence": [
      "blue",
      "green",
      "yellow"
    ]
  },
  {
    "id": 31,
    "day": 1,
    "index": 10,
    "type": "order",
    "title": "小船排排队",
    "theme": "月亮海湾",
    "stationIndex": 2,
    "station": "月亮灯塔",
    "brief": "从最小的开始，一个一个点。",
    "voice": "intro-2-3",
    "icon": "boat",
    "sizes": [
      56,
      42,
      28
    ],
    "introText": "来到月亮灯塔，从最小的开始排队吧！"
  },
  {
    "id": 32,
    "day": 1,
    "index": 11,
    "type": "puzzle",
    "title": "拼好月亮灯塔",
    "theme": "月亮海湾",
    "stationIndex": 2,
    "station": "月亮灯塔",
    "brief": "对照小图，把拼图片放回原位。",
    "voice": "puzzle",
    "picture": "lighthouse",
    "cols": 2,
    "rows": 2,
    "pieces": [
      1,
      3,
      2,
      0
    ]
  },
  {
    "id": 33,
    "day": 1,
    "index": 12,
    "type": "find",
    "title": "海星捉迷藏",
    "theme": "月亮海湾",
    "stationIndex": 2,
    "station": "月亮灯塔",
    "brief": "找出和目标一样的所有小伙伴。",
    "voice": "find",
    "target": "starfish",
    "items": [
      "starfish",
      "starfish",
      "starfish",
      "pear",
      "lighthouse",
      "starfish"
    ]
  },
  {
    "id": 34,
    "day": 1,
    "index": 13,
    "type": "sort",
    "title": "把行李装船",
    "theme": "月亮海湾",
    "stationIndex": 2,
    "station": "月亮灯塔",
    "brief": "看篮子图案，把物品分类送回家。",
    "voice": "sort",
    "categories": [
      "clothes",
      "toy"
    ],
    "items": [
      {
        "category": "clothes",
        "icon": "sock"
      },
      {
        "category": "toy",
        "icon": "ball"
      },
      {
        "category": "clothes",
        "icon": "hat"
      },
      {
        "category": "toy",
        "icon": "car"
      },
      {
        "category": "clothes",
        "icon": "shirt"
      }
    ]
  },
  {
    "id": 35,
    "day": 1,
    "index": 14,
    "type": "bridge",
    "title": "彩色浮桥",
    "theme": "月亮海湾",
    "stationIndex": 2,
    "station": "月亮灯塔",
    "brief": "把桥板放进相同图案的空位。",
    "voice": "bridge",
    "targets": [
      "square",
      "moon",
      "heart",
      "star"
    ],
    "items": [
      "moon",
      "star",
      "heart",
      "square"
    ]
  },
  {
    "id": 36,
    "day": 1,
    "index": 15,
    "type": "count",
    "title": "分享野餐水果",
    "theme": "月亮海湾",
    "stationIndex": 3,
    "station": "海湾小屋",
    "brief": "数一数，选择一样多的圆点。",
    "voice": "intro-2-4",
    "count": 4,
    "icon": "pear",
    "choices": [
      2,
      1,
      4
    ],
    "introText": "来到海湾小屋，数一数准备了几个吧！"
  },
  {
    "id": 37,
    "day": 1,
    "index": 16,
    "type": "memory",
    "title": "海风记忆卡",
    "theme": "月亮海湾",
    "stationIndex": 3,
    "station": "海湾小屋",
    "brief": "翻开卡片，找到两个一样的图案。",
    "voice": "memory",
    "cards": [
      "pear",
      "lighthouse",
      "boat",
      "boat",
      "lighthouse",
      "pear"
    ]
  },
  {
    "id": 38,
    "day": 1,
    "index": 17,
    "type": "sequence",
    "title": "航行指示灯",
    "theme": "月亮海湾",
    "stationIndex": 3,
    "station": "海湾小屋",
    "brief": "先看彩灯示范，再照着顺序点。",
    "voice": "sequence",
    "colors": [
      "blue",
      "coral",
      "yellow",
      "green"
    ],
    "sequence": [
      "coral",
      "blue",
      "green"
    ]
  },
  {
    "id": 39,
    "day": 1,
    "index": 18,
    "type": "order",
    "title": "贝壳从小到大",
    "theme": "月亮海湾",
    "stationIndex": 3,
    "station": "海湾小屋",
    "brief": "从最小的开始，一个一个点。",
    "voice": "order",
    "icon": "shell",
    "sizes": [
      42,
      56,
      28
    ]
  },
  {
    "id": 40,
    "day": 1,
    "index": 19,
    "type": "care",
    "title": "小熊海边晚安",
    "theme": "月亮海湾",
    "stationIndex": 3,
    "station": "海湾小屋",
    "brief": "放好枕头、盖被子，再关掉灯。",
    "voice": "pillow",
    "animal": "bear"
  },
  {
    "id": 41,
    "day": 2,
    "index": 0,
    "type": "maze",
    "title": "走进云朵城",
    "theme": "云朵星球",
    "stationIndex": 0,
    "station": "云朵入口",
    "brief": "点相邻的安全格，走到小旗那里。",
    "voice": "intro-3-1",
    "cols": 4,
    "rows": 3,
    "blocked": [
      1,
      5,
      7
    ],
    "start": 0,
    "end": 3,
    "solution": [
      0,
      4,
      8,
      9,
      10,
      6,
      2,
      3
    ],
    "companion": "dino",
    "introText": "来到云朵入口，沿安全的小路前进吧！"
  },
  {
    "id": 42,
    "day": 2,
    "index": 1,
    "type": "sequence",
    "title": "星球欢迎灯",
    "theme": "云朵星球",
    "stationIndex": 0,
    "station": "云朵入口",
    "brief": "先看彩灯示范，再照着顺序点。",
    "voice": "sequence",
    "colors": [
      "blue",
      "coral",
      "yellow",
      "green"
    ],
    "sequence": [
      "green",
      "blue",
      "coral"
    ]
  },
  {
    "id": 43,
    "day": 2,
    "index": 2,
    "type": "puzzle",
    "title": "修好小火箭",
    "theme": "云朵星球",
    "stationIndex": 0,
    "station": "云朵入口",
    "brief": "对照小图，把拼图片放回原位。",
    "voice": "puzzle",
    "picture": "rocket",
    "cols": 3,
    "rows": 2,
    "pieces": [
      5,
      1,
      4,
      3,
      0,
      2
    ]
  },
  {
    "id": 44,
    "day": 2,
    "index": 3,
    "type": "find",
    "title": "收集小星球",
    "theme": "云朵星球",
    "stationIndex": 0,
    "station": "云朵入口",
    "brief": "找出和目标一样的所有小伙伴。",
    "voice": "find",
    "target": "planet",
    "items": [
      "planet",
      "planet",
      "planet",
      "rocket",
      "star",
      "planet",
      "planet",
      "dino"
    ]
  },
  {
    "id": 45,
    "day": 2,
    "index": 4,
    "type": "pattern",
    "title": "宇宙花纹",
    "theme": "云朵星球",
    "stationIndex": 0,
    "station": "云朵入口",
    "brief": "看前面的规律，补上最后一个。",
    "voice": "pattern",
    "cycle": [
      "planet",
      "star",
      "rocket"
    ],
    "series": [
      "planet",
      "star",
      "rocket",
      "planet",
      "star"
    ],
    "answer": "rocket",
    "choices": [
      "planet",
      "star",
      "rocket"
    ]
  },
  {
    "id": 46,
    "day": 2,
    "index": 5,
    "type": "count",
    "title": "给飞船补给",
    "theme": "云朵星球",
    "stationIndex": 1,
    "station": "星球小站",
    "brief": "数一数，选择一样多的圆点。",
    "voice": "intro-3-2",
    "count": 4,
    "icon": "planet",
    "choices": [
      4,
      1,
      3
    ],
    "introText": "来到星球小站，数一数准备了几个吧！"
  },
  {
    "id": 47,
    "day": 2,
    "index": 6,
    "type": "memory",
    "title": "太空玩偶配对",
    "theme": "云朵星球",
    "stationIndex": 1,
    "station": "星球小站",
    "brief": "翻开卡片，找到两个一样的图案。",
    "voice": "memory",
    "cards": [
      "heart",
      "planet",
      "heart",
      "dino",
      "planet",
      "dino"
    ]
  },
  {
    "id": 48,
    "day": 2,
    "index": 7,
    "type": "sort",
    "title": "整理宇航行李",
    "theme": "云朵星球",
    "stationIndex": 1,
    "station": "星球小站",
    "brief": "看篮子图案，把物品分类送回家。",
    "voice": "sort",
    "categories": [
      "fruit",
      "toy",
      "clothes"
    ],
    "items": [
      {
        "category": "toy",
        "icon": "car"
      },
      {
        "category": "clothes",
        "icon": "hat"
      },
      {
        "category": "clothes",
        "icon": "shirt"
      },
      {
        "category": "fruit",
        "icon": "banana"
      },
      {
        "category": "toy",
        "icon": "ball"
      },
      {
        "category": "fruit",
        "icon": "apple"
      }
    ]
  },
  {
    "id": 49,
    "day": 2,
    "index": 8,
    "type": "spot",
    "title": "星空找不同",
    "theme": "云朵星球",
    "stationIndex": 1,
    "station": "星球小站",
    "brief": "仔细比较，点右边不同的地方。",
    "voice": "spot",
    "left": [
      "planet",
      "rocket",
      "star",
      "satellite",
      "heart",
      "dino"
    ],
    "right": [
      "rocket",
      "rocket",
      "star",
      "satellite",
      "heart",
      "rocket"
    ],
    "differences": [
      0,
      5
    ]
  },
  {
    "id": 50,
    "day": 2,
    "index": 9,
    "type": "bridge",
    "title": "接通星光桥",
    "theme": "云朵星球",
    "stationIndex": 1,
    "station": "星球小站",
    "brief": "把桥板放进相同图案的空位。",
    "voice": "bridge",
    "targets": [
      "moon",
      "heart",
      "star",
      "circle",
      "triangle"
    ],
    "items": [
      "heart",
      "triangle",
      "circle",
      "star",
      "moon"
    ]
  },
  {
    "id": 51,
    "day": 2,
    "index": 10,
    "type": "order",
    "title": "火箭发射排队",
    "theme": "云朵星球",
    "stationIndex": 2,
    "station": "空间营地",
    "brief": "从最小的开始，一个一个点。",
    "voice": "intro-3-3",
    "icon": "rocket",
    "sizes": [
      54,
      44,
      24,
      34
    ],
    "introText": "来到空间营地，从最小的开始排队吧！"
  },
  {
    "id": 52,
    "day": 2,
    "index": 11,
    "type": "find",
    "title": "找回爱心星",
    "theme": "云朵星球",
    "stationIndex": 2,
    "station": "空间营地",
    "brief": "找出和目标一样的所有小伙伴。",
    "voice": "find",
    "target": "star",
    "items": [
      "star",
      "star",
      "planet",
      "star",
      "star",
      "star",
      "satellite",
      "rocket"
    ]
  },
  {
    "id": 53,
    "day": 2,
    "index": 12,
    "type": "sequence",
    "title": "空间站密码",
    "theme": "云朵星球",
    "stationIndex": 2,
    "station": "空间营地",
    "brief": "先看彩灯示范，再照着顺序点。",
    "voice": "sequence",
    "colors": [
      "blue",
      "coral",
      "yellow",
      "green"
    ],
    "sequence": [
      "blue",
      "yellow",
      "green",
      "coral"
    ]
  },
  {
    "id": 54,
    "day": 2,
    "index": 13,
    "type": "memory",
    "title": "云朵记忆盒",
    "theme": "云朵星球",
    "stationIndex": 2,
    "station": "空间营地",
    "brief": "翻开卡片，找到两个一样的图案。",
    "voice": "memory",
    "cards": [
      "planet",
      "dino",
      "rocket",
      "star",
      "star",
      "rocket",
      "planet",
      "dino"
    ]
  },
  {
    "id": 55,
    "day": 2,
    "index": 14,
    "type": "count",
    "title": "点数小卫星",
    "theme": "云朵星球",
    "stationIndex": 2,
    "station": "空间营地",
    "brief": "数一数，选择一样多的圆点。",
    "voice": "count",
    "count": 5,
    "icon": "satellite",
    "choices": [
      5,
      1,
      2
    ]
  },
  {
    "id": 56,
    "day": 2,
    "index": 15,
    "type": "bridge",
    "title": "铺好回程桥",
    "theme": "云朵星球",
    "stationIndex": 3,
    "station": "晚安星港",
    "brief": "把桥板放进相同图案的空位。",
    "voice": "intro-3-4",
    "targets": [
      "heart",
      "star",
      "circle",
      "triangle",
      "square"
    ],
    "items": [
      "square",
      "heart",
      "star",
      "circle",
      "triangle"
    ],
    "introText": "来到晚安星港，一起把桥板放好吧！"
  },
  {
    "id": 57,
    "day": 2,
    "index": 16,
    "type": "sort",
    "title": "太空衣物归位",
    "theme": "云朵星球",
    "stationIndex": 3,
    "station": "晚安星港",
    "brief": "看篮子图案，把物品分类送回家。",
    "voice": "sort",
    "categories": [
      "fruit",
      "toy",
      "clothes"
    ],
    "items": [
      {
        "category": "clothes",
        "icon": "shirt"
      },
      {
        "category": "toy",
        "icon": "ball"
      },
      {
        "category": "toy",
        "icon": "block"
      },
      {
        "category": "fruit",
        "icon": "apple"
      },
      {
        "category": "fruit",
        "icon": "pear"
      },
      {
        "category": "clothes",
        "icon": "sock"
      }
    ]
  },
  {
    "id": 58,
    "day": 2,
    "index": 17,
    "type": "maze",
    "title": "返回星光卧室",
    "theme": "云朵星球",
    "stationIndex": 3,
    "station": "晚安星港",
    "brief": "点相邻的安全格，走到小旗那里。",
    "voice": "maze",
    "cols": 4,
    "rows": 3,
    "blocked": [
      4,
      6,
      10
    ],
    "start": 8,
    "end": 0,
    "solution": [
      8,
      9,
      5,
      1,
      0
    ],
    "companion": "dino"
  },
  {
    "id": 59,
    "day": 2,
    "index": 18,
    "type": "order",
    "title": "睡前玩偶排队",
    "theme": "云朵星球",
    "stationIndex": 3,
    "station": "晚安星港",
    "brief": "从最小的开始，一个一个点。",
    "voice": "order",
    "icon": "bear",
    "sizes": [
      24,
      54,
      44,
      34
    ]
  },
  {
    "id": 60,
    "day": 2,
    "index": 19,
    "type": "care",
    "title": "小恐龙晚安",
    "theme": "云朵星球",
    "stationIndex": 3,
    "station": "晚安星港",
    "brief": "放好枕头、盖被子，再关掉灯。",
    "voice": "pillow",
    "animal": "dino"
  }
];

},
"src/story-model.js":function(require,module,exports){
const ch=require('./challenges');
const {localDate,validDate}=require('./calendar');
const COLORS={yellow:'#f6d77e',pink:'#eab5c9',blue:'#a4c9ea'};
const hasColor=value=>Object.prototype.hasOwnProperty.call(COLORS,value);
const LEVELS=[
 {id:'story-berries',index:0,type:'find',title:'采三颗红草莓',target:'strawberry',items:['strawberry','leaf','strawberry','flower','strawberry']},
 {id:'story-share',index:1,type:'share',title:'把草莓分给朋友',gifts:['strawberry','strawberry','strawberry'],recipients:['rabbit','bear','turtle']},
 {id:'story-bridge',index:2,type:'bridge',title:'修好回家的小桥',targets:['star','circle','triangle'],items:['triangle','star','circle']},
 {id:'story-decorate',index:3,type:'decorate',title:'给小兔选一盏灯',choices:['yellow','pink','blue']},
 {id:'story-care',index:4,type:'care',title:'陪小兔说晚安',animal:'rabbit'},
].map(l=>({...l,day:0,story:true}));
function initial(seed=0){return {v:1,step:0,phase:'intro',heroSeed:seed>>>0,challenge:ch.initial(LEVELS[0]),decorColor:null,completedDate:null};}
function level(s){const l=LEVELS[s.step];return l.type==='care'?{...l,lampColor:COLORS[s.decorColor]||COLORS.yellow}:l;}
function initialChallenge(l){return l.type==='decorate'?{color:null,confirmed:false}:ch.initial(l);}
function goal(s){return level(s).type==='decorate'?1:ch.goal(level(s));}
function progress(s){return level(s).type==='decorate'?(s.challenge.confirmed?1:0):ch.progress(level(s),s.challenge);}
function complete(s){return progress(s)===goal(s);}
function advance(s){const step=s.step+1;return {...s,step,phase:'play',challenge:initialChallenge(LEVELS[step])};}
function reduce(s,a,today=localDate()){
 if(a.type==='begin'&&s.phase==='intro')return {...s,phase:'play'};
 if(a.type==='next'&&s.phase==='play'&&complete(s)&&s.step<4)return s.step===2?{...s,phase:'transition'}:advance(s);
 if(a.type==='advance'&&s.phase==='transition'&&s.step===2&&complete(s))return advance(s);
 if(a.type==='night'&&s.phase==='play'&&s.step===4&&complete(s))return {...s,phase:'goodnight',completedDate:validDate(today)?today:localDate()};
 if(a.type==='end'&&s.phase==='goodnight')return {...s,phase:'ended'};
 if(a.type!=='challenge'||s.phase!=='play'||complete(s))return s;
 const l=level(s),action=a.action||{};let c=s.challenge;
 if(l.type==='decorate'){
  if(action.type==='chooseColor'&&hasColor(action.value)&&c.color!==action.value)c={color:action.value,confirmed:false};
  if(action.type==='confirmColor'&&hasColor(c.color))c={...c,confirmed:true};
 }else c=ch.update(l,c,action);
 if(c===s.challenge)return s;
 return {...s,challenge:c,decorColor:l.type==='decorate'&&c.confirmed?c.color:s.decorColor};
}
function restore(raw){
 if(!raw||raw.v!==1||!Number.isInteger(raw.step)||raw.step<0||raw.step>4||!['intro','play','transition','goodnight','ended'].includes(raw.phase)||!Number.isInteger(raw.heroSeed)||raw.heroSeed<0||raw.heroSeed>0xffffffff)return null;
 const l=LEVELS[raw.step],c=raw.challenge;
 if(l.type==='decorate'){
  if(!c||!(c.color===null||hasColor(c.color))||typeof c.confirmed!=='boolean'||c.confirmed&&!c.color)return null;
 }else if(!ch.valid(l,c))return null;
 if(raw.step<3&&raw.decorColor!==null)return null;
 if(raw.step===3&&raw.decorColor!==(c.confirmed?c.color:null))return null;
 if(raw.step===4&&!hasColor(raw.decorColor))return null;
 if(raw.phase==='intro'&&(raw.step!==0||ch.progress(l,c)!==0))return null;
 if(raw.phase==='transition'&&(raw.step!==2||!ch.complete(l,c)))return null;
 const finished=['goodnight','ended'].includes(raw.phase);
 if(finished&&(raw.step!==4||!ch.complete(l,c)||!validDate(raw.completedDate)))return null;
 if(!finished&&raw.completedDate!==null)return null;
 return {v:1,step:raw.step,phase:raw.phase,heroSeed:raw.heroSeed,challenge:l.type==='decorate'?{...c}:ch.resume(l,c),decorColor:raw.decorColor,completedDate:raw.completedDate};
}
function inventory(s){return {berries:s.step===0?s.challenge.found.length:s.step===1?3-s.challenge.given.length:0,shared:s.step===1?s.challenge.given.length:s.step>1?3:0,bridge:s.step>2||s.step===2&&complete(s),lamp:s.step===3?s.challenge.color:s.decorColor};}
const DONE=['篮子装满啦，带给朋友们。','每位朋友都分到了，准备回家。','小桥修好啦，一起走过去。','小灯选好啦，陪小兔休息。','嘘，小兔睡着啦。'];
function instruction(s){
 if(complete(s))return DONE[s.step];
 return ['把3颗红草莓装进篮子。','带来的草莓，每位朋友一颗。','把桥板放进相同图案的空位。','挑一盏喜欢的小灯，再点确认。',ch.instruction(level(s),s.challenge)][s.step];
}
function voiceKey(s){
 if(s.phase==='intro')return 'story-start';
 if(['goodnight','ended'].includes(s.phase))return 'goodnight';
 if(s.phase==='transition')return 'story-crossing';
 if(complete(s))return s.step===4?null:['story-berries-done','story-share-done','story-bridge-done','story-decorate-done'][s.step];
 if(s.step===4)return ['story-care','blanket','lamp'][s.challenge.step];
 return ['story-berries','story-share','story-bridge','story-decorate'][s.step];
}
function helpVoice(s){return s.step===4?['pillow','blanket','lamp'][s.challenge.step]:['find','share','bridge','story-help-decorate'][s.step];}
module.exports={LEVELS,COLORS,initial,level,goal,progress,complete,reduce,restore,inventory,instruction,voiceKey,helpVoice,DONE};

},
"src/version.js":function(require,module,exports){
// 由微信发布流程维护，版本说明随代码包一起交付。
module.exports = {
  "version": "8.1.32",
  "notes": [
    "新增运河升船闸和瓢虫花钟，共40关。调水位送小船过闸，用跳步卡采花。按住小岛可试照，滑开取消"
  ]
};

},
"src/game.js":function(require,module,exports){
const model = require("./model");
const challenges = require("./challenges");
const { localDate } = require("./calendar");
const {
  WIDTH,
  HEIGHT,
  UI,
  daysOnPage, pageForDay, chapterPageCount, chapterPageDirection,
  viewportTransform,
  toLogical,
  contains,
} = require("./layout");
const { layoutFor } = require("./challenge-layout");
const { render } = require("./draw");
const {PARENT_UI}=require("./parent-panel");
const {characterRect}=require('./character-motion');
const { createFeedback, actionFeedback } = require("./feedback");
const {heroForState:defaultHeroForState,createHeroSeed,requiredImages} = require('./heroes');
const {setArtwork}=require('./artwork');
const {ART_FILES}=require('./art-manifest');
const {createVoicePicker} = require('./voice-picker');
const variety=require('./variety-challenges');
const fresh=require('./fresh-play');
const windowSlide=require('./window-slide');
const carJam=require('./car-jam');
const pegHop=require('./peg-hop');
const islandLamp=require('./island-lamp');
const shellSieve=require('./shell-sieve');
const opening=require('./opening-levels');
const reasoning=require('./reasoning-rules');
const varietyLayout=require('./variety-layout');
const story=require('./story-model');
const storyLayout=require('./story-layout');
const {STORY_UI}=storyLayout;
const completion=require('./completion');
const companion=require('./companion');
const SEQUENCE_TIMING={prepare:800,step:1300,lit:1000};
function createGame(platform) {
  const heroForState=platform.heroForState||defaultHeroForState;
  const today = () => (platform.today ? platform.today() : localDate());
  let state;
  try {
    state = model.restore(platform.load(), today());
  } catch (_) {
    state = model.initialState();
  }
  function ensureHeroSeed(value){
    return Number.isInteger(value.heroSeed)&&value.heroSeed>=0&&value.heroSeed<=0xffffffff?value:{...value,heroSeed:createHeroSeed(platform.random||Math.random)};
  }
  const seeded=ensureHeroSeed(state);
  if(seeded!==state){state=seeded;try{platform.save(state);}catch(_){}}
  // 首页展示与真实存档分开：先看分组卡片，不清掉未结束的重玩或故事。
  let homePreview=!!platform.homeFirst;
  const viewState=()=>homePreview?{...state,scene:'home',storyActive:false,replay:null}:state;
  const resumeLabel=()=>!homePreview?'':state.storyActive&&state.story?.phase!=='ended'?'继续上次故事':state.replay&&state.replay.scene!=='ended'?'继续上次重玩':'';
  const preferredPage = () => {
    if (state.replay) return pageForDay(state.replay.day);
    return pageForDay(model.availableDay(state));
  };
  let homePage = preferredPage(), parentPage = homePage;
  let viewport,
    frame = null,
    lastDraw = -Infinity,
    hidden = false,
    destroyed = false,
    ready = false,
    error = false,
    loading = false,
    started = false;
  let selected = null,
    pointer = null,
    parentPanel = null,
    message = "",
    messageUntil = 0,
    generation = 0,
    demoStart = 0,
    peekUntil = 0,
    puzzleReferenceOpen = false,
    demoToneStep = -1,
    checkinPlayedFor = -1;
  let characterEpoch = 0;
  let cupSlow=false;
  let sequenceWaiting=false,completedAt=null,completionTapAt=-Infinity;
  let storyHelpUntil=0,storyMistakes=0,storyCompletedAt=null;
  let clueHelpAt=-Infinity,highFiveAt=-Infinity;
  let brushFeedbackAt = -Infinity;
  const voicePicker = createVoicePicker(platform.random || Math.random);
  let currentVoice = null;
  const images = {}, imageRequests = {},
    unsubscribe = [];
  const now = () => platform.now(),
    copy = (v) => JSON.parse(JSON.stringify(v));
  const feedback = createFeedback(now);
  const level = () => model.currentLevel(viewState()),
    layout = () => viewState().storyActive?storyLayout.layoutFor(level()):layoutFor(level(),['bubblemerge','cupchase','sweetclear'].includes(level().type)?currentChallenge():undefined);
  const scene=()=>model.viewScene(viewState()),currentChallenge=()=>model.currentChallenge(viewState());
  const visibleImage = () => heroForState(viewState())[["goodnight", "ended"].includes(scene()) ? "bedtime" : "adventure"];
  const currentImages=()=>requiredImages(heroForState(viewState()),['goodnight','ended'].includes(scene()));
  function clearPointer() { pointer = null; }
  function companionRect(){
    const r=state.storyActive&&['goodnight','ended'].includes(scene())?{x:310,y:259,w:370,h:305}:characterRect(scene());
    const hero=heroForState(viewState());return hero.single?companion.layout(r,hero).friend:r;
  }
  function companionQuiet(){return ['goodnight','ended'].includes(scene())||scene()==='play'&&level().type==='care'&&model.isComplete(state);}
  function resetTemporal() {
    characterEpoch = now();
    demoStart = now() + (level().type==='sequence'?SEQUENCE_TIMING.prepare:900);
    sequenceWaiting=level().type==='sequence'&&currentChallenge().mode==='demo';
    completedAt=scene()==='play'&&model.isComplete(state)?now()-completion.SETTLED_AT:null;
    completionTapAt=-Infinity;
    peekUntil = 0;
    demoToneStep = -1;
    storyHelpUntil=0;storyMistakes=0;
    clueHelpAt=-Infinity;
    highFiveAt=-Infinity;
    storyCompletedAt=state.storyActive&&state.story.phase==='play'&&state.story.step===4&&model.isComplete(state)?now():null;
  }
  function clearFeedback() {
    feedback.clear();
    if (platform.stopEffects) platform.stopEffects();
  }
  function effect(key, delay = 0) {
    if (!hidden && !destroyed && !parentPanel && !state.muted && scene() !== "ended")
      feedback.sound(key, delay);
  }
  function flushEffects() {
    const sounds = feedback.drainSounds();
    if (hidden || destroyed || parentPanel || state.muted || scene() === "ended") return;
    sounds.forEach((key) => {
      if (key === "checkin") checkinPlayedFor = state.day;
      if (platform.playEffect) {
        try {
          platform.playEffect(key);
        } catch (_) {}
      }
    });
  }
  function animateAction(old, next, action, map, meta) {
    if (model.viewScene(old) !== "play" || action.type !== "challenge") return;
    let result = actionFeedback(
      model.currentLevel(old),
      model.currentChallenge(old),
      model.currentChallenge(next),
      action.action,
      map,
      meta,
    );
    if(old.storyActive){
      const l=model.currentLevel(old),before=model.currentChallenge(old),after=model.currentChallenge(next);
      if(l.type==='decorate'&&before!==after){
        const r=action.action.type==='chooseColor'?map.items.find(x=>x.value===action.action.value):map.confirm;
        result={events:r?[{kind:'pulse',data:{index:action.action.type==='chooseColor'?r.index:-1,rect:r},duration:420}]:[],sounds:[after.confirmed?'place':'tap']};
      }
      for(const event of result.events){
        if(event.kind==='flight'&&['find','share'].includes(l.type)){
          event.data.style='story-food';
          event.data.to=l.type==='find'?map.basket:(map.targets.find(t=>t.value===action.action.target).plate||event.data.to);
        }
      }
      if(l.type==='share'&&before!==after)result.events.push({kind:'storyEat',data:{target:action.action.target,index:action.action.index},duration:1000,delay:450});
    }
    result.events.forEach((e) =>
      feedback.add(e.kind, e.data, e.duration, e.delay),
    );
    if(!meta.quiet)result.sounds.forEach((key, index) => effect(key, index * 120));
    if (!meta.quiet && model.progress(next) > model.progress(old) && model.currentLevel(old).type!=='care')
      feedback.add('character', {action:'cheer'}, 1200);
    if (!model.isComplete(old) && model.isComplete(next)) {
      completedAt=now();
      if(old.storyActive){
        const last=next.story.step===4;
        feedback.add('greet',{text:['草莓装好啦！','大家都吃到啦！','小桥修好啦！','小灯好漂亮！','嘘，睡着啦。'][next.story.step]},1500);
        if(last)storyCompletedAt=now();
        else {effect('win',160);fetchImage(heroForState({...next,story:{...next.story,step:next.story.step+1}}).adventure).catch(()=>{});}
        return;
      }
      const last = model.currentLevel(old).index === 19;
      if(!last){
        const completed=next.completed.slice();completed[next.day]++;
        const following=next.replay?{...next,replay:{...next.replay,index:next.replay.index+1}}:{...next,completed};
        fetchImage(heroForState(following).adventure).catch(()=>{});
      }
      feedback.add(
        "celebrate",
        { text: last ? next.replay?"本组重玩完成，晚安！":"打卡成功，晚安！" : "小铭，做得好！" },
        1200,
      );
      if (last && !next.replay) {
        feedback.add("stamp", {}, 1000, 300);
        effect("checkin", 450);
      } else if(!last)effect("win", 160);
    }
  }
  function activeColor() {
    if (
      parentPanel ||
      sequenceWaiting ||
      scene() !== "play" ||
      level().type !== "sequence" ||
      currentChallenge().mode !== "demo"
    )
      return null;
    const elapsed = now() - demoStart,
      index = Math.floor(elapsed / SEQUENCE_TIMING.step);
    return elapsed >= 0 &&
      index < level().sequence.length &&
      elapsed % SEQUENCE_TIMING.step < SEQUENCE_TIMING.lit
      ? level().sequence[index]
      : null;
  }
  function sequenceView(){
    if(level().type!=='sequence')return null;
    const c=currentChallenge(),elapsed=now()-demoStart;
    return {phase:c.mode==='input'?'input':sequenceWaiting?'ready':elapsed<0?'prepare':'demo',index:Math.max(0,Math.min(level().sequence.length-1,Math.floor(elapsed/SEQUENCE_TIMING.step))),activeColor:activeColor()};
  }
  function completionView(){
    return scene()==='play'&&model.isComplete(state)?completion.presentation(level(),completedAt===null?completion.SETTLED_AT:now()-completedAt,!!state.storyActive):null;
  }
  function tapCompletion(){
    const view=completionView();
    if(!view||!view.interactive||now()-completionTapAt<350)return;
    completionTapAt=now();
    feedback.add('completionTap',{},450);
    highFive();
  }
  function highFive(){
    if(companionQuiet()||parentPanel||!ready||now()-highFiveAt<700)return;
    if(currentVoice&&currentVoice.base.startsWith('success-'))platform.stopAudio();
    highFiveAt=now();feedback.add('character',{action:'highfive'},1300);
    feedback.add('greet',{text:heroForState(viewState()).name+'：击掌！'},1300);
    effect('highfive',280);flushEffects();draw();schedule();
  }
  function startSequenceDemo(){
    clearFeedback();platform.stopAudio();sequenceWaiting=false;
    change({type:'challenge',action:{type:'replay'}});
    effect('tap');flushEffects();draw();schedule();
  }
  function draw() {
    if (destroyed || !viewport || hidden) return;
    const ctx = platform.ctx;
    setArtwork(ctx,images);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#b8c1e8";
    ctx.fillRect(0, 0, platform.canvas.width, platform.canvas.height);
    ctx.setTransform(
      viewport.scale * viewport.dpr,
      0,
      0,
      viewport.scale * viewport.dpr,
      viewport.x * viewport.dpr,
      viewport.y * viewport.dpr,
    );
    ctx.save();
    ctx.beginPath();
    ctx.rect(viewport.bounds.x, viewport.bounds.y, viewport.bounds.w, viewport.bounds.h);
    ctx.clip();
    const visualFeedback = feedback.snapshot();
    const enter = visualFeedback.events.find((e) => e.kind === "enter");
    ctx.globalAlpha = 1;
    render(ctx, viewState(), {
      images,
      bounds: viewport.bounds,
      hero: heroForState(viewState()),
      companionQuiet:companionQuiet(),
      night:['goodnight','ended'].includes(scene()),
      highFiveReady:!!(completionView()&&completionView().interactive),
      time: now(),
      characterTime: now() - characterEpoch,
      audio: audioState(),
      muted:state.muted,
      storyElapsed:now()-characterEpoch,
      storyHintRect:state.storyActive&&now()<storyHelpUntil?storyLayout.hintTarget(level(),currentChallenge(),layout(),selected):null,
      today: today(),
      layout: layout(),
      selected,
      drag: pointer && pointer.index != null ? pointer : null,
      torch: pointer&&pointer.torch?{x:pointer.x,y:pointer.y}:null,
      islandPreview:islandPeek(),
      sievePreview:sievePeek(),
      cupSlow,
      carDrag:carPreview(),
      beadDrag:pointer?.bead&&pointer.moved&&!pointer.leftCanvas?
        {x:pointer.x,y:pointer.y,target:layout().items.findIndex(r=>contains(r,pointer))}:null,
      wireDrag:pointer&&pointer.wire!=null&&pointer.moved&&!pointer.leftCanvas?
        {plug:pointer.wire,x:pointer.x,y:pointer.y,target:layout().ports.findIndex(r=>contains(r,pointer))}:null,
      postDrag:pointer?.post&&pointer.moved&&!pointer.leftCanvas?{x:pointer.x,y:pointer.y}:null,
      frogDrag:pointer&&pointer.frog!=null&&pointer.moved&&!pointer.leftCanvas?{from:pointer.frog,x:pointer.x,y:pointer.y}:null,
      slideDrag:pointer&&pointer.slide&&pointer.moved&&!pointer.leftCanvas?{...pointer.slide,dx:pointer.x-pointer.startX,dy:pointer.y-pointer.startY}:null,
      packingDrag:pointer&&pointer.packing&&pointer.moved?{...pointer.packing,x:pointer.x,y:pointer.y}:null,
      parentPanel,
      message: now() < messageUntil ? message : "",
      loading,
      error,
      peek: level().type==='puzzle' ? puzzleReferenceOpen : now() < peekUntil,
      activeColor: activeColor(),
      sequence:sequenceView(),
      completion:completionView(),
      completionElapsed:completedAt===null?null:now()-completedAt,
      feedback: visualFeedback,
      still: scene() === "ended" || !!parentPanel,
      heading:platform.heading,subheading:platform.subheading,nextLabel:platform.nextLabel,adventureHome:!!platform.openAdventure,
      homePage, parentPage, homeResumeLabel:resumeLabel(),
    });
    // 先完整合成场景，再淡出统一遮罩，避免月牙等遮盖图形出现叠影。
    if (enter) {
      ctx.globalAlpha = 0.35 * (1 - enter.progress);
      ctx.fillStyle = "#b8c1e8";
      ctx.fillRect(viewport.bounds.x, viewport.bounds.y, viewport.bounds.w, viewport.bounds.h);
    }
    ctx.restore();
  }
  function resize() {
    viewport = viewportTransform(platform.getViewport());
    platform.canvas.width = Math.round(viewport.width * viewport.dpr);
    platform.canvas.height = Math.round(viewport.height * viewport.dpr);
    draw();
  }
  function stopLoop() {
    if (frame !== null) platform.cancelFrame(frame);
    frame = null;
  }
  function schedule() {
    if (
      frame === null &&
      !hidden &&
      !destroyed &&
      (scene() !== "ended" || parentPanel !== null)
    )
      frame = platform.requestFrame(tick);
  }
  function tick() {
    frame = null;
    if (destroyed || hidden) return;
    if(ready&&!parentPanel&&!homePreview&&state.storyActive){
      if(state.story.phase==='transition'&&now()-characterEpoch>=2400)change({type:'storyAdvance'});
      else if(state.story.phase==='play'&&state.story.step===4&&model.isComplete(state)&&storyCompletedAt!==null&&now()-storyCompletedAt>=1200)change({type:'storyNight'});
    }
    if (ready && !parentPanel && scene() === "play" && !model.isComplete(state)) {
      if (level().type === "sequence" && currentChallenge().mode === "demo" && !sequenceWaiting) {
        const elapsed = now() - demoStart,
          index = Math.floor(elapsed / SEQUENCE_TIMING.step),
          color = activeColor();
        if (color && index !== demoToneStep) {
          demoToneStep = index;
          effect("note-" + color);
        }
      }
      if (
        level().type === "sequence" &&
        currentChallenge().mode === "demo" &&
        !sequenceWaiting &&
        now() >= demoStart + level().sequence.length * SEQUENCE_TIMING.step
      )
        change({ type: "challenge", action: { type: "demoDone" } });
    }
    flushEffects();
    if (now() - lastDraw >= 30) {
      draw();
      lastDraw = now();
    }
    schedule();
  }
  function speak() {
    if (hidden || parentPanel || state.muted || scene() === "ended") return;
    const voice=model.voiceKey(viewState()),base=voice==='success'?'success-'+heroForState(viewState()).id:voice;
    if(!base)return;
    if (!currentVoice || currentVoice.base !== base)
      currentVoice = {base, key:voicePicker.next(base)};
    if (currentVoice.key) platform.playAudio(currentVoice.key);
  }
  function audioState() {
    return platform.getAudioState ? platform.getAudioState() : {status:'ready'};
  }
  function toggleSound(status=audioState().status) {
    if (!state.muted && ['locked','blocked','error','unlocking'].includes(status) && platform.unlockAudio) {
      platform.unlockAudio();
      // 点击意图立即进入播放器队列；兼容事件可能替换尚未结束的解锁请求。
      speak();
      draw(); return;
    }
    change({type:'mute'});
  }
  function change(action, meta = {}) {
    const old=state,oldView=viewState(),wasPreview=homePreview,oldMap=layout();
    let next;
    if(action.type==='resumeHome'){
      if(!resumeLabel())return false;
      next=state;homePreview=false;
    }else{
      const fromHome=homePreview&&['start','replayChapter','storyOpen','parentContinue','reset'].includes(action.type),input=fromHome?oldView:state;
      next=ensureHeroSeed(model.reduce(input,action,today()));
      if(fromHome){if(next===input)return false;homePreview=false;}
    }
    if (next === old&&wasPreview===homePreview) {
      animateAction(old, next, action, oldMap, meta);
      if(old.storyActive&&action.type==='challenge'&&((action.action.type==='pick'&&level().type==='find'&&level().items[action.action.index]!==level().target)||action.action.type==='confirmColor'))noteStoryMistake();
      flushEffects();
      return false;
    }
    state = next;
    if(action.type==='challenge'&&['sweetclear','starcube'].includes(level().type))messageUntil=0;
    if(level().variant==='clue'&&action.type==='challenge'&&action.action.type==='wipe')messageUntil=0;
    if(level().variant==='road'&&action.type==='challenge'&&action.action.type==='rotate')messageUntil=0;
    try {
      platform.save(state);
    } catch (_) {}
    const moved =
      wasPreview!==homePreview || model.viewScene(oldView) !== scene() ||
      model.currentLevel(oldView).id !== level().id ||
      old.day !== state.day || action.type==='replayRestart';
    if (moved) {
      if(scene()==='home' && !old.replay) homePage=preferredPage();
      puzzleReferenceOpen = false;
      cupSlow = false;
      currentVoice = null;
      parentPanel = null;
      clearFeedback();
      clearPointer();
      selected = null;
      messageUntil = 0;
      resetTemporal();
      if (scene() !== "ended") feedback.add("enter", {}, 350);
      if (scene() === "goodnight"&&!state.storyActive&&!state.replay) {
        feedback.add("stamp", {}, 1000);
        if (checkinPlayedFor !== state.day) effect("checkin");
      }
    }
    if (action.type === "reset") checkinPlayedFor = -1;
    animateAction(oldView, next, action, oldMap, meta);
    if (scene() === "play") {
      if (
        level().type === "sequence" &&
        currentChallenge().mode === "demo" &&
        (moved ||
          (action.action && ["replay", "color"].includes(action.action.type)))
      ) {
        demoStart = now() + SEQUENCE_TIMING.prepare;
        demoToneStep = -1;
      }
    }
    if (currentImages().some(name=>!images[name])) {
      platform.stopAudio();
      loadImages(true);
      return true;
    }
    if (loading || error || !ready) {
      // 切回已缓存的伙伴时，旧图片请求不能覆盖当前画面的状态。
      generation++;
      ready = true;
      loading = false;
      error = false;
    }
    if (state.muted || scene() === "ended") {
      feedback.clearSounds();
      platform.stopAudio();
    } else if (
      moved ||
      action.type === "mute" ||
      (scene() === "play" &&
        ((level().type==='sequence'&&model.currentChallenge(old).mode==='demo'&&currentChallenge().mode==='input') ||
          (level().variant==='clue'&&!reasoning.clueReady(level(),model.currentChallenge(old))&&reasoning.clueReady(level(),currentChallenge())) ||
          (level().type === "care" &&
          model.currentChallenge(old) &&
          model.currentChallenge(old).step !== currentChallenge().step) ||
          (!model.isComplete(old) && model.isComplete(state))))
    )
      speak();
    if (scene() === "ended") {
      clearFeedback();
      stopLoop();
    }
    flushEffects();
    draw();
    if(moved)loadArtwork();
    schedule();
    return true;
  }
  function hint(text) {
    message = text;
    messageUntil = now() + 1700;
    draw();
  }
  function openParent(){
    parentPage=scene()==='home'?homePage:preferredPage();
    parentPanel='menu';clearPointer();selected=null;clearFeedback();platform.stopAudio();draw();schedule();
  }
  function storyHelp(){
    if(!state.storyActive||scene()!=='play'||model.isComplete(state)||parentPanel)return;
    storyHelpUntil=now()+2800;storyMistakes=0;
    feedback.add('character',{action:'wave'},1800);
    if(!state.muted){const key=voicePicker.next(story.helpVoice(state.story));if(key)platform.playAudio(key);}
    draw();schedule();
  }
  function noteStoryMistake(){if(state.storyActive&&scene()==='play'&&!model.isComplete(state)&&++storyMistakes>=2)storyHelp();}
  function sourceAt(point) {
    if (parentPanel || scene() !== "play" || model.isComplete(state)) return null;
    const l = level(),
      c = currentChallenge();
    if(l.type==='share'){
      const item=layout().items.find(r=>!c.given.some(x=>x.index===r.index)&&contains(r,point));
      return item?item.index:null;
    }
    if (["bridge", "sort", "puzzle"].includes(l.type)) {
      const r = layout().items.find(
        (x) => !c.placed.includes(x.index) && contains(x, point),
      );
      return r ? r.index : null;
    }
    if (l.type === "care" && c.step < 2)
      return contains(layout().items[c.step], point, 8) ? c.step : null;
    return null;
  }
  function place(index, point, from = null) {
    const l = level(),
      map = layout(),
      item = map.items[index];
    let ok = false;
    if (!item) return false;
    const candidates = map.targets
      .filter((r) => contains(r, point, 18))
      .sort(
        (a, b) =>
          Math.hypot(point.x - a.x - a.w / 2, point.y - a.y - a.h / 2) -
          Math.hypot(point.x - b.x - b.w / 2, point.y - b.y - b.h / 2),
      );
    const target = candidates[0];
    if(target&&l.type==='share')ok=change({type:'challenge',action:{type:'give',index,target:target.value}},{from});
    if (target && ["bridge", "sort", "puzzle"].includes(l.type))
      ok = change(
        {
          type: "challenge",
          action: { type: "place", index, target: target.value },
        },
        { from },
      );
    if (target && l.type === "care" && target.value === item.value)
      ok = change(
        {
          type: "challenge",
          action: { type: "care", item: item.value },
        },
        { from },
      );
    if (
      !ok &&
      (!target || (l.type === "care" && target.value !== item.value))
    ) {
      const result = actionFeedback(
        l,
        currentChallenge(),
        currentChallenge(),
        { type: l.type==='share'?'give':'place', index, target: target && target.value },
        map,
        { from },
      );
      result.events.forEach((e) =>
        feedback.add(e.kind, e.data, e.duration, e.delay),
      );
      result.sounds.forEach((key) => effect(key));
      flushEffects();
    }
    selected = null;
    if (!ok)
      hint(
        l.type === "share" ? (l.needs?"看看圆点，找还没分够的伙伴吧。":"每位伙伴只要一份，找还没分到的伙伴吧。") : l.type === "care"
          ? "放到伙伴的床上试试吧！"
          : "找一找，相同的图案在哪里？",
      );
    if(!ok&&state.storyActive)noteStoryMistake();
    return ok;
  }
  function closeParent() {
    parentPanel = null; clearPointer(); selected = null; clearFeedback();
    if(scene()==='play'&&!model.isComplete(state)){
      if(level().type==='memory')change({type:'challenge',action:{type:'close'}});
      if(level().type==='hide')change({type:'challenge',action:{type:'replay'}});
    }
    resetTemporal();
    if(scene()==='ended')stopLoop();else{if(ready)speak();schedule();}
    draw();
  }
  function parentControlAt(point){
    if(!parentPanel)return contains(UI.parentMenu,point,8)?UI.parentMenu:null;
    const names=parentPanel==='difficulty'?['close','back']:parentPanel==='menu'?(viewState().storyActive?['close','back','reset','next','difficulty']:['close','back','reset','next','story','difficulty']):['close','cancel','confirm'];
    const s=viewState();
    if(parentPanel==='menu'&&!s.storyActive&&!s.replay){
      const direction=chapterPageDirection(PARENT_UI,point,parentPage,6);
      if(direction)return direction<0?PARENT_UI.prevPage:PARENT_UI.nextPage;
    }
    return names.map(name=>PARENT_UI[name]).find(r=>contains(r,point,6))||null;
  }
  // 点击必须从同一个可交互区域开始并结束，避免手指漂移误选相邻按钮。
  function tapAreaAt(point) {
    const parentControl = parentControlAt(point);
    if (parentControl) return parentControl;
    if (parentPanel) return null;
    let areas;
    if (error) areas = [UI.retry];
    else if (!ready) return null;
    else if (scene() === 'story-intro')areas=[UI.start,UI.back,UI.mute,characterRect('play')];
    else if (scene() === 'story-transition')areas=[UI.back,UI.mute];
    else if (scene() === "home") {
      areas=[characterRect(scene()), UI.mute, ...daysOnPage(homePage), UI.start, STORY_UI.homeEntry];
      if(homePage>0)areas.push(UI.prevPage);
      if(homePage+1<chapterPageCount)areas.push(UI.nextPage);
    }
    else if (scene() === "goodnight") areas = [characterRect(scene()), UI.end,UI.mute,...(!state.storyActive?[UI.back]:[])];
    else if (scene() === "ended") areas = !state.storyActive?[UI.back]:[];
    else {
      areas = [characterRect(scene()), UI.back, UI.mute];
      if (model.isComplete(state)) {areas.push(UI.next);const v=completionView();if(v&&v.interactive)areas.push(v.rect);}
      else {
        const map = layout();
        areas.push(UI.speaker);
        if(state.storyActive){areas.push(STORY_UI.help);if(map.confirm)areas.push(map.confirm);}
        if (["sequence", "memory", "maze", "puzzle"].includes(level().type)) areas.push(map.help);
        if(level().type==='sequence'&&sequenceWaiting)areas.push(map.demo);
        if(fresh.handles(level()))areas.push(...map.controls);
        if(variety.isVariety(level().type)){if(map.help&&!(level().type==='hide'&&currentChallenge().mode==='preview'))areas.push(map.help);areas.push(...map.controls,...(map.answers||[]));}
        if (level().type === "count") areas.push(...map.objects);
        if (level().type === "spot") areas.push(...map.reference);
        areas.push(...(level().type==='hide'&&currentChallenge().mode==='preview'?[map.start]:map.items), ...map.targets.map(r => selected === null ? r : {
          ...r, x: r.x - 18, y: r.y - 18, w: r.w + 36, h: r.h + 36,
        }));
      }
    }
    return areas.find(r => contains(r, point)) ||
      (scene() === "play" && selected !== null ? { x: 0, y: 0, w: WIDTH, h: HEIGHT } : null);
  }
  function trackPointer(point) {
    if (!point) {
      pointer.leftCanvas = true;
      pointer.moved = true;
      return;
    }
    pointer.x = point.x;
    pointer.y = point.y;
    pointer.maxDistance = Math.max(pointer.maxDistance,
      Math.hypot(point.x - pointer.startX, point.y - pointer.startY) * viewport.scale);
    // 采用屏幕像素，手机缩放后不会把轻微手抖误判为拖动。
    if (pointer.maxDistance > 12) pointer.moved = true;
  }
  function parentClick(point){
    const s=viewState();
    if(contains(PARENT_UI.close,point,6)||parentPanel==='menu'&&contains(PARENT_UI.back,point,6)){closeParent();return;}
    if(parentPanel==='difficulty'){if(contains(PARENT_UI.back,point,6))parentPanel='menu';}
    else if(parentPanel==='menu'){
      if(!s.storyActive&&!s.replay){
        const direction=chapterPageDirection(PARENT_UI,point,parentPage,6);
        if(direction){parentPage+=direction;draw();return;}
      }
      if(contains(PARENT_UI.difficulty,point,6)){parentPanel='difficulty';draw();schedule();return;}
      if(!s.storyActive&&contains(PARENT_UI.story,point,6)){parentPanel=null;if(platform.openAdventure)platform.openAdventure();else change({type:'storyOpen',seed:createHeroSeed(platform.random||Math.random)});return;}
      if(contains(PARENT_UI.reset,point,6))parentPanel='reset-confirm';
      else if(contains(PARENT_UI.next,point,6)&&(s.storyActive||s.replay||model.needsParent(s)))parentPanel='next-confirm';
    }else if(contains(PARENT_UI.cancel,point,6))parentPanel='menu';
    else if(contains(PARENT_UI.confirm,point,6)){
      const reset=parentPanel==='reset-confirm';parentPanel=null;
      change(s.replay?{type:reset?'replayRestart':'home'}:s.storyActive?{type:reset?'storyRestart':'storyClose',seed:createHeroSeed(platform.random||Math.random)}:{type:reset?'reset':'parentContinue'});
    }
    draw();schedule();
  }
  function click(point, audioStatusAtPress) {
    if(!point)return;
    if(parentPanel){parentClick(point);return;}
    if(contains(UI.parentMenu,point,8)){
      if(platform.openParent)platform.openParent();else openParent();return;
    }
    if (error) { if (contains(UI.retry, point)) loadImages(true); return; }
    if (!ready) return;
    if(!state.storyActive&&['goodnight','ended'].includes(scene())&&contains(UI.back,point)){change({type:'home'});return;}
    if(state.storyActive&&contains(UI.mute,point)&&scene()!=='ended'){toggleSound(audioStatusAtPress);return;}
    if(state.storyActive&&contains(UI.back,point)&&['story-intro','story-transition','play'].includes(scene())){change({type:'storyClose'});return;}
    if(scene()==='story-intro'){if(contains(UI.start,point))change({type:'storyBegin'});else if(contains(characterRect('play'),point))highFive();return;}
    if(scene()==='story-transition')return;
    if (scene() !== 'ended' && contains(characterRect(scene()), point)) {
      highFive();
      return;
    }
    if (scene() === "home") {
      if(contains(STORY_UI.homeEntry,point)){if(platform.openBonusStory)platform.openBonusStory();else change({type:'storyOpen',seed:createHeroSeed(platform.random||Math.random)});return;}
      if (contains(UI.mute, point)) {
        toggleSound(audioStatusAtPress);
        return;
      }
      const direction=chapterPageDirection(UI,point,homePage);
      if(direction){homePage+=direction;messageUntil=0;draw();return;}
      const card = daysOnPage(homePage).find((r) => contains(r, point));
      if (card) {
        if(state.completed[card.day]===20){change({type:'replayChapter',day:card.day});return;}
        if (!change({ type: "start", day: card.day }))
          if(model.needsParent(viewState())&&card.day===model.availableDay(state))openParent();else hint("先完成前一组冒险吧");
        return;
      }
      if (contains(UI.start, point)) {if(resumeLabel())change({type:'resumeHome'});else if(model.needsParent(viewState()))openParent();else change({ type: "start" });}
      return;
    }
    if (scene() === "goodnight") {
      if(contains(UI.mute,point))toggleSound(audioStatusAtPress);
      else if (contains(UI.end, point)) change({ type: "end" });
      return;
    }
    if (scene() === "ended") return;
    if (contains(UI.back, point)) {
      if(platform.onHome)platform.onHome();else change({ type: "home" });
      return;
    }
    if (contains(UI.mute, point)) {
      toggleSound(audioStatusAtPress);
      return;
    }
    if (model.isComplete(state)) {
      if (contains(UI.next, point)&&!(state.storyActive&&state.story.step===4)){if(platform.onNext)platform.onNext();else change({ type: "next" });}
      else {const v=completionView();if(v&&v.interactive&&contains(v.rect,point,6))tapCompletion();}
      return;
    }
    if(state.storyActive&&contains(STORY_UI.help,point)){storyHelp();return;}
    if (contains(UI.speaker, point)) {
      if (state.muted) change({ type: "mute" });
      else speak();
      return;
    }
    const l = level(),
      map = layout();
    if(l.type==='sequence'&&sequenceWaiting&&contains(map.demo,point)){startSequenceDemo();return;}
    if(l.type==='decorate'){
      const item=map.items.find(r=>contains(r,point));
      if(item)change({type:'challenge',action:{type:'chooseColor',value:item.value}});
      else if(contains(map.confirm,point))change({type:'challenge',action:{type:'confirmColor'}});
      return;
    }
    if (["sequence", "memory", "maze", "puzzle"].includes(l.type) && contains(map.help, point)) {
      if (l.type === "sequence") {
        startSequenceDemo();
      } else {
        effect("tap");
        flushEffects();
        if(l.type==='memory')change({ type: "challenge", action: { type: "close" } });
        if(l.type==='puzzle')puzzleReferenceOpen=!puzzleReferenceOpen;
        else peekUntil = now() + 1800;
        draw();
      }
      return;
    }
    if (selected !== null) {
      place(selected, point);
      return;
    }
    if(fresh.handles(l)){
      const action=fresh.actionAt(l,currentChallenge(),map,point);if(!action)return;
      if(l.type==='cupchase'&&action.type==='pace'&&currentChallenge().step===-1){
        cupSlow=!cupSlow;
        messageUntil=0;
        effect('tap');flushEffects();draw();return;
      }
      const changed=change({type:'challenge',action},{cupSlow});
      if(!changed)hint(fresh.instruction(l,currentChallenge()));
      return;
    }
    if(variety.isVariety(l.type)){
      const action=varietyLayout.actionAt(l,currentChallenge(),map,point);
      if(!action)return;
      if(action.type==='clueHint'){
        const index=reasoning.clueHint(l,currentChallenge());
        if(index!==null)feedback.add('pulse',{index,rect:map.items[index]},600);
        hint('再擦开亮起来的地方，就可以选啦。');
        if(!state.muted&&now()-clueHelpAt>=3500){clueHelpAt=now();platform.playAudio('clue-more');}
        effect('tap');flushEffects();draw();return;
      }
      if(action.type==='hint'){peekUntil=now()+2200;effect('tap');flushEffects();draw();return;}
      const changed=change({type:'challenge',action});
      if(changed&&l.type==='hide'&&['previewDone','replay'].includes(action.type))speak();
      if(!changed&&['mix','weigh','answer','travel'].includes(action.type))hint(action.type==='travel'?'路口还没接上，转一转再试试。':'再看看提示，可以慢慢试。');
      return;
    }
    if (l.type === "count") {
      const object = map.objects.find(r => contains(r, point));
      if (object) {
        change({ type: "challenge", action: { type: "countObject", index: object.index } });
        return;
      }
    }
    const item = map.items.find((r) => contains(r, point)) ||
      (l.type === "spot" && map.reference.find((r) => contains(r, point)));
    if (!item || (l.type === "spot" && currentChallenge().found.includes(item.index))) return;
    let action;
    if (["find", "order", "spot"].includes(l.type))
      action = { type: "pick", index: item.index };
    if (["count","pattern"].includes(l.type)) action = { type: "answer", value: item.value };
    if(l.type==="maze")action={type:"move",index:item.index};
    if (l.type === "memory") {
      if (now() < peekUntil) return;
      action = { type: "flip", index: item.index };
    }
    if (l.type === "sequence") action = { type: "color", value: item.value };
    if (
      l.type === "care" &&
      currentChallenge().step === 2 &&
      item.value === "lamp"
    )
      action = { type: "care", item: "lamp" };
    if (action) {
      const old = state;
      if (!change({ type: "challenge", action })) {
        if (
          !(
            l.type === "memory" ||
            (l.type === "sequence" && currentChallenge().mode === "demo")
          )
        )
          hint(l.type==='sequence'?(l.guidedSequence===false?"回想刚才的顺序，忘了可重看示范。":"跟着顺序条，试试箭头指着的大灯。") :"再仔细看一看，你可以的。");
      } else if (
        l.type === "sequence" &&
        currentChallenge().mode === "demo" &&
        model.currentChallenge(old).mode === "input"
      )
        hint("没关系，我们再看一次。");
    }
  }
  function carPreview(){
    if(!pointer||!(pointer.car>=0)||!pointer.moved||pointer.leftCanvas)return null;
    return carJam.drag(level(),currentChallenge(),pointer.car,pointer.x-pointer.startX,pointer.y-pointer.startY);
  }
  function islandPeek(){
    return pointer?.island&&!pointer.leftCanvas&&contains(pointer.tapArea,pointer)?pointer.island:null;
  }
  function sievePeek(){
    return pointer?.sieve&&!pointer.leftCanvas&&contains(pointer.sieve.rect,pointer)?pointer.sieve.preview:null;
  }
  function input(e) {
    if (destroyed || hidden) return;
    const point = toLogical(viewport, e.x, e.y);
    if (e.type === "down") {
      if (pointer || !point) return;
      pointer = {
        id: e.id,
        audioStatus: audioState().status,
        parentControl: parentControlAt(point),
        tapArea: tapAreaAt(point),
        completionRect:!parentPanel&&completionView()&&completionView().interactive&&contains(completionView().rect,point,6)?completionView().rect:null,
        sequenceLamp:!parentPanel&&ready&&scene()==='play'&&level().type==='sequence'&&currentChallenge().mode!=='input'&&layout().items.some(r=>contains(r,point)),
        maxDistance: 0,
        leftCanvas: false,
        startX: point.x,
        startY: point.y,
        x: point.x,
        y: point.y,
        index: ready ? sourceAt(point) : null,
        moved: false,
        brush: ready&&!parentPanel&&scene()==='play'&&!model.isComplete(state)&&['trace','clean'].includes(level().type)&&layout().items.some(r=>contains(r,point)),
        maze:ready&&!parentPanel&&scene()==='play'&&!model.isComplete(state)&&level().type==='maze'&&contains(layout().items[currentChallenge().cell],point),
        lineIndex:ready&&!parentPanel&&scene()==='play'&&!model.isComplete(state)&&level().type==='links'
          ? currentChallenge().paths.findIndex(path=>contains(layout().cells[path[path.length-1]],point)) : -1,
        trailRejoin:false,
        brushLast: point,
        torch: ready&&!parentPanel&&scene()==='play'&&!model.isComplete(state)&&level().opening==='torch'&&contains(layout().board,point),
        car:ready&&!parentPanel&&scene()==='play'&&!model.isComplete(state)&&level().type==='carjam'?
          carJam.owner(level(),currentChallenge().positions,layout().items.findIndex(r=>contains(r,point))):-1,
        bead:ready&&!parentPanel&&scene()==='play'&&!model.isComplete(state)&&level().type==='beaddrop'&&
          currentChallenge().drops.length<level().beads.length&&contains(layout().nextBeads[currentChallenge().drops.length],point),
        wire:ready&&!parentPanel&&scene()==='play'&&!model.isComplete(state)&&level().type==='lamptoggle'?
          layout().plugs.find(r=>contains(r,point))?.index:null,
        post:ready&&!parentPanel&&scene()==='play'&&!model.isComplete(state)&&level().type==='starroute'&&contains(layout().items[currentChallenge().stops.slice(-1)[0]],point),
        frog:ready&&!parentPanel&&scene()==='play'&&!model.isComplete(state)&&level().type==='peghop'?pegHop.dragFrom(level(),currentChallenge(),layout().items,point):null,
        slide:ready&&!parentPanel&&scene()==='play'&&!model.isComplete(state)&&level().type==='windowslide'?windowSlide.dragStart(level(),currentChallenge(),layout().items,point):null,
        packing:ready&&!parentPanel&&scene()==='play'?fresh.packingStart(level(),currentChallenge(),layout(),point):null,
      };
      if(pointer.tapArea?.action?.type==='island'&&level().type==='islandlamp'){
        pointer.island=islandLamp.preview(level(),currentChallenge(),pointer.tapArea.action.index);
        if(pointer.island)draw();
      }
      if(ready&&!parentPanel&&scene()==='play'&&!model.isComplete(state)&&level().type==='shellsieve'){
        const rect=layout().filters.find(r=>contains(r,point));
        if(rect){pointer.sieve={rect,preview:shellSieve.preview(level(),currentChallenge(),rect.action.index)};draw();}
      }
      // 换位过程中按下的手指，即使在动画结束后松开，也不能跳过下一步。
      if(ready&&!parentPanel&&scene()==='play'&&level().type==='cupchase'&&
         feedback.snapshot().events.some(e=>e.kind==='cupSwap')&&
         pointer.tapArea?.action){clearPointer();return;}
      if (pointer.index !== null) feedback.removeIndex(pointer.index);
      if(pointer.packing){message='';messageUntil=0;draw();}
      if(pointer.brush)applyBrush(point,point);
      if(pointer.torch){applyTorch(point,point);draw();}
      return;
    }
    if (!pointer || e.id !== pointer.id) return;
    if (e.type === "cancel") {
      clearPointer();
      selected = null;
      draw();
      return;
    }
    if (e.type === "move") {
      if(pointer.maze||pointer.lineIndex>=0){trackPointer(point);followTrail(pointer,point);draw();return;}
      if(pointer.torch){const from=pointer.brushLast;trackPointer(point);pointer.brushLast=point;if(point&&contains(layout().board,point))applyTorch(from||point,point);draw();return;}
      if(pointer.brush){const from=pointer.brushLast;trackPointer(point);pointer.brushLast=point;if(point)applyBrush(from||point,point);draw();return;}
      trackPointer(point);
      draw();
      return;
    }
    if (e.type === "up") {
      trackPointer(point);
      const drive=carPreview();
      const old = pointer;
      clearPointer();
      if (!point) {
        draw();
        return;
      }
      if(old.maze||old.lineIndex>=0){followTrail(old,point);draw();return;}
      if(old.brush){applyBrush(old.brushLast||point,point);draw();return;}
      if(old.torch){if(contains(layout().board,point))applyTorch(old.brushLast||point,point);draw();return;}
      if(old.island){
        if(!old.leftCanvas&&contains(old.tapArea,point))click(point,old.audioStatus);
        draw();return;
      }
      if(old.sieve){
        if(!old.leftCanvas&&contains(old.sieve.rect,point))click(point,old.audioStatus);
        draw();return;
      }
      if(old.car>=0&&old.moved){
        if(drive&&drive.to!==null)change({type:'challenge',action:{type:'drive',...drive}});
        draw();return;
      }
      if(old.bead&&old.moved){
        const dest=layout().items.find(r=>contains(r,point));
        if(!old.leftCanvas&&dest)change({type:'challenge',action:dest.action});
        draw();return;
      }
      if(old.wire!=null&&old.moved){
        const dest=layout().ports.find(r=>contains(r,point));
        if(!old.leftCanvas&&dest)change({type:'challenge',action:{type:'wire',plug:old.wire,index:dest.action.index}});
        draw();return;
      }
      if(old.post && old.moved){
        const dest=layout().items.find(r=>contains(r,point));
        if(!old.leftCanvas&&dest)change({type:'challenge',action:{...dest.action,dragged:true}});
        draw();return;
      }
      if(old.frog!=null && old.moved){
        const to=layout().items.find(r=>contains(r,point));
        if(!old.leftCanvas && to)change({type:'challenge',action:{type:'hop',from:old.frog,index:to.index}});
        draw();return;
      }
      if(old.slide && old.moved){
        if(!old.leftCanvas && contains(layout().items[old.slide.gap],point))
          change({type:'challenge',action:{type:'slide',index:old.slide.index,dragged:true}});
        draw();return;
      }
      if(old.packing){
        if(old.moved){
          const anchor=fresh.packingAnchor(layout(),point,old.packing.offset);
          if(anchor===null){hint('放在箱外，会回到原来的位置。');draw();return;}
          const ok=!!fresh.packingPlacement(level(),currentChallenge(),old.packing.piece,anchor);
          change({type:'challenge',action:{type:'drop',piece:old.packing.piece,index:anchor}});
          if(!ok)hint('这里放不下，换个位置或转一转。');
        }else if(!old.leftCanvas&&old.tapArea&&contains(old.tapArea,point)){
          if(old.packing.source==='board')change({type:'challenge',action:{type:'select',index:old.packing.piece}});
          else click(point,old.audioStatus);
        }
        draw();return;
      }
      const parentTap=old.parentControl&&!old.leftCanvas&&contains(old.parentControl,point,8)&&old.maxDistance<=16;
      if(parentTap){click(point,old.audioStatus);draw();return;}
      if(old.completionRect){if(!old.moved&&contains(old.completionRect,point,6))tapCompletion();return;}
      if(old.sequenceLamp){if(!old.moved)hint(sequenceWaiting?'先点看伙伴示范吧。':'先看伙伴示范，马上轮到小铭。');return;}
      const endArea = tapAreaAt(point);
      const sameArea = old.index !== null ? sourceAt(point) === old.index :
        old.tapArea && endArea && ["x", "y", "w", "h"].every(key => old.tapArea[key] === endArea[key]);
      if (old.index !== null) {
        if (old.moved) {
          const source = layout().items[old.index];
          place(old.index, point, {
            ...source,
            x: point.x - source.w / 2,
            y: point.y - source.h / 2,
          });
        } else if (sameArea) {
          selected = selected === old.index ? null : old.index;
          if (selected !== null) {
            feedback.add(
              "pulse",
              { index: selected, rect: layout().items[selected] },
              260,
            );
            effect("tap");
            flushEffects();
          }
        }
      } else if (!old.moved && sameArea) click(point, old.audioStatus);
      draw();
    }
  }
  function followTrail(gesture,point) {
    const from=gesture.brushLast;
    gesture.brushLast=point;
    if(!point){gesture.trailRejoin=true;return;}
    if(model.isComplete(state)||!ready||parentPanel)return;
    const isLine=gesture.lineIndex>=0;
    const cells=isLine ? layout().cells : layout().items;
    const first=cells[0], last=cells[cells.length-1];
    const head=()=>{
      const challenge=currentChallenge();
      if(!isLine)return challenge.cell;
      const line=challenge.paths[gesture.lineIndex];
      return line[line.length-1];
    };
    const inBoard=point.x>=first.x&&point.y>=first.y&&point.x<=last.x+last.w&&point.y<=last.y+last.h;
    if(!inBoard){gesture.trailRejoin=true;return;}
    if(!from||gesture.trailRejoin){
      if(contains(cells[head()],point))gesture.trailRejoin=false;
      return;
    }
    const crossings=cells.map(rect=>({index:rect.index,at:varietyLayout.lineRect(from,point,rect)}))
      .filter(hit=>hit.at!==null).sort((a,b)=>a.at-b.at);
    for(const hit of crossings){
      const current=head();
      if(hit.index===current)continue;
      if(isLine&&currentChallenge().selected!==gesture.lineIndex){
        change({type:'challenge',action:{type:'select',index:gesture.lineIndex}},{quiet:true});
      }
      const cols=level().cols;
      const distance=Math.abs(current%cols-hit.index%cols)+Math.abs(Math.floor(current/cols)-Math.floor(hit.index/cols));
      if(distance!==1||!change({type:'challenge',action:{type:isLine?'cell':'move',index:hit.index}},{quiet:hit!==crossings[crossings.length-1]})){
        gesture.trailRejoin=true;
        hint(isLine?'回到线头，再绕过去。':'从星星这里，沿空格继续走。');
        break;
      }
      messageUntil=0;
      if(model.isComplete(state))break;
    }
  }
  function applyTorch(from,to){
    if(!ready||parentPanel||scene()!=='play'||model.isComplete(state))return;
    opening.torchActions(level(),currentChallenge(),layout(),from,to).forEach(action=>change({type:'challenge',action}));
  }
  function applyBrush(from,to){
    if(!ready||parentPanel||scene()!=='play'||model.isComplete(state))return;
    const actions=varietyLayout.pointerActions(level(),currentChallenge(),layout(),from,to);
    actions.forEach((action,index)=>{
      const quiet=index<actions.length-1||now()-brushFeedbackAt<100;
      if(change({type:'challenge',action},{quiet})&&!quiet)brushFeedbackAt=now();
    });
  }
  function fetchImage(name) {
    if (images[name]) return Promise.resolve(images[name]);
    if (imageRequests[name]) return imageRequests[name];
    let request;
    try { request = Promise.resolve(platform.loadImage(`assets/${name}.png`)); }
    catch (error) { return Promise.reject(error); }
    const pending = request.then(image => {
      if (!destroyed) images[name] = image;
      delete imageRequests[name];
      return image;
    }, error => { delete imageRequests[name]; throw error; });
    imageRequests[name] = pending;
    return pending;
  }
  function loadArtwork(){
    for(const name of ART_FILES)fetchImage(name).catch(()=>{});
  }
  async function loadImages(announce = false) {
    clearFeedback();
    const token = ++generation;
    loading = true;
    error = false;
    ready = false;
    draw();
    schedule();
    try {
      const current = visibleImage();
      await Promise.all(currentImages().map(fetchImage));
      if (destroyed || token !== generation) return;
      ready = true;
      resetTemporal();
      characterEpoch = now();
      if (scene() !== "ended"&&!parentPanel) feedback.add("enter", {}, 350);
      if (scene() === "goodnight"&&!state.storyActive&&!state.replay&&!parentPanel) feedback.add("stamp", {}, 1000);
      if (announce) {
        speak();
        if (scene() === "goodnight" && !state.storyActive && !state.replay && checkinPlayedFor !== state.day) effect("checkin");
        flushEffects();
      }
      // 当前画面可用后再预取另一套角色，失败留到需要时重试。
      const hero = heroForState(viewState());
      fetchImage(current === hero.adventure ? hero.bedtime : hero.adventure).catch(() => {});
      loadArtwork();
    } catch (_) {
      if (!destroyed && token === generation) error = true;
    }
    if (!destroyed && token === generation) {
      loading = false;
      if(ready&&platform.autoStart&&scene()==='home')change({type:'start'});
      draw();
    }
  }
  function hide() {
    hidden = true;
    parentPanel = null;
    clearFeedback();
    clearPointer();
    selected = null;
    stopLoop();
    platform.stopAudio();
  }
  function show() {
    if (destroyed) return;
    hidden = false;
    change({ type: "refresh" });
    if (!parentPanel && scene() === "play" && !model.isComplete(state)) {
      if (level().type === "memory")
        change({ type: "challenge", action: { type: "close" } });
      if (level().type === "hide")change({type:'challenge',action:{type:'replay'}});
    }
    resetTemporal();
    if (scene() !== "ended") feedback.add("enter", {}, 350);
    resize();
    loadArtwork();
    schedule();
  }
  return {
    async start() {
      if (started || destroyed) return;
      started = true;
      resize();
      unsubscribe.push(
        platform.onPointer(input),
        platform.onHide(hide),
        platform.onShow(show),
        platform.onResize(() => {
          clearPointer();
          selected = null;
          resize();
        }),
      );
      resetTemporal();
      await loadImages();
      schedule();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      clearFeedback();
      generation++;
      stopLoop();
      platform.stopAudio();
      unsubscribe.forEach((fn) => {
        if (typeof fn === "function") fn();
      });
      if (platform.destroy) platform.destroy();
    },
    getState: () => copy(state),
    getSnapshot: () => ({
      carDrag:carPreview(),
      cupSlow,
      islandPreview:copy(islandPeek()),
      sievePreview:copy(sievePeek()),
      state: copy(state),
      homePreview,homePage,parentPage,chapterPageCount,visibleDays:copy(daysOnPage(homePage)),homeResumeLabel:resumeLabel(),
      viewScene:scene(),
      storyInventory:state.storyActive?story.inventory(state.story):null,
      storyHint:state.storyActive?{active:now()<storyHelpUntil,rect:now()<storyHelpUntil?storyLayout.hintTarget(level(),currentChallenge(),layout(),selected):null}:null,
      hero: {...heroForState(viewState())},
      companion:{id:heroForState(viewState()).id,name:heroForState(viewState()).name,ready:currentImages().every(name=>!!images[name]),rect:companionRect(),quiet:companionQuiet()},
      voice: currentVoice && {...currentVoice},
      level: copy(level()),
      layout: copy(layout()),
      viewport: viewport && { ...viewport },
      ready,
      error,
      loadedImages: Object.keys(images),
      artLoaded: ART_FILES.filter(name=>!!images[name]),
      selected,
      hidden,
      today: today(),
      availableDay: model.availableDay(state, today()),
      parentPanel,
      parentLayout: copy(PARENT_UI),
      parentCanContinue: model.needsParent(viewState()),
      demo: { activeColor: activeColor(), peek: level().type==='puzzle' ? puzzleReferenceOpen : now() < peekUntil, waiting:sequenceWaiting },
      sequence:sequenceView(),
      completion:completionView(),
      feedback: feedback.snapshot(),
      characterTime: now() - characterEpoch,
      audio: audioState(),
    }),
  };
}
module.exports = { createGame, SEQUENCE_TIMING };

},
"src/challenge-layout.js":function(require,module,exports){
function row(count, y, w = 740, h = 105, x = 430) {
  const gap = 18,
    cell = (w - gap * (count - 1)) / count;
  return Array.from({ length: count }, (_, i) => ({
    x: x + i * (cell + gap),
    y,
    w: cell,
    h,
    index: i,
  }));
}
function grid(
  count,
  {
    x = 410,
    y = 230,
    w = 790,
    h = 335,
    columns = Math.min(4, count),
    gap = 20,
  } = {},
) {
  const rows = Math.ceil(count / columns),
    cw = (w - gap * (columns - 1)) / columns,
    ch = (h - gap * (rows - 1)) / rows;
  return Array.from({ length: count }, (_, i) => ({
    x: x + (i % columns) * (cw + gap),
    y: y + Math.floor(i / columns) * (ch + gap),
    w: cw,
    h: ch,
    index: i,
  }));
}
function layoutFor(l,c) {
  if(l.opening==='torch')return require('./opening-levels').torchLayout();
  if(require('./fresh-play').handles(l))return require('./fresh-play').layout(l,c);
  if(require('./variety-challenges').isVariety(l.type))return require('./variety-layout').layoutFor(l);
  const out = {
    items: [],
    targets: [],
    help: { x: 445, y: 145, w: 180, h: 54 },
  };
  if (l.type === "find") out.items = grid(l.items.length, { y: 230, h: 340 });
  if (l.type === "bridge") {
    out.items = row(l.items.length, 485, 780, 100, 420);
    out.targets = row(l.targets.length, 300, 780, 120, 420).map((r, i) => ({
      ...r,
      value: l.targets[i],
    }));
  }
  if (l.type === "count") {
    out.objects = row(l.count, 250, 730, 105, 445);
    out.items = row(3, 450, 730, 115, 445).map((r, i) => ({
      ...r,
      value: l.choices[i],
    }));
  }
  if (l.type === "sort") {
    out.items = grid(l.items.length, {
      x: 420,
      y: 225,
      w: 780,
      h: 190,
      columns: 3,
      gap: 16,
    });
    out.targets = row(l.categories.length, 470, 780, 110, 420).map((r, i) => ({
      ...r,
      value: l.categories[i],
    }));
  }
  if (l.type === "memory")
    out.items = grid(l.cards.length, {
      y: 235,
      h: 345,
      columns: l.cards.length === 4 ? 2 : 4,
      gap: 18,
    });
  if (l.type === "sequence") {
    out.demo={x:590,y:230,w:440,h:80};
    out.order=row(l.sequence.length,520,l.sequence.length*80+(l.sequence.length-1)*18,72,810-(l.sequence.length*80+(l.sequence.length-1)*18)/2);
    out.items = row(4, 340, 780, 145, 420).map((r, i) => ({
      ...r,
      value: l.colors[i],
    }));
  }
  if (l.type === "order") out.items = row(l.sizes.length, 350, 780, 170, 420);
  if (l.type === "care") {
    out.items = [
      { x: 450, y: 520, w: 190, h: 82, index: 0, value: "pillow" },
      { x: 750, y: 520, w: 210, h: 82, index: 1, value: "blanket" },
      { x: 1100, y: 260, w: 140, h: 240, index: 2, value: "lamp" },
    ];
    out.targets = [
      { x: 900, y: 330, w: 145, h: 105, value: "pillow" },
      { x: 575, y: 330, w: 335, h: 165, value: "blanket" },
    ];
  }
  if(l.type==='maze'){
    out.items=grid(l.cols*l.rows,{x:500,y:228,w:620,h:345,columns:l.cols,gap:12});
  }
  if(l.type==='puzzle'){
    out.board={x:420,y:245,w:360,h:300};
    out.reference={x:720,y:145,w:100,h:83};
    const w=out.board.w/l.cols,h=out.board.h/l.rows;
    out.targets=l.pieces.map((_,i)=>({x:out.board.x+(i%l.cols)*w,y:out.board.y+Math.floor(i/l.cols)*h,w,h,index:i,value:i}));
    out.items=l.pieces.map((value,i)=>({x:830+(i%l.cols)*w+w*.075,y:245+Math.floor(i/l.cols)*h+h*.075,w:w*.85,h:h*.85,index:i,value}));
  }
  if(l.type==='spot'){
    out.reference=grid(l.left.length,{x:425,y:255,w:345,h:300,columns:2,gap:16});
    out.items=grid(l.right.length,{x:840,y:255,w:345,h:300,columns:2,gap:16});
  }
  if(l.type==='pattern'){
    const gap=l.gapIndex==null?l.series.length:l.gapIndex;
    out.series=row(l.series.length+1,245,750,105,435).map((r,i)=>({...r,gap:i===gap,value:i===gap?null:l.series[i<gap?i:i-1]}));
    out.items=row(3,445,750,115,435).map((r,i)=>({...r,value:l.choices[i]}));
  }
  return out;
}
module.exports = { layoutFor, row, grid };

},
"src/variety-layout.js":function(require,module,exports){
const rules=require('./variety-challenges');
const reasoning=require('./reasoning-rules');
const center=r=>({x:r.x+r.w/2,y:r.y+r.h/2});
const inside=(r,p)=>!!p&&p.x>=r.x&&p.y>=r.y&&p.x<=r.x+r.w&&p.y<=r.y+r.h;
function row(count,x,y,w,h,gap=20){const cell=(w-gap*(count-1))/count;return Array.from({length:count},(_,index)=>({x:x+index*(cell+gap),y,w:cell,h,index}));}
function layoutFor(l){
 const m={items:[],targets:[],controls:[],help:null};
 if(l.type==='trace')m.items=l.points.map(([x,y],index)=>({x:470+x*670-39,y:250+y*260-39,w:78,h:78,index}));
 if(l.type==='clean'){
  m.board=l.variant==='clue'?{x:455,y:230,w:690,h:225}:{x:455,y:220,w:690,h:340};const cols=l.patches===12?4:3,rows=Math.ceil(l.patches/cols);
  m.items=Array.from({length:l.patches},(_,index)=>({x:m.board.x+index%cols*m.board.w/cols,y:m.board.y+Math.floor(index/cols)*m.board.h/rows,w:m.board.w/cols,h:m.board.h/rows,index}));
  if(l.variant==='clue')m.answers=row(3,450,480,710,100,24).map((r,i)=>({...r,index:100+i,value:l.choices[i]}));
 }
 if(l.type==='mix'){
  m.bowl={x:490,y:250,w:360,h:150};m.target={x:995,y:245,w:130,h:130};
  m.items=row(3,440,430,480,130,20).map((r,i)=>({...r,value:l.colors[i]}));
  m.controls=[{x:970,y:420,w:210,h:70,action:{type:'clear'}},{x:970,y:500,w:210,h:80,action:{type:'mix'}}];
 }
 if(l.type==='rotate'){
  if(l.variant==='road'){
   const size=135,gap=12,w=l.road.cols*size+(l.road.cols-1)*gap;
   m.board={x:810-w/2,y:220,w,h:l.road.rows*size+(l.road.rows-1)*gap};
   m.items=l.road.edges.map((_,index)=>({x:m.board.x+index%l.road.cols*(size+gap),y:220+Math.floor(index/l.road.cols)*(size+gap),w:size,h:size,index}));
   m.controls=[{x:925,y:514,w:230,h:76,action:{type:'travel'}}];
  }else m.items=row(l.icons.length,430,265,750,270,25);
 }
 if(l.type==='share'){
  m.targets=row(l.recipients.length,430,230,750,240,25).map((r,index)=>({...r,value:index}));
  if(l.needs)m.targets.forEach(r=>{const n=reasoning.need(l,r.value),size=46,gap=7,w=n*size+(n-1)*gap;r.slots=Array.from({length:n},(_,i)=>({x:r.x+(r.w-w)/2+i*(size+gap),y:r.y+173,w:size,h:size}));});
  m.items=row(l.gifts.length,450,495,710,84,l.needs?16:30);
 }
 if(l.type==='balance'){
  m.items=[{x:440,y:490,w:155,h:85,index:0,value:l.weights[0]},{x:615,y:490,w:155,h:85,index:1,value:l.weights[1]}];
  m.controls=[{x:800,y:490,w:165,h:85,action:{type:'undo'}},{x:990,y:490,w:190,h:85,action:{type:'weigh'}}];
  m.right={x:900,y:310,w:230,h:135,value:'right'};
 }
 if(l.type==='listen'){
  m.help={x:445,y:145,w:190,h:64};m.items=row(l.choices.length,435,295,740,230,25).map((r,index)=>({...r,value:l.choices[index]}));
 }
 if(l.type==='hide'){
  m.help={x:445,y:145,w:190,h:64};m.shown=row(l.shown.length,440,230,740,110,20);
  m.start={x:590,y:354,w:440,h:74};
  m.items=row(l.choices.length,450,430,720,130,25).map((r,index)=>({...r,value:l.choices[index]}));
 }
 return m;
}
function actionAt(l,c,m,point){
 if(rules.complete(l,c))return null;
 if(l.type==='hide'&&c.mode==='preview')return inside(m.start,point)?{type:'previewDone'}:null;
 if(m.help&&inside(m.help,point))return l.type==='listen'?{type:'hint'}:{type:'replay'};
 const control=m.controls.find(r=>inside(r,point));if(control)return {...control.action};
 if(l.variant==='clue'){const answer=m.answers.find(r=>inside(r,point));if(answer)return reasoning.clueReady(l,c)?{type:'answer',value:answer.value}:{type:'clueHint'};}
 const r=m.items.find(r=>inside(r,point));if(!r)return null;
 if(l.type==='trace')return {type:'trace',index:r.index};
 if(l.type==='clean')return {type:'wipe',index:r.index};
 if(l.type==='mix')return {type:'color',value:r.value};
 if(l.type==='rotate')return {type:'rotate',index:r.index};
 if(l.type==='balance')return {type:'add',value:r.value};
 if(l.type==='listen'||l.type==='hide'&&c.mode==='choose')return {type:'answer',value:r.value};
 return null;
}
function lineRect(from,to,r){
 let low=0,high=1;const dx=to.x-from.x,dy=to.y-from.y;
 for(const [p,q]of [[-dx,from.x-r.x],[dx,r.x+r.w-from.x],[-dy,from.y-r.y],[dy,r.y+r.h-from.y]]){
  if(p===0){if(q<0)return null;continue;}const t=q/p;
  if(p<0)low=Math.max(low,t);else high=Math.min(high,t);if(low>high)return null;
 }
 return low;
}
function pointerActions(l,c,m,from,to){
 if(!from||!to||rules.complete(l,c))return [];
 if(l.type==='clean')return m.items.filter(r=>!c.cleared.includes(r.index)).map(r=>({r,t:lineRect(from,to,r)})).filter(x=>x.t!==null).sort((a,b)=>a.t-b.t).map(x=>({type:'wipe',index:x.r.index}));
 if(l.type!=='trace')return [];
 if(c.reached===0&&!inside(m.items[0],from))return [];
 const actions=[];let last=-1;
 for(let index=c.reached;index<m.items.length;index++){
  const hit=lineRect(from,to,m.items[index]);if(hit===null||hit<last)break;
  actions.push({type:'trace',index});last=hit;
 }
 return actions;
}
module.exports={layoutFor,actionAt,pointerActions,lineRect};

},
"src/draw.js":function(require,module,exports){
const { UI, daysOnPage, chapterPageCount } = require("./layout");
const model = require("./model");
const challenge = require("./challenges");
const { DAY_THEMES,LEVELS,CHAPTER_COUNT } = require("./levels");
const {icon}=require('./icons');
const { drawChallenge } = require("./challenge-draw");
const p = require("./paint");
const fx = require("./feedback-draw");
const {characterRect}=require('./character-motion');
const parentPanel=require('./parent-panel');
const {backdrop,fillBackdrop}=require('./scene-art');
const {heroForState}=require('./heroes');
const {drawStory}=require('./story-draw');
const {STORY_UI}=require('./story-layout');
const completion=require('./completion');
const {stageFor}=require('./difficulty');
const PALETTES = [
  ["#bec7f7", "#c3e8cf"],
  ["#bcd9ed", "#c7e4e3"],
  ["#d0c7ef", "#dde5f5"],
];
function outdoor(ctx,day=0,station=0,excludeIcon=null,bounds){backdrop(ctx,day,station,excludeIcon,bounds);}
function room(ctx, darkness = 0, bounds) {
  fillBackdrop(ctx, fx.tint("#c8c5f5", "#7e87bd", darkness), bounds);
  fillBackdrop(ctx, fx.tint("#f7e5da", "#9da8ca", darkness), bounds, 440);
  p.round(ctx, 440, 150, 170, 120, 29, "#f5dcc9");
  p.round(ctx, 450, 160, 150, 100, 23, "#41649c");
  p.moon(ctx, 548, 194, 22, "#41649c");
}
function soundLabel(s,ui){
  if(s.muted)return '声音：关';
  const status=ui.audio&&ui.audio.status;
  if(status==='error')return '重试声音';
  if(status==='locked'||status==='blocked')return '点此开声';
  if(status==='loading'||status==='unlocking')return '声音准备中';
  return '声音：开';
}
// 首页和闯关页的局部视觉层级，保持原有触摸区域与公共按钮样式。
function primaryButton(ctx, r, label, size = 29) {
  ctx.save();
  p.round(ctx, r.x, r.y + 5, r.w, r.h, 26, '#c8b48a');
  ctx.lineWidth = 2;
  p.round(ctx, r.x, r.y, r.w, r.h, 26, '#f7d98f', '#e2bd67');
  p.text(ctx, label, r.x + (r.w - 30) / 2, r.y + r.h / 2, size, '#314d79');
  p.text(ctx, '›', r.x + r.w - 30, r.y + r.h / 2 - 1, 38, '#796335');
  ctx.restore();
}
function chapterCard(ctx, s, r, i, open) {
  const done = s.completed[i] === 20, current = !done && open === i;
  const progress = parentPanel.displayProgress(s, i);
  const ink = current ? '#594d36' : done ? '#3e6b58' : '#526b8b';
  ctx.save();
  if (current || done) p.round(ctx, r.x, r.y + 4, r.w, r.h, 24, current ? '#cbb78c' : '#b1c9b4');
  ctx.lineWidth = current ? 3 : 1.5;
  p.round(ctx, r.x, r.y, r.w, r.h, 24, current ? '#fff6db' : done ? '#e9f2e3' : '#e8edf5', current ? '#d8b66b' : done ? '#a9c5ad' : '#ced8e5');
  p.round(ctx, r.x + 12, r.y + 12, 65, 28, 14, current ? '#f3d68e' : done ? '#d2e4cb' : '#d8e2ef');
  p.text(ctx, `第${i + 1}组`, r.x + 44.5, r.y + 26, 17, ink);
  icon(ctx, ['tree','boat','rocket','strawberry','penguin','flower','block','kite','moon','postbox','springdrop','flower','penguin','rabbit','block','circle','kite','star','boat','flower','leaf','block','moon','flower','springdrop','leaf','shell','heart','flower','springdrop','star','star','heart','star','moon','kite','train','car','lighthouse','bear','strawberry','star','block','boat','flower'][i] || 'star', r.x + r.w - 32, r.y + 28, 36);
  p.text(ctx, DAY_THEMES[i], r.x + r.w / 2, r.y + 60, 22, ink);
  if (done) {
    p.text(ctx, '✓ 打卡 · 再玩', r.x + r.w / 2, r.y + 86, 18, '#3e6b58');
    p.text(ctx, s.stamps[i], r.x + r.w / 2, r.y + 111, 15, '#586e59');
  } else {
    p.text(ctx, `${progress} / 20 关`, r.x + r.w / 2, r.y + 85, 19, ink);
    if (current) {
      p.round(ctx, r.x + 20, r.y + 99, r.w - 40, 5, 2.5, '#eadfc4');
      if (progress) p.round(ctx, r.x + 20, r.y + 99, (r.w - 40) * progress / 20, 5, 2.5, '#bd9748');
    }
    p.text(ctx, current ? model.needsParent(s) ? '请家长开启' : '可以出发' : '完成前一组开放', r.x + r.w / 2, r.y + 115, 15, current ? '#78633c' : '#62758e');
  }
  ctx.restore();
}
function drawScene(ctx, s, ui) {
  if(s.replay&&!s.storyActive)s={...s,day:s.replay.day,scene:s.replay.scene,challenge:s.replay.challenge};
  const hero=ui.hero||heroForState(s);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = 2;
  if (ui.loading || ui.error) {
    fillBackdrop(ctx, PALETTES[0][0], ui.bounds);
    p.text(
      ctx,
      ui.error ? "图片还没准备好" : `小铭和${hero.name}正在准备出发`,
      640,
      325,
      35,
    );
    if (ui.error) p.button(ctx, UI.retry, "重试");
    return;
  }
  if(s.storyActive){drawStory(ctx,s.story,ui);return;}
  if (s.scene === "home") {
    outdoor(ctx, Math.max(0, model.availableDay(s, ui.today)), 0, null, ui.bounds);
    fx.drawDuo(ctx, ui.images[hero.adventure], characterRect(s.scene), ui, hero.adventure);
    p.round(ctx, 42, 623, 302, 48, 24, '#f3f3df');
    p.text(ctx, `${hero.name}陪你冒险`, 193, 647, 22, '#486584');
    p.text(ctx, "小铭和小伙伴的晚安冒险", 800, 87, 40);
    p.text(ctx, `${CHAPTER_COUNT}组小冒险 · 每组20关 · 由易到难`, 800, 145, 24);
    const open = model.availableDay(s, ui.today);
    const page = ui.homePage || 0;
    if (chapterPageCount > 1) {
      if (page > 0) p.button(ctx, UI.prevPage, '‹ 上一页', 23);
      if (page + 1 < chapterPageCount) p.button(ctx, UI.nextPage, '下一页 ›', 23);
      p.text(ctx, `第 ${page + 1} / ${chapterPageCount} 页`, 800, 188, 22, '#526b8b');
    }
    daysOnPage(page).forEach(r => chapterCard(ctx, s, r, r.day, open));
    const storyCard=STORY_UI.homeEntry;
    p.round(ctx,storyCard.x,storyCard.y+4,storyCard.w,storyCard.h,25,'#c7cdb7');
    p.round(ctx,storyCard.x,storyCard.y,storyCard.w,storyCard.h,25,'#f9f6e7','#d1d9c3');
    icon(ctx,'rabbit',storyCard.x+26,storyCard.y+41,38);
    p.text(ctx,'今晚的小故事',storyCard.x+145,storyCard.y+27,24);
    p.text(ctx,s.story?(['goodnight','ended'].includes(s.story.phase)?'看看小兔的小屋':`继续第 ${s.story.step+1} 件小事`):'五件小事，完成就晚安',storyCard.x+145,storyCard.y+59,16,'#6b775c');
    if (open >= 0 || ui.homeResumeLabel)
      primaryButton(
        ctx,
        UI.start,
        ui.homeResumeLabel || (model.needsParent(s)
          ? `家长开启第 ${open + 1} 组`
          : !s.muted && ui.audio && ['locked','blocked'].includes(ui.audio.status)
            ? '开启声音并出发'
          : s.completed[open] > 0
            ? "继续本组冒险"
            : `开始第 ${open + 1} 组`),
        29,
      );
    else
      p.text(
        ctx,
        s.completed.every((n) => n === 20)
          ? "所有章节都打卡啦，真棒！"
          : "先完成前一组冒险吧",
        815,
        553,
        28,
      );
    p.text(
      ctx,
      ui.message ||
        (s.notice
          ? "新任务已就绪，已通关进度保留"
          : "已打卡的组可以单独重玩；进度会保留"),
      815,
      622,
      22,
      "#6276a4",
    );
    p.button(ctx, UI.mute, soundLabel(s,ui), 21);

    fx.drawOverlay(ctx, ui, s.scene);
    return;
  }
  if (s.scene === "goodnight" || s.scene === "ended") {
    fillBackdrop(ctx, "#b8baf0", ui.bounds);
    fillBackdrop(ctx, "#c7d1f5", ui.bounds, 548);
    p.round(ctx, 1080, 170, 132, 116, 27, "#f6e3d7");
    p.round(ctx, 1090, 180, 112, 96, 21, "#41629a");
    p.moon(ctx, 1164, 211, 22, "#41629a");
    p.text(ctx, `晚安，小铭和${hero.name}`, 640, 86, 53, p.C.cream);
    p.button(ctx,UI.back,'‹',57);
    p.text(
      ctx,
      s.replay ? `第 ${s.replay.day+1} 组 · 20关重玩完成啦！` : s.completed.every((n) => n === 20)
        ? `${CHAPTER_COUNT}组${LEVELS.length}关全部完成啦！`
        : `第 ${s.day + 1} 组 · 20关打卡完成`,
      640,
      154,
      31,
    );
    fx.drawDuo(ctx, ui.images[hero.bedtime], characterRect(s.scene), ui, hero.bedtime);
    if (s.scene === "goodnight") {p.button(ctx, UI.end, "结束", 37);p.button(ctx,UI.mute,soundLabel(s,ui),21);}
    else
      p.text(
        ctx,
        s.completed.every((n) => n === 20)
          ? "谢谢你和小伙伴一起冒险"
          : "这次冒险完成啦，好好休息吧",
        640,
        643,
        29,
      );

    fx.drawOverlay(ctx, ui, s.scene);
    return;
  }
  const l = model.currentLevel(s),
    c = s.challenge,
    done = model.isComplete(s);
  if (l.type === "care") {
    const sleep = fx.latest(ui, "sleep");
    room(ctx, c.step === 3 ? (sleep ? fx.ease(sleep.progress) : 1) : 0, ui.bounds);
  } else outdoor(ctx, l.day, l.stationIndex, l.type==='find'?l.target:['count','order'].includes(l.type)?l.icon:null, ui.bounds);
  fx.drawDuo(ctx, ui.images[hero.adventure], characterRect(s.scene), ui, hero.adventure);
  drawChallenge(ctx, l, c, ui.layout, ui);
  p.round(ctx, 28, 603, 230, 91, 23, '#f2f1df');
  p.text(ctx, `${hero.name}陪你闯关`, 143, 624, 18, '#486584');
  p.text(ctx,l.station,143,649,20,'#486584');
  for(let i=0;i<4;i++){
    p.oval(ctx,89+i*36,676,6,6,i<=l.stationIndex?'#c5a55e':'#d7dfd7');
    if(i===l.stationIndex)p.oval(ctx,89+i*36,676,2.5,2.5,'#786137');
  }
  p.button(ctx, UI.back, "‹", 57);
  p.text(ctx, ui.heading||`第${l.id}关 · ${l.title}`, 680, 55, 34);
  p.text(
    ctx,
    ui.subheading||`第 ${l.day + 1} 组${s.replay?' · 重玩':''} · ${stageFor(l).stage} · ${l.index + 1}/20关`,
    640,
    108,
    20,
    "#63769e",
  );
  p.round(ctx, 1110, 26, 144, 61, 28, p.C.cream);
  p.text(ctx, `${model.progress(s)} / ${model.goal(s)}`, 1182, 57, 32);
  p.button(ctx, UI.mute, soundLabel(s,ui), 21);
  if (done) {
    p.round(ctx, 274, 621, 574, 74, 30, p.C.cream);
    p.text(
      ctx,
      l.index === 19 ? s.replay?"本组重玩完成啦，原打卡已保留！":"本组20关完成，打卡成功！" : "完成啦，继续下一关吧！",
      560,
      658,
      25,
    );
    primaryButton(ctx, UI.next, ui.nextLabel||(l.index === 19 ? `和${hero.name}说晚安` : "下一关"), 28);
  } else {
    p.round(ctx, 274, 621, 916, 74, 31, p.C.cream);
    const swapping=l.type==='cupchase' && ui.feedback?.events.some(e=>e.kind==='cupSwap' && e.step===c.step);
    p.text(ctx, swapping?'跟住藏星星的杯子，等它停下来。':ui.message || challenge.instruction(l, c), 698, 659, 25);
    p.speaker(ctx, 1144, 656, s.muted);
  }

  fx.drawOverlay(ctx, ui, s.scene);
  if(done)completion.draw(ctx,ui.completion,ui);
}
function render(ctx,s,ui){drawScene(ctx,s,ui);parentPanel.entry(ctx);if(ui.parentPanel)parentPanel.drawPanel(ctx,s,ui.parentPanel,ui.adventureHome,ui.bounds,ui.parentPage);}
module.exports = { render };

},
"src/challenge-draw.js":function(require,module,exports){
const p = require("./paint");
const { icon, animal, dots, COLORS } = require("./icons");
const ch = require("./challenges");
const {drawAdvanced}=require('./advanced-draw');
const fx = require("./feedback-draw");
const center = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const CATEGORY_NAMES = { fruit: "水果", toy: "玩具", clothes: "衣物" };
const CATEGORY_ICON = { fruit: "apple", toy: "ball", clothes: "shirt" };
function card(ctx, r, selected = false) {
  if (selected) {
    ctx.save();
    ctx.shadowColor = "#ffda71";
    ctx.shadowBlur = 18;
  }
  p.round(ctx, r.x, r.y + 4, r.w, r.h, 22, "#c1b9d4");
  p.round(ctx, r.x, r.y, r.w, r.h, 22, selected ? "#ffedbd" : "#fff4db");
  if (selected) ctx.restore();
}
function source(ctx, l, r, selected, ui) {
  fx.withItem(ctx, ui, r.index, r, () => {
    card(ctx, r, selected);
    const c = center(r);
    icon(
      ctx,
      l.type === "bridge" ? l.items[r.index] : l.items[r.index].icon,
      c.x,
      c.y,
      Math.min(r.h * 0.68, 70),
    );
  });
}
function care(ctx, l, c, layout, ui) {
  p.round(ctx, 420, 325, 650, 180, 26, "#deb48f");
  p.round(ctx, 435, 326, 625, 130, 24, "#fff5e2");
  p.round(ctx, 420, 315, 28, 210, 14, "#e9c19b");
  p.round(ctx, 1038, 277, 36, 248, 18, "#e9c19b");
  if (c.step >= 1 && !fx.moving(ui, 0)) p.pillow(ctx, layout.targets[0]);
  else {
    ctx.save();
    ctx.setLineDash([8, 8]);
    p.round(ctx, 900, 330, 145, 105, 24, null, "#c5a18c");
    ctx.restore();
  }
  ctx.save();
  ctx.translate(930, 354);
  ctx.rotate(Math.PI / 2);
  const breath = c.step >= 2 ? Math.sin(ui.time / 1700) * 0.012 : 0;
  animal(ctx, l.animal, 0, 0, 1.04 + breath, c.step >= 2);
  ctx.restore();
  if (c.step >= 2 && !fx.moving(ui, 1)) p.blanket(ctx, layout.targets[1]);
  if (c.step >= 2) {
    ctx.save();
    for (let i = 0; i < 2; i++) {
      const t = (ui.time / 2300 + i * 0.5) % 1;
      ctx.globalAlpha = Math.sin(t * Math.PI) * 0.5;
      p.text(ctx, "Z", 1000 + t * 22, 280 - t * 38, 15 + t * 7, "#667aad");
    }
    ctx.restore();
  }
  p.round(ctx, 1100, 408, 135, 91, 17, "#e9bd95");
  p.round(ctx, 1112, 425, 110, 43, 12, "#f7d5b0");
  p.round(ctx, 1157, 352, 24, 56, 10, "#d8a574");
  ctx.save();
  const sleep = fx.latest(ui, "sleep"),
    dark = c.step === 3 ? (sleep ? fx.ease(sleep.progress) : 1) : 0;
  if (dark < 1) {
    ctx.shadowColor = l.lampColor || "#ffe2a7";
    ctx.shadowBlur = 22 * (1 - dark);
  }
  p.round(ctx, 1120, 286, 96, 80, 36, fx.tint(l.lampColor || "#fff3c2", "#9d9db9", dark));
  ctx.restore();
  if (c.step === 2) {
    ctx.save();
    ctx.lineWidth = 4;
    p.round(ctx, 1110, 275, 116, 104, 40, null, "#e8c668");
    ctx.restore();
  }
  layout.items.slice(0, 2).forEach((r, i) => {
    if (
      c.step <= i &&
      !fx.moving(ui, i) &&
      !(ui.drag && ui.drag.index === i && ui.drag.moved)
    )
      fx.withItem(ctx, ui, i, r, () =>
        p[i === 0 ? "pillow" : "blanket"](
          ctx,
          r,
          ui.selected === i || c.step === i,
        ),
      );
  });
  if (ui.drag && ui.drag.moved && ui.drag.index < 2) {
    const r = layout.items[ui.drag.index];
    p[r.value](
      ctx,
      { ...r, x: ui.drag.x - r.w / 2, y: ui.drag.y - r.h / 2 },
      true,
    );
  }
}
function drawChallenge(ctx, l, c, layout, ui) {
  if(require('./opening-draw').drawOpening(ctx,l,c,layout,ui))return;
  if(require('./fresh-play').handles(l)){require('./fresh-draw').drawFresh(ctx,l,c,layout,ui);return;}
  if(require('./variety-challenges').isVariety(l.type)){require('./variety-draw').drawVariety(ctx,l,c,layout,ui);return;}
  if(drawAdvanced(ctx,l,c,layout,ui))return;
  if (l.type === "find") {
    p.text(ctx, "找这些", 518, 173, 23);
    icon(ctx, l.target, 600, 173, 52);
    p.text(ctx, `× ${ch.goal(l)}`, 663, 173, 26);
    layout.items.forEach((r) => {
      if (fx.moving(ui, r.index)) return;
      fx.withItem(ctx, ui, r.index, r, () => {
        const a = center(r);
        if (c.found.includes(r.index)) {
          p.oval(ctx, a.x, a.y, 26, 26, "#e8f2dc");
          p.text(ctx, "✓", a.x, a.y, 31, "#669b78");
        } else
          icon(
            ctx,
            l.items[r.index],
            a.x,
            a.y + Math.sin(ui.time / 1600 + r.index) * 2,
            Math.min(84, r.h * 0.68),
          );
      });
    });
  } else if (l.type === "bridge" || l.type === "sort") {
    if (l.type === "bridge") {
      p.round(ctx, 410, 287, 800, 12, 5, "#d3af89");
      p.round(ctx, 410, 423, 800, 12, 5, "#d3af89");
    }
    layout.targets.forEach((r) => {
      fx.withTarget(ctx, ui, r.value, r, () => {
        const a = center(r);
        ctx.save();
        ctx.setLineDash(l.type === "bridge" ? [8, 7] : []);
        p.round(ctx, r.x, r.y, r.w, r.h, 22, "#fef2db", "#b7a58f");
        ctx.restore();
        if (l.type === "bridge") {
          const placed = l.items.findIndex((x) => x === r.value);
          icon(ctx, r.value, a.x, a.y, 58);
          if (c.placed.includes(placed) && !fx.moving(ui, placed))
            p.text(ctx, "✓", r.x + r.w - 18, r.y + 18, 23, "#65a37e");
        } else {
          icon(ctx, CATEGORY_ICON[r.value], a.x, a.y - 12, 49);
          p.text(ctx, CATEGORY_NAMES[r.value], a.x, r.y + r.h - 22, 21);
        }
      });
    });
    layout.items.forEach((r) => {
      if (
        !c.placed.includes(r.index) &&
        !fx.moving(ui, r.index) &&
        !(ui.drag && ui.drag.index === r.index && ui.drag.moved)
      )
        source(ctx, l, r, ui.selected === r.index, ui);
    });
    if (ui.drag && ui.drag.moved) {
      const r = layout.items[ui.drag.index];
      source(
        ctx,
        l,
        { ...r, x: ui.drag.x - r.w / 2, y: ui.drag.y - r.h / 2 },
        true,
        ui,
      );
    }
  } else if (l.type === "count") {
    p.text(ctx, "点一点，一起数数", 810, 215, 26);
    layout.objects.forEach((r) => {
      fx.withItem(ctx, ui, -1 - r.index, r, () => {
        const a = center(r), ordinal = (c.counted || []).indexOf(r.index);
        ctx.save();
        ctx.lineWidth = 2;
        p.oval(ctx, a.x, a.y, 48, 48, ordinal >= 0 ? "#e0efcf" : "#edf0ef");
        icon(ctx, l.icon, a.x, a.y, 78);
        if (ordinal >= 0) {
          const y = r.y + r.h + 28;
          p.oval(ctx, a.x, y, 18, 18, "#ffe7a4");
          p.text(ctx, String(ordinal + 1), a.x, y, 24);
        }
        ctx.restore();
      });
    });
    layout.items.forEach((r) => {
      fx.withItem(ctx, ui, r.index, r, () => {
        card(ctx, r, c.solved && r.value === l.count);
        const a = center(r);
        dots(ctx, r.value, a.x, a.y, 14);
      });
    });
  } else if (l.type === "memory") {
    p.button(ctx, layout.help, "看一眼", 23);
    layout.items.forEach((r) => {
      const a = center(r),
        matched = c.matched.includes(r.index),
        flip = fx.latest(ui, "flip", r.index);
      let shown = matched || c.open.includes(r.index) || ui.peek;
      if (flip && !ui.peek)
        shown = flip.progress < 0.5 ? flip.fromShown : flip.toShown;
      ctx.save();
      if (flip) {
        ctx.translate(a.x, a.y);
        ctx.scale(
          Math.max(0.04, Math.abs(Math.cos(flip.progress * Math.PI))),
          1,
        );
        ctx.translate(-a.x, -a.y);
      }
      p.round(
        ctx,
        r.x,
        r.y,
        r.w,
        r.h,
        22,
        shown ? (matched ? "#d9edcf" : "#fff3dc") : "#93a9db",
        shown && c.open.length === 2 && c.open.includes(r.index) ? "#c58a52" : undefined,
      );
      if (shown) icon(ctx, l.cards[r.index], a.x, a.y, Math.min(76, r.h * 0.6));
      else {
        p.text(ctx, "?", a.x, a.y, 49, "#f9f1d9");
      }
      ctx.restore();
    });
  } else if (l.type === "sequence") {
    require("./sequence-draw").drawSequence(ctx,l,c,layout,ui);
  } else if (l.type === "order") {
    p.text(ctx, "小  →  大", 810, 245, 30);
    layout.items.forEach((r) => {
      if (fx.moving(ui, r.index)) return;
      fx.withItem(ctx, ui, r.index, r, () => {
        const a = center(r);
        if (c.picked.includes(r.index)) {
          p.oval(ctx, a.x, a.y, 25, 25, "#e8f2dc");
          p.text(ctx, "✓", a.x, a.y, 31, "#669b78");
        } else icon(ctx, l.icon, a.x, a.y, l.sizes[r.index] * 2);
      });
    });
  } else care(ctx, l, c, layout, ui);
}
module.exports = { drawChallenge };

},
"src/advanced-draw.js":function(require,module,exports){
const p=require('./paint');
const {icon}=require('./icons');
const art=require('./scene-art');
const fx=require('./feedback-draw');
const rules=require('./challenges');
const center=r=>({x:r.x+r.w/2,y:r.y+r.h/2});
function drawAdvanced(ctx,l,c,m,ui){
 if(l.type==='maze'){
  p.button(ctx,m.help,'指一指路',23);
  if(!c.done)p.text(ctx,'按住星星，沿空格划到小旗',910,176,23,'#516e91');
  const first=m.items[0],last=m.items[m.items.length-1];
  ctx.save();ctx.lineWidth=2;p.round(ctx,first.x-12,first.y-12,last.x+last.w-first.x+24,last.y+last.h-first.y+24,24,'#d7e3ee','#a7becd');ctx.restore();
  const hinted=ui.peek?rules.mazeHint(l,c):-1;
  m.items.forEach(r=>fx.withItem(ctx,ui,r.index,r,()=>{
   const a=center(r),blocked=l.blocked.includes(r.index);
   ctx.save();ctx.lineWidth=2;p.round(ctx,r.x,r.y,r.w,r.h,18,blocked?'#a7c7b2':c.trail.includes(r.index)?'#f9e4af':'#fff3dc','#b5c9d5');ctx.restore();
   if(blocked)icon(ctx,l.blockIcon||['tree','shell','planet'][l.day%3],a.x,a.y,Math.min(65,r.h*.65));
   if(r.index===l.end){ctx.save();ctx.strokeStyle='#899dba';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(a.x-10,a.y-28);ctx.lineTo(a.x-10,a.y+29);ctx.stroke();ctx.fillStyle='#efa8bc';ctx.beginPath();ctx.moveTo(a.x-8,a.y-26);ctx.lineTo(a.x+24,a.y-13);ctx.lineTo(a.x-8,a.y);ctx.fill();ctx.restore();}
   if(r.index===hinted){ctx.save();ctx.strokeStyle='#e6b860';ctx.lineWidth=5;p.round(ctx,r.x+4,r.y+4,r.w-8,r.h-8,14,null,'#e6b860');ctx.restore();}
  }));
  let a=center(m.items[c.cell]);const move=fx.latest(ui,'mazeStep');
  if(move){const b=center(move.from),d=center(move.to),t=fx.ease(move.progress);a={x:b.x+(d.x-b.x)*t,y:b.y+(d.y-b.y)*t-Math.sin(t*Math.PI)*9};}
  p.star(ctx,a.x,a.y,Math.min(30,m.items[0].h*.29),'#ffdc71',true);
  return true;
 }
 if(l.type==='puzzle'){
  p.button(ctx,m.help,ui.peek?'收起提示':'看完整图',23,!!ui.peek);
  if(l.referenceMode!=='on-demand'||ui.peek)art.picture(ctx,l.picture,m.reference);
  else {p.round(ctx,m.reference.x,m.reference.y,m.reference.w,m.reference.h,12,'#e8eef8');p.text(ctx,'点按钮看图',m.reference.x+m.reference.w/2,m.reference.y+m.reference.h/2,16,'#63769e');}
  const guideOpacity=ui.peek ? .65 : l.guideOpacity==null ? .15 : l.guideOpacity;
  if(guideOpacity>0){ctx.save();ctx.globalAlpha=guideOpacity;art.picture(ctx,l.picture,m.board);ctx.restore();}
  m.targets.forEach(r=>{ctx.save();ctx.setLineDash([7,6]);ctx.lineWidth=2;p.round(ctx,r.x,r.y,r.w,r.h,3,null,'#b0a7a0');ctx.restore();const source=l.pieces.indexOf(r.value);const moving=fx.events(ui).some(e=>e.kind==='puzzleMove'&&e.index===source);if(c.placed.includes(source)&&!moving)art.tile(ctx,l,r.value,r);});
  m.items.forEach(r=>{
   const moving=fx.events(ui).some(e=>e.kind==='puzzleMove'&&e.index===r.index);
   if(c.placed.includes(r.index)||moving||ui.drag&&ui.drag.moved&&ui.drag.index===r.index)return;
   ctx.save();if(ui.selected===r.index){ctx.shadowColor='#f7ce67';ctx.shadowBlur=17;}art.tile(ctx,l,l.pieces[r.index],r);ctx.restore();
  });
  if(ui.drag&&ui.drag.moved){const r=m.items[ui.drag.index];art.tile(ctx,l,l.pieces[r.index],{...r,x:ui.drag.x-r.w/2,y:ui.drag.y-r.h/2});}
  return true;
 }
 if(l.type==='spot'){
  p.text(ctx,'左图',598,218,25);p.text(ctx,'右图',1012,218,25);
  function drawPanel(cards,icons,color){
   cards.forEach(r=>fx.withItem(ctx,ui,r.index,r,()=>{
    const a=center(r),found=c.found.includes(r.index);
    p.round(ctx,r.x,r.y,r.w,r.h,16,found?'#d8edcb':color);
    icon(ctx,icons[r.index],a.x,a.y,Math.min(70,r.h*.7));
    if(found)p.text(ctx,'✓',r.x+r.w-20,r.y+20,25,'#527a48');
   }));
  }
  drawPanel(m.reference,l.left,'#e8effa');
  drawPanel(m.items,l.right,'#fff3dc');
  return true;
 }
 if(l.type==='pattern'){
  p.text(ctx,l.gapIndex==null?'下一个是谁呢？':'中间空着的是谁呢？',810,203,27);
  m.series.forEach(r=>{const a=center(r);p.round(ctx,r.x,r.y,r.w,r.h,18,r.gap?'#fff0ce':'#e7eef8');const size=Math.min(62,r.w-14);if(!r.gap)icon(ctx,r.value,a.x,a.y,size);else if(c.solved)icon(ctx,l.answer,a.x,a.y,size);else p.text(ctx,'?',a.x,a.y,45,'#8598bb');});
  m.items.forEach(r=>fx.withItem(ctx,ui,r.index,r,()=>{const a=center(r);p.button(ctx,r,'',24);icon(ctx,r.value,a.x,a.y,68);}));
  return true;
 }
 return false;
}
module.exports={drawAdvanced};

},
"src/opening-draw.js":function(require,module,exports){
const p=require('./paint');
const {icon}=require('./icons');
const fx=require('./feedback-draw');
const {drawAdvanced}=require('./advanced-draw');

const PAINT={red:'#ee9592',yellow:'#f4d577',blue:'#8ab6e4',orange:'#f1b274',green:'#a6c88e',purple:'#b5a4d5'};
const COLOR_NAMES={red:'红色',yellow:'黄色',blue:'蓝色',green:'绿色'};
const center=r=>({x:r.x+r.w/2,y:r.y+r.h/2});

function forest(ctx,b,lit){
  p.round(ctx,b.x,b.y,b.w,b.h,28,lit?'#91b3b6':'#536b8a');
  p.oval(ctx,b.x+b.w*.2,b.y+b.h*.95,b.w*.5,b.h*.35,lit?'#91b8a4':'#637e8b');
  p.oval(ctx,b.x+b.w*.83,b.y+b.h,b.w*.55,b.h*.4,lit?'#a7c5a7':'#6d9294');
  for(const [x,y,scale]of [[.04,.65,1],[.46,.93,.7],[.95,.7,1.2]]){
    const px=b.x+b.w*x,py=b.y+b.h*y;
    p.round(ctx,px-7*scale,py-40*scale,14*scale,87*scale,5,'#8c8e83');
    p.oval(ctx,px,py-48*scale,38*scale,52*scale,lit?'#b7cfb2':'#7b9fa0');
    p.oval(ctx,px+16*scale,py-23*scale,30*scale,31*scale,lit?'#a9c8a7':'#6e9296');
  }
  p.moon(ctx,b.x+b.w*.91,b.y+45,22,lit?'#91b3b6':'#536b8a');
}

function torchItem(ctx,l,r,found,ui){
  if(found){
    const q=center(r);p.oval(ctx,q.x,q.y,r.w*.48,r.h*.48,'#c4d8b8');
    fx.withItem(ctx,ui,r.index,r,()=>icon(ctx,l.items[r.index],q.x,q.y,Math.min(r.w,r.h)*.74));
  }else{
    const q=center(r);icon(ctx,l.items[r.index],q.x,q.y,Math.min(r.w,r.h)*.74);
  }
}

function drawTorch(ctx,l,c,m,ui){
  const b=m.board,done=c.found.length===l.items.filter(v=>v===l.target).length;
  p.text(ctx,done?'暗处的星星都找到啦':'移动光圈，找到藏起来的星星',810,180,27);
  ctx.save();p.round(ctx,b.x,b.y,b.w,b.h,28);ctx.clip();forest(ctx,b,done);
  for(const r of m.items)if(c.found.includes(r.index))torchItem(ctx,l,r,true,ui);
  const beam=ui.torch;
  if(!done&&beam){
    ctx.save();ctx.beginPath();ctx.arc(beam.x,beam.y,84,0,Math.PI*2);ctx.clip();forest(ctx,b,true);
    for(const r of m.items)torchItem(ctx,l,r,c.found.includes(r.index),ui);
    ctx.restore();
    ctx.save();ctx.lineWidth=4;ctx.strokeStyle='#ffe8aa';ctx.beginPath();ctx.arc(beam.x,beam.y,84,0,Math.PI*2);ctx.stroke();ctx.restore();
  }
  ctx.restore();
  if(!done&&!beam){
    // 只是动作示意，不指向任何星星的位置。
    const x=b.x+b.w*.5,y=b.y+b.h-52;
    ctx.save();ctx.translate(x,y);ctx.rotate(-.2);p.round(ctx,-15,-16,62,30,9,'#f3d38b');p.round(ctx,31,-24,26,46,9,'#f8e8b9');ctx.restore();
    p.text(ctx,'按住画面，慢慢照一照',x,b.y+b.h-14,20,'#f6efd7');
  }
}

function mixture(selected){
  if(selected.length<2)return PAINT[selected[0]]||'#e9efee';
  if(selected.includes('red')&&selected.includes('yellow'))return PAINT.orange;
  if(selected.includes('yellow')&&selected.includes('blue'))return PAINT.green;
  return PAINT.purple;
}

function flower(ctx,x,y,size,color,sway=0){
  ctx.save();ctx.translate(x,y+size*.7);ctx.rotate(sway);
  p.round(ctx,-5,-size*.7,10,size*.9,5,'#7fa88b');
  ctx.save();ctx.translate(-18,-size*.03);ctx.rotate(-.6);p.oval(ctx,0,0,22,10,'#9bbb8d');ctx.restore();
  ctx.save();ctx.translate(18,-size*.2);ctx.rotate(.6);p.oval(ctx,0,0,22,10,'#91b283');ctx.restore();
  for(let i=0;i<6;i++){const angle=i*Math.PI/3;p.oval(ctx,Math.cos(angle)*size*.34,Math.sin(angle)*size*.34-size*.7,size*.25,size*.25,color);}
  p.oval(ctx,0,-size*.7,size*.22,size*.22,'#efcf87');
  p.oval(ctx,-size*.07,-size*.72,2.5,3,'#7d7468');p.oval(ctx,size*.07,-size*.72,2.5,3,'#7d7468');
  ctx.strokeStyle='#9d876b';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,-size*.66,size*.065,.15,Math.PI-.15);ctx.stroke();
  ctx.restore();
  p.round(ctx,x-size*.36,y+size*.74,size*.72,size*.44,8,'#d3a88c');p.round(ctx,x-size*.4,y+size*.69,size*.8,size*.13,4,'#dfb89b');
}

function drawPaint(ctx,l,c,m,ui){
  const done=c.solved,b=m.bowl,target=center(m.target),color=mixture(c.selected);
  const prompt=c.selected.length===2?'再点已选的颜料，可以取出这一色':'两种颜料，会调出什么颜色？';
  p.text(ctx,done?'小花穿上绿色新衣啦':prompt,810,180,27);
  if(!done){p.text(ctx,'调成这个颜色',target.x-20,220,22,'#68839a');p.oval(ctx,target.x+88,220,16,16,PAINT[l.targetColor]);}
  const sway=done&&!ui.still?Math.sin((ui.time||0)/1000)*.045:0;
  flower(ctx,target.x,target.y-12,86,done?PAINT[l.targetColor]:'#f5f0df',sway);
  // 碗中的颜色始终真实反映选择，错误搭配也能观察颜色的变化。
  p.oval(ctx,b.x+b.w/2,b.y+b.h*.74,b.w*.46,b.h*.4,'#c2cece');
  p.oval(ctx,b.x+b.w/2,b.y+b.h*.57,b.w*.48,b.h*.4,'#f8f2df');
  p.oval(ctx,b.x+b.w/2,b.y+b.h*.56,b.w*.42,b.h*.29,color);
  p.oval(ctx,b.x+b.w*.31,b.y+b.h*.48,31,5,'#fff7e5');
  if(c.selected.length===2){
    ctx.save();ctx.strokeStyle='#fff7e5';ctx.lineWidth=3;ctx.globalAlpha*=.55;ctx.beginPath();
    const offset=ui.still?0:Math.sin((ui.time||0)/1100)*8;
    ctx.moveTo(b.x+b.w*.27,b.y+b.h*.58);ctx.bezierCurveTo(b.x+b.w*.4,b.y+b.h*.38+offset,b.x+b.w*.58,b.y+b.h*.75,b.x+b.w*.72,b.y+b.h*.52);ctx.stroke();ctx.restore();
  }
  c.selected.forEach((name,i)=>{p.oval(ctx,b.x+b.w*.45+i*42,b.y+b.h+7,11,11,PAINT[name]);});
  if(done){
    p.text(ctx,'你发现了：黄色 + 蓝色 = 绿色',810,490,27,'#62836b');
    p.text(ctx,'小花轻轻摇，向你说谢谢',810,539,23,'#7b8e80');return;
  }
  m.items.forEach(r=>fx.withItem(ctx,ui,r.index,r,()=>{
    const q=center(r),chosen=c.selected.includes(r.value);
    if(chosen)p.oval(ctx,q.x,r.y+56,57,53,'#f6e7b4');
    p.round(ctx,q.x-38,r.y+24,76,67,15,'#e5eeed','#afc4ca');p.round(ctx,q.x-33,r.y+43,66,43,11,PAINT[r.value]);
    p.round(ctx,q.x-28,r.y+10,56,23,6,PAINT[r.value],'#94aab9');
    p.oval(ctx,q.x-20,r.y+46,5,13,'#faf6e5');p.text(ctx,COLOR_NAMES[r.value],q.x,r.y+r.h-18,23);
    if(chosen)p.text(ctx,'✓',q.x+42,r.y+22,24,'#6f956c');
  }));
  m.controls.forEach(r=>p.button(ctx,r,r.action.type==='clear'?'倒掉重调':'染上颜色',25));
}

function completeTreehouse(ctx,b,ui){
  // 保持 scene-art 的 400×340 构图，替换完成态而不是叠上第二只小兔。
  ctx.save();ctx.translate(b.x,b.y);ctx.scale(b.w/400,b.h/340);ctx.fillStyle='#d5e7f5';ctx.fillRect(0,0,400,340);
  p.oval(ctx,325,64,31,31,'#ffe49d');p.oval(ctx,80,65,65,23,'#fff7e7');p.oval(ctx,115,50,40,28,'#fff7e7');
  ctx.fillStyle='#c9e1ae';ctx.fillRect(0,225,400,115);icon(ctx,'tree',100,183,255);
  ctx.save();ctx.translate(235,205);ctx.scale(1.8,1.8);p.round(ctx,-42,-30,84,70,16,'#fff0d7');
  ctx.fillStyle='#dca5ae';ctx.beginPath();ctx.moveTo(-50,-25);ctx.lineTo(0,-70);ctx.lineTo(50,-25);ctx.closePath();ctx.fill();
  p.round(ctx,-14,0,28,40,12,'#a89079');ctx.save();ctx.shadowColor='#ffe4a3';ctx.shadowBlur=13;p.oval(ctx,25,-5,9,11,'#fff2bd');ctx.restore();
  ctx.strokeStyle='#e8c27d';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(17,-5);ctx.lineTo(33,-5);ctx.moveTo(25,-15);ctx.lineTo(25,5);ctx.stroke();ctx.restore();
  const elapsed=Number.isFinite(ui.completionElapsed)?ui.completionElapsed:1200;
  const t=ui.still?1:fx.ease(Math.min(1,Math.max(0,elapsed-350)/900));
  const bounce=ui.still?0:Math.sin(t*Math.PI)*8;
  p.rabbit(ctx,230,287-17*t-bounce,.55,false);icon(ctx,'flower',54,293,40);
  ctx.restore();
}

function drawTreehouse(ctx,l,c,m,ui){
  const done=c.placed.length===l.pieces.length,moving=fx.events(ui).some(e=>e.kind==='puzzleMove');
  if(!done||moving){drawAdvanced(ctx,l,c,m,ui);return;}
  p.text(ctx,'树屋拼好，小兔探头来啦',810,180,27);
  completeTreehouse(ctx,m.board,ui);
  p.round(ctx,855,300,310,125,24,'#fff1d5');p.text(ctx,'谢谢你！',1010,340,31);p.text(ctx,'我的新家准备好啦',1010,386,25,'#718c76');
  p.text(ctx,'窗户亮了，小兔也笑了',810,576,23,'#718c76');
}

function drawOpening(ctx,l,c,m,ui={}){
  if(!l||!['torch','paint','treehouse'].includes(l.opening))return false;
  ctx.save();
  if(l.opening==='torch')drawTorch(ctx,l,c,m,ui);
  else if(l.opening==='paint')drawPaint(ctx,l,c,m,ui);
  else drawTreehouse(ctx,l,c,m,ui);
  ctx.restore();return true;
}
module.exports={drawOpening};

},
"src/fresh-draw.js":function(require,module,exports){
const p=require('./paint'),{icon}=require('./icons'),fx=require('./feedback-draw');
const COLORS={coral:'#eaa293',blue:'#8ab9df',yellow:'#e8ca72'},ARROWS={up:'↑',down:'↓',left:'←',right:'→'};
const center=r=>({x:r.x+r.w/2,y:r.y+r.h/2});
function grid(ctx,cells,fill,ui={}){cells.forEach(r=>fx.withItem(ctx,ui,r.index,r,()=>p.round(ctx,r.x,r.y,r.w,r.h,14,fill?fill(r):'#fff5df','#b6c7d3')));}
function controls(ctx,m,done){if(done)return;m.controls.forEach(r=>p.button(ctx,r,r.label,r.w<140?22:26));}
function gift(ctx,x,y,size,color='#e4b876'){p.round(ctx,x-size*.42,y-size*.35,size*.84,size*.72,10,color,'#ae987c');p.round(ctx,x-5,y-size*.35,10,size*.72,3,'#fff3d7');p.round(ctx,x-size*.42,y-5,size*.84,10,3,'#fff3d7');}
function movingPoint(ctx,ui,cells,index,field='player'){
 const e=fx.latest(ui,'freshMove');if(e){const a=center(cells[e[field+'From']]),b=center(cells[e[field+'To']]),t=fx.ease(e.progress);return{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};}return center(cells[index]);
}
function layers(ctx,l,order,rect){
 p.round(ctx,rect.x,rect.y,rect.w,rect.h,22,'#e8eef5','#b5c5d6');
 ctx.save();ctx.beginPath();ctx.rect(rect.x+8,rect.y+8,rect.w-16,rect.h-16);ctx.clip();
 const s=Math.min(rect.w/270,rect.h/220),x=rect.x+rect.w/2,y=rect.y+rect.h/2;
 const offsets=[{x:8,y:-12,size:170},{x:-49,y:17,size:142},{x:15,y:46,size:113}];
 order.forEach(i=>{const q=offsets[i];icon(ctx,l.elements[i],x+q.x*s,y+q.y*s,q.size*s);});ctx.restore();
}
function drawFresh(ctx,l,c,m,ui){
 if (l.type === 'printmask') return require('./stamp-print').draw(ctx,l,c,m,ui);
 if (l.type === 'glide') return require('./ice-glide').draw(ctx,l,c,m,ui);
 if (l.type === 'framephoto') return require('./frame-photo').draw(ctx,l,c,m,ui);
 if (l.type === 'domino') return require('./domino-chain').draw(ctx,l,c,m,ui);
 if (l.type === 'ringtower') return require('./ring-tower').draw(ctx,l,c,m,ui);
 if (l.type === 'ribboncut') return require('./ribbon-cut').draw(ctx,l,c,m,ui);
 if (l.type === 'shadowstage') return require('./shadow-stage').draw(ctx,l,c,m,ui);
 if (l.type === 'moonferry') return require('./moon-ferry').draw(ctx,l,c,m,ui);
 if (l.type === 'paperfold') return require('./paper-fold').draw(ctx,l,c,m,ui);
 if (l.type === 'seedsow') return require('./seed-sow').draw(ctx,l,c,m,ui);
 if (l.type === 'windowslide') return require('./window-slide').draw(ctx,l,c,m,ui);
 if (l.type === 'moonmagnet') return require('./moon-magnet').draw(ctx,l,c,m,ui);
 if (l.type === 'geartrain') return require('./gear-train').draw(ctx,l,c,m,ui);
 if (l.type === 'bubblemerge') return require('./bubble-merge').draw(ctx,l,c,m,ui);
 if (l.type === 'peghop') return require('./peg-hop').draw(ctx,l,c,m,ui);
 if (l.type === 'shellsieve') return require('./shell-sieve').draw(ctx,l,c,m,ui);
 if (l.type === 'cakeflip') return require('./cake-flip').draw(ctx,l,c,m,ui);
 if (l.type === 'flowerbeds') return require('./flower-beds').draw(ctx,l,c,m,ui);
 if (l.type === 'colorbay') return require('./color-bay').draw(ctx,l,c,m,ui);
 if (l.type === 'starroute') return require('./star-route').draw(ctx,l,c,m,ui);
 if (l.type === 'lamptoggle') return require('./lamp-toggle').draw(ctx,l,c,m,ui);
 if (l.type === 'beaddrop') return require('./bead-drop').draw(ctx,l,c,m,ui);
 if (l.type === 'lightbend') return require('./light-bend').draw(ctx,l,c,m,ui);
 if (l.type === 'cupchase') return require('./cup-chase').draw(ctx,l,c,m,ui);
 if (l.type === 'kiteuntangle') return require('./kite-untangle').draw(ctx,l,c,m,ui);
 if (l.type === 'queuebus') return require('./queue-bus').draw(ctx,l,c,m,ui);
 if (l.type === 'carjam') return require('./car-jam').draw(ctx,l,c,m,ui);
 if (l.type === 'islandlamp') return require('./island-lamp').draw(ctx,l,c,m,ui);
 if (l.type === 'bearlever') return require('./bear-lever').draw(ctx,l,c,m,ui);
 if (l.type === 'sweetclear') return require('./sweet-clear').draw(ctx,l,c,m,ui);
 if (l.type === 'starcube') return require('./star-cube').draw(ctx,l,c,m,ui);
 if (l.type === 'skyblocks') return require('./sky-blocks').draw(ctx,l,c,m,ui);
 if (l.type === 'lockboat') return require('./canal-lock').draw(ctx,l,c,m,ui);
 if (l.type === 'flowerclock') return require('./flower-clock').draw(ctx,l,c,m,ui);
 if (l.type === 'pour') return require('./water-pour').draw(ctx,l,c,m,ui);
 if (l.type === 'mailrail') return require('./mailrail').draw(ctx,l,c,m,ui);
 const done=require('./fresh-play').complete(l,c);
 ctx.save();
 if(l.type==='mirror'){
  p.text(ctx,'镜子两边，到中线一样远',810,183,27);grid(ctx,m.left);grid(ctx,m.cells,null,ui);
  const mirrorX=(m.left[l.cols-1].x+m.left[l.cols-1].w+m.cells[0].x)/2;ctx.save();ctx.strokeStyle='#9bb8d3';ctx.lineWidth=7;ctx.setLineDash([8,8]);ctx.beginPath();ctx.moveTo(mirrorX,235);ctx.lineTo(mirrorX,500);ctx.stroke();ctx.restore();p.text(ctx,'镜子',mirrorX,530,21,'#7994b0');
  l.sourceCells.forEach(index=>{const r=m.left[index],q=center(r),matched=c.filled.includes(Math.floor(index/l.cols)*l.cols+l.cols-1-index%l.cols);ctx.save();ctx.lineWidth=4;p.round(ctx,r.x+4,r.y+4,r.w-8,r.h-8,12,matched?'#e3edda':null,matched?'#89aa7c':'#e0b956');icon(ctx,'star',q.x,q.y,60);if(matched)p.text(ctx,'✓',r.x+r.w-18,r.y+20,23,'#527d4d');ctx.restore();});
  m.cells.forEach(r=>fx.withItem(ctx,ui,r.index,r,()=>{if(c.filled.includes(r.index)){const q=center(r);icon(ctx,'star',q.x,q.y,60);}}));
 }
 if(l.type==='gates'){
  p.text(ctx,'观察开关怎样影响水闸',810,182,27);
  p.round(ctx,435,305,740,54,20,'#afd4e4');icon(ctx,'flower',1160,284,85);
  m.gates.forEach((r,i)=>{const q=center(r);p.round(ctx,r.x,r.y,r.w,r.h,14,null,'#a1b9ca');if(!c.gates[i]){p.round(ctx,r.x+10,r.y+12,r.w-20,r.h-24,8,'#bc9e7d');p.text(ctx,'关',q.x,q.y,29,'#fff4dc');}else{p.round(ctx,r.x+10,r.y+4,r.w-20,23,8,'#bc9e7d');p.text(ctx,'开',q.x,r.y+94,26,'#548e9e');}p.text(ctx,String(i+1),q.x,r.y-25,24);});
  if(!done)m.switches.forEach(r=>fx.withItem(ctx,ui,r.index,r,()=>{p.button(ctx,r,r.label,25);const ids=l.switches[r.action.index];ids.forEach((id,j)=>{p.oval(ctx,r.x+r.w/2+(j-(ids.length-1)/2)*38,r.y+76,12,12,'#cadce7');p.text(ctx,String(id+1),r.x+r.w/2+(j-(ids.length-1)/2)*38,r.y+76,17);});}));
  if(c.solved)for(let i=0;i<5;i++){const x=450+(i*145+ui.time/15)%670;p.oval(ctx,x,331,9,5,'#f0f9fa');}controls(ctx,m,done);
 }
 if(l.type==='packing'){
  const drag=ui.packingDrag;
  p.text(ctx,'装进行李，空格不能重叠',810,180,27);p.round(ctx,420,215,454,310,22,'#c7d3d9');grid(ctx,m.cells,null,ui);
  c.placements.forEach(v=>{if(drag&&drag.piece===v.piece)return;const a=m.cells[v.anchor],b=m.cells[v.anchor+(v.turn?l.cols:1)];p.round(ctx,a.x+5,a.y+5,b.x+b.w-a.x-10,b.y+b.h-a.y-10,17,COLORS[l.pieces[v.piece]],'#8d9fb3');const q={x:(a.x+b.x+b.w)/2,y:(a.y+b.y+b.h)/2};ctx.strokeStyle='#788ba0';ctx.lineWidth=4;p.round(ctx,q.x-20,q.y-14,40,28,8,null,'#788ba0');});
  m.pieces.forEach(r=>fx.withItem(ctx,ui,r.index,r,()=>{const i=r.action.index,placed=c.placements.some(v=>v.piece===i);p.button(ctx,r,'',23,c.selected===i);ctx.save();ctx.globalAlpha=placed?.45:1;const q=center(r);p.round(ctx,q.x-51,q.y-21,102,42,9,COLORS[r.value]);ctx.strokeStyle='#7891a9';ctx.lineWidth=3;p.round(ctx,q.x-18,q.y-8,36,16,6,null,'#7891a9');ctx.restore();if(placed)p.text(ctx,'✓',r.x+r.w-25,q.y,24,'#6f9477');}));
  if(c.selected!==null)p.text(ctx,c.turn?'当前：竖着放':'当前：横着放',650,561,24,'#68819c');else p.text(ctx,done?'行李都放好啦':'拖进行李，试着装一装',650,561,24,'#68819c');controls(ctx,m,done);
  if(drag){
   const f=require('./fresh-play'),anchor=f.packingAnchor(m,drag,drag.offset),valid=anchor!==null&&f.packingPlacement(l,c,drag.piece,anchor);
   const a=m.cells[anchor],b=a&&m.cells[anchor+(drag.turn?l.cols:1)],fits=a&&b&&(drag.turn||Math.floor(anchor/l.cols)===Math.floor((anchor+1)/l.cols));
   if(a){ctx.save();ctx.globalAlpha=.55;ctx.lineWidth=5;p.round(ctx,a.x+5,a.y+5,fits?b.x+b.w-a.x-10:a.w-10,fits?b.y+b.h-a.y-10:a.h-10,17,valid?COLORS[l.pieces[drag.piece]]:'#e5b7ad',valid?'#579873':'#bf7666');ctx.restore();}
   ctx.save();ctx.translate(drag.x,drag.y-24);ctx.rotate(drag.turn?Math.PI/2:0);ctx.globalAlpha=.9;ctx.shadowColor='#7891a9';ctx.shadowBlur=12;p.round(ctx,-52,-25,104,50,10,COLORS[l.pieces[drag.piece]],'#8d9fb3');ctx.shadowBlur=0;p.round(ctx,-18,-8,36,16,6,null,'#788ba0');ctx.restore();
   p.text(ctx,valid?'松手放这里':anchor===null?'拖到箱子的空格里':'这里放不下，换个位置',650,607,22,valid?'#56866c':'#9e7969');
  }
 }
 if(l.type==='layers'){
  p.text(ctx,'谁在后面，谁在前面？',810,180,27);layers(ctx,l,l.targetOrder,m.reference);layers(ctx,l,c.order,m.board);p.text(ctx,'照着这个样子',565,466,20,'#768aa5');p.text(ctx,'已叠 '+c.order.length+' / '+l.elements.length+' 层',955,466,20,'#768aa5');
  if(!done)m.pieces.forEach(r=>fx.withItem(ctx,ui,r.index,r,()=>{p.button(ctx,r,'',24);const q=center(r);ctx.save();ctx.globalAlpha=c.order.includes(r.action.index)?.35:1;icon(ctx,r.value,q.x,q.y,68);ctx.restore();}));controls(ctx,m,done);
 }
 if(l.type==='commands'){
  p.text(ctx,'先排好方向，再一起出发',810,178,27);grid(ctx,m.cells,r=>l.blocked.includes(r.index)?'#c0d3bc':c.path.includes(r.index)?'#e7efcf':'#fff4de',ui);
  for(const i of l.blocked){const q=center(m.cells[i]);icon(ctx,'tree',q.x,q.y,65);}const end=center(m.cells[l.end]);icon(ctx,'star',end.x,end.y,47);
  let q=center(m.cells[c.path[c.path.length-1]]);const run=fx.latest(ui,'freshRun');if(run&&run.path.length>1&&run.path.length===c.path.length&&run.path.every((n,i)=>n===c.path[i])){const n=run.progress*(run.path.length-1),i=Math.min(run.path.length-2,Math.floor(n)),a=center(m.cells[run.path[i]]),b=center(m.cells[run.path[i+1]]);q={x:a.x+(b.x-a.x)*(n-i),y:a.y+(b.y-a.y)*(n-i)};}icon(ctx,'car',q.x,q.y,76);
  if(!done)m.arrows.forEach(r=>fx.withItem(ctx,ui,r.index,r,()=>p.button(ctx,r,ARROWS[r.value],40)));
  if(!done&&c.commands.length)p.text(ctx,'点下面的箭头，就能取出这一步',625,592,21,'#567892');
  m.queue.forEach(r=>{p.round(ctx,r.x,r.y,r.w,r.h,16,'#fff1d3','#cabd9d');p.text(ctx,c.commands[r.index]?ARROWS[c.commands[r.index]]:'?',r.x+r.w/2,r.y+r.h/2,36);if(!done&&c.commands[r.index])p.text(ctx,'×',r.x+r.w-13,r.y+14,18,'#99734c');p.text(ctx,String(r.index+1),r.x+r.w/2,r.y-17,17,'#8192a6');});controls(ctx,m,done);
 }
 if(l.type==='links'){
  p.text(ctx,done?'两条风筝线都连好了':'按住线头画，两条线别碰在一起',810,180,26);grid(ctx,m.cells,r=>l.blocked.includes(r.index)?'#b7c8b3':'#fff5df',ui);
  for(const i of l.blocked){const q=center(m.cells[i]);icon(ctx,'tree',q.x,q.y,65);}
  c.paths.forEach((path,i)=>{ctx.save();ctx.strokeStyle=COLORS[i?'blue':'coral'];ctx.lineWidth=17;ctx.lineCap='round';ctx.beginPath();path.forEach((n,j)=>{const q=center(m.cells[n]);if(j)ctx.lineTo(q.x,q.y);else ctx.moveTo(q.x,q.y);});ctx.stroke();ctx.restore();});
  l.endpoints.forEach((ends,i)=>ends.forEach(n=>{const q=center(m.cells[n]);p.oval(ctx,q.x,q.y,31,31,COLORS[i?'blue':'coral']);icon(ctx,i?'triangle':'circle',q.x,q.y,31);}));
  if(!done){
   for(const [color,path] of c.paths.entries()){
    const tip=path[path.length-1];
    if(tip===l.endpoints[color][1])continue;
    const q=center(m.cells[tip]);ctx.save();ctx.lineWidth=4;ctx.strokeStyle=color?'#527ca1':'#b86152';
    ctx.beginPath();ctx.arc(q.x,q.y,35,0,Math.PI*2);ctx.stroke();ctx.restore();
   }
  }
  if(!done)m.colors.forEach(r=>{p.button(ctx,r,r.label,26,c.selected===r.action.index);p.oval(ctx,r.x+28,r.y+r.h/2,11,11,COLORS[r.value]);});controls(ctx,m,done);
 }
 if(l.type==='push'){
  p.text(ctx,'走到礼物后面，再向前推',810,180,27);grid(ctx,m.cells,r=>l.walls.includes(r.index)?'#b9c9b6':'#fff5df',ui);
  for(const i of l.walls){const q=center(m.cells[i]);icon(ctx,'tree',q.x,q.y,65);}const end=center(m.cells[l.target]);p.star(ctx,end.x,end.y,38,'#edcf7f');
  let q=movingPoint(ctx,ui,m.cells,c.box,'box');gift(ctx,q.x,q.y,76);q=movingPoint(ctx,ui,m.cells,c.player);icon(ctx,'car',q.x,q.y,70);
  p.text(ctx,'小车来推礼物',1055,300,24,'#7185a0');p.text(ctx,'推错了可以撤回',1055,345,21,'#7185a0');controls(ctx,m,done);
 }
 ctx.restore();
}
module.exports={drawFresh};

},
"src/variety-draw.js":function(require,module,exports){
const p=require('./paint');
const {icon,dots}=require('./icons');
const {drawArtwork}=require('./artwork');
const art=require('./scene-art');
const fx=require('./feedback-draw');
const rules=require('./variety-challenges');
const reasoningDraw=require('./reasoning-draw');
const center=r=>({x:r.x+r.w/2,y:r.y+r.h/2});
const PAINT={red:'#ee9592',yellow:'#f4d577',blue:'#8ab6e4',orange:'#f1b274',green:'#a6c88e',purple:'#b5a4d5'};
const COLOR_NAMES={red:'红色',yellow:'黄色',blue:'蓝色'};
function mixture(selected){
 if(selected.length<2)return PAINT[selected[0]]||'#eef0ed';
 if(selected.includes('red')&&selected.includes('yellow'))return PAINT.orange;
 if(selected.includes('yellow')&&selected.includes('blue'))return PAINT.green;
 return PAINT.purple;
}
function animalFace(ctx,kind,x,y,size){
 if(drawArtwork(ctx,kind,x,y,size))return;
 const r=size/2;ctx.save();ctx.translate(x,y);
 const color=kind==='cat'?'#edbe96':kind==='dog'?'#d7b18f':'#f4d875';
 if(kind==='cat'){
  ctx.fillStyle=color;for(const side of [-1,1]){ctx.beginPath();ctx.moveTo(side*r*.75,-r*.1);ctx.lineTo(side*r*.7,-r*.9);ctx.lineTo(side*r*.12,-r*.45);ctx.fill();}
 }else if(kind==='dog'){
  p.oval(ctx,-r*.7,-r*.2,r*.3,r*.62,'#b88f70');p.oval(ctx,r*.7,-r*.2,r*.3,r*.62,'#b88f70');
 }
 p.oval(ctx,0,0,r*.77,r*.69,color);
 p.oval(ctx,-r*.27,-r*.1,r*.055,r*.08,'#5b647e');p.oval(ctx,r*.27,-r*.1,r*.055,r*.08,'#5b647e');
 if(kind==='duck')p.oval(ctx,0,r*.24,r*.4,r*.18,'#eea36b');
 else{
  p.oval(ctx,0,r*.25,r*.36,r*.26,'#fff0d8');p.oval(ctx,0,r*.12,r*.1,r*.075,'#8b777d');
  ctx.strokeStyle='#9d8184';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,r*.3,r*.11,.1,Math.PI-.1);ctx.stroke();
  if(kind==='cat')for(const side of [-1,1])for(const dy of [0,.17]){ctx.beginPath();ctx.moveTo(side*r*.43,r*.14);ctx.lineTo(side*r*.9,r*dy);ctx.stroke();}
 }
 ctx.restore();
}
function drawTrace(ctx,l,c,m,ui){
 p.text(ctx,'连亮星星，画出一条小路',810,185,27);
 ctx.save();ctx.lineWidth=5;ctx.strokeStyle='#b4bdd6';ctx.setLineDash([8,10]);ctx.beginPath();
 m.items.forEach((r,i)=>{const a=center(r);if(i)ctx.lineTo(a.x,a.y);else ctx.moveTo(a.x,a.y);});ctx.stroke();ctx.setLineDash([]);
 if(c.reached>1){ctx.strokeStyle='#e8bd59';ctx.lineWidth=8;ctx.beginPath();m.items.slice(0,c.reached).forEach((r,i)=>{const a=center(r);if(i)ctx.lineTo(a.x,a.y);else ctx.moveTo(a.x,a.y);});ctx.stroke();}
 ctx.restore();
 m.items.forEach(r=>fx.withItem(ctx,ui,r.index,r,()=>{
  const a=center(r),done=r.index<c.reached,next=r.index===c.reached;
  if(next)p.oval(ctx,a.x,a.y,39,39,'#fff2cc');
  p.star(ctx,a.x,a.y,27,done?'#ffd36b':next?'#ffe8a0':'#d4dcf0',next);
  p.text(ctx,String(r.index+1),a.x,a.y+57,23,done?'#ae8a42':'#7584a9');
 }));
}
function drawClean(ctx,l,c,m,ui){
 p.text(ctx,'擦开小窗，看看藏着什么',810,178,27);
 ctx.save();ctx.lineWidth=10;p.round(ctx,m.board.x-7,m.board.y-7,m.board.w+14,m.board.h+14,24,'#b1bed7','#b1bed7');ctx.restore();
 art.picture(ctx,l.picture,m.board);
 m.items.forEach(r=>{
  const wiped=c.cleared.includes(r.index),event=fx.latest(ui,'clean',r.index);if(wiped&&!event)return;
  ctx.save();ctx.globalAlpha*=wiped?1-fx.ease(event.progress):1;
  p.round(ctx,r.x,r.y,r.w,r.h,1,'#e9f0f1');const a=center(r);
  p.oval(ctx,a.x-r.w*.18,a.y,r.w*.32,r.h*.25,'#f8f7ef');p.oval(ctx,a.x+r.w*.17,a.y-r.h*.13,r.w*.34,r.h*.3,'#f8f7ef');
  ctx.restore();
 });
 if(c.cleared.length===0){p.text(ctx,'用手指擦一擦',800,398,30,'#748ba6');}
}
function drawMix(ctx,l,c,m,ui){
 p.text(ctx,c.selected.length&&!c.solved?'再点选好的颜料，可以取回':'两种颜色会变成什么？',680,190,27);p.text(ctx,'目标颜色',1060,210,25);
 const color=mixture(c.selected),target=center(m.target);
 p.oval(ctx,target.x,target.y,65,65,PAINT[l.targetColor]);
 if(c.solved)p.text(ctx,'✓',target.x,target.y,55,'#fff9df');
 ctx.save();ctx.lineWidth=5;p.round(ctx,m.bowl.x,m.bowl.y,m.bowl.w,m.bowl.h,62,'#f5f1e4','#b5c4d4');
 p.oval(ctx,m.bowl.x+m.bowl.w/2,m.bowl.y+70,m.bowl.w*.43,53,color);
 ctx.globalAlpha*=.45;p.oval(ctx,m.bowl.x+m.bowl.w*.34,m.bowl.y+47,47,10,'#ffffff');ctx.restore();
 c.selected.forEach((value,i)=>p.oval(ctx,627+i*85,370,16,16,PAINT[value]));
 m.items.forEach(r=>fx.withItem(ctx,ui,r.index,r,()=>{
  const a=center(r),selected=c.selected.includes(r.value);
  p.button(ctx,r,'',24,selected);
  p.oval(ctx,a.x,r.y+47,36,36,PAINT[r.value]);
  if(selected)p.text(ctx,'✓',a.x,r.y+47,29,'#3c5368');
  p.text(ctx,COLOR_NAMES[r.value],a.x,r.y+103,24);
 }));
 m.controls.forEach(r=>fx.withItem(ctx,ui,r.action.type==='clear'?-10:-11,r,()=>p.button(ctx,r,r.action.type==='clear'?'清空':'调色',26)));
}
function drawRotate(ctx,l,c,m,ui){
 p.text(ctx,'点一点，把图案转正',810,190,28);
 m.items.forEach(r=>fx.withItem(ctx,ui,r.index,r,()=>{
  const a=center(r),done=c.turns[r.index]===0,event=fx.latest(ui,'turn',r.index);
  p.round(ctx,r.x,r.y,r.w,r.h,24,done?'#dfedcf':'#fff3dc');icon(ctx,l.icons[r.index],a.x,r.y+37,46);
  ctx.save();ctx.translate(a.x,r.y+153);ctx.rotate((event?event.from+(event.to-event.from)*fx.ease(event.progress):c.turns[r.index])*Math.PI/2);icon(ctx,l.icons[r.index],0,0,114);ctx.restore();
  p.text(ctx,done?'✓':'↻',a.x,r.y+r.h-29,36,done?'#729a75':'#8191b3');
 }));
}
function giftCard(ctx,l,r,index,ui,active=false){
 fx.withItem(ctx,ui,index,r,()=>{p.button(ctx,r,'',24,active);const a=center(r);icon(ctx,l.gifts[index],a.x,a.y,62);});
}
function drawShare(ctx,l,c,m,ui){
 p.text(ctx,'每位伙伴，一份小点心',810,184,27);
 m.targets.forEach(r=>fx.withTarget(ctx,ui,r.value,r,()=>{
  const a=center(r),given=c.given.find(x=>x.target===r.value);
  p.round(ctx,r.x,r.y,r.w,r.h,27,given?'#e1edce':'#fff1db');icon(ctx,l.recipients[r.value],a.x,r.y+77,120);
  p.oval(ctx,a.x,r.y+188,r.w*.32,36,'#c6d9e7');p.oval(ctx,a.x,r.y+184,r.w*.29,30,'#f6f7ed');
  if(given&&!fx.moving(ui,given.index))icon(ctx,l.gifts[given.index],a.x,r.y+179,58);
  if(given)p.text(ctx,'✓',r.x+r.w-22,r.y+24,25,'#6b9b7d');
 }));
 m.items.forEach(r=>{
  if(c.given.some(x=>x.index===r.index)||fx.moving(ui,r.index)||ui.drag&&ui.drag.moved&&ui.drag.index===r.index)return;
  giftCard(ctx,l,r,r.index,ui,ui.selected===r.index);
 });
 if(ui.drag&&ui.drag.moved&&m.items[ui.drag.index]){const r=m.items[ui.drag.index];giftCard(ctx,l,{...r,x:ui.drag.x-r.w/2,y:ui.drag.y-r.h/2},r.index,ui,true);}
}
function blocks(ctx,count,x,y,color){
 for(let i=0;i<count;i++){const col=i%4,row=Math.floor(i/4),cols=Math.min(count,4);p.round(ctx,x+(col-(cols-1)/2)*30-12,y-row*27-24,24,24,5,color);}
}
function drawBalance(ctx,l,c,m,ui){
 p.text(ctx,'让两边一样重',810,182,29);
 const total=c.added.reduce((a,b)=>a+b,0),event=fx.latest(ui,'balance');
 const visual=event?event.from+(event.to-event.from)*fx.ease(event.progress):total;
 const angle=Math.max(-.18,Math.min(.18,(visual-l.target)*.055));
 const left={x:810-215*Math.cos(angle),y:280-215*Math.sin(angle)},right={x:810+215*Math.cos(angle),y:280+215*Math.sin(angle)};
 ctx.save();ctx.strokeStyle='#8da5bd';ctx.lineWidth=12;ctx.beginPath();ctx.moveTo(left.x,left.y);ctx.lineTo(right.x,right.y);ctx.stroke();
 ctx.fillStyle='#a5b7cc';ctx.beginPath();ctx.moveTo(810,270);ctx.lineTo(766,455);ctx.lineTo(854,455);ctx.closePath();ctx.fill();p.oval(ctx,810,280,17,17,'#f4d17c');
 for(const [pos,count,color]of [[left,l.target,'#94b7db'],[right,total,'#e8bf75']]){
  ctx.strokeStyle='#a5b5c5';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(pos.x,pos.y);ctx.lineTo(pos.x-90,pos.y+100);ctx.moveTo(pos.x,pos.y);ctx.lineTo(pos.x+90,pos.y+100);ctx.stroke();
  p.round(ctx,pos.x-105,pos.y+94,210,20,9,'#b7cadd');
  if(l.opening==='scale'&&pos===left){for(let i=0;i<count;i++){const x=pos.x+(i-(count-1)/2)*53,y=pos.y+68;p.oval(ctx,x,y,24,24,'#e8bb78');for(const [dx,dy]of [[-8,-7],[8,-5],[0,9]])p.oval(ctx,x+dx,y+dy,3,3,'#aa815e');}}
  else blocks(ctx,count,pos.x,pos.y+94,color);
 }
 ctx.restore();
 p.text(ctx,'照着左边配一配',590,449,22);p.text(ctx,c.solved?'一样重啦！':'可以取回再试试',1030,449,22);
 if(!c.solved||l.opening!=='scale'){m.items.forEach(r=>fx.withItem(ctx,ui,r.index,r,()=>{p.button(ctx,r,'',25);const a=center(r);dots(ctx,r.value,a.x,a.y,13);}));
 m.controls.forEach(r=>fx.withItem(ctx,ui,r.action.type==='undo'?-10:-11,r,()=>p.button(ctx,r,r.action.type==='undo'?'取回一块':'称好了',25)));}
}
function drawListen(ctx,l,c,m,ui){
 p.button(ctx,m.help,'看提示',25);p.text(ctx,'听一听，谁在叫？',840,221,29);
 const names={cat:'小猫',dog:'小狗',duck:'小鸭'};
 m.items.forEach(r=>fx.withItem(ctx,ui,r.index,r,()=>{
  const a=center(r),target=r.value===l.answer;
  p.round(ctx,r.x,r.y,r.w,r.h,25,c.solved&&target?'#deedcd':'#fff3dc');
  if(ui.peek&&target){ctx.save();ctx.lineWidth=5;p.round(ctx,r.x+4,r.y+4,r.w-8,r.h-8,22,null,'#e2b35c');ctx.restore();}
  animalFace(ctx,r.value,a.x,r.y+90,143);p.text(ctx,names[r.value],a.x,r.y+190,27);
  if(c.solved&&target)p.text(ctx,'✓',r.x+r.w-24,r.y+26,29,'#759a76');
 }));
}
function drawHide(ctx,l,c,m,ui){
 if(c.mode==='choose')p.button(ctx,m.help,'再看一眼',25);p.text(ctx,c.mode==='preview'?'先看一看，准备好再藏起来':'谁躲起来了？',c.mode==='preview'?810:858,184,27);
 m.shown.forEach(r=>{
  const a=center(r),hidden=c.mode==='choose'&&!c.solved&&r.index===l.hiddenIndex;
  p.round(ctx,r.x,r.y,r.w,r.h,22,hidden?'#afbfde':'#e9eff3');
  if(hidden)p.text(ctx,'?',a.x,a.y,58,'#fff5dc');else icon(ctx,l.shown[r.index],a.x,a.y,82);
 });
 if(c.mode==='choose')m.items.forEach(r=>fx.withItem(ctx,ui,r.index,r,()=>{
  const a=center(r);ctx.save();
  p.button(ctx,r,'',25,c.solved&&r.value===l.shown[l.hiddenIndex]);icon(ctx,r.value,a.x,a.y,76);ctx.restore();
 }));
 if(c.mode==='preview'){p.button(ctx,m.start,'我记住啦，藏起来',28);p.text(ctx,'慢慢看，不着急',810,487,25,'#778aa6');}
}
const DRAW={trace:drawTrace,clean:drawClean,mix:drawMix,rotate:drawRotate,share:drawShare,balance:drawBalance,listen:drawListen,hide:drawHide};
function drawVariety(ctx,l,c,m,ui){if(reasoningDraw.draw(ctx,l,c,m,ui||{}))return true;const draw=DRAW[l.type];if(!draw)return false;ctx.save();draw(ctx,l,c,m,ui||{});ctx.restore();return true;}
module.exports={drawVariety};

},
"src/reasoning-draw.js":function(require,module,exports){
const p=require('./paint'),{icon,dots}=require('./icons'),fx=require('./feedback-draw'),rules=require('./reasoning-rules');
const center=r=>({x:r.x+r.w/2,y:r.y+r.h/2});
function drawRoad(ctx,l,c,m,ui){
 const reach=rules.roadReach(l,c),start=m.items[l.road.start],end=m.items[l.road.end],a=center(start),z=center(end);
 p.text(ctx,c.solved?'小路接通啦！':reach.complete?'小路连好啦，点走一走':'把小路接到小旗那里',810,182,28);
 p.round(ctx,m.board.x-6,m.board.y-6,m.board.w+12,m.board.h+12,22,'#c5d7bf');
 ctx.save();ctx.lineWidth=25;ctx.lineCap='butt';m.items.forEach(r=>{const mask=rules.roadMask(l,c,r.index);ctx.strokeStyle=reach.connected.includes(r.index)?'#7da591':'#b7a690';for(const d of [1,2]){const i=r.index+(d===1?1:l.road.cols),n=m.items[i];if(!n||d===1&&r.index%l.road.cols===l.road.cols-1||!(mask&(1<<d))||!(rules.roadMask(l,c,i)&(1<<((d+2)%4))))continue;ctx.beginPath();ctx.moveTo(r.x+(d===1?r.w:r.w/2),r.y+(d===1?r.h/2:r.h));ctx.lineTo(n.x+(d===1?0:n.w/2),n.y+(d===1?n.h/2:0));ctx.stroke();}});ctx.restore();
 m.items.forEach(r=>fx.withItem(ctx,ui,r.index,r,()=>{
  const q=center(r),event=fx.latest(ui,'turn',r.index),angle=(event?event.from+(event.to-event.from)*fx.ease(event.progress):c.turns[r.index])*Math.PI/2,connected=reach.connected.includes(r.index);
  p.round(ctx,r.x,r.y,r.w,r.h,15,connected?'#e3edd5':'#fff0d4');
  if(l.road.editable){ctx.save();ctx.lineWidth=l.road.editable.includes(r.index)?4:1;p.round(ctx,r.x+3,r.y+3,r.w-6,r.h-6,12,null,l.road.editable.includes(r.index)?'#e6b854':'#9baaa8');ctx.restore();if(!l.road.editable.includes(r.index))p.text(ctx,'✓',r.x+r.w-17,r.y+18,19,'#82968b');}
  ctx.save();ctx.translate(q.x,q.y);ctx.rotate(angle);ctx.lineCap='round';ctx.strokeStyle=connected?'#7da591':'#b7a690';ctx.lineWidth=25;ctx.beginPath();
  for(let d=0;d<4;d++)if(l.road.edges[r.index]&(1<<d)){ctx.moveTo(0,0);ctx.lineTo([0,r.w/2,0,-r.w/2][d],[-r.h/2,0,r.h/2,0][d]);}ctx.stroke();
  p.oval(ctx,0,0,12,12,connected?'#7da591':'#b7a690');ctx.restore();
 }));
 ctx.save();ctx.strokeStyle='#7da591';ctx.lineWidth=12;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(start.x-27,a.y);ctx.lineTo(start.x,a.y);ctx.moveTo(end.x+end.w,z.y);ctx.lineTo(end.x+end.w+24,z.y);ctx.stroke();ctx.restore();
 p.star(ctx,start.x-38,a.y,19,'#f3ce73');p.text(ctx,'出发',start.x-38,a.y+34,18);
 const flagX=end.x+end.w+34;ctx.save();ctx.strokeStyle='#9d8a7a';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(flagX,z.y-22);ctx.lineTo(flagX,z.y+22);ctx.stroke();ctx.fillStyle='#dda5af';ctx.beginPath();ctx.moveTo(flagX,z.y-22);ctx.lineTo(flagX+24,z.y-12);ctx.lineTo(flagX,z.y-2);ctx.closePath();ctx.fill();ctx.restore();
 const travel=fx.latest(ui,'roadTravel');if(travel){const points=[{x:start.x-25,y:a.y},...travel.path.map(i=>center(m.items[i])),{x:flagX,y:z.y}],t=travel.progress*(points.length-1),i=Math.min(points.length-2,Math.floor(t)),u=t-i;icon(ctx,'star',points[i].x+(points[i+1].x-points[i].x)*u,points[i].y+(points[i+1].y-points[i].y)*u,31);}
 if(!c.solved){p.text(ctx,reach.complete?'准备出发啦':l.road.editable?'只转金色的路块':'点路块转一转',650,551,23,'#6a8498');p.button(ctx,m.controls[0],'走一走',30,reach.complete);}else p.text(ctx,'伙伴可以回家啦',810,551,26,'#6a9478');
}
function drawClue(ctx,l,c,m,ui){
 const ready=rules.clueReady(l,c),b=m.board,mid=center(b);
 p.text(ctx,c.solved?'猜对啦，原来是它！':ready?'看到线索啦，选一选':c.cleared.some(i=>l.clueCells.includes(i))?'再擦开一点，就可以选啦':'擦开亮起来的小窗，找一找线索',810,181,28);
 ctx.save();ctx.lineWidth=7;p.round(ctx,b.x-5,b.y-5,b.w+10,b.h+10,24,'#f5f2df','#b4c6d4');ctx.restore();
 icon(ctx,l.answer,mid.x,mid.y,197);
 if(!c.solved)m.items.forEach(r=>{
  const wiped=c.cleared.includes(r.index),event=fx.latest(ui,'clean',r.index);if(wiped&&!event)return;ctx.save();ctx.globalAlpha*=wiped?1-fx.ease(event.progress):1;p.round(ctx,r.x,r.y,r.w,r.h,1,'#e6eef0');const q=center(r);p.oval(ctx,q.x-r.w*.16,q.y,r.w*.32,r.h*.24,'#f6f7ed');p.oval(ctx,q.x+r.w*.18,q.y-r.h*.12,r.w*.3,r.h*.27,'#f6f7ed');ctx.restore();
 });
 const next=rules.clueHint(l,c);
 if(next!==null){
  const r=m.items[next],q=center(r);ctx.save();ctx.globalAlpha*=ui.still?1:.84+.16*Math.sin((ui.time||0)/650);ctx.lineWidth=4;ctx.setLineDash([8,7]);p.round(ctx,r.x+6,r.y+6,r.w-12,r.h-12,14,null,'#d7b35f');ctx.setLineDash([]);p.round(ctx,q.x-64,q.y-20,128,40,20,'#fff0c7');p.text(ctx,'擦这里',q.x,q.y,24,'#8b7850');ctx.restore();
  const count=Math.min(c.cleared.length,l.reveal-(c.cleared.some(i=>l.clueCells.includes(i))?0:1));
  for(let i=0;i<l.reveal;i++)p.oval(ctx,mid.x+(i-(l.reveal-1)/2)*20,b.y+b.h+12,5,5,i<count?'#d8b55b':'#c4ced8');
 }
 m.answers.forEach(r=>fx.withItem(ctx,ui,r.index,r,()=>{ctx.save();if(!ready)ctx.globalAlpha*=.38;p.button(ctx,r,'',24,c.solved&&r.value===l.answer);const q=center(r);icon(ctx,r.value,q.x,q.y,77);if(c.solved&&r.value===l.answer)p.text(ctx,'✓',r.x+r.w-25,r.y+23,28,'#709a73');ctx.restore();}));
}
function drawShare(ctx,l,c,m,ui){
 p.text(ctx,'看看圆点，每位伙伴要几份？',810,183,28);
 m.targets.forEach(r=>fx.withTarget(ctx,ui,r.value,r,()=>{
  const a=center(r),given=c.given.filter(x=>x.target===r.value),arrived=given.filter(x=>{const e=fx.moving(ui,x.index);return !e||e.progress>=1;}),done=arrived.length===rules.need(l,r.value);
  p.round(ctx,r.x,r.y,r.w,r.h,27,done?'#e1edce':'#fff1db');icon(ctx,l.recipients[r.value],a.x,r.y+69,108);
  p.round(ctx,r.x+22,r.y+126,r.w-44,34,17,'#e6e9db');dots(ctx,rules.need(l,r.value),a.x,r.y+143,9);
  r.slots.forEach((slot,i)=>{const q=center(slot);p.oval(ctx,q.x,q.y+5,slot.w*.51,slot.h*.39,'#c4d5df');p.oval(ctx,q.x,q.y+2,slot.w*.45,slot.h*.33,'#f6f7ed');const gift=given[i],flight=gift&&fx.moving(ui,gift.index);if(gift&&(!flight||flight.progress>=1))icon(ctx,l.gifts[gift.index],q.x,q.y,45);});
  if(done)p.text(ctx,'✓',r.x+r.w-22,r.y+24,25,'#6b9b7d');
 }));
 m.items.forEach(r=>{if(c.given.some(x=>x.index===r.index)||fx.moving(ui,r.index)||ui.drag&&ui.drag.moved&&ui.drag.index===r.index)return;fx.withItem(ctx,ui,r.index,r,()=>{p.button(ctx,r,'',24,ui.selected===r.index);const q=center(r);icon(ctx,l.gifts[r.index],q.x,q.y,60);});});
 if(ui.drag&&ui.drag.moved&&m.items[ui.drag.index]){const r=m.items[ui.drag.index];p.button(ctx,{...r,x:ui.drag.x-r.w/2,y:ui.drag.y-r.h/2},'',24,true);icon(ctx,l.gifts[r.index],ui.drag.x,ui.drag.y,60);}
}
function draw(ctx,l,c,m,ui={}){const fn=l.variant==='road'?drawRoad:l.variant==='clue'?drawClue:l.needs?drawShare:null;if(!fn)return false;ctx.save();fn(ctx,l,c,m,ui);ctx.restore();return true;}
module.exports={draw};

},
"src/sequence-draw.js":function(require,module,exports){
const p=require('./paint'),{icon,COLORS}=require('./icons'),fx=require('./feedback-draw');
const SHAPES=['circle','triangle','star','square'];
function drawSequence(ctx,l,c,m,ui){
 const s=ui.sequence||{phase:c.mode,index:0},done=c.step===l.sequence.length;
 p.button(ctx,m.help,s.phase==='ready'?'看示范':'重看示范',23);
 if(s.phase==='ready')p.button(ctx,m.demo,'看伙伴示范',32);
 else p.text(ctx,s.phase==='prepare'?'准备看灯光':s.phase==='demo'?`看第 ${s.index+1} 盏灯`:done?'灯光都点对啦！':'轮到小铭啦！',810,255,36);
 m.items.forEach((r,i)=>fx.withItem(ctx,ui,r.index,r,()=>{
  const x=r.x+r.w/2,y=r.y+r.h/2,lit=s.activeColor===r.value,target=l.guidedSequence!==false&&s.phase==='input'&&!done&&l.sequence[c.step]===r.value;
  ctx.save();ctx.globalAlpha*=s.phase==='demo'&&!lit?.28:['ready','prepare'].includes(s.phase)?.5:1;
  if(lit){ctx.translate(x,y);ctx.scale(1.10,1.10);ctx.translate(-x,-y);ctx.shadowColor='#fff1a8';ctx.shadowBlur=34;}
  p.round(ctx,r.x,r.y,r.w,r.h,31,COLORS[r.value]);ctx.shadowBlur=0;p.oval(ctx,x,y,44,44,'#fff5df');icon(ctx,SHAPES[i],x,y,60);
  if(lit||target){ctx.strokeStyle=lit?'#fffdf1':'#f1c96d';ctx.lineWidth=lit?7:5;p.round(ctx,r.x-3,r.y-3,r.w+6,r.h+6,32,null,ctx.strokeStyle);}
  ctx.restore();
  if(lit){p.oval(ctx,x,r.y-28,22,22,'#fff2c8');p.text(ctx,String(s.index+1),x,r.y-28,27);}
  else if(target){ctx.save();ctx.fillStyle='#e4b653';ctx.beginPath();ctx.moveTo(x-17,r.y-34);ctx.lineTo(x+17,r.y-34);ctx.lineTo(x,r.y-12);ctx.fill();ctx.restore();}
 }));
 m.order.forEach((r,i)=>{
  const doneStep=c.mode==='input'&&i<c.step,focus=s.phase==='input'&&i===c.step||s.phase==='demo'&&i===s.index;
  ctx.save();ctx.lineWidth=focus?4:1;p.round(ctx,r.x,r.y,r.w,r.h,17,doneStep?'#d6e9ce':'#f0f0e6',focus?'#d5ae55':'#ced8df');
  const color=l.sequence[i],index=l.colors.indexOf(color),revealed=l.guidedSequence!==false||s.phase==='demo'||s.phase==='prepare'||doneStep;
  p.oval(ctx,r.x+r.w/2,r.y+28,21,21,revealed?COLORS[color]:'#d5deea');if(revealed)icon(ctx,SHAPES[index],r.x+r.w/2,r.y+28,28);else p.text(ctx,'?',r.x+r.w/2,r.y+28,25,'#8091ad');
  p.text(ctx,doneStep?'✓':String(i+1),r.x+r.w/2,r.y+59,21,doneStep?'#608c69':'#6b7f99');ctx.restore();
 });
}
module.exports={drawSequence};

},
"src/heroes.js":function(require,module,exports){
const HEROES = [
  {id:'zero', name:'赛罗', adventure:'adventure', bedtime:'bedtime'},
  {id:'tiga', name:'迪迦', adventure:'adventure-tiga', bedtime:'bedtime-tiga'},
  {id:'trigger', name:'特利迦', adventure:'adventure-trigger', bedtime:'bedtime-trigger'},
  {id:'youyou',name:'又又',adventure:'youyou',bedtime:'youyou',single:true},
  {id:'robot',name:'机器人',adventure:'robot',bedtime:'robot',single:true},
  {id:'pixiaonao',name:'皮小闹',adventure:'pixiaonao',bedtime:'pixiaonao',single:true},
];
function createHeroSeed(random=Math.random){
  const value=random();return Math.floor(Math.max(0,Math.min(.999999999,Number.isFinite(value)?value:0))*4294967296)>>>0;
}
let cachedSeed=null,sequence=[],randomState=0;
function heroIndex(seed,index){
  if(seed!==cachedSeed){cachedSeed=seed;sequence=[];randomState=(seed^0x9e3779b9)>>>0;}
  const random=()=>{randomState=(randomState+0x6d2b79f5)>>>0;let t=randomState;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};
  while(sequence.length<=index){
    const bag=HEROES.map((_,i)=>i);for(let i=bag.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[bag[i],bag[j]]=[bag[j],bag[i]];}
    if(sequence.length&&bag[0]===sequence[sequence.length-1])[bag[0],bag[1]]=[bag[1],bag[0]];
    sequence.push(...bag);
  }
  return sequence[index];
}
function heroForState(state) {
  if(state.storyActive&&state.story)return HEROES[heroIndex(state.story.heroSeed>>>0,state.story.step)]||HEROES[0];
  const index=state.replay?state.replay.day*20+state.replay.index:state.day*20+Math.min(19,state.completed[state.day]);
  return HEROES[heroIndex((state.heroSeed||0)>>>0,index)]||HEROES[0];
}
function requiredImages(hero,night){return [night?hero.bedtime:hero.adventure,...(hero.single?['xiaoming-sprites']:[])];}
module.exports={HEROES,heroForState,createHeroSeed,requiredImages};

},
"src/story-draw.js":function(require,module,exports){
const p=require('./paint');
const {icon,animal}=require('./icons');
const fx=require('./feedback-draw');
const story=require('./story-model');
const {STORY_UI}=require('./story-layout');
const {UI}=require('./layout');
const {characterRect}=require('./character-motion');
const {drawChallenge}=require('./challenge-draw');
const completion=require('./completion');
const {fillBackdrop}=require('./scene-art');
const center=r=>({x:r.x+r.w/2,y:r.y+r.h/2});
const LABELS=['采草莓','分享','修小桥','选小灯','说晚安'];
const LAMP_NAMES={yellow:'暖黄灯',pink:'粉红灯',blue:'浅蓝灯'};
function soundLabel(ui){if(ui.muted)return '声音：关';const status=ui.audio&&ui.audio.status;return status==='error'?'重试声音':['locked','blocked'].includes(status)?'点此开声':['loading','unlocking'].includes(status)?'声音准备中':'声音：开';}
function lamp(ctx,x,y,size,color,lit=true){
 const r=size/2;p.round(ctx,x-r*.12,y+r*.13,r*.24,r*.53,3,'#c4a97f');p.round(ctx,x-r*.53,y+r*.6,r*1.06,r*.16,5,'#ccb58f');
 ctx.save();if(lit){ctx.shadowColor=color;ctx.shadowBlur=size*.16;}
 p.round(ctx,x-r*.65,y-r*.72,r*1.3,r*.95,r*.3,lit?color:'#929bb9');ctx.restore();
 if(lit){ctx.save();ctx.globalAlpha*=.45;p.oval(ctx,x-r*.22,y-r*.42,r*.22,r*.08,'#ffffff');ctx.restore();}
}
function house(ctx,r,color=null,quiet=false){
 const {x,y,w,h}=r;ctx.save();
 p.round(ctx,x+w*.12,y+h*.28,w*.76,h*.72,18,'#eedac0');
 ctx.fillStyle=quiet?'#aab4cc':'#d3acaa';ctx.beginPath();ctx.moveTo(x,y+h*.35);ctx.lineTo(x+w*.5,y);ctx.lineTo(x+w,y+h*.35);ctx.closePath();ctx.fill();
 ctx.strokeStyle='#f7e8ce';ctx.lineWidth=Math.max(3,w*.018);ctx.beginPath();ctx.moveTo(x+w*.04,y+h*.31);ctx.lineTo(x+w*.5,y+h*.04);ctx.lineTo(x+w*.96,y+h*.31);ctx.stroke();
 p.round(ctx,x+w*.2,y+h*.57,w*.22,h*.43,13,'#c2a78c');p.oval(ctx,x+w*.37,y+h*.8,Math.max(2,w*.012),Math.max(2,w*.012),'#f8dda0');
 const win={x:x+w*.54,y:y+h*.46,w:w*.26,h:h*.28};
 p.round(ctx,win.x-5,win.y-5,win.w+10,win.h+10,10,'#fff1d9');p.round(ctx,win.x,win.y,win.w,win.h,8,color||'#9aaec3');
 if(color)lamp(ctx,win.x+win.w/2,win.y+win.h*.6,win.h*.65,color,!quiet);
 ctx.strokeStyle='#f8ecd5';ctx.lineWidth=Math.max(2,w*.008);ctx.beginPath();ctx.moveTo(win.x+win.w/2,win.y);ctx.lineTo(win.x+win.w/2,win.y+win.h);ctx.stroke();
 p.round(ctx,x+w*.04,y+h*.98,w*.92,Math.max(6,h*.035),5,'#cab08b');ctx.restore();
}
function world(ctx,s,bounds={x:0,y:0,w:1280,h:720}){
 const sky=['#ccd9d5','#c8d9cd','#c6d9e6','#c7cce3','#c7c6e0'][s.step];fillBackdrop(ctx,sky,bounds);
 p.moon(ctx,1200,195,28,sky);ctx.fillStyle=s.step>2?'#d6ddda':'#caddbd';ctx.beginPath();ctx.moveTo(bounds.x,398);ctx.lineTo(0,398);ctx.quadraticCurveTo(700,325,1280,380);ctx.lineTo(bounds.x+bounds.w,380);ctx.lineTo(bounds.x+bounds.w,bounds.y+bounds.h);ctx.lineTo(bounds.x,bounds.y+bounds.h);ctx.fill();
 ctx.strokeStyle='#fff0d5';ctx.lineWidth=56;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(90,690);ctx.bezierCurveTo(340,520,1010,565,1135,350);ctx.stroke();
 icon(ctx,'tree',30,354,100);icon(ctx,'tree',1246,414,95);icon(ctx,'flower',350,570,38);
 if(s.step!==3&&s.phase!=='intro')house(ctx,{x:1080,y:235,w:145,h:145},story.COLORS[s.decorColor]||null);
}
function basket(ctx,m,amount,showItems=true){
 const r=m.basket,c=center(r);ctx.save();ctx.strokeStyle='#b99770';ctx.lineWidth=10;
 ctx.beginPath();ctx.moveTo(r.x+r.w*.16,r.y+51);ctx.bezierCurveTo(r.x+r.w*.18,r.y-7,r.x+r.w*.82,r.y-7,r.x+r.w*.84,r.y+51);ctx.stroke();
 p.round(ctx,r.x,r.y+42,r.w,r.h-42,23,'#d9b17c','#b89569');ctx.save();ctx.beginPath();ctx.rect(r.x+4,r.y+50,r.w-8,r.h-58);ctx.clip();
 ctx.strokeStyle='#c39b69';ctx.lineWidth=2;for(let y=r.y+58;y<r.y+r.h;y+=15){ctx.beginPath();ctx.moveTo(r.x,y);ctx.lineTo(r.x+r.w,y);ctx.stroke();}for(let x=r.x+12;x<r.x+r.w;x+=25){ctx.beginPath();ctx.moveTo(x,r.y+45);ctx.lineTo(x+12,r.y+r.h);ctx.stroke();}ctx.restore();
 p.round(ctx,r.x-3,r.y+40,r.w+6,15,7,'#ebcd9e');
 m.basketSlots.forEach((slot,i)=>{const a=center(slot);p.oval(ctx,a.x,a.y+9,32,18,'#cba574');if(showItems&&i<amount)icon(ctx,'strawberry',a.x,a.y-2,61);});
 p.text(ctx,`篮子里还有 ${amount} 颗草莓`,c.x,r.y+r.h+17,20,'#6b795f');ctx.restore();
}
function bridge(ctx,l,c,m,ui){
 ctx.save();ctx.fillStyle='#a9d4df';ctx.beginPath();ctx.moveTo(467,239);ctx.bezierCurveTo(386,345,1160,416,1035,600);ctx.lineTo(640,600);ctx.bezierCurveTo(765,450,325,360,342,239);ctx.closePath();ctx.fill();
 ctx.strokeStyle='#d9edf0';ctx.lineWidth=5;for(const [x,y]of [[525,294],[765,350],[936,545]]){ctx.beginPath();ctx.moveTo(x-28,y);ctx.quadraticCurveTo(x,y+10,x+28,y);ctx.stroke();}
 p.round(ctx,416,405,670,10,4,'#cba67c');p.round(ctx,416,490,670,12,4,'#cba67c');
 m.targets.forEach(r=>{const source=l.items.indexOf(r.value),done=c.placed.includes(source)&&!fx.moving(ui,source),a=center(r);ctx.save();ctx.setLineDash(done?[]:[7,7]);ctx.lineWidth=2;p.round(ctx,r.x,r.y,r.w,r.h,12,done?'#dfbd8a':'#edf2e6',done?'#b4946e':'#acb6ba');ctx.restore();
  if(done){ctx.strokeStyle='#cca879';ctx.lineWidth=2;for(let y=r.y+15;y<r.y+r.h;y+=18){ctx.beginPath();ctx.moveTo(r.x+12,y);ctx.lineTo(r.x+r.w-12,y);ctx.stroke();}}
  ctx.save();if(!done)ctx.globalAlpha*=.55;icon(ctx,r.value,a.x,a.y,44);ctx.restore();
 });ctx.restore();
}
function tinyBridge(ctx,x,y){p.round(ctx,x-19,y-9,38,21,4,'#d8b389');for(let i=-1;i<=1;i++)p.round(ctx,x+i*12-4,y-10,8,23,2,'#efd7af');}
function stepIcon(ctx,index,x,y,color){
 if(index===0)icon(ctx,'strawberry',x,y,29);
 if(index===1){p.oval(ctx,x,y+5,17,8,'#c4d6df');icon(ctx,'strawberry',x,y-3,21);}
 if(index===2)tinyBridge(ctx,x,y);
 if(index===3)lamp(ctx,x,y,32,color||story.COLORS.yellow);
 if(index===4)icon(ctx,'moon',x,y,29);
}
function steps(ctx,s,y=132){
 const completed=['goodnight','ended'].includes(s.phase)?5:s.step+(story.complete(s)?1:0);
 ctx.save();ctx.strokeStyle='#e8ecdf';ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(440,y);ctx.lineTo(1000,y);ctx.stroke();
 for(let i=0;i<5;i++){const x=440+i*140,done=i<completed,current=i===s.step&&completed<5;p.oval(ctx,x,y,27,27,done?'#e6ca7e':current?'#fff3d3':'#edf0ed');stepIcon(ctx,i,x,y,story.COLORS[s.decorColor]);p.text(ctx,LABELS[i],x,y+45,18,done?'#7a714a':'#6d8191');if(done)p.text(ctx,'✓',x+24,y-22,18,'#6b9776');}
 ctx.restore();
}
function header(ctx,s,ui){
 p.button(ctx,UI.back,'‹',57);p.text(ctx,'小兔的晚安小屋',720,52,36);
 p.round(ctx,1110,26,144,61,28,p.C.cream);p.text(ctx,s.phase==='intro'?'五件小事':s.phase==='transition'?'回家中':`${story.progress(s)} / ${story.goal(s)}`,1182,57,s.phase==='play'?30:23);
 p.button(ctx,UI.mute,soundLabel(ui),21);steps(ctx,s);
 if(s.phase==='play'){if(ui.completion)completion.draw(ctx,ui.completion,ui);else p.text(ctx,`第 ${s.step+1} 件小事 · ${story.level(s).title}`,790,211,27);}
}
function actor(ctx,s,ui,rect=characterRect('play')){fx.drawDuo(ctx,ui.images&&ui.images[ui.hero.adventure],rect,{...ui,still:ui.still||s.step===4&&s.challenge.step===3},ui.hero.adventure);}
function drawBerries(ctx,s,m,ui){
 const flying=new Set(fx.events(ui).filter(e=>e.kind==='flight'&&e.style==='story-food'&&e.progress<1&&s.challenge.found.includes(e.index)).map(e=>e.index));
 basket(ctx,m,s.challenge.found.length-flying.size);
 m.items.forEach(r=>{const a=center(r),found=s.challenge.found.includes(r.index);p.oval(ctx,a.x,a.y+r.h*.26,r.w*.35,16,'#a9c394');
  if(found){p.text(ctx,'✓',a.x,a.y,27,'#72916d');return;}
  if(fx.moving(ui,r.index))return;
  fx.withItem(ctx,ui,r.index,r,()=>icon(ctx,story.level(s).items[r.index],a.x,a.y,85));
 });
}
function drawShare(ctx,s,m,ui){
 basket(ctx,m,3-s.challenge.given.length,false);
 m.targets.forEach(r=>fx.withTarget(ctx,ui,r.value,r,()=>{
  const a=center(r),given=s.challenge.given.find(x=>x.target===r.value),flight=given&&fx.moving(ui,given.index),moving=flight&&flight.progress<1,eat=!moving&&[...fx.events(ui)].reverse().find(e=>e.kind==='storyEat'&&e.target===r.value),bob=eat?Math.sin(eat.progress*Math.PI*6)*4:0;
  p.oval(ctx,a.x,r.y+140,68,13,'#aec7a2');icon(ctx,story.level(s).recipients[r.value],a.x,r.y+80+bob,137);
  const plate=r.plate,pc=center(plate);p.oval(ctx,pc.x,pc.y,plate.w/2,plate.h/2,'#bfd4df');p.oval(ctx,pc.x,pc.y-3,plate.w*.44,plate.h*.38,'#fff8e9');
  if(given){p.text(ctx,'✓',r.x+r.w-19,r.y+19,25,'#69966a');if(eat){ctx.save();ctx.globalAlpha*=1-eat.progress;icon(ctx,'strawberry',pc.x,pc.y-Math.sin(eat.progress*Math.PI/2)*90,50*(1-eat.progress*.6));ctx.restore();icon(ctx,'heart',a.x+66,r.y+35-eat.progress*15,25);}else if(!moving){icon(ctx,'heart',pc.x,pc.y-3,27);}}
 }));
 m.items.forEach(r=>{if(s.challenge.given.some(x=>x.index===r.index)||fx.moving(ui,r.index)||ui.drag&&ui.drag.moved&&ui.drag.index===r.index)return;fx.withItem(ctx,ui,r.index,r,()=>{const a=center(r);if(ui.selected===r.index)p.oval(ctx,a.x,a.y,42,38,'#ffe5a8');icon(ctx,'strawberry',a.x,a.y-2,64);});});
 if(ui.drag&&ui.drag.moved&&m.items[ui.drag.index])icon(ctx,'strawberry',ui.drag.x,ui.drag.y,70);
}
function drawBridge(ctx,s,m,ui){
 const l=story.level(s);bridge(ctx,l,s.challenge,m,ui);
 if(s.phase==='transition')return;
 m.items.forEach(r=>{if(s.challenge.placed.includes(r.index)||fx.moving(ui,r.index)||ui.drag&&ui.drag.moved&&ui.drag.index===r.index)return;fx.withItem(ctx,ui,r.index,r,()=>{p.button(ctx,r,'',24,ui.selected===r.index);const a=center(r);icon(ctx,l.items[r.index],a.x,a.y,50);});});
 if(ui.drag&&ui.drag.moved&&m.items[ui.drag.index]){const r=m.items[ui.drag.index],moved={...r,x:ui.drag.x-r.w/2,y:ui.drag.y-r.h/2};p.button(ctx,moved,'',24,true);icon(ctx,l.items[r.index],ui.drag.x,ui.drag.y,50);}
}
function walkingRect(elapsed){
 const t=Math.max(0,Math.min(1,elapsed/2400)),a={x:16,y:260,w:310,h:335},b={x:335,y:230,w:220,h:270},end={x:950,y:230,w:220,h:270};
 const from=t<.18?a:b,to=t<.18?b:end,u=t<.18?t/.18:(t-.18)/.82,r={};for(const key of ['x','y','w','h'])r[key]=from[key]+(to[key]-from[key])*u;
 if(t>0&&t<1)r.y-=Math.abs(Math.sin(t*Math.PI*8))*6;return r;
}
function drawDecorate(ctx,s,m,ui){
 const color=story.COLORS[s.challenge.color]||null;house(ctx,m.house,color);icon(ctx,'rabbit',574,420,118);
 p.text(ctx,color?'你选的小灯，已经挂进小屋啦':'选你喜欢的颜色就好',850,463,22);
 m.items.forEach(r=>fx.withItem(ctx,ui,r.index,r,()=>{p.button(ctx,r,'',24,s.challenge.color===r.value);const a=center(r);lamp(ctx,a.x,r.y+35,45,story.COLORS[r.value]);p.text(ctx,LAMP_NAMES[r.value],a.x,r.y+77,21);}));
 if(s.challenge.color)p.button(ctx,m.confirm,'就用这盏',27);else{p.round(ctx,m.confirm.x,m.confirm.y,m.confirm.w,m.confirm.h,25,'#dce3e5');p.text(ctx,'先选小灯',m.confirm.x+m.confirm.w/2,m.confirm.y+m.confirm.h/2,25,'#89969f');}
}
function drawRoom(ctx,s,ui){
 const dark=s.challenge.step===3?(fx.latest(ui,'sleep')?fx.ease(fx.latest(ui,'sleep').progress):1):0;
 fillBackdrop(ctx,fx.tint('#c7c7e0','#8e9aba',dark),ui.bounds);fillBackdrop(ctx,fx.tint('#eee0cb','#b8bbc8',dark),ui.bounds,440);
 p.round(ctx,440,245,170,85,18,story.COLORS[s.decorColor]);p.round(ctx,453,253,144,69,13,'#536b98');p.moon(ctx,552,278,18,'#536b98');
 drawChallenge(ctx,story.level(s),s.challenge,ui.layout,ui);
}
function guide(ctx,rect){
 if(!rect)return;const c=center(rect);ctx.save();ctx.strokeStyle='#f3c963';ctx.lineWidth=4;ctx.setLineDash([9,8]);ctx.beginPath();ctx.moveTo(284,342);ctx.quadraticCurveTo(365,226,c.x,c.y);ctx.stroke();ctx.setLineDash([]);p.round(ctx,rect.x-5,rect.y-5,rect.w+10,rect.h+10,21,null,'#eabf57');p.star(ctx,rect.x+8,rect.y+8,12,'#ffe7a2');ctx.restore();
}
function footer(ctx,s,ui){
 const done=story.complete(s);
 if(done&&s.step<4){p.round(ctx,274,621,574,74,30,p.C.cream);p.text(ctx,story.instruction(s),560,658,23);p.button(ctx,UI.next,['带上草莓','去修小桥','一起过桥','陪小兔休息'][s.step],28);}
 else{p.round(ctx,274,621,916,74,31,p.C.cream);p.text(ctx,ui.message||story.instruction(s),698,658,24);if(!done)p.speaker(ctx,1144,656,ui.muted);}
 if(!done)p.button(ctx,STORY_UI.help,`${ui.hero.name}帮帮我`,23,!!ui.storyHintRect);
}
function drawNight(ctx,s,ui){
 const still=s.phase==='ended',color=story.COLORS[s.decorColor]||story.COLORS.yellow;
 fillBackdrop(ctx,'#aebbd8',ui.bounds);fillBackdrop(ctx,'#c9d3e0',ui.bounds,540);p.moon(ctx,1150,230,37,'#aebbd8');
 p.text(ctx,`晚安，小铭和${ui.hero.name}`,640,76,48,p.C.cream);p.text(ctx,'五件小事完成啦，小兔睡着了',640,140,29);steps(ctx,s,197);
 fx.drawDuo(ctx,ui.images&&ui.images[ui.hero.bedtime],{x:310,y:259,w:370,h:305},{...ui,still:true},ui.hero.bedtime);
 house(ctx,{x:760,y:284,w:255,h:245},color,true);p.text(ctx,'你选的小灯会留在这里',888,562,22);icon(ctx,'heart',1041,476,38);
 if(!still){p.button(ctx,UI.mute,soundLabel(ui),21);p.button(ctx,UI.end,'今晚到这里',31);}
 else p.text(ctx,'小兔睡着啦，屏幕也休息了。',640,643,27);
}
function drawStory(ctx,s,ui){
 ctx.save();ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=2;
 if(['goodnight','ended'].includes(s.phase)){drawNight(ctx,s,ui);ctx.restore();return;}
 const m=ui.layout;if(s.step===4)drawRoom(ctx,s,ui);else world(ctx,s,ui.bounds);
 if(s.phase==='intro'){
  actor(ctx,s,ui);house(ctx,{x:945,y:260,w:240,h:240},null);icon(ctx,'rabbit',1030,459,85);
  p.round(ctx,405,242,500,220,28,'#fff6df');p.text(ctx,'今晚，一起帮小兔准备小屋。',655,305,26);p.text(ctx,'做完五件小事，就轻轻说晚安。',655,364,25);p.button(ctx,UI.start,'出发采草莓',29);
 }else if(s.phase==='transition'){
  drawBridge(ctx,s,m,ui);actor(ctx,s,{...ui,still:true},walkingRect(ui.storyElapsed||0));p.round(ctx,350,610,800,80,28,'#fff5dd');p.text(ctx,'沿着修好的小桥，回小兔家啦。',750,650,28);
 }else{
  actor(ctx,s,ui);if(s.step===0)drawBerries(ctx,s,m,ui);if(s.step===1)drawShare(ctx,s,m,ui);if(s.step===2)drawBridge(ctx,s,m,ui);if(s.step===3)drawDecorate(ctx,s,m,ui);
  if(ui.storyHintRect&&!story.complete(s))guide(ctx,ui.storyHintRect);
  footer(ctx,s,ui);fx.drawOverlay(ctx,ui,'play');
 }
 header(ctx,s,ui);ctx.restore();
}
module.exports={drawStory};

},
"src/story-layout.js":function(require,module,exports){
const ch=require('./challenges');
const STORY_UI={homeEntry:{x:400,y:515,w:230,h:82},help:{x:40,y:617,w:205,h:72}};
function layoutFor(l){
 const m={items:[],targets:[],controls:[],basket:{x:810,y:455,w:340,h:125},basketSlots:Array.from({length:3},(_,index)=>({x:832+index*105,y:490,w:90,h:84,index}))};
 if(l.type==='find')m.items=[{x:440,y:260,w:125,h:150},{x:610,y:250,w:110,h:135},{x:790,y:250,w:125,h:150},{x:1050,y:260,w:110,h:150},{x:610,y:410,w:125,h:105}].map((r,index)=>({...r,index}));
 if(l.type==='share'){
  m.items=m.basketSlots.map(r=>({...r}));
  m.targets=Array.from({length:3},(_,index)=>({x:425+index*265,y:240,w:230,h:210,index,value:index,plate:{x:465+index*265,y:395,w:150,h:62}}));
 }
 if(l.type==='bridge'){
  m.items=l.items.map((value,index)=>({x:450+index*250,y:520,w:200,h:72,index,value}));
  m.targets=l.targets.map((value,index)=>({x:430+index*220,y:412,w:210,h:85,index,value}));
 }
 if(l.type==='decorate'){
  m.items=l.choices.map((value,index)=>({x:430+index*180,y:495,w:160,h:95,index,value}));
  m.confirm={x:985,y:495,w:215,h:95};m.house={x:650,y:245,w:420,h:265};
 }
 if(l.type==='care'){
  m.items=[{x:450,y:520,w:190,h:82,index:0,value:'pillow'},{x:750,y:520,w:210,h:82,index:1,value:'blanket'},{x:1100,y:260,w:140,h:240,index:2,value:'lamp'}];
  m.targets=[{x:900,y:330,w:145,h:105,value:'pillow'},{x:575,y:330,w:335,h:165,value:'blanket'}];
 }
 return m;
}
function hintTarget(l,c,m,selected){
 if(l.type==='decorate'){
  if(c.confirmed)return null;
  const last=m.items[m.items.length-1];
  return c.color?m.confirm:{x:m.items[0].x,y:m.items[0].y,w:last.x+last.w-m.items[0].x,h:m.items[0].h};
 }
 if(ch.complete(l,c))return null;
 if(l.type==='find')return m.items.find(r=>l.items[r.index]===l.target&&!c.found.includes(r.index))||null;
 if(l.type==='share')return selected!=null?m.targets.find(r=>!c.given.some(x=>x.target===r.value))||null:m.items.find(r=>!c.given.some(x=>x.index===r.index))||null;
 if(l.type==='bridge')return selected!=null?m.targets.find(r=>r.value===l.items[selected])||null:m.items.find(r=>!c.placed.includes(r.index))||null;
 if(l.type==='care')return c.step===2?m.items[2]:selected===c.step?m.targets.find(r=>r.value===m.items[c.step].value):m.items[c.step];
 return null;
}
module.exports={STORY_UI,layoutFor,hintTarget};

},
"src/completion.js":function(require,module,exports){
const p=require('./paint');
const SETTLED_AT=3800;
const FRESH={flowerclock:'花朵采齐啦！',lockboat:'小船过闸啦！',skyblocks:'小楼搭好啦！',starcube:'星星朝上啦！',sweetclear:'糖果收好啦！',bearlever:'跷跷板平啦！',islandlamp:'小船都亮起来啦！',carjam:'小车开出来啦！',queuebus:'乘客都坐好啦！',kiteuntangle:'风筝线分开啦！',cupchase:'找到小星星啦！',lightbend:'月光照到星星啦！',beaddrop:'珠画拼好啦！',lamptoggle:'小屋亮起来啦！',starroute:'星星送到啦！',colorbay:'水湾连起来啦！',flowerbeds:'花圃开花啦！',cakeflip:'点心摆好啦！',shellsieve:'贝壳筛好啦！',peghop:'青蛙跳到家啦！',bubblemerge:'泡泡长大啦！',geartrain:'花窗开啦！',moonmagnet:'小车到站啦！',windowslide:'橱窗排好啦！',seedsow:'种子播好啦！',paperfold:'花窗展开啦！',moonferry:'小伙伴到岸啦！',shadowstage:'影偶开演啦！',ribboncut:'彩带都剪好啦！',ringtower:'套环塔搭好啦！',domino:'骨牌接好啦！',framephoto:'合影拍好啦！',glide:'小企鹅停在星星上啦！',printmask:'花纹印好啦！',pour:'每杯水都刚刚好！',mailrail:'信送到小屋啦！',mirror:'镜子里的星星补齐啦！',gates:'小花喝到水啦！',packing:'行李都装好啦！',layers:'前后图案叠对啦！',commands:'小车按指令到家啦！',links:'两条风筝线都连好啦！',push:'礼物送到星星啦！'};
const M={find:'目标都找齐啦！',bridge:'小桥铺好啦！',count:'数量选对啦！',sort:'物品都回家啦！',memory:'好朋友都配成对啦！',sequence:'彩灯顺序点对啦！',order:'队伍排好啦！',care:'伙伴睡着啦，轻轻说晚安。',maze:'找到回家的小路啦！',puzzle:'图画拼完整啦！',spot:'不同的地方全找到啦！',pattern:'你发现规律啦！',trace:'星星连起来啦！',clean:'小窗擦亮啦！',mix:'颜色调出来啦！',rotate:'小图案站起来啦！',share:'每位伙伴都分到啦！',balance:'两边一样重啦！',listen:'认出伙伴的声音啦！',hide:'找到藏起来的伙伴啦！',decorate:'喜欢的小灯选好啦！'};
function presentation(l,elapsed,storyMode=false){
 if(!l||!Number.isFinite(elapsed)||elapsed<800||storyMode&&l.type==='care')return null;
 const calm=l.type==='care';if(calm&&elapsed<900)return null;
 const phase=storyMode?'story':!l.opening&&!calm&&elapsed<SETTLED_AT?'large':'banner';
 const rect=phase==='large'?{x:580,y:225,w:500,h:280}:phase==='story'?{x:420,y:188,w:780,h:60}:{x:420,y:145,w:780,h:74};
 const message=l.opening==='route'?'小车到达星星啦！':l.opening==='torch'?'暗处的星星都找到啦！':l.opening==='paint'?'小花穿上绿色新衣啦！':l.opening==='treehouse'?'树屋拼好，小兔来啦！':l.variant==='road'?'小路接通啦！':l.variant==='clue'?'藏着的图案猜对啦！':l.needs?'大家的点心都分够啦！':FRESH[l.type]||M[l.type]||'小任务完成啦！';
 return {rect,title:calm?'本组完成啦':'完成啦！',message,calm,interactive:!calm,phase,appear:phase==='large'?Math.min(1,(elapsed-800)/240):1};
}
function draw(ctx,v,ui={}){
 if(!v)return;
 const r=v.rect,cx=r.x+r.w/2,cy=r.y+r.h/2,large=v.phase==='large';
 const tap=v.interactive&&ui.feedback&&ui.feedback.events.filter(e=>e.kind==='completionTap').slice(-1)[0];
 const scale=(large?.86+.14*(1-Math.pow(1-v.appear,3)):1)*(tap?1+Math.sin(tap.progress*Math.PI)*.035:1);
 const bg=v.calm?'#e9eff8':'#fff5dc';ctx.save();ctx.translate(cx,cy);ctx.scale(scale,scale);ctx.translate(-cx,-cy);ctx.lineWidth=3;
 p.round(ctx,r.x,r.y+5,r.w,r.h,large?30:24,v.calm?'#bdcbe0':'#cdbd91');
 p.round(ctx,r.x,r.y,r.w,r.h,large?30:24,bg,v.calm?'#b1c3da':'#e8cf88');
 if(large){
  p.star(ctx,cx,r.y+77,48,'#ffdb79');p.text(ctx,'✓',cx,r.y+78,36,'#738b70');
  for(const [x,y,size]of [[45,61,8],[454,88,10],[62,204,7],[441,212,6]])p.star(ctx,r.x+x,r.y+y,size,'#f4dfa2');
  p.text(ctx,v.title,cx,r.y+151,43);p.text(ctx,v.message,cx,r.y+195,27);
  p.text(ctx,`点一下${ui.hero?ui.hero.name:'小伙伴'}，直接击个掌`,cx,r.y+245,21,'#8c7d57');
 }else{
  const story=v.phase==='story',x=r.x+(story?33:40),y=cy;
  if(v.calm)p.moon(ctx,x,y,26,bg);else{p.star(ctx,x,y,story?22:26,'#ffdc7e');p.text(ctx,'✓',x,y,story?21:24,'#738b70');}
  p.text(ctx,v.title,r.x+(story?72:82),y,v.calm?31:story?32:35,p.C.ink,'left');
  p.text(ctx,v.message,r.x+(story?232:255),y,story?23:22,v.calm?'#687e9d':'#708468','left');
 }
 ctx.restore();
}
module.exports={presentation,draw,SETTLED_AT};

},
"src/feedback.js":function(require,module,exports){
const rules = require("./challenges");
const EFFECT_KEYS = [
  "tap",
  "highfive",
  "collect",
  "place",
  "flip",
  "match",
  "retry",
  "win",
  "checkin",
  "sleep",
  "note-blue",
  "note-coral",
  "note-yellow",
  "note-green",
];
const center = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const copy = (value) => JSON.parse(JSON.stringify(value));

// 动画和待播音效只存在于内存；业务进度仍由原状态机即时保存。
function createFeedback(now) {
  let events = [],
    sounds = [],
    serial = 0;
  function prune() {
    const time = now();
    events = events.filter((e) => time < e.start + e.duration);
  }
  return {
    add(kind, data = {}, duration = 400, delay = 0) {
      prune();
      if (
        ["flight", "return", "flip", "shake", "pulse", "puzzleMove"].includes(kind) &&
        data.index != null
      )
        events = events.filter(
          (e) => !(e.index === data.index && e.kind === kind),
        );
      events.push({
        ...copy(data),
        kind,
        id: ++serial,
        start: now() + delay,
        duration,
      });
      if (events.length > 24) events.splice(0, events.length - 24);
    },
    sound(key, delay = 0) {
      if (EFFECT_KEYS.includes(key)) sounds.push({ key, at: now() + delay });
      if (sounds.length > 12) sounds.splice(0, sounds.length - 12);
    },
    drainSounds() {
      const time = now(),
        due = sounds.filter((s) => s.at <= time);
      sounds = sounds.filter((s) => s.at > time);
      return due.map((s) => s.key);
    },
    clearSounds() {
      sounds = [];
    },
    removeIndex(index) {
      events = events.filter(
        (e) =>
          !(e.index === index && (["return", "shake", "pulse"].includes(e.kind)||(e.kind==='puzzleMove'&&e.failure))),
      );
    },
    clear() {
      events = [];
      sounds = [];
    },
    snapshot() {
      prune();
      const time = now();
      return {
        events: events
          .filter((e) => e.start <= time)
          .map((e) => ({
            ...copy(e),
            age: time - e.start,
            progress: Math.min(1, Math.max(0, (time - e.start) / e.duration)),
          })),
        pendingSounds: sounds.map((s) => ({ ...s })),
      };
    },
  };
}

function actionFeedback(l, before, after, action, layout, meta = {}) {
  if(require('./fresh-play').handles(l)){
    const events=[],sounds=[];
    if(!before||rules.complete(l,before))return {events,sounds};
    if(l.type==='printmask'&&action.type==='print'){
      events.push({kind:'printProof',data:{proof:after.proof,selected:after.selected.slice()},duration:480});
      sounds.push(after.proof==='done'?'match':'retry');
      return {events,sounds};
    }
    if(l.type==='glide'&&action.type==='slide'&&after.cell!==before.cell){
      events.push({kind:'iceGlide',data:{from:before.cell,to:after.cell},duration:480});
      sounds.push('place');
      return {events,sounds};
    }
    if(l.type==='framephoto'&&action.type==='snap'){
      events.push({kind:'photoFlash',data:{x:after.x,y:after.y,turned:after.turned,shot:after.shot},duration:450});
      sounds.push(after.shot==='kept'?'match':'retry');return {events,sounds};
    }
    if(l.type==='domino'&&action.type==='join'&&after.chain.length>before.chain.length){
      events.push({kind:'dominoJoin',data:{index:after.chain.length-1,tile:before.selected},duration:400});
      sounds.push('place');return {events,sounds};
    }
    if(l.type==='ringtower' && action.type==='peg' && before.pegs!==after.pegs){
      const ring=before.pegs.findIndex((peg,index)=>after.pegs[index]!==peg);
      events.push({kind:'ringLift',data:{from:before.selected,to:action.index,ring},duration:420});
      sounds.push('place');return {events,sounds};
    }
    if(l.type==='ribboncut'&&action.type==='cut'){
      events.push({kind:'ribbonSnip',data:{cuts:after.cuts.slice(),result:after.result},duration:450});
      sounds.push(after.result==='done'?'match':'retry');return {events,sounds};
    }
    if (l.type === 'shadowstage' && action.type === 'perform') {
      sounds.push(after.cue > before.cue ? 'match' : 'retry');
      return {events,sounds};
    }
    if (l.type === 'moonferry' && action.type === 'sail' && before.dock !== after.dock) {
      events.push({kind:'ferrySail',data:{from:before.dock,to:after.dock,before:before.spots,after:after.spots},duration:520});
      sounds.push('place');
      return {events,sounds};
    }
    if (l.type === 'paperfold' && action.type === 'unfold' && before.result === 'work' && after.result !== 'work') {
      events.push({kind:'paperOpen',data:{},duration:520});
      sounds.push(after.result === 'done' ? 'match' : 'place');
      return {events,sounds};
    }
    if (l.type === 'seedsow' && action.type === 'sow' && before !== after) {
      events.push({kind:'seedScatter',data:{source:action.index,before:before.pits,after:after.pits},duration:360+145*before.pits[action.index]});
      sounds.push('place');
      return {events,sounds};
    }
    if (l.type === 'windowslide' && action.type === 'slide' && before !== after) {
      if (!action.dragged) events.push({kind:'windowSlide',data:{from:action.index,to:before.tiles.indexOf(null),tile:before.tiles[action.index]},duration:330});
      sounds.push('place');
      return {events,sounds};
    }
    if (l.type === 'moonmagnet' && action.type === 'pulse' && before !== after) {
      events.push({kind:'magnetPulse',data:{pole:action.pole,from:before.positions,to:after.positions},duration:460});
      sounds.push('place');
      return {events,sounds};
    }
    if (l.type === 'bubblemerge' && action.type === 'bubble' && after.trail.length > before.trail.length) {
      events.push({kind:'bubbleJoin',data:{path:after.trail.join(',')},duration:380});
      sounds.push('place'); return {events,sounds};
    }
    if (l.type === 'peghop' && after.jumps.length > before.jumps.length) {
      if (action.type!=='hop') events.push({kind:'frogLeap',data:{from:before.selected,to:action.index,length:after.jumps.length},duration:430});
      sounds.push('place'); return {events,sounds};
    }
    if (l.type === 'shellsieve' && after.trail.length > before.trail.length) {
      events.push({kind:'shellFall',data:{path:JSON.stringify(after.trail)},duration:550});
      sounds.push('place'); return {events,sounds};
    }
    if (l.type === 'cakeflip' && action.type === 'flip' && before !== after) {
      events.push({kind:'cakeFlip',data:{depth:action.index,stack:after.stack.join(',')},duration:480});
      sounds.push('place'); return {events,sounds};
    }
    if (l.type === 'flowerbeds' && action.type === 'plant' && before !== after) {
      events.push({kind:'bedBloom',data:{cell:action.index,seed:after.seed},duration:350});
      sounds.push('place'); return {events,sounds};
    }
    if (l.type === 'colorbay' && action.type==='tide' && after.tides.length>before.tides.length) {
      events.push({kind:'baySpread',data:{step:after.tides.length,tone:action.index},duration:520});
      sounds.push('place'); return {events,sounds};
    }
    if (l.type === 'starroute' && after.stops.length>before.stops.length && action.type==='deliver') {
      if(!action.dragged)events.push({kind:'postRide',data:{from:before.stops[before.stops.length-1],to:action.index,length:after.stops.length},duration:430});
      sounds.push('place'); return {events,sounds};
    }
    if (l.type === 'lamptoggle' && ['socket','wire'].includes(action.type) && after.sockets!==before.sockets) {
      events.push({kind:'wireGlow',data:{plug:action.type==='wire'?action.plug:before.selected,socket:action.index},duration:430});
      sounds.push('place'); return {events,sounds};
    }
    if (l.type === 'beaddrop' && action.type==='drop' && after.drops.length>before.drops.length) {
      events.push({kind:'beadFall',data:{index:action.index,step:after.drops.length},duration:420});
      sounds.push('place'); return {events,sounds};
    }
    if (l.type === 'lightbend' && action.type==='tilt' && before!==after) {
      events.push({kind:'mirrorGleam',data:{index:action.index,angle:after.angles[action.index]},duration:350});
      sounds.push('place'); return {events,sounds};
    }
    if (l.type === 'cupchase' && action.type==='swap' && after.step===before.step+1) {
      events.push({kind:'cupSwap',data:{step:after.step},duration:meta.cupSlow?2300:1400});
      sounds.push('place'); return {events,sounds};
    }
    if (l.type === 'kiteuntangle' && action.type==='spool' && before.order!==after.order) {
      events.push({kind:'spoolSwap',data:{from:before.selected,to:action.index,order:after.order.join(',')},duration:460});
      sounds.push('place'); return {events,sounds};
    }
    if (l.type === 'queuebus' && action.type==='board' && after.line.length>before.line.length) {
      events.push({kind:'busBoard',data:{index:action.index,step:after.line.length},duration:430});
      sounds.push('place'); return {events,sounds};
    }
    if (l.type === 'carjam' && (action.type === 'parking'||action.type==='drive')) {
      const index=after.positions.findIndex((p,i)=>p!==before.positions[i]);
      if(index>=0){
        const dragged=action.type==='drive';
        events.push({kind:'carSlide',data:{index,from:dragged?action.position:before.positions[index],to:after.positions[index]},duration:dragged&&index!==0?130:420});
        sounds.push('place');return {events,sounds};
      }
      if(before===after&&before.selected!=null){
        events.push({kind:'carBlocked',data:{index:before.selected},duration:280});
        sounds.push('retry');return {events,sounds};
      }
    }
    if (l.type==='islandlamp' && action.type==='island' && after.lamps.length>before.lamps.length) {
      events.push({kind:'islandBeam',data:{index:action.index,step:after.lamps.length},duration:430});
      sounds.push('place');return {events,sounds};
    }
    if (l.type==='bearlever' && action.type==='seat' && before.positions!==after.positions && before.selected!=null) {
      events.push({kind:'leverTilt',data:{index:before.selected,from:before.positions[before.selected],to:action.index},duration:460});
      sounds.push('place');return {events,sounds};
    }
    if (l.type==='sweetclear' && action.type==='sweet') {
      if(after.trail.length>before.trail.length){
        events.push({kind:'sweetDrop',data:{path:after.trail.join(',')},duration:520});
        sounds.push('collect');return {events,sounds};
      }
      if(before===after&&require('./sweet-clear').board(l,before)[action.index]){
        events.push({kind:'sweetSolo',data:{index:action.index,path:before.trail.join(',')},duration:300});
        sounds.push('retry');return {events,sounds};
      }
    }
    if (l.type==='starcube' && action.type==='roll' && before.cell!==after.cell) {
      events.push({kind:'cubeRoll',data:{from:before.cell,to:after.cell},duration:440});
      sounds.push('place');return {events,sounds};
    }
    if (l.type==='skyblocks' && action.type==='stack' && before.heights!==after.heights) {
      events.push({kind:'skyStack',data:{index:action.index,from:before.heights[action.index],to:after.heights[action.index]},duration:300});
      sounds.push('place');return {events,sounds};
    }
    if (l.type==='lockboat' && before!==after && ['raise','lower','leftGate','rightGate','sail'].includes(action.type)) {
      events.push({kind:'lockMove',data:{move:action.type},duration:460});
      sounds.push('place');return {events,sounds};
    }
    if (l.type==='flowerclock' && action.type==='jump' && before.used!==after.used) {
      events.push({kind:'flowerJump',data:{index:action.index,turn:after.used.length},duration:240+100*l.cards[action.index]});
      sounds.push('place');return {events,sounds};
    }
    if (l.type === 'pour' && action.type === 'cup' && after.water !== before.water) {
      const data = {from:before.selected,to:action.index,before:before.water,after:after.water};
      return {events:[{kind:'waterTransfer', data, duration:570}], sounds:['place']};
    }
    if (l.type === 'mailrail' && action.type === 'send') {
      const delivered = after.delivered;
      const data = {delivered, address: before.delivered, route: after.switches.join('')};
      return {events: [{kind: 'mailTrip', data, duration: 760}],
        sounds: [delivered > before.delivered ? 'collect' : 'retry']};
    }
    if(l.type==='packing'&&action.type==='drop'){
      const ok=!!require('./fresh-play').packingPlacement(l,before,action.piece,action.index);
      const r=layout.cells[action.index]||layout.pieces.find(r=>r.action.index===action.piece);
      if(r)events.push({kind:ok?'pulse':'shake',data:{index:r.index,rect:r},duration:350});
      sounds.push(ok?'place':'retry');return {events,sounds};
    }
    const item=[...layout.items,...layout.controls].find(r=>r.action&&Object.keys(action).every(k=>r.action[k]===action[k]));
    const changed=before!==after,blocked=!changed||l.type==='commands'&&action.type==='run'&&after.crashed;
    if(item)events.push({kind:blocked?'shake':'pulse',data:{index:item.index,rect:item},duration:350});
    sounds.push(blocked?'retry':'place');
    if(changed&&l.type==='commands'&&action.type==='run')events.push({kind:'freshRun',data:{path:after.path},duration:Math.max(1,after.path.length-1)*220});
    if(changed&&l.type==='push')events.push({kind:'freshMove',data:{playerFrom:before.player,playerTo:after.player,boxFrom:before.box,boxTo:after.box},duration:260});
    return {events,sounds};
  }
  if(require('./variety-challenges').isVariety(l.type))return require('./variety-feedback').actionFeedback(l,before,after,action,layout,meta);
  const events = [],
    sounds = [];
  const emit = (kind, data = {}, duration = 400, delay = 0) =>
    events.push({ kind, data, duration, delay });
  if (!before || rules.complete(l, before)) return { events, sounds };
  const changed = before !== after,
    index = action.index,
    r = layout.items[index];
  const retry = () => {
    if (r) emit("shake", { index, rect: r }, 330);
    sounds.push("retry");
  };
  if(l.type==='maze'&&action.type==='move'&&r){
    if(changed){emit('mazeStep',{from:layout.items[before.cell],to:r},250);sounds.push('tap');}
    else if(action.index!==before.cell)retry();
  }
  if(l.type==='puzzle'&&action.type==='place'&&r&&!before.placed.includes(index)){
    const target=changed?layout.targets.find(t=>t.value===action.target):r;
    emit('puzzleMove',{index,piece:l.pieces[index],picture:l.picture,cols:l.cols,rows:l.rows,from:meta.from||r,to:target,failure:!changed},changed?420:300);
    sounds.push(changed?'place':'retry');
  }
  if(l.type==='spot'&&action.type==='pick'&&r){
    if(changed){emit('pulse',{index,rect:r},500);sounds.push('collect');}
    else if(!before.found.includes(index))retry();
  }
  if(l.type==='pattern'&&action.type==='answer'){
    const item=layout.items.find(x=>x.value===action.value);
    if(item){emit(changed?'pulse':'shake',{index:item.index,rect:item},500);sounds.push(changed?'match':'retry');}
  }
  if (l.type === "find" && action.type === "pick" && r) {
    if (changed) {
      emit(
        "flight",
        {
          index,
          sprite: l.items[index],
          style: "collect",
          from: r,
          to: { x: 1162, y: 37, w: 40, h: 40 },
        },
        600,
      );
      sounds.push("collect");
    } else if (!before.found.includes(index)) retry();
  }
  if (
    ["bridge", "sort"].includes(l.type) &&
    action.type === "place" &&
    r &&
    !before.placed.includes(index)
  ) {
    const sprite = l.type === "bridge" ? l.items[index] : l.items[index].icon;
    const from = meta.from || r;
    if (changed) {
      const target = layout.targets.find((t) => t.value === action.target),
        c = center(target);
      const to =
        l.type === "bridge"
          ? target
          : { x: c.x - 30, y: c.y - 42, w: 60, h: 60 };
      emit("flight", { index, sprite, style: l.type, from, to }, 420);
      emit("target", { value: action.target, rect: target }, 360, 300);
      sounds.push("place");
    } else {
      emit("return", { index, sprite, style: l.type, from, to: r }, 300);
      sounds.push("retry");
    }
  }
  if (l.type === "count" && action.type === "countObject" && changed) {
    const object = layout.objects[index];
    if (object) {
      // 负索引与答案卡片分开，物件点数不会带动下方答案。
      emit("pulse", { index: -1 - index, rect: object }, 380);
      sounds.push("tap");
    }
  }
  if (l.type === "count" && action.type === "answer") {
    const item = layout.items.find((x) => x.value === action.value);
    if (item) {
      emit(
        changed ? "pulse" : "shake",
        { index: item.index, rect: item },
        changed ? 500 : 330,
      );
      sounds.push(changed ? "match" : "retry");
    }
  }
  if (l.type === "memory") {
    if (action.type === "flip" && changed && (after.open.includes(index) || after.matched.includes(index))) {
      emit("flip", { index, rect: r, fromShown: false, toShown: true }, 250);
      sounds.push("flip");
      if (after.matched.length > before.matched.length) {
        const indices = after.matched.filter(
          (i) => !before.matched.includes(i),
        );
        emit(
          "match",
          { indices, rects: indices.map((i) => layout.items[i]) },
          750,
          180,
        );
        sounds.push("match");
      } else if (after.open.length === 2) sounds.push("retry");
    }
    if (changed && (action.type === "close" || (action.type === "flip" && before.open.length === 2)))
      before.open.forEach((i) =>
        emit(
          "flip",
          { index: i, rect: layout.items[i], fromShown: true, toShown: false },
          250,
        ),
      );
  }
  if (
    l.type === "sequence" &&
    action.type === "color" &&
    before.mode === "input"
  ) {
    const item = layout.items.find((x) => x.value === action.value);
    if (item) {
      emit(
        changed ? "pulse" : "shake",
        { index: item.index, rect: item },
        350,
      );
      sounds.push(changed ? "note-" + action.value : "retry");
    }
  }
  if (l.type === "order" && action.type === "pick" && r) {
    if (changed) {
      emit(
        "flight",
        {
          index,
          sprite: l.icon,
          style: "collect",
          from: r,
          to: { x: 1162, y: 37, w: 40, h: 40 },
          spriteSize: l.sizes[index] * 2,
        },
        520,
      );
      sounds.push("collect");
    } else if (!before.picked.includes(index)) retry();
  }
  if (l.type === "care" && changed && action.type === "care") {
    const item = layout.items.find((x) => x.value === action.item);
    if (action.item === "lamp") {
      emit("sleep", {}, 900);
      sounds.push("sleep");
    } else {
      const target = layout.targets.find((x) => x.value === action.item);
      emit(
        "flight",
        {
          index: item.index,
          sprite: action.item,
          style: action.item,
          from: meta.from || item,
          to: target,
        },
        action.item === "blanket" ? 700 : 480,
      );
      sounds.push("place");
    }
  } else if (l.type === "care" && action.type === "place" && r) {
    emit(
      "return",
      { index, sprite: r.value, style: r.value, from: meta.from || r, to: r },
      300,
    );
    sounds.push("retry");
  }
  return { events, sounds };
}
module.exports = { createFeedback, actionFeedback, EFFECT_KEYS };

},
"src/variety-feedback.js":function(require,module,exports){
const rules=require('./variety-challenges');
const reasoning=require('./reasoning-rules');
const center=r=>({x:r.x+r.w/2,y:r.y+r.h/2});
function actionFeedback(l,before,after,action,m,meta={}){
 const events=[],sounds=[];
 const emit=(kind,data,duration=380,delay=0)=>events.push({kind,data,duration,delay});
 if(!before||!after||rules.complete(l,before))return {events,sounds};
 const changed=before!==after,index=action.index,r=m.items[index];
 const pulse=(item,id=item.index)=>{emit('pulse',{index:id,rect:item});sounds.push('tap');};
 const retry=(item,id=item&&item.index)=>{if(item)emit('shake',{index:id,rect:item},330);sounds.push('retry');};
 if(l.type==='trace'&&action.type==='trace'&&r){if(changed){pulse(r);sounds[0]='collect';}else if(index>=before.reached)retry(r);}
 if(l.type==='clean'&&action.type==='wipe'&&r&&changed){emit('clean',{index,rect:r},440);sounds.push('collect');}
 if(l.type==='mix'){
  if(action.type==='color'&&changed){const item=m.items.find(x=>x.value===action.value);if(item)pulse(item);}
  if(action.type==='clear'&&changed)sounds.push('tap');
  if(action.type==='mix'){const item=m.controls.find(x=>x.action.type==='mix');if(changed){pulse(item,-11);sounds[0]='match';}else if(before.selected.length)retry(item,-11);}
 }
 if(l.type==='rotate'&&action.type==='rotate'&&r&&changed){emit('turn',{index,from:before.turns[index],to:before.turns[index]+1},280);sounds.push('tap');if(l.variant!=='road'&&after.turns[index]===0)emit('pulse',{index,rect:r},420,220);}
 if(l.variant==='road'&&action.type==='travel'){if(changed){emit('roadTravel',{path:reasoning.roadReach(l,after).connected},720);sounds.push('match');}else retry(m.controls.find(x=>x.action.type==='travel'),-20);}
 if(l.variant==='clue'&&action.type==='answer'&&reasoning.clueReady(l,before)){const item=m.answers.find(x=>x.value===action.value);if(item){if(changed){pulse(item);sounds[0]='match';}else retry(item);}}
 if(l.type==='share'&&action.type==='give'&&r&&!before.given.some(x=>x.index===index)){
  if(changed){const target=m.targets.find(x=>x.value===action.target),a=center(target),slot=target.slots&&target.slots[before.given.filter(x=>x.target===target.value).length];emit('flight',{index,sprite:l.gifts[index],style:'share',from:meta.from||r,to:slot||{x:a.x-34,y:target.y+145,w:68,h:68}},440);emit('target',{value:target.value,rect:target},380,300);sounds.push('place');}
  else {emit('return',{index,sprite:l.gifts[index],style:'share',from:meta.from||r,to:r},300);sounds.push('retry');}
 }
 if(l.type==='balance'){
  if(changed&&(action.type==='add'||action.type==='undo')){
   emit('balance',{from:before.added.reduce((a,b)=>a+b,0),to:after.added.reduce((a,b)=>a+b,0)},360);sounds.push('place');
  }
  if(action.type==='weigh'){const item=m.controls.find(x=>x.action.type==='weigh');if(changed){pulse(item,-11);sounds[0]='match';}else retry(item,-11);}
 }
 if((l.type==='listen'||l.type==='hide')&&action.type==='answer'&&(l.type!=='hide'||before.mode==='choose')){
  const item=m.items.find(x=>x.value===action.value);if(item){if(changed){pulse(item);sounds[0]='match';}else retry(item);}
 }
 if(l.type==='hide'&&action.type==='replay'&&changed)sounds.push('tap');
 return {events,sounds};
}
module.exports={actionFeedback};

},
"src/voice-picker.js":function(require,module,exports){
const { GROUPS, LEGACY_LINES } = require('./voice-lines');

// 一组语音全部用过后再洗牌；场景之间各自保留进度。
function createVoicePicker(random = Math.random) {
  const groups = new Map();
  return {
    next(baseKey) {
      const lines = Object.prototype.hasOwnProperty.call(GROUPS, baseKey) ? GROUPS[baseKey] : null;
      if (!lines) return Object.prototype.hasOwnProperty.call(LEGACY_LINES, baseKey) ? baseKey : null;
      let state = groups.get(baseKey);
      if (!state) {
        state = { bag: [], last: null };
        groups.set(baseKey, state);
      }
      if (!state.bag.length) {
        state.bag = lines.map(x => x.key);
        for (let i = state.bag.length - 1; i > 0; i--) {
          const value = random();
          const j = Math.floor(Math.max(0, Math.min(.999999999, Number.isFinite(value) ? value : 0)) * (i + 1));
          [state.bag[i], state.bag[j]] = [state.bag[j], state.bag[i]];
        }
        if (state.bag.length > 1 && state.bag[0] === state.last)
          [state.bag[0], state.bag[1]] = [state.bag[1], state.bag[0]];
      }
      state.last = state.bag.shift();
      return state.last;
    },
  };
}
module.exports = { createVoicePicker };

},
"src/voice-lines.js":function(require,module,exports){
const { LEVELS,contentPreviousLevels } = require('./levels');

// 资源名与文案共用一份清单，浏览器、微信和语音生成均从这里读取。
const TEXTS = {
  'pattern-gap':['看一看图案怎样重复，补上中间空着的图案吧。'],
  'puzzle-challenge':['看看拼图片上的线索，拼成完整的画面；想看一眼，就点看完整图。'],
  road:['转一转小路，接通后点走一走吧。'],
  clue:['擦开小窗，猜猜里面藏着什么。'],
  'clue-guess':['看到线索啦，点下面一样的图案吧。'],
  'clue-more':['再擦开一点点，就可以选啦。'],
  youyou:['我是又又，我们一起冒险吧。'],
  'story-start':['今晚帮小兔准备小屋，做完五件事就晚安。'],
  'story-berries':['先采三颗红草莓，装进篮子吧。'],
  'story-berries-done':['篮子装好啦，带去和朋友分享。'],
  'story-share':['把篮子里的草莓分给朋友，每人一颗。'],
  'story-share-done':['每位朋友都分到了，准备回家吧。'],
  'story-bridge':['小桥还缺三块桥板，一起修好它。'],
  'story-bridge-done':['桥修好啦，点一下，我们走过去。'],
  'story-crossing':['过桥回家啦。'],
  'story-decorate':['到家啦，挑一盏你喜欢的小灯。'],
  'story-decorate-done':['小灯亮啦，准备陪小兔休息。'],
  'story-help-decorate':['喜欢哪一盏，就选哪一盏。'],
  'story-care':['小屋准备好啦，给小兔放好枕头吧。'],
  welcome: [
    '小铭，准备好了吗？和今天的小伙伴一起冒险吧。',
    '小铭，伙伴们在等你，开始小冒险吧。',
    '你好，小铭。和伙伴一起完成今晚的小任务吧。',
  ],
  success: [
    '完成啦！小铭，做得真棒。',
    '这一关完成啦，给小铭一个赞。',
    '完成啦！小铭找到办法了。',
    '任务完成！小铭观察得真仔细。',
    '完成啦！和伙伴击个掌吧。',
    '这一关完成啦，小铭好样的。',
  ],
  daycomplete: [
    '小铭，这一组完成啦，打卡成功。和伙伴说晚安吧。',
    '这一组都完成啦。小铭，打个卡，好好休息吧。',
    '小铭，本组冒险完成啦。和今天的小伙伴说晚安吧。',
  ],
  finished: [
    '小铭，所有冒险都完成啦。晚安，小小冒险家。',
    '每一组都打卡啦。小铭，安心睡个好觉吧。',
    '伙伴们的任务都完成啦。小铭，晚安。',
  ],
  find: [
    '小铭，看一看上面的小图案，找到所有一样的图案吧。',
    '看看上面的图案，把一样的都找出来吧。',
    '看好目标图案，点一点，找齐一样的朋友吧。',
  ],
  bridge: [
    '小铭，把桥板放到相同图案的位置吧。',
    '桥上还有空位。找相同的图案，把桥板放好吧。',
    '看好桥板图案，放进一样的空位吧。',
  ],
  count: [
    '数一数有几个，选出一样多的圆点吧。',
    '可以点一点图案数数，再选出一样多的圆点吧。',
    '慢慢数清图案，选出一样多的圆点吧。',
  ],
  sort: [
    '小铭，把东西送回同一类的篮子吧。',
    '看一看篮子上的图案，把同一类的东西放在一起吧。',
    '小铭，给物品找家。同一类，放进同一个篮子吧。',
  ],
  memory: [
    '翻开卡片，找出两张一样的图案吧。',
    '记住卡片图案，找找它的另一个朋友吧。',
    '轻轻翻开两张卡，看看图案是不是一样的。',
  ],
  sequence: [
    '先点看示范，灯亮完了再跟着点。',
    '点一下看示范，看看灯光怎么排队。',
    '先看伙伴点灯，轮到你时照着点吧。',
  ],
  'sequence-turn':['轮到小铭啦。'],
  order: [
    '小铭，从最小的开始，一个一个点吧。',
    '找找谁最小，再按从小到大排好队吧。',
    '小铭，从最小的开始，让它们从小到大排队吧。',
  ],
  maze: [
    '沿着小路，一步一步走到终点。点旁边的安全格子吧。',
    '点相邻的空格，绕开障碍，走到小旗那里吧。',
    '点旁边的安全格子，一步一步走到小旗那里吧。',
  ],
  puzzle: [
    '把图块放回正确的位置，拼出完整的画面吧。',
    '小铭，对照完整的小图，把图片放回原位吧。',
    '看看小图，把这些图片拼成完整画面吧。',
  ],
  spot: [
    '看看左右两边，点出右边不一样的地方吧。',
    '小铭，比一比左右，点右边不一样的图案吧。',
    '仔细比一比两边的图案。右边哪里变了呢？点一下吧。',
  ],
  pattern: [
    '看看前面的规律，选出接下来应该出现的图案。',
    '小铭，照着前面的规律，找出下一个图案吧。',
    '看看这些图案怎样轮流出现。问号的位置该放谁呢？',
  ],
  pillow: [
    '小铭，先把枕头放好吧。',
    '小伙伴想休息啦。先把小枕头放到头边吧。',
    '小铭，放好软软的枕头，让伙伴躺下吧。',
  ],
  blanket: [
    '小伙伴躺好啦，给它盖上小被子吧。',
    '小铭，轻轻盖好被子，让伙伴暖暖地休息吧。',
    '枕头放好啦。现在把被子盖到小伙伴身上吧。',
  ],
  lamp: [
    '小伙伴准备睡觉啦，轻轻点一下小灯吧。',
    '小铭，轻轻关掉小灯，让伙伴睡觉吧。',
    '小伙伴已经躺好啦。点一下小灯，我们轻轻说晚安。',
  ],
  trace: ['从亮着的星星开始，按顺序连起来吧。','小铭，点亮下一颗星星，也可以用手指连起来。','沿着星星的小路，慢慢连到最后一颗吧。'],
  clean: ['小铭，擦一擦白雾，看看窗外的风景吧。','用小手擦亮窗户，把白雾轻轻擦掉吧。','滑一滑手指，也可以点一点，把窗户擦干净吧。'],
  mix: ['选两种颜料，调出和目标一样的颜色吧。','看看目标颜色，选两种颜料，再点调色吧。','小铭，混合两种颜色试试。不一样可以清空重来。'],
  rotate: ['点一点图案，把它们转正吧。','小图案转歪啦，轻轻点它，让它站起来吧。','小铭，转一转，让每个图案都朝上吧。'],
  share: ['看看伙伴要几份，给他们分点心吧。','每位伙伴都要分够，看清楚再送过去。','按伙伴要的份数，把点心送过去吧。'],
  balance: ['添上或取回砝码，让天平两边一样重吧。','看看左边，再给右边加砝码，一样重就点称好了。','小铭，让天平平平的。放多了可以取回一块。'],
  'listen-cat': ['喵，喵，喵。听听是哪位小伙伴在叫？','喵喵，喵喵。谁在和我们打招呼呢？','小铭，听，喵，喵。找到发出这个声音的伙伴吧。'],
  'listen-dog': ['汪，汪，汪。听听是哪位小伙伴在叫？','汪汪，汪汪。谁在和我们打招呼呢？','小铭，听，汪，汪。找到发出这个声音的伙伴吧。'],
  'listen-duck': ['嘎，嘎，嘎。听听是哪位小伙伴在叫？','嘎嘎，嘎嘎。谁在和我们打招呼呢？','小铭，听，嘎，嘎。找到发出这个声音的伙伴吧。'],
  hide: ['先记住这些伙伴，看看谁躲起来了。','小铭，仔细看一看，等会儿谁会藏起来呢？','记住眼前的小伙伴，再找出躲起来的那一个。'],
  'hide-watch':['先看清伙伴，记住后点我记住啦。','小铭，慢慢看，记住后再点我记住啦。','准备好了吗？记住伙伴，再点我记住啦。'],
  'hide-choose':['谁躲起来了？从下面找出来吧。'],
};

const INTRO_ALTERNATIVES = {
  'intro-1-1': '星光营地到了，小铭，找齐和目标一样的图案吧！',
  'intro-1-2': '我们来到蘑菇溪桥啦，把同一类物品放在一起吧！',
  'intro-1-3': '花谷花园就在前面，找到相同图案，把桥板铺好吧！',
  'intro-1-4': '伙伴小屋在等你，沿着安全的小格子走过去吧！',
  'intro-2-1': '贝壳浅滩到了，选两种颜料，调出目标颜色吧！',
  'intro-2-2': '欢迎来到热闹码头，给这些物品分分类吧！',
  'intro-2-3': '月亮灯塔到了，先找最小的，再从小到大排好队吧！',
  'intro-2-4': '海湾小屋到了，按顺序连起星星，画出小路吧！',
  'intro-3-1': '云朵入口就在这里，点相邻的安全格子，向前走吧！',
  'intro-3-2': '星球小站到了，按圆点给伙伴分够点心吧！',
  'intro-3-3': '空间营地到了，从亮着的星星开始，连起来吧！',
  'intro-3-4': '晚安星港到了，擦开小窗，再猜里面的图案吧！',
  'intro-4-1':'风车入口到了，找出红红的草莓吧！',
  'intro-4-2':'来到果园小径，数一数橙子，选一样多的圆点吧！',
  'intro-4-3':'农场集市到了，把水果和玩具送回各自的篮子吧！',
  'intro-4-4':'谷仓小屋亮起彩灯啦，看清顺序，再照着点吧！',
  'intro-5-1':'雪地车站到了，擦出线索，猜猜藏着谁吧！',
  'intro-5-2':'来到松林雪道，转动路块，让小路连起来吧！',
  'intro-5-3':'暖灯广场到了，按伙伴需要的份数分点心吧！',
  'intro-5-4':'雪夜小屋到了，先找最小的企鹅，再让它们排好队吧！',
};

for(const [key,text]of Object.entries(require('./adventure-data').VOICES))TEXTS[key]=[text];
for(const [key,text]of Object.entries(require('./detective-data').VOICES))TEXTS[key]=[text];
for(const [key,text]of Object.entries(require('./fresh-play').VOICES))TEXTS[key]=[text];
TEXTS['studio-print']=["看看小样，选几枚印章合在一起，再印一印。"];
TEXTS['ice-glide']=["小企鹅会一直滑到岸边或石头前。点箭头，让它停在星星上。"];
TEXTS['camera-frame']=["看一看合影名单，移动相框，只把要拍的伙伴框进来，再拍一张。"];
TEXTS['domino-chain']=["看看牌尾的图案，选一张牌。可以调换两头，把一样的图案接起来。"];
TEXTS['rings-tower']=["先点一根柱子，再点另一根，把套环搬到星星柱。小圈可以放在大圈上。"];
TEXTS['ribbon-cut']=["看看上面的小样，点彩带上的刻痕，再剪一剪，让每一段都和小样一样长。"];
TEXTS['shadow-stage']=["移动小影偶，看影子变大变小。和幕布上的轮廓重合时，点开演。"];
TEXTS['moon-ferry']=["点岸上的小伙伴上船，坐好以后点开船，把大家送到对岸。"];
TEXTS['paper-fold']=["先把纸对折，再点纸上的圆点打孔。展开看看，能不能变出右边的花窗？"];
TEXTS['seed-sow']=["点一个有种子的坑，顺着箭头每坑分一颗，让泥坑里的种子和小样一样多。"];
TEXTS['spot-pair']=["看看两边的图案，找到不一样的一对。点哪边都可以。", "小铭，比一比两张图。哪一对变了？点给我看看。", "找一找，同一个位置上，哪两个图案不一样？"];
TEXTS['window-slide']=["看一看小样，点空格旁边的滑片，让它挪进空格，把橱窗排成小样的模样。"];
TEXTS['moon-magnet']=["点一块磁铁，让小车停在星星上。相同的磁极推开，不同的磁极吸过来。"];
TEXTS['gear-train']=["小铭，转一转齿轮，让花朵对准上面的小太阳。"];
TEXTS['bubble-merge']=["小铭，找两个挨着的一样大的泡泡，碰一碰，把它们合成大泡泡。"];
TEXTS['peg-hop']=["小铭，选一只青蛙，跳过旁边的青蛙，落到空荷叶上。"];
TEXTS['shell-sieve']=["小铭，选一把筛子摇一摇，看哪些贝壳能穿过筛孔。"];
TEXTS['cake-flip']=["小铭，选一层放铲子，把上面的点心一起翻过来，排成小样。"];
TEXTS['flower-beds']=["小铭，给花圃种上花，共用一条边的两块地，要开不一样的花。"];
TEXTS['color-bay']=["小铭，给小旗旁的水湾换个颜色，让旁边同样颜色的水湾连进来。"];
TEXTS['star-route']=["小铭，从小邮筒出发，把每条星星邮路都走一次，走过的路不能再走啦。"];
TEXTS['lamp-toggle']=["小铭，把电线接到插座上，让电池的光沿着线走到每盏灯。"];
TEXTS['bead-drop']=["小铭，看下一颗珠子，选一条滑道，让它落下去，拼成旁边的小画。"];
TEXTS['light-bend']=["小铭，转一转小镜子，把月光送到星星上吧。"];
TEXTS['cup-chase']=["小铭，看好星星藏在哪个杯子下面。杯子换位置了，找找星星跟着谁。"];
TEXTS['kite-untangle']=["小铭，点两个线轴交换位置，让风筝线都分开吧。"];
TEXTS['queue-bus']=["小铭，看好座位上的图案，每次从一队的最前面，选一位乘客上车吧。"];
TEXTS['car-jam']=["小铭，挪一挪挡路的车，让红色小车从出口开出去吧。"];
TEXTS['island-lamp']=["小铭，选一座小岛放灯塔，让灯光照亮所有小船吧。"];
TEXTS['bear-lever']=["小铭，给小伙伴换个座位，让跷跷板两边一样高吧。"];
TEXTS['sweet-clear']=["小铭，点两颗或更多连在一起的同样糖果，把糖果都收好吧。"];
TEXTS['star-cube']=["小铭，滚一滚方块，到了小旗那里，要让星星朝上哦。"];
TEXTS['sky-blocks']=["小铭，点一点，把积木搭起来，让小楼看起来和图样一样高。"];
TEXTS['canal-lock']=["小铭，调一调水位，两边一样高，再让小船过闸吧。"];
TEXTS['flower-clock']=["小铭，选一张跳步卡，让瓢虫沿着花钟跳到花朵上吧。"];
TEXTS['spring-pour']=['先点有水的杯子，再点接水的杯子，让每杯的水面都碰到金线。'];
TEXTS['post-rail']=['看信封上的图案，拨动岔道，把信送到一样图案的小屋。'];
for(const [key,text]of Object.entries(require('./opening-levels').VOICES))TEXTS[key]=[text];
for(const hero of require('./heroes').HEROES)TEXTS['success-'+hero.id]=[
 `完成啦！和${hero.name}击个掌吧。`,
 `这一关完成啦，和${hero.name}击掌吧。`,
 `完成啦！点点${hero.name}，击个掌吧。`,
];
for (const level of [...contentPreviousLevels,...LEVELS]) {
  if (level.introText) TEXTS[level.voice] = [level.introText, INTRO_ALTERNATIVES[level.voice]];
}
const GROUPS = Object.freeze(Object.fromEntries(Object.entries(TEXTS).map(([base, lines]) => [
  base, Object.freeze(lines.map((text, i) => Object.freeze({ key: i === 0 ? base : `${base}-${i + 1}`, text }))),
])));
const LEGACY_LINES = Object.freeze({
  stars: '小铭，点一点发光的星星吧。',
  goodnight: '今晚的冒险完成啦。晚安，小铭。',
});
const VOICE_KEYS = Object.freeze([...Object.values(GROUPS).flat().map(x => x.key), ...Object.keys(LEGACY_LINES)]);
module.exports = { GROUPS, LEGACY_LINES, VOICE_KEYS };

},
"src/detective-data.js":function(require,module,exports){
const CASES = [
  {
    id: 'rabbit-hat', title: '小兔的帽子', place: '森林小屋', icon: 'hat', kind: 'attributes',
    intro: '小兔的帽子是哪一顶？一起找线索。',
    result: '蓝色和星星都对上了，这是小兔的帽子。',
    clues: [
      { text: '帽子是蓝色的。', visual: { kind: 'color', color: 'blue' } },
      { text: '帽子上有一颗星星。', visual: { kind: 'symbol', icon: 'star' } },
    ],
    options: [
      { kind: 'attributes', object: 'hat', color: 'blue', symbol: 'heart' },
      { kind: 'attributes', object: 'hat', color: 'blue', symbol: 'star' },
      { kind: 'attributes', object: 'hat', color: 'red', symbol: 'star' },
    ],
  },
  {
    id: 'missing-snack', title: '消失的点心', place: '野餐草地', icon: 'pear', kind: 'missing',
    intro: '野餐垫上少了什么？比较前后两张图。',
    result: '原来有梨，现在没有了，少的是梨。',
    clues: [
      { text: '原来有苹果、梨和小球。', visual: { kind: 'items', icons: ['apple', 'pear', 'ball'] } },
      { text: '现在只剩苹果和小球。', visual: { kind: 'items', icons: ['apple', 'ball'] } },
    ],
    options: [
      { kind: 'item', icon: 'hat' },
      { kind: 'item', icon: 'ball' },
      { kind: 'item', icon: 'pear' },
    ],
  },
  {
    id: 'bay-route', title: '海湾小船路线', place: '蓝蓝海湾', icon: 'tree', kind: 'route',
    intro: '小船该走哪条路？先后顺序很重要。',
    result: '先经过大树，再经过花朵，路线找对了。',
    clues: [
      { text: '先经过大树。', visual: { kind: 'route', icons: ['tree'] } },
      { text: '再经过花朵。', visual: { kind: 'route', icons: ['flower'] } },
    ],
    options: [
      { kind: 'route', icons: ['tree', 'flower'] },
      { kind: 'route', icons: ['moon', 'flower'] },
      { kind: 'route', icons: ['tree', 'moon'] },
    ],
  },
  {
    id: 'snack-amount', title: '还剩几份点心', place: '点心小屋', icon: 'apple', kind: 'amount',
    intro: '三颗苹果给小兔一颗，还剩几颗呢？',
    result: '三颗苹果给出去一颗，还剩两颗。',
    clues: [
      { text: '原来有三颗苹果。', visual: { kind: 'amount', count: 3, icon: 'apple' } },
      { text: '给小兔一颗苹果。', visual: { kind: 'amount', count: 1, icon: 'apple', to: 'rabbit' } },
    ],
    options: [
      { kind: 'amount', count: 3, icon: 'apple' },
      { kind: 'amount', count: 2, icon: 'apple' },
      { kind: 'amount', count: 1, icon: 'apple' },
    ],
  },
  {
    id: 'bear-package', title: '小熊的包裹', place: '森林邮局', icon: 'box', kind: 'attributes',
    intro: '哪个包裹是小熊的？看看颜色和大小。',
    result: '又红又大的盒子，就是小熊的包裹。',
    clues: [
      { text: '包裹是红色的。', visual: { kind: 'color', color: 'red' } },
      { text: '包裹是大盒子。', visual: { kind: 'size', size: 'large' } },
    ],
    options: [
      { kind: 'attributes', object: 'box', color: 'red', size: 'small' },
      { kind: 'attributes', object: 'box', color: 'blue', size: 'large' },
      { kind: 'attributes', object: 'box', color: 'red', size: 'large' },
    ],
  },
  {
    id: 'garden-order', title: '花园的顺序', place: '小小花园', icon: 'flower', kind: 'sequence',
    intro: '种花的顺序是什么？把两条线索连起来。',
    result: '先种下种子，再浇水，最后开出花朵。',
    clues: [
      { text: '先种种子，再浇水。', visual: { kind: 'sequence', icons: ['seed', 'cup'] } },
      { text: '先浇水，再开花。', visual: { kind: 'sequence', icons: ['cup', 'flower'] } },
    ],
    options: [
      { kind: 'sequence', icons: ['seed', 'cup', 'flower'] },
      { kind: 'sequence', icons: ['seed', 'flower', 'cup'] },
      { kind: 'sequence', icons: ['cup', 'seed', 'flower'] },
    ],
  },
  {
    id: 'kite-clues', title: '风筝的线索', place: '微风山坡', icon: 'heart', kind: 'attributes',
    intro: '朋友的风筝是哪只？看清两个小特征。',
    result: '黄色加上爱心，这就是朋友的风筝。',
    clues: [
      { text: '风筝是黄色的。', visual: { kind: 'color', color: 'yellow' } },
      { text: '风筝上有一颗爱心。', visual: { kind: 'symbol', icon: 'heart' } },
    ],
    options: [
      { kind: 'attributes', object: 'kite', color: 'blue', symbol: 'heart' },
      { kind: 'attributes', object: 'kite', color: 'yellow', symbol: 'heart' },
      { kind: 'attributes', object: 'kite', color: 'yellow', symbol: 'star' },
    ],
  },
  {
    id: 'toy-sizes', title: '排好的玩具', place: '玩具小屋', icon: 'ball', kind: 'sizes',
    intro: '哪排玩具放对了？看看最前和最后。',
    result: '小的放最前，大的放最后，玩具排好啦。',
    clues: [
      { text: '最小的放在最前面。', visual: { kind: 'sizes', sizes: [1], position: 'first' } },
      { text: '最大的放在最后面。', visual: { kind: 'sizes', sizes: [3], position: 'last' } },
    ],
    options: [
      { kind: 'sizes', sizes: [2, 1, 3] },
      { kind: 'sizes', sizes: [1, 3, 2] },
      { kind: 'sizes', sizes: [1, 2, 3] },
    ],
  },
  {
    id: 'bedtime-lamp', title: '晚安灯在哪', place: '月亮小屋', icon: 'moon', kind: 'exclusion',
    intro: '哪盏才是晚安灯？排除不合适的。',
    result: '不是红色，还有月亮，蓝色月亮灯找到了。',
    clues: [
      { text: '晚安灯不是红色的。', visual: { kind: 'color', color: 'red', negate: true } },
      { text: '灯上有一个月亮。', visual: { kind: 'symbol', icon: 'moon' } },
    ],
    options: [
      { kind: 'attributes', object: 'lamp', color: 'blue', symbol: 'moon' },
      { kind: 'attributes', object: 'lamp', color: 'red', symbol: 'moon' },
      { kind: 'attributes', object: 'lamp', color: 'blue', symbol: 'star' },
    ],
  },
];

function matchesAttribute(option, clue) {
  if (clue.kind === 'color') return clue.negate ? option.color !== clue.color : option.color === clue.color;
  if (clue.kind === 'symbol') return option.symbol === clue.icon;
  if (clue.kind === 'size') return option.size === clue.size;
  return false;
}

function isAnswer(record, index) {
  if (!record || !Array.isArray(record.options) || !Number.isInteger(index) || index < 0 || index >= record.options.length || !Array.isArray(record.clues) || record.clues.length !== 2) return false;
  const option = record.options[index], clues = record.clues.map(clue => clue && clue.visual);
  if (!option || clues.some(clue => !clue)) return false;
  const [first, second] = clues;
  switch (record.kind) {
    case 'attributes':
    case 'exclusion':
      return option.kind === 'attributes' && clues.every(clue => matchesAttribute(option, clue));
    case 'missing':
      return option.kind === 'item' && Array.isArray(first.icons) && Array.isArray(second.icons) && first.icons.includes(option.icon) && !second.icons.includes(option.icon);
    case 'route': {
      if (option.kind !== 'route' || !Array.isArray(option.icons) || clues.some(clue => !Array.isArray(clue.icons))) return false;
      const route = clues.flatMap(clue => clue.icons);
      return option.icons.length === route.length && option.icons.every((icon, position) => icon === route[position]);
    }
    case 'amount':
      return option.kind === 'amount' && Number.isInteger(first.count) && Number.isInteger(second.count) && first.count >= second.count && second.count >= 0 && option.icon === first.icon && second.icon === first.icon && option.count === first.count - second.count;
    case 'sequence': {
      if (option.kind !== 'sequence' || !Array.isArray(option.icons) || clues.some(clue => !Array.isArray(clue.icons) || clue.icons.length !== 2)) return false;
      const objects = new Set(clues.flatMap(clue => clue.icons));
      return option.icons.length === objects.size && new Set(option.icons).size === objects.size && option.icons.every(icon => objects.has(icon)) && clues.every(clue => option.icons.indexOf(clue.icons[0]) < option.icons.indexOf(clue.icons[1]));
    }
    case 'sizes':
      return option.kind === 'sizes' && Array.isArray(option.sizes) && option.sizes.length > 1 && Array.isArray(first.sizes) && Array.isArray(second.sizes) && option.sizes[0] === first.sizes[0] && option.sizes[option.sizes.length - 1] === second.sizes[0];
    default:
      return false;
  }
}

const VOICES = {
  'detective-home': '小铭大侦探，和伙伴一起找线索，解开小谜题。',
  'detective-search': '点开两张线索卡，仔细看看，也可以再听一遍。',
  'detective-deduce': '哪一个和两条线索都对得上？选一选吧。',
  'detective-retry': '再比较两条线索，你可以慢慢想。',
};
CASES.forEach((record, caseIndex) => {
  VOICES['detective-' + caseIndex + '-intro'] = record.intro;
  record.clues.forEach((clue, clueIndex) => {
    VOICES['detective-' + caseIndex + '-clue-' + clueIndex] = clue.text;
  });
});

module.exports = { CASES, VOICES, isAnswer };

},
"src/detective-model.js":function(require,module,exports){
const { CASES, isAnswer } = require('./detective-data');
const { validDate, localDate } = require('./calendar');

const LAST_CASE = CASES.length - 1;
const MAX_COUNTER = 999999;
const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const authorization = value => integer(value, 0, LAST_CASE) ? value : 0;
const blankCase = () => ({ completedAt: null, run: null });
const nextCounter = counter => (counter + 1) % (MAX_COUNTER + 1);
const freshRun = hero => ({ phase: 'intro', found: [], rejected: [], hero });

function initial(legacy = {}, adventure = {}) {
  const inherited = Math.max(authorization(Math.min(legacy?.day, LAST_CASE)), authorization(adventure?.unlocked), authorization(adventure?.inherited));
  const heroSeed = integer(legacy?.heroSeed, 0, 0xffffffff) ? legacy.heroSeed : integer(adventure?.heroSeed, 0, 0xffffffff) ? adventure.heroSeed : 0;
  return { v: 1, heroSeed, counter: 0, inherited, unlocked: inherited, active: null, cases: CASES.map(blankCase) };
}

function current(state) {
  return integer(state?.active, 0, state.unlocked) ? state.cases[state.active]?.run || null : null;
}

function validIndexes(values, length) {
  return Array.isArray(values) && values.length <= length && new Set(values).size === values.length && values.every(value => integer(value, 0, length - 1));
}

function restoreRun(raw, record, completedAt) {
  if (!raw || !['intro', 'search', 'deduce', 'result'].includes(raw.phase) || !integer(raw.hero, 0, MAX_COUNTER) || !validIndexes(raw.found, record.clues.length) || !validIndexes(raw.rejected, record.options.length) || raw.rejected.some(index => isAnswer(record, index))) return null;
  if (raw.phase === 'intro' && raw.found.length || ['intro', 'search'].includes(raw.phase) && raw.rejected.length) return null;
  if (['deduce', 'result'].includes(raw.phase) && raw.found.length !== record.clues.length) return null;
  if (raw.phase === 'result' && !completedAt) return null;
  return { phase: raw.phase, found: raw.found.slice(), rejected: raw.rejected.slice(), hero: raw.hero };
}

function restore(raw, legacy = {}, adventure = {}) {
  const state = initial(legacy, adventure);
  if (!raw || raw.v !== 1 || !Array.isArray(raw.cases)) return state;
  state.inherited = Math.max(state.inherited, authorization(raw.inherited));
  state.unlocked = state.inherited;
  state.heroSeed = integer(raw.heroSeed, 0, 0xffffffff) ? raw.heroSeed : state.heroSeed;
  state.counter = integer(raw.counter, 0, MAX_COUNTER) ? raw.counter : 0;
  state.cases = CASES.map((record, index) => {
    const saved = raw.cases[index], entry = blankCase();
    if (!saved) return entry;
    entry.completedAt = validDate(saved.completedAt) ? saved.completedAt : null;
    entry.run = restoreRun(saved.run, record, entry.completedAt);
    return entry;
  });
  const requested = authorization(raw.unlocked);
  while (state.unlocked < requested && state.cases[state.unlocked].completedAt) state.unlocked++;
  if (integer(raw.active, 0, state.unlocked) && state.cases[raw.active].run) state.active = raw.active;
  // 合法计数器可能已经回绕；仅在缺失或损坏时从当前草稿推导下一轮。
  if (!integer(raw.counter, 0, MAX_COUNTER)) {
    const previous = current(state)?.hero ?? state.cases.reduce((highest, entry) => Math.max(highest, entry.run?.hero ?? -1), -1);
    state.counter = nextCounter(previous);
  }
  return state;
}

function canUnlock(state) {
  return integer(state?.unlocked, 0, LAST_CASE - 1) && validDate(state.cases[state.unlocked]?.completedAt);
}

function updateRun(state, run) {
  const cases = state.cases.slice();
  cases[state.active] = { ...cases[state.active], run };
  return { ...state, cases };
}

function open(state, index, restart = false) {
  if (!integer(index, 0, state.unlocked) || !state.cases[index]) return state;
  const existing = state.cases[index].run;
  if (existing && !restart) return state.active === index ? state : { ...state, active: index };
  return updateRun({ ...state, active: index, counter: nextCounter(state.counter) }, freshRun(state.counter));
}

function reduce(state, action, today = localDate()) {
  if (!action || typeof action !== 'object') return state;
  if (action.type === 'open') return open(state, action.index);
  if (action.type === 'home') return state.active === null ? state : { ...state, active: null };
  if (action.type === 'unlock') {
    if (!canUnlock(state)) return state;
    const unlocked = state.unlocked + 1;
    return { ...state, unlocked, inherited: Math.max(state.inherited, unlocked) };
  }
  const run = current(state);
  if (!run) return state;
  if (action.type === 'again') return open(state, state.active, true);
  if (action.type === 'begin' && run.phase === 'intro') return updateRun(state, { ...run, phase: 'search' });
  const record = CASES[state.active];
  if (action.type === 'collect' && run.phase === 'search' && integer(action.index, 0, record.clues.length - 1) && !run.found.includes(action.index)) {
    return updateRun(state, { ...run, found: [...run.found, action.index] });
  }
  const hasClues = run.found.length === record.clues.length;
  if (action.type === 'deduce' && run.phase === 'search' && hasClues) return updateRun(state, { ...run, phase: 'deduce' });
  if (action.type !== 'choose' || run.phase !== 'deduce' || !hasClues || !integer(action.index, 0, record.options.length - 1)) return state;
  if (!isAnswer(record, action.index)) {
    return run.rejected.includes(action.index) ? state : updateRun(state, { ...run, rejected: [...run.rejected, action.index] });
  }
  const next = updateRun(state, { ...run, phase: 'result' });
  next.cases[state.active].completedAt = next.cases[state.active].completedAt || (validDate(today) ? today : localDate());
  return next;
}

module.exports = { initial, restore, current, reduce, canUnlock };

},
"src/detective-game.js":function(require,module,exports){
const M=require('./detective-model'),D=require('./detective-data'),{DUI,layout,render}=require('./detective-draw');
const {viewportTransform,toLogical,contains}=require('./layout'),{heroForState,requiredImages}=require('./heroes');
const {setArtwork}=require('./artwork'),{ART_FILES}=require('./art-manifest'),{createFeedback}=require('./feedback'),{createVoicePicker}=require('./voice-picker');
const copy=x=>JSON.parse(JSON.stringify(x));
function createDetective(p,options){
 let state=copy(options.load()),frame=null,viewport=null,started=false,destroyed=false,hidden=false,ready=false,loading=false,error=false,panel=null,pointer=null,generation=0,message='',until=0,epoch=p.now(),lastFive=-Infinity,currentVoice=null;
 const images={},requests={},offs=[],feedback=createFeedback(()=>p.now()),picker=createVoicePicker(p.random||Math.random);
 const run=()=>M.current(state),muted=()=>options.getMuted(),audio=()=>p.getAudioState?p.getAudioState():{status:'ready'};
 const hero=()=>{const n=run()?.hero??state.counter,day=Math.floor(n/20),completed=Array(day+1).fill(0);completed[day]=n%20;return heroForState({day,completed,heroSeed:state.heroSeed});};
 function save(){options.save(copy(state));}
 function stopSound(){feedback.clear();p.stopAudio();}
 function stop(){if(frame!==null)p.cancelFrame(frame);frame=null;}
 function schedule(){if(!destroyed&&!hidden&&frame===null)frame=p.requestFrame(tick);}
 function tick(){frame=null;if(destroyed||hidden)return;for(const key of feedback.drainSounds())if(!muted()&&!panel)p.playEffect?.(key);draw();schedule();}
 function draw(){if(destroyed||hidden||!viewport)return;const ctx=p.ctx;setArtwork(ctx,images);ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#c6d4ed';ctx.fillRect(0,0,p.canvas.width,p.canvas.height);ctx.setTransform(viewport.scale*viewport.dpr,0,0,viewport.scale*viewport.dpr,viewport.x*viewport.dpr,viewport.y*viewport.dpr);ctx.save();ctx.beginPath();ctx.rect(viewport.bounds.x,viewport.bounds.y,viewport.bounds.w,viewport.bounds.h);ctx.clip();render(ctx,state,{ready,error,images,hero:hero(),bounds:viewport.bounds,muted:muted(),audio:audio(),panel,message:p.now()<until?message:'',time:p.now(),characterTime:p.now()-epoch,feedback:feedback.snapshot()});ctx.restore();}
 function resize(){pointer=null;viewport=viewportTransform(p.getViewport());p.canvas.width=Math.round(viewport.width*viewport.dpr);p.canvas.height=Math.round(viewport.height*viewport.dpr);draw();}
 function fetchImage(key){if(images[key])return Promise.resolve(images[key]);if(requests[key])return requests[key];return requests[key]=p.loadImage('assets/'+key+'.png').then(image=>{delete requests[key];images[key]=image;return image;},e=>{delete requests[key];throw e;});}
 function voiceKey(){const r=run();return !r?'detective-home':r.phase==='intro'?'detective-'+state.active+'-intro':r.phase==='result'?'success-'+hero().id:'detective-'+(r.phase==='search'?'search':'deduce');}
 function speak(base=voiceKey()){if(destroyed||hidden||panel||muted()||!ready)return;if(!currentVoice||currentVoice.base!==base)currentVoice={base,key:picker.next(base)};if(currentVoice.key)p.playAudio(currentVoice.key);}
 async function load(announce=true){const token=++generation;ready=false;loading=true;error=false;draw();schedule();try{await Promise.all(requiredImages(hero(),false).map(fetchImage));if(destroyed||token!==generation)return;ready=true;loading=false;if(announce)speak();for(const key of ART_FILES)fetchImage(key).catch(()=>{});draw();}catch(_){if(!destroyed&&token===generation){loading=false;error=true;draw();}}}
 function hint(text){message=text;until=p.now()+3200;draw();}
 function act(action){const before=run(),oldHero=before?.hero,next=M.reduce(state,action,p.today?.());if(next===state)return false;state=next;save();const after=run();if(oldHero!==after?.hero||action.type==='home'||action.type==='open'){message='';until=0;stopSound();currentVoice=null;epoch=p.now();load(true);}else if(before?.phase!==after?.phase){message='';until=0;stopSound();currentVoice=null;epoch=p.now();if(after?.phase==='result'){feedback.add('character',{action:'cheer'},1200);feedback.sound('win',0);}speak();}draw();schedule();return true;}
 function highFive(){if(!ready||panel||p.now()-lastFive<700)return;lastFive=p.now();p.stopAudio();feedback.add('character',{action:'highfive'},1300);feedback.sound('highfive',280);hint(hero().name+'：击掌！');schedule();}
 function showParent(){panel='menu';pointer=null;stopSound();draw();}
 function closeParent(){panel=null;pointer=null;speak();draw();}
 function target(pt){if(panel)return (panel==='menu'?[DUI.close,DUI.parentBack,DUI.unlock]:[DUI.close,DUI.cancel,DUI.confirm]).find(r=>contains(r,pt,4));const base=[DUI.back,DUI.parentMenu,DUI.mute];if(error)base.push(DUI.retry);else if(ready){base.push(DUI.actor);const r=run(),m=layout(state);if(!r)base.push(...m.cards,DUI.archive,DUI.library,DUI.recommend);else if(r.phase==='intro')base.push(DUI.start);else if(r.phase==='search')base.push(...m.clues,DUI.next);else if(r.phase==='deduce')base.push(...m.clues,...m.options,DUI.speaker);else base.push(DUI.again,DUI.caseHome,DUI.speaker);}return base.find(r=>contains(r,pt));}
 function click(pt,status){
  if(panel){if(contains(DUI.close,pt)||panel==='menu'&&contains(DUI.parentBack,pt))return closeParent();if(panel==='menu'){if(contains(DUI.unlock,pt)&&M.canUnlock(state))panel='unlock';}else if(contains(DUI.cancel,pt))panel='menu';else if(contains(DUI.confirm,pt)){act({type:'unlock'});panel=null;act({type:'home'});speak();}draw();return;}
  if(contains(DUI.parentMenu,pt))return showParent();
  if(contains(DUI.back,pt)){if(run())act({type:'home'});else options.onExit();return;}
  if(contains(DUI.mute,pt)){if(!muted()&&['error','blocked','locked','unlocking'].includes(status)&&p.unlockAudio){p.unlockAudio();speak(currentVoice?.base);}else{options.setMuted(!muted());if(muted())stopSound();else{p.unlockAudio?.();speak(currentVoice?.base);}}draw();return;}
  if(error){if(contains(DUI.retry,pt))load();return;}if(!ready)return;
  if(contains(DUI.actor,pt))return highFive();
  const r=run(),m=layout(state);
  if(!r){if(contains(DUI.archive,pt)){stopSound();options.onArchive();return;}if(contains(DUI.library,pt)){stopSound();options.onExit();return;}let selected=m.cards.find(q=>contains(q,pt));if(contains(DUI.recommend,pt)){if(M.canUnlock(state))return showParent();selected={index:state.cases.findIndex((x,i)=>i<=state.unlocked&&!x.completedAt)};if(selected.index<0)selected.index=state.unlocked;}if(selected){if(selected.index<=state.unlocked)act({type:'open',index:selected.index});else if(selected.index===state.unlocked+1&&M.canUnlock(state))showParent();else hint('先完成前面的案件，再请家长开启。');}return;}
  if(r.phase==='intro'){if(contains(DUI.start,pt))act({type:'begin'});return;}
  if(['deduce','result'].includes(r.phase)&&contains(DUI.speaker,pt)){if(muted())options.setMuted(false);p.unlockAudio?.();speak(currentVoice?.base);return;}
  if(r.phase==='result'){if(contains(DUI.again,pt))act({type:'again'});else if(contains(DUI.caseHome,pt))act({type:'home'});return;}
  const clue=m.clues.find(q=>contains(q,pt));if(clue){act({type:'collect',index:clue.index});if(run().found.includes(clue.index)){if(!muted())p.playEffect?.('collect');feedback.add('pulse',{index:clue.index,rect:clue},500);speak('detective-'+state.active+'-clue-'+clue.index);}return;}
  if(r.phase==='search'){if(contains(DUI.next,pt)&&!act({type:'deduce'}))hint('先点开两张线索卡，再一起想答案。');return;}
  const choice=m.options.find(q=>contains(q,pt));if(choice){act({type:'choose',index:choice.index});if(run().phase!=='result'){feedback.add('shake',{index:choice.index},380);hint('再比较两条线索，你可以慢慢想。');speak('detective-retry');}}
 }
 function input(e){if(destroyed||hidden||!viewport)return;const pt=toLogical(viewport,e.x,e.y);if(e.type==='cancel'){pointer=null;return;}if(e.type==='down'){if(pointer||!pt)return;pointer={id:e.id,start:pt,target:target(pt),moved:false,audio:audio().status};return;}if(!pointer||pointer.id!==e.id)return;if(!pt||Math.hypot(pt.x-pointer.start.x,pt.y-pointer.start.y)*viewport.scale>12)pointer.moved=true;if(e.type==='up'){const old=pointer;pointer=null;const end=pt&&target(pt);if(!old.moved&&old.target&&end&&['x','y','w','h'].every(k=>old.target[k]===end[k]))click(pt,old.audio);draw();schedule();}}
 return {async start(){if(started||destroyed)return;started=true;resize();offs.push(p.onPointer(input),p.onResize(resize),p.onHide(()=>{hidden=true;pointer=null;stop();stopSound();}),p.onShow(()=>{hidden=false;resize();load(false);schedule();}));await load(true);},destroy(){if(destroyed)return;destroyed=true;generation++;stop();stopSound();offs.forEach(off=>off?.());},getState:()=>copy(state),getSnapshot:()=>({experience:'detective',detective:copy(state),state:copy(state),run:copy(run()),viewScene:run()?'detective-'+run().phase:'home',chapter:state.active,layout:layout(state),viewport:viewport&&{...viewport},ready,loading,error,parentPanel:panel,hero:{...hero()},muted:muted(),audio:audio(),voice:currentVoice&&{...currentVoice},message:p.now()<until?message:'',feedback:feedback.snapshot()})};
}
module.exports={createDetective};

},
"src/detective-draw.js":function(require,module,exports){
const p=require('./paint'),{icon:baseIcon}=require('./icons'),fx=require('./feedback-draw');
const {UI,DAYS}=require('./layout'),{backdrop,fillBackdrop}=require('./scene-art');
const {CASES,isAnswer}=require('./detective-data'),M=require('./detective-model');
const box=(x,y,w,h,extra={})=>({x,y,w,h,...extra});
const DUI={...UI,actor:box(16,250,310,345),start:box(710,545,330,76),next:box(970,620,260,70),
 archive:box(400,535,250,72),library:box(675,535,250,72),recommend:box(950,535,280,72),
 again:box(520,535,250,72),caseHome:box(805,535,310,72),
 close:box(955,150,60,55),unlock:box(675,455,300,72),parentBack:box(340,455,300,72),
 confirm:box(675,450,300,76),cancel:box(340,450,300,76),restart:box(470,545,380,60)};
function layout(s){return {cards:DAYS.slice(0,CASES.length).map((r,index)=>({...r,index})),
 clues:[box(415,190,380,195,{index:0}),box(815,190,380,195,{index:1})],
 options:[0,1,2].map(index=>box(415+index*265,415,245,170,{index})),...DUI};}
const color={blue:'#8bbce6',red:'#eaa297',yellow:'#edce79'};
function icon(ctx,kind,x,y,size){
 if(kind==='seed'){ctx.save();ctx.translate(x,y);ctx.rotate(-.3);p.oval(ctx,0,0,size*.32,size*.22,'#aa8061');ctx.strokeStyle='#e2c394';ctx.lineWidth=Math.max(2,size*.04);ctx.beginPath();ctx.moveTo(-size*.16,0);ctx.quadraticCurveTo(0,-size*.12,size*.18,0);ctx.stroke();ctx.restore();return;}
 if(kind==='box'){attribute(ctx,{object:'box',color:'yellow'},x,y,size*1.4,size*1.4);return;}
 if(kind==='cup'){ctx.save();ctx.translate(x,y);ctx.scale(size/80,size/80);p.round(ctx,-23,-18,46,43,9,'#8bbce6','#6488a8');ctx.strokeStyle='#6488a8';ctx.lineWidth=6;ctx.beginPath();ctx.arc(-22,1,16,Math.PI/2,Math.PI*1.5);ctx.moveTo(20,4);ctx.lineTo(38,-12);ctx.stroke();p.oval(ctx,43,0,3,5,'#8bbce6');p.oval(ctx,48,12,3,5,'#8bbce6');ctx.restore();return;}
 baseIcon(ctx,kind,x,y,size);
}
function magnify(ctx,x,y,size=40){ctx.save();ctx.strokeStyle='#4f668c';ctx.lineWidth=5;ctx.beginPath();ctx.arc(x,y,size*.29,0,Math.PI*2);ctx.moveTo(x+size*.22,y+size*.22);ctx.lineTo(x+size*.46,y+size*.46);ctx.stroke();ctx.restore();}
function wrapped(ctx,text,x,y,max=24,size=23){const chars=Array.from(text||'');for(let i=0;i<chars.length;i+=max)p.text(ctx,chars.slice(i,i+max).join(''),x,y+(i/max)*(size+9),size);}
function attribute(ctx,v,x,y,w,h){
 const scale=v.size==='small'?.65:1,c=color[v.color]||color.blue;
 ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
 const rw=Math.min(w*.68,125),rh=Math.min(h*.6,82);
 if(v.object==='hat'){p.round(ctx,-rw/2,-rh/2,rw,rh,30,c,'#7087a1');p.round(ctx,-rw*.65,rh*.25,rw*1.3,20,10,c,'#7087a1');}
 else if(v.object==='kite'){ctx.fillStyle=c;ctx.strokeStyle='#7087a1';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(0,-rh*.7);ctx.lineTo(rw*.5,0);ctx.lineTo(0,rh*.65);ctx.lineTo(-rw*.5,0);ctx.closePath();ctx.fill();ctx.stroke();ctx.beginPath();ctx.moveTo(0,rh*.65);ctx.quadraticCurveTo(35,rh*.9,0,rh*1.2);ctx.stroke();}
 else if(v.object==='lamp'){p.round(ctx,-rw*.45,-rh*.55,rw*.9,rh,18,c,'#7087a1');p.round(ctx,-10,rh*.45,20,18,6,'#9b8d82');}
 else {p.round(ctx,-rw/2,-rh/2,rw,rh,10,c,'#7087a1');p.round(ctx,-9,-rh/2,18,rh,3,'#fff3db');}
 if(v.symbol)icon(ctx,v.symbol,0,0,Math.min(42,rh*.65));ctx.restore();
}
function visual(ctx,v,r){
 if(!v)return;const x=r.x+r.w/2,y=r.y+r.h/2;
 if(v.kind==='attributes')return attribute(ctx,v,x,y,r.w,r.h);
 if(v.kind==='item'||v.kind==='symbol'){icon(ctx,v.icon,x,y,Math.min(r.w*.55,r.h*.8,100));return;}
 if(v.kind==='color'){p.oval(ctx,x,y,38,38,color[v.color]||color.blue);if(v.negate){ctx.save();ctx.strokeStyle='#b47373';ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(x-40,y+40);ctx.lineTo(x+40,y-40);ctx.stroke();ctx.restore();}return;}
 if(v.kind==='size'){p.oval(ctx,x,y,v.size==='small'?24:45,v.size==='small'?24:45,'#adc9db');return;}
 if(v.kind==='amount'){const count=v.count||0,step=Math.min(50,(r.w-12)/Math.max(count,1));for(let i=0;i<count;i++)icon(ctx,v.icon||'apple',x+(i-(count-1)/2)*step-(v.to?55:0),y,Math.min(47,step));if(v.to){p.text(ctx,'→',x+5,y,27);icon(ctx,v.to,x+68,y,70);}return;}
 if(v.kind==='sizes'){const sizes=v.sizes||[],step=r.w/Math.max(3,sizes.length);if(v.position){for(let i=0;i<3;i++){const selected=i===(v.position==='first'?0:2);ctx.save();ctx.setLineDash(selected?[]:[4,4]);p.round(ctx,r.x+step*(i+.5)-33,y-36,66,72,12,null,'#c3cdd7');ctx.restore();if(selected)p.oval(ctx,r.x+step*(i+.5),y,sizes[0]*7+9,sizes[0]*7+9,'#9bbcd8');}}else sizes.forEach((size,i)=>{p.oval(ctx,r.x+step*(i+.5),y,Number(size)*7+9,Number(size)*7+9,'#9bbcd8');});return;}
 const items=v.icons||[],step=r.w/Math.max(3,items.length),sz=Math.min(step*.64,r.h*.7,62);
 if(v.kind==='route'){ctx.save();ctx.strokeStyle='#cfb996';ctx.lineWidth=8;ctx.beginPath();ctx.moveTo(r.x+15,y+5);ctx.lineTo(r.x+r.w-15,y+5);ctx.stroke();ctx.restore();}
 items.forEach((item,i)=>{icon(ctx,item,r.x+step*(i+.5),y,sz);if(i<items.length-1&&['sequence','route'].includes(v.kind))p.text(ctx,'›',r.x+step*(i+1),y,20,'#a58c71');});
}
function footer(ctx,text,button,label){p.round(ctx,335,620,610,70,25,'#fff8e8');wrapped(ctx,text,640,655,27,21);if(button)p.button(ctx,button,label,24);}
function soundLabel(ui){return ui.muted?'声音：关':ui.audio?.status==='error'?'重试声音':['locked','blocked'].includes(ui.audio?.status)?'点此开声':'声音：开';}
function render(ctx,s,ui){
 const r=M.current(s),c=s.active===null?null:CASES[s.active],m=layout(s);
 backdrop(ctx,s.active||0,0,null,ui.bounds);
 fx.drawDuo(ctx,ui.images[ui.hero.adventure],DUI.actor,{...ui,still:!!ui.panel,highFiveReady:r?.phase==='result'},ui.hero.adventure);
 p.round(ctx,28,610,270,72,24,'#f7f4df');p.text(ctx,ui.hero.name+'陪你找线索',163,637,20);p.text(ctx,'小铭大侦探',163,666,17,'#849077');
 p.button(ctx,DUI.back,'‹',50);p.button(ctx,DUI.parentMenu,'家长',27);p.button(ctx,DUI.mute,soundLabel(ui),20);
 p.text(ctx,c?c.title:'小铭大侦探',780,62,39);p.text(ctx,c?c.place+' · '+({intro:'接到小任务',search:'寻找线索',deduce:'一起推理',result:'谜底揭晓'}[r.phase]):'找线索 · 想一想 · 揭开小谜题',780,123,22,'#6d7f9a');
 if(ui.error||!ui.ready){p.text(ctx,ui.error?'图片还没准备好':'伙伴正在准备侦探工具',790,340,29);if(ui.error)p.button(ctx,DUI.retry,'重试',28);}
 else if(!r){
  m.cards.forEach((q,i)=>{const rec=s.cases[i],open=i<=s.unlocked;p.round(ctx,q.x,q.y,q.w,q.h,24,open?'#fff5dc':'#e0e7ef',open?'#c9b98b':'#c6d0df');p.text(ctx,'第 '+(i+1)+' 案',q.x+q.w/2,q.y+22,19);icon(ctx,CASES[i].icon,q.x+q.w/2,q.y+56,37);p.text(ctx,CASES[i].title,q.x+q.w/2,q.y+90,17);p.text(ctx,rec.completedAt?'✓ 已破案 · 再看看':open?rec.run?'继续调查':'开始调查':'完成前案后开启',q.x+q.w/2,q.y+114,13,'#718197');});
  p.button(ctx,DUI.archive,'以前的故事',23);p.button(ctx,DUI.library,'回到闯关',24);p.button(ctx,DUI.recommend,M.canUnlock(s)?'请家长开启下一案':'开始调查',24);
  p.text(ctx,ui.message||'线索会保存，随时可以休息',810,652,22,'#6e829a');
 }else if(r.phase==='intro'){
  p.round(ctx,410,205,795,300,28,'#fff7e5','#d2c4a8');magnify(ctx,800,268,72);wrapped(ctx,c.intro,805,355,23,29);p.text(ctx,'找两条线索，再一起想答案',805,460,23,'#7b8a98');p.button(ctx,DUI.start,'接受小任务',29);
 }else if(r.phase==='search'||r.phase==='deduce'){
  m.clues.forEach((q,i)=>{const found=r.found.includes(i);p.round(ctx,q.x,q.y,q.w,q.h,23,found?'#fff7e5':'#e6edf5',found?'#d8cba9':'#b7c8d9');p.text(ctx,'线索 '+(i+1)+(found?'  ✓':''),q.x+q.w/2,q.y+26,20);if(found){visual(ctx,c.clues[i].visual,{x:q.x+15,y:q.y+48,w:q.w-30,h:95});p.text(ctx,c.clues[i].text,q.x+q.w/2,q.y+167,19);}else{magnify(ctx,q.x+q.w/2,q.y+103,60);p.text(ctx,'点开看看',q.x+q.w/2,q.y+166,21,'#7389a8');}});
  if(r.phase==='search'){p.text(ctx,r.found.length===2?'线索找齐啦！一起想想谜底。':'找到 '+r.found.length+' / 2 条线索',805,485,29);footer(ctx,ui.message||'点线索卡，可以再听一遍。',DUI.next,r.found.length===2?'开始推理':'先找齐线索');}
  else {m.options.forEach((q,i)=>{fx.withItem(ctx,ui,i,q,()=>{p.round(ctx,q.x,q.y,q.w,q.h,23,r.rejected.includes(i)?'#e8e8e3':'#fff5dc','#cfc7b5');visual(ctx,c.options[i],{x:q.x+10,y:q.y+12,w:q.w-20,h:q.h-35});p.text(ctx,r.rejected.includes(i)?'再看看线索':'选这个',q.x+q.w/2,q.y+q.h-20,18,r.rejected.includes(i)?'#88928d':'#647b97');});});footer(ctx,ui.message||'哪一个和两条线索都对得上？');}
 }else{
  p.round(ctx,415,200,780,300,28,'#fff7e5','#d5c699');p.star(ctx,805,245,30,'#f3cf76',true);p.text(ctx,'小铭，谜题解开啦！',805,305,33);const answer=c.options.findIndex((_,i)=>isAnswer(c,i));visual(ctx,c.options[answer],{x:660,y:338,w:290,h:106});wrapped(ctx,c.result||'两条线索都对上啦！',805,474,30,21);
  p.button(ctx,DUI.again,'再玩这一案',24);p.button(ctx,DUI.caseHome,'回侦探手册',25);footer(ctx,ui.message||'点点'+ui.hero.name+'，击掌庆祝！');
 }
 if(r&&['deduce','result'].includes(r.phase)&&ui.ready&&!ui.error)p.speaker(ctx,1144,656,ui.muted);
 fx.drawOverlay(ctx,ui,r?'play':'home');
 if(ui.panel){
  fillBackdrop(ctx,'rgba(39,51,88,.42)',ui.bounds);p.round(ctx,275,130,760,500,30,'#fff8e8');p.text(ctx,'侦探家长面板',650,185,32);p.button(ctx,DUI.close,'×',28);
  if(ui.panel==='menu'){p.text(ctx,'已完成 '+s.cases.filter(x=>x.completedAt).length+' / '+CASES.length+' 个小案件',655,280,27);p.text(ctx,'找线索 → 比较推理 → 揭晓谜底',655,335,24);p.text(ctx,'每案完成后，由家长决定是否开启下一案。',655,387,21,'#7e8a9c');p.button(ctx,DUI.parentBack,'回到调查',25);p.button(ctx,DUI.unlock,M.canUnlock(s)?'开启第 '+(s.unlocked+2)+' 案':'先完成当前案件',23);}
  else {p.text(ctx,'现在开启第 '+(s.unlocked+2)+' 个案件吗？',655,302,29);p.text(ctx,'已完成的纪念和原闯关进度都会保留。',655,363,22,'#7e8a9c');p.button(ctx,DUI.cancel,'取消',27);p.button(ctx,DUI.confirm,'确认开启',27);}
 }
}
module.exports={DUI,layout,render,visual};

},
"preview/platform-browser.js":function(require,module,exports){
const { localDate } = require("../src/calendar");
const { createBrowserAudio } = require("./browser-audio");
const {createLandscapeView}=require('./browser-orientation');
const STORAGE_KEY = "xiaoming-bedtime-preview-v1";
function createBrowserPlatform(canvas) {
  const sound = createBrowserAudio();
  const view=createLandscapeView(canvas,window);
  const imageCache = new Map(), imageLoads = new Set();
  const listen = (target, type, cb, options) => {
    target.addEventListener(type, cb, options);
    return () => target.removeEventListener(type, cb, options);
  };
  return {
    canvas,
    ctx: canvas.getContext("2d"),
    now: () => performance.now(),
    today: () => localDate(),
    getViewport:view.getViewport,
    load() {
      try {
        return JSON.parse(localStorage.getItem(STORAGE_KEY));
      } catch (_) {
        return null;
      }
    },
    save: (data) => localStorage.setItem(STORAGE_KEY, JSON.stringify(data)),
    loadImage(src) {
      if (imageCache.has(src)) return imageCache.get(src);
      const configured = window.__GAME_IMAGE_PATHS__ && window.__GAME_IMAGE_PATHS__[src];
      const candidates = Array.isArray(configured) && configured.length ? configured : [src];
      const pending = new Promise((resolve, reject) => {
        let image = null, timer = null, index = 0, done = false;
        function cleanup(cancel = false) {
          if (timer !== null) clearTimeout(timer);
          timer = null;
          if (image) { image.onload = null; image.onerror = null; if (cancel) image.src = ""; }
        }
        function finish(error, value) {
          if (done) return;
          done = true; cleanup(!!error); imageLoads.delete(cancel);
          if (error) reject(error); else resolve(value);
        }
        const cancel = () => finish(new Error("图片加载已取消"));
        imageLoads.add(cancel);
        function attempt() {
          if (done) return;
          cleanup(true);
          if (index >= candidates.length) { finish(new Error("图片加载失败，请重试")); return; }
          let url;
          try { url = new URL(candidates[index++], document.baseURI).href; }
          catch (error) { finish(error); return; }
          image = new Image(); image.decoding = "async";
          image.onload = () => finish(null, image);
          image.onerror = attempt;
          timer = setTimeout(attempt, 45000);
          image.src = url;
        }
        attempt();
      });
      const cached = pending.catch(error => { imageCache.delete(src); throw error; });
      imageCache.set(src, cached);
      return cached;
    },
    requestFrame: (cb) => requestAnimationFrame(cb),
    cancelFrame: (id) => cancelAnimationFrame(id),
    onPointer(callback) {
      const offs = [
        ["pointerdown", "down"],
        ["pointermove", "move"],
        ["pointerup", "up"],
        ["pointercancel", "cancel"],
      ].map(([name, type]) =>
        listen(
          canvas,
          name,
          (e) => {
            if (type === "up" && e.isTrusted !== false) sound.unlockAudio();
            e.preventDefault();
            if (type === "down") {
              try {
                canvas.setPointerCapture(e.pointerId);
              } catch (_) {}
            }
            callback({
              type,
              id: e.pointerId,
              ...view.point(e.clientX,e.clientY),
            });
          },
          { passive: false },
        ),
      );
      // iOS可能只把touchend认作媒体播放手势；保留原生事件作为兼容入口。
      const unlock = e => { if (e.isTrusted !== false) sound.unlockAudio(); };
      offs.push(listen(canvas,"touchend",unlock,{passive:true}),listen(canvas,"click",unlock));
      offs.push(listen(canvas, "contextmenu", event => event.preventDefault()));
      return () => offs.forEach((off) => off());
    },
    onHide: (cb) =>
      listen(document, "visibilitychange", () => {
        if (document.hidden) cb();
      }),
    onShow: (cb) =>
      listen(document, "visibilitychange", () => {
        if (!document.hidden) cb();
      }),
    onResize(cb){
      const offs=[listen(window,'resize',cb)];
      if(window.visualViewport)offs.push(listen(window.visualViewport,'resize',cb));
      return ()=>offs.forEach(off=>off());
    },
    unlockAudio: sound.unlockAudio,
    getAudioState: sound.getAudioState,
    playAudio: sound.playAudio,
    playEffect: sound.playEffect,
    stopEffects: sound.stopEffects,
    stopAudio: sound.stopAudio,
    destroy() {
      for (const cancel of imageLoads) cancel();
      imageCache.clear();
      sound.destroy();
    },
  };
}
module.exports = { createBrowserPlatform };

},
"preview/browser-audio.js":function(require,module,exports){
const { EFFECT_KEYS } = require('../src/feedback');
const { VOICE_KEYS } = require('../src/voice-lines');
const NOTES = {
  tap:[[0,660,.11,.7]], collect:[[0,880,.24,.8],[.075,1174.66,.27,.65]],
  place:[[0,392,.16,.8],[.035,587.33,.18,.35]], flip:[[0,520,.09,.35],[.025,780,.08,.25]],
  match:[[0,659.25,.24,.65],[.07,783.99,.24,.65],[.14,1046.5,.28,.6]],
  retry:[[0,493.88,.16,.45],[.07,392,.2,.35]],
  win:[[0,523.25,.25,.6],[.09,659.25,.27,.6],[.18,783.99,.3,.55],[.27,1046.5,.32,.4]],
  checkin:[[0,523.25,.27,.6],[.12,783.99,.3,.5],[.24,1046.5,.32,.5],[.36,1318.51,.35,.3]],
  sleep:[[0,783.99,.32,.3],[.14,659.25,.38,.25],[.28,523.25,.48,.2]],
  'note-blue':[[0,523.25,.28,.7]], 'note-coral':[[0,587.33,.28,.7]],
  'note-yellow':[[0,659.25,.28,.7]], 'note-green':[[0,783.99,.28,.7]],
};
// HTMLAudio后备也在真实手势中播放一小段静音PCM，以解锁每个媒体实例。
const SILENCE = 'data:audio/wav;base64,UklGRiQCAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQACAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==';

function createBrowserAudio(options = {}) {
  const scope = typeof window !== 'undefined' ? window : {};
  const Context = Object.prototype.hasOwnProperty.call(options,'AudioContext')
    ? options.AudioContext : scope.AudioContext || scope.webkitAudioContext;
  const Media = options.Audio || (typeof Audio !== 'undefined' ? Audio : null);
  const nav = options.navigator || (typeof navigator !== 'undefined' ? navigator : {});
  const fetcher = options.fetch || ((...args) => fetch(...args));
  const baseURI = options.baseURI || (() => typeof document !== 'undefined' ? document.baseURI : 'http://localhost/');
  const clock = options.now || (() => typeof performance !== 'undefined' ? performance.now() : Date.now());
  let context = null, voiceGain = null, effectGain = null, unlockPromise = null;
  let unlockGeneration = 0, unlockStarted = 0;
  let destroyed = false, attempted = false, failure = null, failureOwner = null, voiceLoading = false;
  let voiceToken = 0, effectToken = 0, voiceSource = null, pendingVoice = null;
  let htmlVoice = null, htmlCursor = 0, htmlStarted = false;
  const activeEffects = new Set(), voiceCache = new Map(), effectCache = new Map();
  const requests = new Set(), htmlEffects = [];
  const engine = Context ? 'web-audio' : 'html-audio';
  const url = (kind,key) => {
    const target=new URL(`assets/${kind}/${key}.mp3`,baseURI());
    if(kind==='audio'&&scope.__GAME_AUDIO_VERSION__)
      target.searchParams.set('v',scope.__GAME_AUDIO_VERSION__);
    return target.href;
  };

  function fail(error, owner = null) {
    if (destroyed) return;
    const name = error && error.name || 'Error';
    if (name === 'AbortError') return;
    if (owner && failureOwner === htmlVoice && owner !== htmlVoice) return;
    failureOwner = owner;
    failure = {name,message:String(error && error.message || '声音暂时不可用')};
  }
  function clearBlocked() {
    if (failure && failure.name === 'NotAllowedError') { failure = null; failureOwner = null; }
  }
  function getAudioState() {
    const contextState = destroyed ? 'closed' : context ? context.state : Context ? 'uninitialized' : 'unavailable';
    let status = 'locked';
    if (!destroyed) {
      if (failure) status = failure.name === 'NotAllowedError' ? 'blocked' : 'error';
      else if (Context && contextState !== 'running')
        status = unlockPromise && clock() - unlockStarted < 2000 ? 'unlocking' : attempted ? 'blocked' : 'locked';
      else if (voiceLoading) status = 'loading';
      else if (Context || htmlStarted) status = 'ready';
    }
    return {status,engine,contextState,contextTime:context ? context.currentTime : 0,voicePlaying:!!voiceSource || !!(htmlVoice && htmlVoice.playing),effectPlaying:activeEffects.size + htmlEffects.filter(x=>x.playing).length,lastError:failure && {...failure}};
  }
  function stopNode(node) {
    if (!node) return;
    try { node.stop(); } catch (_) {}
    try { node.disconnect(); } catch (_) {}
  }
  function stopVoice() {
    voiceToken++; pendingVoice = null; voiceLoading = false;
    stopNode(voiceSource); voiceSource = null;
    if (htmlVoice) stopMedia(htmlVoice);
  }
  function stopEffects() {
    effectToken++;
    for (const node of [...activeEffects]) stopNode(node);
    activeEffects.clear(); htmlEffects.forEach(stopMedia);
  }
  function stopAudio() { stopVoice(); stopEffects(); }

  function makeContext() {
    if (context) return;
    context = new Context();
    voiceGain = context.createGain(); voiceGain.gain.value = .85; voiceGain.connect(context.destination);
    effectGain = context.createGain(); effectGain.gain.value = .45; effectGain.connect(context.destination);
  }
  function decode(bytes) {
    return new Promise((resolve,reject) => {
      if (destroyed || !context || context.state === 'closed') { reject(Object.assign(new Error('声音已关闭'),{name:'AbortError'})); return; }
      try {
        const result = context.decodeAudioData(bytes.slice(0),resolve,reject);
        if (result && result.then) result.then(resolve,reject);
      } catch (error) { reject(error); }
    });
  }
  function loadVoice(key) {
    if (voiceCache.has(key)) return voiceCache.get(key);
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    if (controller) requests.add(controller);
    const timer = setTimeout(() => { if (controller) controller.abort(); },20000);
    let response;
    try { response = fetcher(url('audio',key),controller ? {signal:controller.signal} : {}); }
    catch (error) { response = Promise.reject(error); }
    const pending = Promise.resolve(response).then(r=>{
      if (!r.ok) throw new Error('语音加载失败，请点声音按钮重试');
      return r.arrayBuffer();
    }).then(decode).catch(error=>{
      voiceCache.delete(key);
      if (error && error.name === 'AbortError' && !destroyed) throw new Error('语音加载超时，请点声音按钮重试');
      throw error;
    }).finally(()=>{clearTimeout(timer);if(controller)requests.delete(controller);});
    voiceCache.set(key,pending); return pending;
  }
  function drainVoice() {
    if (destroyed || !pendingVoice || !context || context.state !== 'running') return;
    const job = pendingVoice; pendingVoice = null; voiceLoading = true;
    loadVoice(job.key).then(buffer=>{
      if (destroyed || job.token !== voiceToken) return;
      if (context.state !== 'running') { pendingVoice = job; voiceLoading = false; return; }
      const node = context.createBufferSource(); node.buffer = buffer; node.connect(voiceGain);
      node.onended = () => { if (voiceSource === node) voiceSource = null; try { node.disconnect(); } catch (_) {} };
      voiceSource = node; node.start(); voiceLoading = false; failure = null;
    }).catch(error=>{
      if (!destroyed && job.token === voiceToken) { voiceLoading = false; fail(error); }
    });
  }
  function unlockAudio() {
    if (destroyed) return Promise.resolve(false);
    attempted = true;
    try { if (nav.audioSession) nav.audioSession.type = 'playback'; } catch (_) {}
    if (!Context) return unlockHtml();
    // 未获播放许可的resume可能一直pending；新手势必须能够重新尝试。
    const generation = ++unlockGeneration;
    unlockPromise = null;
    try {
      makeContext();
      if (context.state === 'running') { clearBlocked(); drainVoice(); return Promise.resolve(true); }
      // resume必须在事件回调内同步调用，不能先等待语音下载。
      unlockStarted = clock();
      const resumed = context.resume();
      const pending = Promise.resolve(resumed).then(()=>{
        if (destroyed || generation !== unlockGeneration) return false;
        if (context.state !== 'running') throw Object.assign(new Error('请点一下声音按钮开启声音'),{name:'NotAllowedError'});
        clearBlocked(); drainVoice(); return true;
      }).catch(error=>{if(generation===unlockGeneration)fail(error);return false;}).finally(()=>{if(generation===unlockGeneration&&unlockPromise===pending)unlockPromise=null;});
      unlockPromise = pending; return pending;
    } catch(error) { fail(error); return Promise.resolve(false); }
  }
  function playAudio(key) {
    if (destroyed || !VOICE_KEYS.includes(key)) return;
    failure = null; failureOwner = null; stopVoice();
    if (!Context) {
      try { if (!htmlVoice) htmlVoice = makeMedia(.85); voiceLoading = true; playMedia(htmlVoice,url('audio',key)); }
      catch(error){voiceLoading = false; fail(error);} return;
    }
    pendingVoice = {key,token:voiceToken}; voiceLoading = true;
    drainVoice();
  }
  function synthesize(key) {
    if (effectCache.has(key)) return effectCache.get(key);
    if(key==='highfive'){
      const rate=context.sampleRate,buffer=context.createBuffer(1,Math.ceil(rate*.2),rate),data=buffer.getChannelData(0);let seed=42,last=0,peak=0;
      for(let i=0;i<data.length;i++){const t=i/rate;seed=(Math.imul(seed,1664525)+1013904223)>>>0;const n=seed/4294967296*2-1,env=[0,.014,.028].reduce((sum,at)=>sum+(t>=at?Math.exp(-(t-at)/.018):0),0);data[i]=(n-last)*env;last=n;peak=Math.max(peak,Math.abs(data[i]));}
      if(peak)for(let i=0;i<data.length;i++)data[i]=data[i]/peak*.28;effectCache.set(key,buffer);return buffer;
    }
    const notes = NOTES[key], rate = context.sampleRate;
    const duration = Math.max(...notes.map(([start,,length])=>start+length)) + .04;
    const buffer = context.createBuffer(1,Math.ceil(duration*rate),rate),data=buffer.getChannelData(0);
    let peak=0;
    for (const [start,freq,length,gain] of notes) {
      const offset=Math.floor(start*rate);
      for(let i=0;i<Math.floor(length*rate);i++){
        const t=i/rate,env=Math.min(1,t/.008)*Math.min(1,(length-t)/.035)*Math.exp(-4.2*t/length);
        data[offset+i]+=gain*env*(Math.sin(2*Math.PI*freq*t)+.16*Math.sin(4*Math.PI*freq*t)*Math.exp(-12*t));
      }
    }
    for(const sample of data)peak=Math.max(peak,Math.abs(sample));
    const amplitude=['retry','sleep'].includes(key)?.23:.36;
    if(peak)for(let i=0;i<data.length;i++)data[i]=data[i]/peak*amplitude;
    effectCache.set(key,buffer);return buffer;
  }
  function startEffect(key,token) {
    if (destroyed || token !== effectToken || !context || context.state !== 'running') return;
    try {
      if(activeEffects.size>=6){const oldest=activeEffects.values().next().value;activeEffects.delete(oldest);stopNode(oldest);}
      const node=context.createBufferSource();node.buffer=synthesize(key);node.connect(effectGain);
      node.onended=()=>{activeEffects.delete(node);try{node.disconnect();}catch(_){}};
      activeEffects.add(node);node.start();
    } catch(error){fail(error);}
  }
  function playEffect(key) {
    if(destroyed || !EFFECT_KEYS.includes(key))return;
    if(!Context){
      try { const i=htmlCursor++%2;if(!htmlEffects[i])htmlEffects[i]=makeMedia(.45);playMedia(htmlEffects[i],url('sfx',key)); }catch(error){fail(error);}return;
    }
    const token=effectToken,requestedAt=clock();
    if(context && context.state==='running')startEffect(key,token);
    else if(unlockPromise)unlockPromise.then(ok=>{if(ok&&clock()-requestedAt<500)startEffect(key,token);});
  }

  function makeMedia(volume) {
    if(!Media)throw new Error('浏览器暂不支持声音播放');
    const media=new Media(),channel={media,generation:0,playing:false,primed:false,pending:false};
    media.volume=volume;media.preload='auto';
    if(media.setAttribute)media.setAttribute('playsinline','');
    media.onended=()=>{channel.playing=false;};
    media.onerror=()=>{channel.playing=false;if(channel===htmlVoice)voiceLoading=false;if(!destroyed)fail(new Error('声音加载失败，请点击重试'),channel);};
    return channel;
  }
  function stopMedia(channel) {
    channel.generation++;channel.playing=false;channel.pending=false;
    try{channel.media.pause();channel.media.currentTime=0;}catch(_){}
  }
  function playMedia(channel,src,prime=false) {
    stopMedia(channel);const token=channel.generation;
    channel.media.src=src;
    channel.pending=true;
    let result;
    try{result=channel.media.play();}catch(error){channel.pending=false;if(channel===htmlVoice)voiceLoading=false;fail(error,channel);return Promise.resolve(false);}
    return Promise.resolve(result).then(()=>{
      if(destroyed||token!==channel.generation)return false;
      channel.pending=false;
      if(channel===htmlVoice&&!prime)voiceLoading=false;
      channel.primed=true;htmlStarted=true;
      if(!failure || failureOwner===channel){failure=null;failureOwner=null;}
      if(prime){channel.media.pause();channel.playing=false;}else channel.playing=true;
      return true;
    }).catch(error=>{if(!destroyed&&token===channel.generation){channel.pending=false;if(channel===htmlVoice)voiceLoading=false;fail(error,channel);}return false;});
  }
  function unlockHtml() {
    try{
      if(!htmlVoice)htmlVoice=makeMedia(.85);
      for(let i=0;i<2;i++)if(!htmlEffects[i])htmlEffects[i]=makeMedia(.45);
      const pending=[htmlVoice,...htmlEffects].filter(x=>!x.primed&&!x.playing&&!x.pending).map(x=>playMedia(x,SILENCE,true));
      return Promise.all(pending).then(results=>results.every(Boolean));
    }catch(error){fail(error);return Promise.resolve(false);}
  }
  function destroy() {
    if(destroyed)return;destroyed=true;unlockGeneration++;unlockPromise=null;stopAudio();
    for(const controller of requests)controller.abort();requests.clear();voiceCache.clear();effectCache.clear();
    if(context){try{const closed=context.close();if(closed&&closed.catch)closed.catch(()=>{});}catch(_){};}
    for(const gain of [voiceGain,effectGain]){try{gain&&gain.disconnect();}catch(_){}}
    for(const channel of [htmlVoice,...htmlEffects])if(channel){channel.media.onended=null;channel.media.onerror=null;try{channel.media.removeAttribute('src');channel.media.load();}catch(_){}}
  }
  return {unlockAudio,getAudioState,playAudio,playEffect,stopEffects,stopAudio,destroy};
}
module.exports={createBrowserAudio};

},
"preview/browser-orientation.js":function(require,module,exports){
// 浏览器层只旋转画布；核心游戏继续接收横向画布坐标。
function createLandscapeView(canvas,win){
 let rotated=false,width=0,height=0;
 function getViewport(){
  const stage=canvas.parentElement,w=stage&&stage.clientWidth||win.innerWidth,h=stage&&stage.clientHeight||win.innerHeight;
  rotated=h>w;width=rotated?h:w;height=rotated?w:h;
  if(canvas.style){
   canvas.style.width=width+'px';canvas.style.height=height+'px';
   canvas.style.transformOrigin='0 0';canvas.style.transform=rotated?`translateX(${w}px) rotate(90deg)`:'none';
  }
  return {width,height,dpr:win.devicePixelRatio||1};
 }
 function point(clientX,clientY){
  if(!width)getViewport();const r=canvas.getBoundingClientRect(),rw=r.width||(rotated?height:width),rh=r.height||(rotated?width:height);
  return rotated?{x:(clientY-r.top)*width/rh,y:(r.left+rw-clientX)*height/rw}:{x:(clientX-r.left)*width/rw,y:(clientY-r.top)*height/rh};
 }
 return {getViewport,point};
}
module.exports={createLandscapeView};

}},mapping={"preview/entry.js":{"../src/experience":"src/experience.js","./platform-browser":"preview/platform-browser.js"},"src/experience.js":{"./adventure-model":"src/adventure-model.js","./adventure-data":"src/adventure-data.js","./adventure-layout":"src/adventure-layout.js","./adventure-draw":"src/adventure-draw.js","./model":"src/model.js","./game":"src/game.js","./levels":"src/levels.js","./challenges":"src/challenges.js","./story-model":"src/story-model.js","./heroes":"src/heroes.js","./layout":"src/layout.js","./parent-panel":"src/parent-panel.js","./feedback":"src/feedback.js","./voice-picker":"src/voice-picker.js","./artwork":"src/artwork.js","./art-manifest":"src/art-manifest.js","./calendar":"src/calendar.js","./detective-model":"src/detective-model.js","./detective-game":"src/detective-game.js"},"src/adventure-model.js":{"./adventure-data":"src/adventure-data.js","./calendar":"src/calendar.js","./challenges":"src/challenges.js","./levels":"src/levels.js"},"src/adventure-data.js":{},"src/calendar.js":{},"src/challenges.js":{"./fresh-play":"src/fresh-play.js","./variety-challenges":"src/variety-challenges.js"},"src/fresh-play.js":{"./stamp-print":"src/stamp-print.js","./ice-glide":"src/ice-glide.js","./frame-photo":"src/frame-photo.js","./domino-chain":"src/domino-chain.js","./ring-tower":"src/ring-tower.js","./ribbon-cut":"src/ribbon-cut.js","./shadow-stage":"src/shadow-stage.js","./moon-ferry":"src/moon-ferry.js","./paper-fold":"src/paper-fold.js","./seed-sow":"src/seed-sow.js","./window-slide":"src/window-slide.js","./moon-magnet":"src/moon-magnet.js","./gear-train":"src/gear-train.js","./bubble-merge":"src/bubble-merge.js","./peg-hop":"src/peg-hop.js","./shell-sieve":"src/shell-sieve.js","./cake-flip":"src/cake-flip.js","./flower-beds":"src/flower-beds.js","./color-bay":"src/color-bay.js","./star-route":"src/star-route.js","./lamp-toggle":"src/lamp-toggle.js","./bead-drop":"src/bead-drop.js","./light-bend":"src/light-bend.js","./cup-chase":"src/cup-chase.js","./kite-untangle":"src/kite-untangle.js","./queue-bus":"src/queue-bus.js","./car-jam":"src/car-jam.js","./island-lamp":"src/island-lamp.js","./bear-lever":"src/bear-lever.js","./sweet-clear":"src/sweet-clear.js","./star-cube":"src/star-cube.js","./sky-blocks":"src/sky-blocks.js","./canal-lock":"src/canal-lock.js","./flower-clock":"src/flower-clock.js","./water-pour":"src/water-pour.js","./mailrail":"src/mailrail.js"},"src/stamp-print.js":{"./paint":"src/paint.js","./feedback-draw":"src/feedback-draw.js"},"src/paint.js":{},"src/feedback-draw.js":{"./paint":"src/paint.js","./icons":"src/icons.js","./character-motion":"src/character-motion.js","./scene-art":"src/scene-art.js","./companion":"src/companion.js","./high-five":"src/high-five.js"},"src/icons.js":{"./paint":"src/paint.js","./artwork":"src/artwork.js"},"src/artwork.js":{"./art-manifest":"src/art-manifest.js"},"src/art-manifest.js":{},"src/character-motion.js":{"./high-five":"src/high-five.js"},"src/high-five.js":{"./paint":"src/paint.js"},"src/scene-art.js":{"./paint":"src/paint.js","./icons":"src/icons.js"},"src/companion.js":{"./character-motion":"src/character-motion.js","./high-five":"src/high-five.js"},"src/ice-glide.js":{"./paint":"src/paint.js","./icons":"src/icons.js","./feedback-draw":"src/feedback-draw.js"},"src/frame-photo.js":{"./paint":"src/paint.js","./icons":"src/icons.js","./feedback-draw":"src/feedback-draw.js"},"src/domino-chain.js":{"./paint":"src/paint.js","./icons":"src/icons.js","./feedback-draw":"src/feedback-draw.js"},"src/ring-tower.js":{"./paint":"src/paint.js","./feedback-draw":"src/feedback-draw.js"},"src/ribbon-cut.js":{"./paint":"src/paint.js","./feedback-draw":"src/feedback-draw.js"},"src/shadow-stage.js":{"./paint":"src/paint.js"},"src/moon-ferry.js":{"./paint":"src/paint.js","./icons":"src/icons.js","./feedback-draw":"src/feedback-draw.js"},"src/paper-fold.js":{"./paint":"src/paint.js","./feedback-draw":"src/feedback-draw.js"},"src/seed-sow.js":{"./paint":"src/paint.js","./feedback-draw":"src/feedback-draw.js"},"src/window-slide.js":{"./paint":"src/paint.js","./icons":"src/icons.js","./feedback-draw":"src/feedback-draw.js"},"src/moon-magnet.js":{"./paint":"src/paint.js","./feedback-draw":"src/feedback-draw.js"},"src/gear-train.js":{"./paint":"src/paint.js","./icons":"src/icons.js"},"src/bubble-merge.js":{"./paint":"src/paint.js"},"src/peg-hop.js":{"./paint":"src/paint.js"},"src/shell-sieve.js":{"./paint":"src/paint.js"},"src/cake-flip.js":{"./paint":"src/paint.js","./icons":"src/icons.js"},"src/flower-beds.js":{"./paint":"src/paint.js"},"src/color-bay.js":{"./paint":"src/paint.js"},"src/star-route.js":{"./paint":"src/paint.js"},"src/lamp-toggle.js":{"./paint":"src/paint.js"},"src/bead-drop.js":{"./paint":"src/paint.js"},"src/light-bend.js":{"./paint":"src/paint.js"},"src/cup-chase.js":{"./paint":"src/paint.js"},"src/kite-untangle.js":{"./paint":"src/paint.js"},"src/queue-bus.js":{"./paint":"src/paint.js","./icons":"src/icons.js"},"src/car-jam.js":{"./paint":"src/paint.js"},"src/island-lamp.js":{"./paint":"src/paint.js","./icons":"src/icons.js"},"src/bear-lever.js":{"./paint":"src/paint.js","./icons":"src/icons.js"},"src/sweet-clear.js":{"./paint":"src/paint.js"},"src/star-cube.js":{"./paint":"src/paint.js","./feedback-draw":"src/feedback-draw.js"},"src/sky-blocks.js":{"./paint":"src/paint.js","./icons":"src/icons.js"},"src/canal-lock.js":{"./paint":"src/paint.js","./feedback-draw":"src/feedback-draw.js"},"src/flower-clock.js":{"./paint":"src/paint.js","./icons":"src/icons.js"},"src/water-pour.js":{"./paint":"src/paint.js","./feedback-draw":"src/feedback-draw.js"},"src/mailrail.js":{"./paint":"src/paint.js","./icons":"src/icons.js","./feedback-draw":"src/feedback-draw.js"},"src/variety-challenges.js":{"./reasoning-rules":"src/reasoning-rules.js"},"src/reasoning-rules.js":{},"src/levels.js":{"./extra-chapters":"src/extra-chapters.js","./chapter-garden":"src/chapter-garden.js","./chapter-workshop":"src/chapter-workshop.js","./chapter-playgrounds":"src/chapter-playgrounds.js","./reasoning-levels":"src/reasoning-levels.js","./difficulty":"src/difficulty.js","./fresh-play":"src/fresh-play.js","./opening-levels":"src/opening-levels.js","./chapter-post":"src/chapter-post.js","./chapter-spring":"src/chapter-spring.js","./chapter-studio":"src/chapter-studio.js","./chapter-ice":"src/chapter-ice.js","./chapter-camera":"src/chapter-camera.js","./chapter-domino":"src/chapter-domino.js","./chapter-rings":"src/chapter-rings.js","./chapter-ribbons":"src/chapter-ribbons.js","./chapter-shadows":"src/chapter-shadows.js","./chapter-ferries":"src/chapter-ferries.js","./chapter-papers":"src/chapter-papers.js","./chapter-seeds":"src/chapter-seeds.js","./chapter-slides":"src/chapter-slides.js","./chapter-magnets":"src/chapter-magnets.js","./chapter-gears":"src/chapter-gears.js","./chapter-bubbles":"src/chapter-bubbles.js","./chapter-pond":"src/chapter-pond.js","./chapter-sieves":"src/chapter-sieves.js","./chapter-cakes":"src/chapter-cakes.js","./chapter-beds":"src/chapter-beds.js","./chapter-bays":"src/chapter-bays.js","./chapter-routes":"src/chapter-routes.js","./chapter-lamps":"src/chapter-lamps.js","./chapter-beads":"src/chapter-beads.js","./chapter-lights":"src/chapter-lights.js","./chapter-cups":"src/chapter-cups.js","./chapter-kites":"src/chapter-kites.js","./chapter-buses":"src/chapter-buses.js","./chapter-cars":"src/chapter-cars.js","./chapter-islands":"src/chapter-islands.js","./chapter-levers":"src/chapter-levers.js","./chapter-sweets":"src/chapter-sweets.js","./chapter-cubes":"src/chapter-cubes.js","./chapter-skies":"src/chapter-skies.js","./chapter-locks":"src/chapter-locks.js","./chapter-clocks":"src/chapter-clocks.js"},"src/extra-chapters.js":{},"src/chapter-garden.js":{},"src/chapter-workshop.js":{"./reasoning-levels":"src/reasoning-levels.js"},"src/reasoning-levels.js":{},"src/chapter-playgrounds.js":{"./reasoning-levels":"src/reasoning-levels.js"},"src/difficulty.js":{},"src/opening-levels.js":{},"src/chapter-post.js":{"./reasoning-levels":"src/reasoning-levels.js"},"src/chapter-spring.js":{},"src/chapter-studio.js":{},"src/chapter-ice.js":{},"src/chapter-camera.js":{},"src/chapter-domino.js":{},"src/chapter-rings.js":{},"src/chapter-ribbons.js":{},"src/chapter-shadows.js":{},"src/chapter-ferries.js":{},"src/chapter-papers.js":{},"src/chapter-seeds.js":{},"src/chapter-slides.js":{},"src/chapter-magnets.js":{},"src/chapter-gears.js":{},"src/chapter-bubbles.js":{},"src/chapter-pond.js":{},"src/chapter-sieves.js":{},"src/chapter-cakes.js":{},"src/chapter-beds.js":{},"src/chapter-bays.js":{},"src/chapter-routes.js":{},"src/chapter-lamps.js":{},"src/chapter-beads.js":{},"src/chapter-lights.js":{},"src/chapter-cups.js":{},"src/chapter-kites.js":{},"src/chapter-buses.js":{},"src/chapter-cars.js":{},"src/chapter-islands.js":{},"src/chapter-levers.js":{},"src/chapter-sweets.js":{},"src/chapter-cubes.js":{},"src/chapter-skies.js":{},"src/chapter-locks.js":{},"src/chapter-clocks.js":{},"src/adventure-layout.js":{"./layout":"src/layout.js","./adventure-data":"src/adventure-data.js"},"src/layout.js":{"./levels":"src/levels.js"},"src/adventure-draw.js":{"./paint":"src/paint.js","./icons":"src/icons.js","./feedback-draw":"src/feedback-draw.js","./scene-art":"src/scene-art.js","./adventure-layout":"src/adventure-layout.js","./adventure-data":"src/adventure-data.js","./adventure-model":"src/adventure-model.js","./parent-panel":"src/parent-panel.js"},"src/parent-panel.js":{"./paint":"src/paint.js","./model":"src/model.js","./layout":"src/layout.js","./scene-art":"src/scene-art.js","./version":"src/version.js"},"src/model.js":{"./levels":"src/levels.js","./challenges":"src/challenges.js","./calendar":"src/calendar.js","./legacy-v2":"src/legacy-v2.js","./legacy-v3":"src/legacy-v3.js","./story-model":"src/story-model.js","./difficulty":"src/difficulty.js","./reasoning-rules":"src/reasoning-rules.js"},"src/legacy-v2.js":{},"src/legacy-v3.js":{},"src/story-model.js":{"./challenges":"src/challenges.js","./calendar":"src/calendar.js"},"src/version.js":{},"src/game.js":{"./model":"src/model.js","./challenges":"src/challenges.js","./calendar":"src/calendar.js","./layout":"src/layout.js","./challenge-layout":"src/challenge-layout.js","./draw":"src/draw.js","./parent-panel":"src/parent-panel.js","./character-motion":"src/character-motion.js","./feedback":"src/feedback.js","./heroes":"src/heroes.js","./artwork":"src/artwork.js","./art-manifest":"src/art-manifest.js","./voice-picker":"src/voice-picker.js","./variety-challenges":"src/variety-challenges.js","./fresh-play":"src/fresh-play.js","./window-slide":"src/window-slide.js","./car-jam":"src/car-jam.js","./peg-hop":"src/peg-hop.js","./island-lamp":"src/island-lamp.js","./shell-sieve":"src/shell-sieve.js","./opening-levels":"src/opening-levels.js","./reasoning-rules":"src/reasoning-rules.js","./variety-layout":"src/variety-layout.js","./story-model":"src/story-model.js","./story-layout":"src/story-layout.js","./completion":"src/completion.js","./companion":"src/companion.js"},"src/challenge-layout.js":{"./opening-levels":"src/opening-levels.js","./fresh-play":"src/fresh-play.js","./variety-challenges":"src/variety-challenges.js","./variety-layout":"src/variety-layout.js"},"src/variety-layout.js":{"./variety-challenges":"src/variety-challenges.js","./reasoning-rules":"src/reasoning-rules.js"},"src/draw.js":{"./layout":"src/layout.js","./model":"src/model.js","./challenges":"src/challenges.js","./levels":"src/levels.js","./icons":"src/icons.js","./challenge-draw":"src/challenge-draw.js","./paint":"src/paint.js","./feedback-draw":"src/feedback-draw.js","./character-motion":"src/character-motion.js","./parent-panel":"src/parent-panel.js","./scene-art":"src/scene-art.js","./heroes":"src/heroes.js","./story-draw":"src/story-draw.js","./story-layout":"src/story-layout.js","./completion":"src/completion.js","./difficulty":"src/difficulty.js"},"src/challenge-draw.js":{"./paint":"src/paint.js","./icons":"src/icons.js","./challenges":"src/challenges.js","./advanced-draw":"src/advanced-draw.js","./feedback-draw":"src/feedback-draw.js","./opening-draw":"src/opening-draw.js","./fresh-play":"src/fresh-play.js","./fresh-draw":"src/fresh-draw.js","./variety-challenges":"src/variety-challenges.js","./variety-draw":"src/variety-draw.js","./sequence-draw":"src/sequence-draw.js"},"src/advanced-draw.js":{"./paint":"src/paint.js","./icons":"src/icons.js","./scene-art":"src/scene-art.js","./feedback-draw":"src/feedback-draw.js","./challenges":"src/challenges.js"},"src/opening-draw.js":{"./paint":"src/paint.js","./icons":"src/icons.js","./feedback-draw":"src/feedback-draw.js","./advanced-draw":"src/advanced-draw.js"},"src/fresh-draw.js":{"./paint":"src/paint.js","./icons":"src/icons.js","./feedback-draw":"src/feedback-draw.js","./stamp-print":"src/stamp-print.js","./ice-glide":"src/ice-glide.js","./frame-photo":"src/frame-photo.js","./domino-chain":"src/domino-chain.js","./ring-tower":"src/ring-tower.js","./ribbon-cut":"src/ribbon-cut.js","./shadow-stage":"src/shadow-stage.js","./moon-ferry":"src/moon-ferry.js","./paper-fold":"src/paper-fold.js","./seed-sow":"src/seed-sow.js","./window-slide":"src/window-slide.js","./moon-magnet":"src/moon-magnet.js","./gear-train":"src/gear-train.js","./bubble-merge":"src/bubble-merge.js","./peg-hop":"src/peg-hop.js","./shell-sieve":"src/shell-sieve.js","./cake-flip":"src/cake-flip.js","./flower-beds":"src/flower-beds.js","./color-bay":"src/color-bay.js","./star-route":"src/star-route.js","./lamp-toggle":"src/lamp-toggle.js","./bead-drop":"src/bead-drop.js","./light-bend":"src/light-bend.js","./cup-chase":"src/cup-chase.js","./kite-untangle":"src/kite-untangle.js","./queue-bus":"src/queue-bus.js","./car-jam":"src/car-jam.js","./island-lamp":"src/island-lamp.js","./bear-lever":"src/bear-lever.js","./sweet-clear":"src/sweet-clear.js","./star-cube":"src/star-cube.js","./sky-blocks":"src/sky-blocks.js","./canal-lock":"src/canal-lock.js","./flower-clock":"src/flower-clock.js","./water-pour":"src/water-pour.js","./mailrail":"src/mailrail.js","./fresh-play":"src/fresh-play.js"},"src/variety-draw.js":{"./paint":"src/paint.js","./icons":"src/icons.js","./artwork":"src/artwork.js","./scene-art":"src/scene-art.js","./feedback-draw":"src/feedback-draw.js","./variety-challenges":"src/variety-challenges.js","./reasoning-draw":"src/reasoning-draw.js"},"src/reasoning-draw.js":{"./paint":"src/paint.js","./icons":"src/icons.js","./feedback-draw":"src/feedback-draw.js","./reasoning-rules":"src/reasoning-rules.js"},"src/sequence-draw.js":{"./paint":"src/paint.js","./icons":"src/icons.js","./feedback-draw":"src/feedback-draw.js"},"src/heroes.js":{},"src/story-draw.js":{"./paint":"src/paint.js","./icons":"src/icons.js","./feedback-draw":"src/feedback-draw.js","./story-model":"src/story-model.js","./story-layout":"src/story-layout.js","./layout":"src/layout.js","./character-motion":"src/character-motion.js","./challenge-draw":"src/challenge-draw.js","./completion":"src/completion.js","./scene-art":"src/scene-art.js"},"src/story-layout.js":{"./challenges":"src/challenges.js"},"src/completion.js":{"./paint":"src/paint.js"},"src/feedback.js":{"./challenges":"src/challenges.js","./fresh-play":"src/fresh-play.js","./sweet-clear":"src/sweet-clear.js","./variety-challenges":"src/variety-challenges.js","./variety-feedback":"src/variety-feedback.js"},"src/variety-feedback.js":{"./variety-challenges":"src/variety-challenges.js","./reasoning-rules":"src/reasoning-rules.js"},"src/voice-picker.js":{"./voice-lines":"src/voice-lines.js"},"src/voice-lines.js":{"./levels":"src/levels.js","./adventure-data":"src/adventure-data.js","./detective-data":"src/detective-data.js","./fresh-play":"src/fresh-play.js","./opening-levels":"src/opening-levels.js","./heroes":"src/heroes.js"},"src/detective-data.js":{},"src/detective-model.js":{"./detective-data":"src/detective-data.js","./calendar":"src/calendar.js"},"src/detective-game.js":{"./detective-model":"src/detective-model.js","./detective-data":"src/detective-data.js","./detective-draw":"src/detective-draw.js","./layout":"src/layout.js","./heroes":"src/heroes.js","./artwork":"src/artwork.js","./art-manifest":"src/art-manifest.js","./feedback":"src/feedback.js","./voice-picker":"src/voice-picker.js"},"src/detective-draw.js":{"./paint":"src/paint.js","./icons":"src/icons.js","./feedback-draw":"src/feedback-draw.js","./layout":"src/layout.js","./scene-art":"src/scene-art.js","./detective-data":"src/detective-data.js","./detective-model":"src/detective-model.js"},"preview/platform-browser.js":{"../src/calendar":"src/calendar.js","./browser-audio":"preview/browser-audio.js","./browser-orientation":"preview/browser-orientation.js"},"preview/browser-audio.js":{"../src/feedback":"src/feedback.js","../src/voice-lines":"src/voice-lines.js"},"preview/browser-orientation.js":{}},cache={};function load(id){if(cache[id])return cache[id].exports;const module=cache[id]={exports:{}};modules[id](name=>load(mapping[id][name]),module,module.exports);return module.exports;}load("preview/entry.js");})();