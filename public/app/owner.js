// 站长统计: the anonymous usage counts (runtime/usage.js) summed over the visitors who agreed to them. Only the
// accounts with a Firebase record owners/<uid> can read them, so the sidebar shows this page only to them.
import './tour.js';
import { esc } from './util.js';
import { current } from './state.js';
import { renderNav } from './nav.js';
import { setKeepScrollOnce, show } from './show.js';
import { saveFile } from './views.js';
import { columns, day, tile } from './insights.js';
import { addDays, change, csvOf, duration, lastDays } from './lib/stats.js';
import { todayISO } from './study.js';

export var ownerOn=false;
var range=30, rows=null, loadP=null, loadErr='';
// what visitors did, in the order the page lists it
var ACTS=[['lookups','查词'],['words_added','收进生词本'],['reviews','复习生词'],['marks','标注'],['tts','听书'],['paras_learn','学模式里读的段落'],
  ['add_file','上传文件'],['add_url','导入网址'],['add_paste','粘贴文本'],['find_search','找资料搜索'],['add_find','找资料导入'],['add_sample','放上示例书'],
  ['view_library','打开文库'],['view_stats','打开学习数据']];
var SHARES=[['signed_in','已登录'],['ai','接入了 AI 服务'],['phone','手机或小屏幕'],['dark','暗色主题']];

function load(){
  if(!loadP){
    loadErr='';
    loadP=PTL.usage.read(addDays(todayISO(),-179)).then(function(r){ rows=r; return r; },function(e){
      loadP=null; loadErr=(e&&e.code==='permission-denied')?'这个账号没有读取权限。':'读不到统计数据，请检查网络后再试。'; throw e;
    });
  }
  return loadP;
}
// one row per day of the range, zeros where nobody came
function series(n){
  var by={}; (rows||[]).forEach(function(r){ by[r.d]=r; });
  return lastDays(todayISO(),n).map(function(d){ return Object.assign({d:d},by[d]||{}); });
}
function sum(list,k){ var t=0; list.forEach(function(r){ t+=r[k]||0; }); return t; }
function pct(a,b){ return b?Math.round(a/b*100)+'%':'—'; }
function delta(c){ return c.dir===0?'和上一段时间持平':c.pct==null?'上一段时间没有数据':(c.dir>0?'比上一段时间多 ':'比上一段时间少 ')+c.pct+'%'; }

export function viewOwner(pane){
  var h='<header class="dochead"><p class="eyebrow">Parallel Text Library</p><h1 class="dt">站长统计</h1>'+
    '<p class="dz">只统计同意匿名统计的访客，实际使用的人会更多。只有你能看到这一页。</p></header><div class="ins" id="own">';
  if(!rows){
    h+='<p class="ins-note">'+(loadErr?esc(loadErr)+' <button type="button" class="lnk" data-retry>重试</button>':'正在读取…')+'</p></div>';
    pane.innerHTML=h; pane.classList.add('wide');
    var rb=pane.querySelector('[data-retry]'); if(rb) rb.addEventListener('click',function(){ loadErr=''; viewOwner(pane); });
    if(!loadErr) load().then(redraw,redraw);
    return;
  }
  var all=series(range*2), cur=all.slice(range), prev=all.slice(0,range);
  var v=sum(cur,'visits'), nv=sum(cur,'visitors_new'), rm=sum(cur,'read_min'), pa=sum(cur,'paras');
  if(!sum(series(180),'visits')){
    h+='<div class="ins-empty"><p class="ins-empty-t">还没有统计数据</p><p class="ins-empty-s">访客同意匿名统计后，这里会出现访问次数、功能使用和阅读时间。</p></div></div>';
    pane.innerHTML=h; pane.classList.add('wide'); return;
  }
  var cv=change(v,sum(prev,'visits')), cn=change(nv,sum(prev,'visitors_new'));
  h+='<div class="ins-head own-range"><span class="ins-meta">最近 '+range+' 天，和之前 '+range+' 天相比</span>'+
    '<div class="seg ins-range" role="group" aria-label="时间范围"><button type="button" data-r="30">30 天</button><button type="button" data-r="90">90 天</button></div></div>';
  h+='<div class="ins-tiles">'+
    tile('访问',v+' <small>次</small>',esc(delta(cv)),cv.dir<0?'down':'')+
    tile('新访客',nv+' <small>人</small>',esc(delta(cn)),cn.dir<0?'down':'')+
    tile('阅读时间',esc(duration(rm*60)),v?'平均每次访问 '+Math.round(rm/v)+' 分钟':'—')+
    tile('读过的段落',pa+' <small>段</small>',sum(cur,'paras_learn')?'其中学模式 '+sum(cur,'paras_learn')+' 段':'没有人用学模式')+
  '</div>';
  h+='<section class="ins-card ins-main"><div class="ins-head"><h2>每天的访问</h2></div><div class="ins-chart" id="own-daily"></div>'+
    '<p class="ins-note">绿色是本周。<button type="button" class="lnk" data-table>显示数据表</button></p><div class="ins-tablewrap" id="own-table" hidden></div></section>';
  var acts=ACTS.map(function(a){ return {k:a[0],label:a[1],n:sum(cur,a[0])}; }).sort(function(a,b){ return b.n-a.n; });
  var amax=Math.max(1,acts[0].n);
  var ts=sum(cur,'tour_start'), td=sum(cur,'tour_done'), tk=sum(cur,'tour_skip');
  h+='<div class="ins-row">'+
    '<section class="ins-card"><div class="ins-head"><h2>功能使用</h2><span class="ins-meta">次数</span></div><ul class="ins-list">'+
      acts.map(function(a){ return '<li><span>'+esc(a.label)+'</span><span class="ins-bar"><span style="width:'+Math.round(a.n/amax*100)+'%"></span></span><span class="num">'+a.n+'</span></li>'; }).join('')+'</ul></section>'+
    '<div class="own-col">'+
    '<section class="ins-card"><div class="ins-head"><h2>访客</h2><span class="ins-meta">占访问次数</span></div><ul class="ins-list">'+
      SHARES.map(function(x){ var n=sum(cur,x[0]); return '<li><span>'+x[1]+'</span><span class="ins-bar"><span style="width:'+(v?Math.round(n/v*100):0)+'%"></span></span><span class="num">'+pct(n,v)+'</span></li>'; }).join('')+'</ul></section>'+
    '<section class="ins-card"><div class="ins-head"><h2>新手引导</h2></div><ul class="ins-list">'+
      '<li><span>开始</span><span class="num">'+ts+'</span></li><li><span>看完</span><span class="num">'+td+'</span></li><li><span>中途跳过</span><span class="num">'+tk+'</span></li>'+
      '<li><span>看完的比例</span><span class="num">'+pct(td,ts)+'</span></li></ul></section></div>'+
  '</div>';
  h+='<p class="ins-foot"><button type="button" class="btn ghost sm" data-csv>导出每日数据（CSV）</button></p></div>';
  pane.innerHTML=h; pane.classList.add('wide');
  wire(pane);
  requestAnimationFrame(function(){ paint(pane); });
}
function paint(pane){
  var box=pane.querySelector('#own-daily'); if(!box) return;
  var list=series(range), monday=addDays(todayISO(),-((new Date().getDay()+6)%7));
  columns(box,list,{value:function(r){ return r.visits||0; },unit:' 次',hot:function(r){ return r.d>=monday; },
    tip:function(r){ return [(r.visits||0)+' 次访问',day(r.d)+(r.read_min?' · 读了 '+duration(r.read_min*60):'')]; },aria:'过去 '+range+' 天每天的访问次数'});
  var tb=pane.querySelector('#own-table');
  if(tb) tb.innerHTML='<table class="ins-table"><thead><tr><th>日期</th><th class="num">访问</th><th class="num">新访客</th><th class="num">阅读时间</th><th class="num">段落</th></tr></thead><tbody>'+
    list.slice().reverse().filter(function(r){ return r.visits; }).map(function(r){ return '<tr><td>'+esc(day(r.d))+'</td><td class="num">'+(r.visits||0)+'</td><td class="num">'+(r.visitors_new||0)+'</td><td class="num">'+esc(duration((r.read_min||0)*60))+'</td><td class="num">'+(r.paras||0)+'</td></tr>'; }).join('')+'</tbody></table>';
}
function wire(pane){
  var rr=pane.querySelectorAll('.ins-range button');
  [].slice.call(rr).forEach(function(b){
    b.classList.toggle('on',+b.dataset.r===range); b.setAttribute('aria-pressed',+b.dataset.r===range?'true':'false');
    b.addEventListener('click',function(){ range=+b.dataset.r; viewOwner(pane); });
  });
  var tb=pane.querySelector('[data-table]');
  if(tb) tb.addEventListener('click',function(){ var t=pane.querySelector('#own-table'); t.hidden=!t.hidden; tb.textContent=t.hidden?'显示数据表':'隐藏数据表'; });
  var csv=pane.querySelector('[data-csv]');
  if(csv) csv.addEventListener('click',function(){
    var keys=PTL.usage.keys, list=series(180).filter(function(r){ return r.visits; });
    saveFile('usage-'+todayISO()+'.csv',csvOf(['date'].concat(keys),list.map(function(r){ var o={date:r.d}; keys.forEach(function(k){ o[k]=r[k]||0; }); return o; })));
  });
}
function redraw(){ if(current==='view:owner'){ setKeepScrollOnce(true); show('view:owner'); } }

// is the signed-in account an owner? then the sidebar gets the page
if(window.PTL&&PTL.usage&&PTL.user&&PTL.user()){
  PTL.usage.owner().then(function(yes){ if(yes){ ownerOn=true; renderNav(); if(current==='view:owner') redraw(); } });
}
var rz=0;
window.addEventListener('resize',function(){ if(current!=='view:owner') return; clearTimeout(rz); rz=setTimeout(function(){ var p=document.getElementById('viewpane'); if(p&&p.querySelector('#own-daily')) paint(p); },150); });
