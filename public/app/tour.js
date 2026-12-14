// 新手引导: a step-by-step tour that lights up one part of the page at a time and says what it does. It starts
// by itself on the first visit to the bookcase and again from 重看新手引导, the palette or the ⋯ menu; one of its
// steps puts the sample book on the shelf and opens it. Also asks, once the tour is out of the way, whether the
// visitor allows anonymous usage counts (only when accounts are on: they go to the same Firebase project).
import './bookshelf.js';
import { count, lsGet, lsSet } from './util.js';
import { current, userDocs } from './state.js';
import { setKeepScrollOnce, show } from './show.js';
import { setSide } from './sidebar.js';
import { addSampleBook, sampleId } from './bookshelf.js';
import { toast } from './citations.js';

var mqPhone=window.matchMedia('(max-width:900px)');
// at: the element to light up ({sample} = the sample book); where: the page it lives on (home | doc | side)
var STEPS=[
  {t:'欢迎来到中英对照阅读库',b:'把英文读物放上书架，逐段配好中文，查词、标注、听书、记生词都在同一页里。花一分钟看看怎么用？',where:'home'},
  {at:'.case',where:'home',t:'你的书柜',b:'每层书架是一个文件夹，每本书是一篇读物，书脊左侧的细线是阅读进度。把书拖到另一层就能换书架，右键还有更多操作。'},
  {at:'.home-act [data-add=""]',where:'home',t:'添加读物',b:'上传 PDF 或 Word，贴一个网址或一段文字，或者在「找资料」里搜开放论文和公版书。英文会逐段配上中文。'},
  {at:'.book[data-doc="{sample}"]',where:'home',sample:true,t:'一本示例书',b:'书架上放了一本培根的随笔《论学习》（Of Studies），已经配好中文，可以随时删掉。下一步打开它。',next:'打开它'},
  {at:'#langseg',where:'doc',t:'换一种读法',b:'对照、只看英文、只看中文。「学」是学习模式：估计你能读懂的段落会先藏起中文，读不懂再点开。'},
  {at:'#userdoc .pair .en',where:'doc',t:'查词和标注',b:'双击一个英文单词，看释义并收进生词本；选中一段文字，可以高亮、写笔记，或让 AI 解释。'},
  {at:'#ttsopen',where:'doc',t:'听书',b:'逐句朗读英文或中文，读到哪一句，哪一句就会高亮。'},
  {at:'#typoopen',where:'doc',t:'阅读设置',b:'字号、行距、字体和明暗主题。'},
  {at:'#cmdkopen',where:'doc',t:'搜索与跳转',b:'按 Ctrl K（Mac 上是 ⌘K），能搜到所有读物的原文和译文，也能跳到任何页面、执行任何操作。'},
  {at:'#acct',where:'side',t:'账号与 AI 服务',b:'登录后，读物、标注和生词会同步到你的其他设备。想要更好的译文，可以在这里接入自己的 AI 服务；不接也能用免费翻译。'},
  {at:'.nav-tools [data-tool="view:stats"]',where:'side',t:'学习数据',b:'每天读了多久、不看中文能读懂多少、生词记得怎么样，都在这里。祝阅读愉快！',last:true}
];

var box=null, step=0, openedSide=false, lastFocus=null, raf=0;

export function startTour(){
  if(box) return;
  count('tour_start');
  lastFocus=document.activeElement;
  box=document.createElement('div'); box.className='tour';
  box.innerHTML='<div class="tour-hole" hidden></div><div class="tour-card" role="dialog" aria-modal="true" aria-labelledby="tour-t" aria-describedby="tour-b">'+
    '<p class="tour-n" aria-hidden="true"></p><h2 class="tour-t" id="tour-t"></h2><p class="tour-b" id="tour-b"></p>'+
    '<div class="tour-act"><button type="button" class="lnk tour-skip">跳过引导</button><span class="tour-sp"></span>'+
    '<button type="button" class="btn ghost sm tour-back">上一步</button><button type="button" class="btn primary sm tour-next">下一步</button></div></div>';
  document.body.appendChild(box);
  box.querySelector('.tour-skip').addEventListener('click',function(){ endTour(false); });
  box.querySelector('.tour-back').addEventListener('click',function(){ go(step-1); });
  box.querySelector('.tour-next').addEventListener('click',function(){ if(STEPS[step].last) endTour(true); else go(step+1); });
  document.addEventListener('keydown',onKey,true);
  window.addEventListener('resize',place); window.addEventListener('scroll',place,{passive:true,capture:true});
  go(0);
}
function onKey(e){
  if(!box) return;
  if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); endTour(false); }
  else if(e.key==='ArrowRight'){ e.preventDefault(); if(!STEPS[step].last) go(step+1); }
  else if(e.key==='ArrowLeft'){ e.preventDefault(); if(step>0) go(step-1); }
  else if(e.key==='Tab'){
    // keep the keyboard inside the card
    var f=[].slice.call(box.querySelectorAll('button:not([hidden])')), i=f.indexOf(document.activeElement);
    e.preventDefault(); f[(i+(e.shiftKey?-1:1)+f.length)%f.length].focus();
  }
}
export function endTour(done){
  if(!box) return;
  count(done?'tour_done':'tour_skip');
  lsSet('tour-done','1');
  document.removeEventListener('keydown',onKey,true);
  window.removeEventListener('resize',place); window.removeEventListener('scroll',place,{capture:true});
  box.remove(); box=null;
  if(openedSide&&mqPhone.matches) setSide(false);
  openedSide=false;
  if(lastFocus&&lastFocus.focus&&document.contains(lastFocus)) lastFocus.focus();
  setTimeout(askUsage,1200);
}

// bring the page to where the step's element lives, then light it up
function go(i){
  if(!box||i<0||i>=STEPS.length) return;
  var s=STEPS[i], from=step; step=i;
  var card=box.querySelector('.tour-card'); card.classList.add('busy');
  prepare(s,from).then(function(){ if(box&&step===i) paint(); },function(){ if(box&&step===i) paint(); });
}
function prepare(s,from){
  if(s.where!=='side'&&openedSide){ if(mqPhone.matches) setSide(false); openedSide=false; }
  if(s.where==='home'){
    var need=s.sample&&!sampleId();
    var p=need?addSampleBook().then(function(){ count('add_sample'); },function(){ toast('示例书没有载入，请检查网络后再试'); }):Promise.resolve();
    return p.then(function(){
      if(current!=='view:home'||need){ setKeepScrollOnce(current==='view:home'); show('view:home'); }
      return waitFor(s);
    });
  }
  if(s.where==='doc'){
    if(/^view:/.test(current)||!document.querySelector('#userdoc .pair')){
      var id=sampleId()||Object.keys(userDocs)[0];
      if(id&&current!==id) show(id);
    }
    return waitFor(s);
  }
  if(s.where==='side'){
    var shell=document.getElementById('shell');
    var closed=mqPhone.matches?!shell.classList.contains('drawer-open'):shell.classList.contains('side-closed');
    if(closed){ setSide(true); openedSide=true; }
    return waitFor(s).then(function(){ return new Promise(function(r){ setTimeout(r,260); }); });   // the drawer slides in
  }
  return Promise.resolve();
}
function sel(s){ return s.at?s.at.replace('{sample}',String(sampleId()||'').replace(/"/g,'')):null; }
function target(s){ var q=sel(s); if(!q) return null; var el=document.querySelector(q); return el&&el.getClientRects().length?el:null; }
function waitFor(s){
  if(!s.at) return Promise.resolve();
  return new Promise(function(res){
    var t0=Date.now();
    (function poll(){ if(target(s)||Date.now()-t0>4000) res(); else setTimeout(poll,80); })();
  });
}
function paint(){
  var s=STEPS[step], card=box.querySelector('.tour-card');
  card.classList.remove('busy');
  box.querySelector('.tour-n').textContent=step?step+' / '+(STEPS.length-1):'';
  box.querySelector('.tour-t').textContent=s.t;
  box.querySelector('.tour-b').textContent=s.b;
  var back=box.querySelector('.tour-back'), next=box.querySelector('.tour-next');
  back.hidden=step===0;
  next.textContent=step===0?'开始':s.last?'完成':(s.next||'下一步');
  box.querySelector('.tour-skip').textContent=step===0?'以后再说':'跳过引导';
  var el=target(s);
  if(el){
    var r=el.getBoundingClientRect();
    if(r.top<72||r.bottom>innerHeight-24) el.scrollIntoView({block:'center',behavior:'auto'});
  }
  place();
  next.focus();
}
// the light follows its element (scrolling, resizing); the card sits below it, or above when there is no room
function place(){
  if(!box) return;
  cancelAnimationFrame(raf);
  raf=requestAnimationFrame(function(){
    if(!box) return;
    var s=STEPS[step], el=target(s), hole=box.querySelector('.tour-hole'), card=box.querySelector('.tour-card');
    var cw=card.offsetWidth, ch=card.offsetHeight, x, y;
    box.classList.toggle('dim',!el);
    if(!el){
      hole.hidden=true;
      x=(innerWidth-cw)/2; y=Math.max(16,(innerHeight-ch)/2);
    }else{
      var r=el.getBoundingClientRect(), pad=6;
      // a very large element (the whole bookcase) is lit only where it is on screen
      var top=Math.max(8,r.top-pad), bottom=Math.min(innerHeight-8,r.bottom+pad);
      hole.hidden=false;
      hole.style.left=(r.left-pad)+'px'; hole.style.top=top+'px';
      hole.style.width=(r.width+pad*2)+'px'; hole.style.height=Math.max(0,bottom-top)+'px';
      x=Math.max(16,Math.min(innerWidth-cw-16,r.left+r.width/2-cw/2));
      if(bottom+12+ch<=innerHeight-16) y=bottom+12;
      else if(top-12-ch>=16) y=top-12-ch;
      else if(r.right+16+cw<=innerWidth-16){ x=r.right+16; y=Math.max(16,Math.min(innerHeight-ch-16,r.top)); }
      else y=innerHeight-ch-16;
    }
    card.style.left=Math.round(x)+'px'; card.style.top=Math.round(y)+'px';
  });
}

// ---------- anonymous usage counts: ask once ----------
export function askUsage(force){
  if(!(window.PTL&&PTL.accounts&&PTL.usage)) return;
  if(!force&&(PTL.usage.consent()||box||lsGet('tour-done','')!=='1')) return;
  var old=document.querySelector('.consent'); if(old) old.remove();
  var on=PTL.usage.consent()==='yes';
  var c=document.createElement('div'); c.className='consent'; c.setAttribute('role','dialog'); c.setAttribute('aria-labelledby','consent-t');
  c.innerHTML='<h2 class="consent-t" id="consent-t">帮这个网站变得更好？</h2>'+
    '<p class="consent-b">允许匿名统计后，只会把一些计数发给站长：访问次数、用了哪些功能、读了多少分钟。不会发送你是谁，也不会发送读物、标题、笔记或生词。随时可以在书柜页底部关掉。</p>'+
    (force?'<p class="consent-now">现在：'+(on?'已允许':'未允许')+'</p>':'')+
    '<div class="consent-act"><button type="button" class="btn ghost sm" data-u="no">'+(force&&on?'关闭统计':'不用了')+'</button><button type="button" class="btn primary sm" data-u="yes">'+(force&&on?'保持允许':'允许')+'</button></div>';
  document.body.appendChild(c);
  c.addEventListener('click',function(e){
    var b=e.target.closest('[data-u]'); if(!b) return;
    PTL.usage.set(b.dataset.u==='yes'); c.remove();
    if(current==='view:home'){ setKeepScrollOnce(true); show('view:home'); }
  });
  c.addEventListener('keydown',function(e){ if(e.key==='Escape'){ e.stopPropagation(); c.remove(); } });
  if(force) c.querySelector('[data-u="yes"]').focus();
}

window.addEventListener('ptl:tour',function(){ startTour(); });
window.addEventListener('ptl:ask-usage',function(){ askUsage(true); });
// the first visit: the tour starts by itself once the bookcase is on screen
export function tourAuto(){
  if(lsGet('tour-done','')==='1'){ setTimeout(askUsage,4000); return; }
  setTimeout(function(){
    if(lsGet('tour-done','')!=='1'&&current==='view:home'&&!document.querySelector('#modal:not([hidden]), .tour')) startTour();
  },700);
}
