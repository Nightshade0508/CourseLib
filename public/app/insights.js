// 学习数据: the reader's own figures — reading time, paragraphs, how often they managed without the Chinese,
// 生词本 progress, and every document's share. Computed in this browser from what the app already keeps
// (lib/stats.js does the arithmetic); nothing is sent anywhere.
import './library.js';
import { esc, lsGet } from './util.js';
import { current, docsIn, folderList, userDocs } from './state.js';
import { show } from './show.js';
import { marks } from './annotations.js';
import { vocab } from './vocab.js';
import { saveFile } from './views.js';
import { progress, readLog } from './progress.js';
import { todayISO } from './study.js';
import {
  addDays, change, daily, docTable, duration, sourceMix, streak, toCSV, vocabSummary, weekly,
} from './lib/stats.js';

var KIND={pdf:'PDF',docx:'Word',url:'网页文章',paste:'粘贴的文本',text:'文本文件',find:'开放论文',book:'公版书',sample:'示例书',builtin:'内置读物'};
var MARKS={h:'高亮',u:'下划线',b:'加粗',n:'笔记'};
var range=30;

function learnDays(){ try{ var s=JSON.parse(lsGet('learn-stats','null')); return s&&s.days||{}; }catch(e){ return {}; } }
function allDocs(){
  var out=[];
  folderList().forEach(function(f){ docsIn(f.id).forEach(function(d){
    var u=userDocs[d.id];
    out.push({id:d.id,title:d.title,folder:f.code,kind:u?((u.src&&u.src.kind)||'pdf'):'builtin'});
  }); });
  return out;
}
function fmtPct(p){ return p==null?'—':Math.round(p*100)+'%'; }
function delta(c,unit){
  if(c.pct==null) return c.dir>0?'上周没有':'';
  var s=c.pct>0?'+'+c.pct+'%':c.pct+'%';
  return s+' '+(unit||'比上周');
}
export function tile(label,value,sub,cls){ return '<div class="ins-tile"><p class="ins-l">'+esc(label)+'</p><p class="ins-v">'+value+'</p><p class="ins-s'+(cls?' '+cls:'')+'">'+sub+'</p></div>'; }
export function day(d){ var p=d.split('-'); return (+p[1])+'月'+(+p[2])+'日'; }
function short(d){ var p=d.split('-'); return (+p[1])+'/'+(+p[2]); }

export function viewStats(pane){
  var today=todayISO(), ld=learnDays(), rl=readLog;
  var weeks=weekly(rl,ld,today,12), w=weeks[11], pw=weeks[10];
  var vs=vocabSummary(vocab,Date.now(),today), docs=allDocs(), table=docTable(docs,progress,rl);
  var any=table.some(function(r){ return r.sec>0; })||Object.keys(ld).length>0||vs.total>0;
  var st=streak(rl,ld,today);
  var h='<header class="dochead"><p class="eyebrow">Parallel Text Library</p><h1 class="dt">学习数据</h1>'+
    '<p class="dz">根据这台设备上的阅读记录计算'+(window.PTL&&PTL.user&&PTL.user()?'，并随账号同步':'')+'，不会发给任何人</p></header>';
  h+='<div class="ins">';
  if(!any){
    h+='<div class="ins-empty"><p class="ins-empty-t">还没有阅读记录</p><p class="ins-empty-s">打开一篇读物读一会儿，这里就会出现你的阅读时间、读过的段落、生词复习进度等数据。</p>'+
      '<button type="button" class="btn primary sm" data-go="view:home">去书柜挑一本</button></div></div>';
    pane.innerHTML=h; pane.classList.add('wide'); wire(pane); return;
  }
  var cs=change(w.sec,pw.sec), cp=change(w.paras,pw.paras);
  h+='<div class="ins-tiles">'+
    tile('本周阅读',esc(duration(w.sec)),esc(delta(cs))+(st?' · 连续 '+st+' 天':''),cs.dir<0?'down':'')+
    tile('本周读过',w.paras+' <small>段</small>',esc(delta(cp)),cp.dir<0?'down':'')+
    tile('不看中文读懂',fmtPct(w.rate),w.rate==null?'本周还没用「学」模式':'学模式里的段落 · 上周 '+fmtPct(pw.rate))+
    tile('生词本',vs.total+' <small>个</small>','本周新增 '+vs.addedWeek+' · 已掌握 '+vs.mastered)+
  '</div>';
  // main chart: reading time per day
  h+='<section class="ins-card ins-main"><div class="ins-head"><h2>每天的阅读时间</h2>'+
    '<div class="seg ins-range" role="group" aria-label="时间范围"><button type="button" data-r="30">30 天</button><button type="button" data-r="90">90 天</button></div></div>'+
    '<div class="ins-chart" id="ins-daily"></div>'+
    '<p class="ins-note">绿色是本周。<button type="button" class="lnk" data-table>显示数据表</button></p><div class="ins-tablewrap" id="ins-daily-table" hidden></div></section>';
  // the week-by-week share without Chinese, and 生词本
  h+='<div class="ins-row">'+
    '<section class="ins-card"><div class="ins-head"><h2>不看中文读懂的比例</h2><span class="ins-meta">每周 · 只算「学」模式里读的段落</span></div><div class="ins-chart" id="ins-rate"></div></section>'+
    '<section class="ins-card"><div class="ins-head"><h2>生词复习进度</h2><span class="ins-meta">'+vs.total+' 个词</span></div><div id="ins-vocab"></div></section>'+
  '</div>';
  // documents
  var top=table.slice(0,8);
  h+='<section class="ins-card"><div class="ins-head"><h2>各篇读物</h2><span class="ins-meta">按阅读时间排序</span></div>'+
    '<table class="ins-table"><thead><tr><th>读物</th><th class="num">阅读时间</th><th class="num">进度</th><th class="num">最近阅读</th></tr></thead><tbody>'+
    top.map(function(r){ return '<tr><td><button type="button" class="lnk ins-doc" data-go="'+esc(r.id)+'">'+esc(r.title)+'</button><span class="ins-f">'+esc(r.folder)+'</span></td>'+
      '<td class="num">'+(r.sec?esc(duration(r.sec)):'—')+'</td><td class="num"><span class="ins-bar"><span style="width:'+r.pct+'%"></span></span>'+r.pct+'%</td><td class="num">'+(r.last?esc(day(r.last)):'—')+'</td></tr>'; }).join('')+
    '</tbody></table>'+(table.length>top.length?'<p class="ins-note">另外还有 '+(table.length-top.length)+' 篇，可在<button type="button" class="lnk" data-go="view:library">文库</button>查看。</p>':'')+'</section>';
  // sources, annotations, AI use
  var mix=sourceMix(docs), mmax=mix.length?mix[0].n:1, mk={};
  Object.keys(marks).forEach(function(k){ var t=(marks[k]||{}).t; if(MARKS[t]) mk[t]=(mk[t]||0)+1; });
  var usage={}; try{ usage=JSON.parse(localStorage.getItem('ptl-usage')||'{}')||{}; }catch(e){}
  var tok=0; Object.keys(usage).forEach(function(k){ tok+=(usage[k].in||0)+(usage[k].out||0); });
  h+='<div class="ins-row ins-row3">'+
    '<section class="ins-card"><div class="ins-head"><h2>读物来源</h2></div><ul class="ins-list">'+mix.map(function(x){ return '<li><span>'+esc(KIND[x.kind]||x.kind)+'</span><span class="ins-bar"><span style="width:'+Math.round(x.n/mmax*100)+'%"></span></span><span class="num">'+x.n+'</span></li>'; }).join('')+'</ul></section>'+
    '<section class="ins-card"><div class="ins-head"><h2>标注</h2></div><ul class="ins-list">'+Object.keys(MARKS).map(function(t){ return '<li><span>'+MARKS[t]+'</span><span class="num">'+(mk[t]||0)+'</span></li>'; }).join('')+'</ul></section>'+
    '<section class="ins-card"><div class="ins-head"><h2>AI 用量</h2><span class="ins-meta">这台设备</span></div><p class="ins-big">'+(tok>=1e4?(tok/1e4).toFixed(1)+' 万':tok)+' <small>tokens</small></p><p class="ins-note">翻译、查词、解释和学习卡片用掉的输入加输出。费用以 AI 服务的账单为准。</p></section>'+
  '</div>';
  h+='<p class="ins-foot"><button type="button" class="btn ghost sm" data-csv>导出每日数据（CSV）</button></p></div>';
  pane.innerHTML=h; pane.classList.add('wide');
  wire(pane);
  // the view is shown right after it is rendered: draw the charts once it has its real width
  requestAnimationFrame(function(){ paintCharts(pane,ld,vs,weeks); });
}
function wire(pane){
  [].slice.call(pane.querySelectorAll('[data-go]')).forEach(function(b){ b.addEventListener('click',function(){ show(b.dataset.go); }); });
  var rr=pane.querySelectorAll('.ins-range button');
  [].slice.call(rr).forEach(function(b){
    b.classList.toggle('on',+b.dataset.r===range); b.setAttribute('aria-pressed',+b.dataset.r===range?'true':'false');
    b.addEventListener('click',function(){ range=+b.dataset.r; [].slice.call(rr).forEach(function(x){ x.classList.toggle('on',x===b); x.setAttribute('aria-pressed',x===b?'true':'false'); }); paintDaily(pane,learnDays()); });
  });
  var tb=pane.querySelector('[data-table]');
  if(tb) tb.addEventListener('click',function(){ var t=pane.querySelector('#ins-daily-table'); t.hidden=!t.hidden; tb.textContent=t.hidden?'显示数据表':'隐藏数据表'; });
  var csv=pane.querySelector('[data-csv]');
  if(csv) csv.addEventListener('click',function(){ saveFile('reading-data-'+todayISO()+'.csv',toCSV(daily(readLog,learnDays(),todayISO(),400).filter(function(r){ return r.sec||r.paras; }))); });
}

// ---------- charts (inline SVG; one accent, hairline grid, tooltips on hover and focus) ----------
var SVGNS='http://www.w3.org/2000/svg';
function node(tag,attrs){ var n=document.createElementNS(SVGNS,tag); for(var k in attrs) n.setAttribute(k,attrs[k]); return n; }
function niceMax(v){ if(v<=5) return 5; var p=Math.pow(10,Math.floor(Math.log10(v))), m=v/p; return (m<=2?2:m<=5?5:10)*p; }
function tipFor(box){
  var t=box.querySelector('.ch-tip'); if(t) return t;
  t=document.createElement('div'); t.className='ch-tip'; t.setAttribute('role','status'); t.hidden=true; box.appendChild(t); return t;
}
function showTip(box,x,y,lines){
  var t=tipFor(box); t.textContent='';
  lines.forEach(function(l,i){ var p=document.createElement(i?'span':'b'); p.textContent=l; t.appendChild(p); });
  t.hidden=false;
  var bw=box.clientWidth, tw=t.offsetWidth;
  t.style.left=Math.max(0,Math.min(bw-tw,x-tw/2))+'px'; t.style.top=Math.max(0,y-t.offsetHeight-8)+'px';
}
function hideTip(box){ var t=box.querySelector('.ch-tip'); if(t) t.hidden=true; }
function paintCharts(pane,ld,vs,weeks){ paintDaily(pane,ld); paintRate(pane,weeks); paintVocab(pane,vs); }

function paintDaily(pane,ld){
  var box=pane.querySelector('#ins-daily'); if(!box) return;
  var rows=daily(readLog,ld,todayISO(),range), monday=addDays(todayISO(),-((new Date().getDay()+6)%7));
  columns(box,rows,{value:function(r){ return r.sec/60; },unit:' 分',hot:function(r){ return r.d>=monday; },
    tip:function(r){ return [r.sec?duration(r.sec):'没有阅读',day(r.d)+(r.paras?' · 读了 '+r.paras+' 段':'')]; },
    aria:'过去 '+range+' 天每天的阅读分钟数'});
  var tb=pane.querySelector('#ins-daily-table');
  if(tb) tb.innerHTML='<table class="ins-table"><thead><tr><th>日期</th><th class="num">阅读时间</th><th class="num">段落</th><th class="num">学模式里不看中文</th></tr></thead><tbody>'+
    rows.slice().reverse().filter(function(r){ return r.sec||r.paras; }).map(function(r){ return '<tr><td>'+esc(day(r.d))+'</td><td class="num">'+esc(duration(r.sec))+'</td><td class="num">'+r.paras+'</td><td class="num">'+(r.learn?r.alone+' / '+r.learn:'—')+'</td></tr>'; }).join('')+'</tbody></table>';
}
// A column chart, one bar per day, rounded at the data end. rows: [{d:'YYYY-MM-DD', …}];
// opts: value(r) → number, unit (axis suffix), hot(r) → accent bar, tip(r) → [first line, second line], aria.
export function columns(box,rows,opts){
  if(!box.clientWidth) return;
  var W=box.clientWidth, H=240, L=40, R=8, T=12, B=28, pw=W-L-R, ph=H-T-B;
  var vals=rows.map(opts.value), maxV=niceMax(Math.max.apply(null,vals)||0);
  var svg=node('svg',{viewBox:'0 0 '+W+' '+H,width:W,height:H,role:'img','aria-label':opts.aria});
  for(var i=0;i<=4;i++){
    var v=maxV*i/4, y=T+ph-ph*i/4;
    svg.appendChild(node('line',{x1:L,x2:W-R,y1:y,y2:y,class:'ch-grid'}));
    var tx=node('text',{x:L-8,y:y+4,class:'ch-axis','text-anchor':'end'}); tx.textContent=Math.round(v)+(i===4?(opts.unit||''):''); svg.appendChild(tx);
  }
  var slot=pw/rows.length, bw=Math.max(2,Math.min(24,slot-2));
  rows.forEach(function(r,k){
    var val=vals[k], bh=val?Math.max(2,ph*val/maxV):0, x=L+k*slot+(slot-bw)/2, y=T+ph-bh;
    if(bh){
      var rad=Math.min(4,bw/2,bh);
      // rounded at the data end, square at the baseline
      svg.appendChild(node('path',{d:'M'+x+','+(T+ph)+'V'+(y+rad)+'Q'+x+','+y+' '+(x+rad)+','+y+'H'+(x+bw-rad)+'Q'+(x+bw)+','+y+' '+(x+bw)+','+(y+rad)+'V'+(T+ph)+'Z',class:'ch-bar'+(opts.hot&&opts.hot(r)?' now':'')}));
    }
    var hit=node('rect',{x:L+k*slot,y:T,width:slot,height:ph,class:'ch-hit',tabindex:'-1'});
    hit.addEventListener('pointerenter',function(){ showTip(box,L+k*slot+slot/2,y,opts.tip(r)); });
    svg.appendChild(hit);
    if(rows.length<=31?(k%7===rows.length%7||k===rows.length-1):(k%14===rows.length%14||k===rows.length-1)){
      var lb=node('text',{x:L+k*slot+slot/2,y:H-8,class:'ch-axis','text-anchor':'middle'}); lb.textContent=k===rows.length-1?'今天':short(r.d); svg.appendChild(lb);
    }
  });
  svg.appendChild(node('line',{x1:L,x2:W-R,y1:T+ph,y2:T+ph,class:'ch-base'}));
  svg.addEventListener('pointerleave',function(){ hideTip(box); });
  box.textContent=''; box.appendChild(svg);
}
function paintRate(pane,weeks){
  var box=pane.querySelector('#ins-rate'); if(!box) return;
  var pts=weeks.map(function(w,i){ return {i:i,w:w.w,v:w.rate,n:w.learn}; }), have=pts.filter(function(p){ return p.v!=null; });
  if(!have.length){ box.innerHTML='<p class="ins-none">打开工具栏的「学」，读一会儿，这里会显示每周有多少段你没看中文就读懂了。</p>'; return; }
  if(!box.clientWidth) return;
  var W=box.clientWidth, H=180, L=40, R=44, T=12, B=24, pw=W-L-R, ph=H-T-B;
  var svg=node('svg',{viewBox:'0 0 '+W+' '+H,width:W,height:H,role:'img','aria-label':'每周不看中文读懂的比例'});
  [0,50,100].forEach(function(v){ var y=T+ph-ph*v/100; svg.appendChild(node('line',{x1:L,x2:W-R,y1:y,y2:y,class:'ch-grid'})); var t=node('text',{x:L-8,y:y+4,class:'ch-axis','text-anchor':'end'}); t.textContent=v+'%'; svg.appendChild(t); });
  function X(i){ return L+pw*i/(pts.length-1); } function Y(v){ return T+ph-ph*v; }
  var d='', pen=false;
  pts.forEach(function(p){ if(p.v==null){ pen=false; return; } d+=(pen?'L':'M')+X(p.i).toFixed(1)+','+Y(p.v).toFixed(1); pen=true; });
  svg.appendChild(node('path',{d:d,class:'ch-line'}));
  var last=have[have.length-1];
  svg.appendChild(node('circle',{cx:X(last.i),cy:Y(last.v),r:4,class:'ch-dot'}));
  var lt=node('text',{x:X(last.i)+8,y:Y(last.v)+4,class:'ch-val'}); lt.textContent=Math.round(last.v*100)+'%'; svg.appendChild(lt);
  [0,pts.length-1].forEach(function(i){ var t=node('text',{x:X(i),y:H-6,class:'ch-axis','text-anchor':i?'end':'start'}); t.textContent=i?'本周':'12 周前'; svg.appendChild(t); });
  var cross=node('line',{x1:0,x2:0,y1:T,y2:T+ph,class:'ch-cross'}); cross.style.visibility='hidden'; svg.appendChild(cross);
  var hit=node('rect',{x:L,y:T,width:pw,height:ph,class:'ch-hit'});
  hit.addEventListener('pointermove',function(e){
    var r=svg.getBoundingClientRect(), x=(e.clientX-r.left)*(W/r.width), i=Math.max(0,Math.min(pts.length-1,Math.round((x-L)/pw*(pts.length-1)))), p=pts[i];
    cross.setAttribute('x1',X(i)); cross.setAttribute('x2',X(i)); cross.style.visibility='visible';
    showTip(box,X(i)*(r.width/W),p.v==null?T+ph/2:Y(p.v),[p.v==null?'这周没用「学」模式':Math.round(p.v*100)+'%',day(p.w)+' 那周'+(p.n?' · '+p.n+' 段':'')]);
  });
  hit.addEventListener('pointerleave',function(){ cross.style.visibility='hidden'; hideTip(box); });
  svg.appendChild(hit);
  box.textContent=''; box.appendChild(svg);
}
function paintVocab(pane,vs){
  var box=pane.querySelector('#ins-vocab'); if(!box) return;
  if(!vs.total){ box.innerHTML='<p class="ins-none">阅读时双击英文单词，查到的词可以加入生词本，按间隔复习。</p>'; return; }
  var h='<div class="seg-bar" role="img" aria-label="'+vs.boxes.map(function(b){ return b.label+' '+b.n; }).join('，')+'">';
  vs.boxes.forEach(function(b,i){ if(!b.n) return; var pct=Math.round(b.n/vs.total*100); h+='<span class="sb-part s'+i+'" style="flex:'+b.n+'" title="'+esc(b.label)+' '+b.n+' 个（'+pct+'%）">'+(pct>=12?b.n:'')+'</span>'; });
  h+='</div><ul class="ins-legend">'+vs.boxes.map(function(b,i){ return '<li><span class="sw s'+i+'"></span>'+esc(b.label)+'</li>'; }).join('')+'</ul>';
  h+='<p class="ins-sub">接下来 7 天要复习</p><ol class="ins-due">'+vs.due.map(function(x,i){ return '<li><span>'+(i?short(x.d):'今天')+'</span><span class="num">'+x.n+'</span></li>'; }).join('')+'</ol>';
  if(vs.dueNow) h+='<p><button type="button" class="btn ghost sm" data-go="view:vocab">现在复习 '+vs.dueNow+' 个</button></p>';
  box.innerHTML=h;
  [].slice.call(box.querySelectorAll('[data-go]')).forEach(function(b){ b.addEventListener('click',function(){ show(b.dataset.go); }); });
}
var rz=0;
window.addEventListener('resize',function(){ if(current!=='view:stats') return; clearTimeout(rz); rz=setTimeout(function(){ var p=document.getElementById('viewpane'); if(p&&p.querySelector('.ins')) paintCharts(p,learnDays(),vocabSummary(vocab,Date.now(),todayISO()),weekly(readLog,learnDays(),todayISO(),12)); },150); });
