// 首页: the reader's bookcase. One shelf per folder, one book per document — spine title, a progress line along
// the spine, a card with the details on hover. Click a book to read it, drag it to another shelf to move it,
// use the empty slot at the end of a shelf to add one there.
import './insights.js';
import { count, esc, lsGet } from './util.js';
import { current, db, docsIn, folderList, userDocs } from './state.js';
import { setKeepScrollOnce, show } from './show.js';
import { docMenu, folderMenu, newFolder, slug } from './db-actions.js';
import { moveDocTo } from './organize.js';
import { pdfJobs, pdfMem } from './pdf-extract.js';
import { docMeta, toast } from './citations.js';
import { storageNote } from './views.js';
import { vocab } from './vocab.js';
import { progress, readLog } from './progress.js';
import { todayISO } from './study.js';
import { addDoc } from './add-doc.js';
import { doneCount, layoutChunks, saveAllChunks } from './doc-store.js';
import { duration, vocabSummary, weekly } from './lib/stats.js';

// book cloth: muted library bindings, each with the foil colour that reads on it
var CLOTH=[['#6E2E2B','#F1E3C6'],['#23344F','#E8DDBE'],['#2F4A3A','#EADFC2'],['#8C6A2E','#FBF3DE'],['#4A5560','#EFE6CF'],
  ['#4E3550','#EEE2C8'],['#C9B48A','#2B2418'],['#2E5A5A','#EDE3C9'],['#8A4B34','#F6EAD0'],['#5C5F38','#F2E8CB'],['#D8CDB8','#2B2418'],['#1F2A26','#D9C9A0']];
function hash(s){ var h=2166136261; for(var i=0;i<s.length;i++){ h^=s.charCodeAt(i); h=Math.imul(h,16777619); } return h>>>0; }
var KIND={pdf:'PDF',docx:'Word',url:'网页文章',paste:'粘贴的文本',text:'文本文件',find:'开放论文',book:'公版书',sample:'示例书'};

function lastRead(){ var best=null; Object.keys(progress).forEach(function(id){ var p=progress[id]; if(p&&p.at&&!p.done&&(!best||p.at>progress[best].at)&&docMeta(id).title!==id) best=id; }); return best; }
function lastDay(id){ var d=''; Object.keys(readLog).forEach(function(k){ if(readLog[k][id]&&k>d) d=k; }); return d; }

function book(d){
  var h=hash(d.id), c=CLOTH[h%CLOTH.length], u=userDocs[d.id]||{}, p=progress[d.id]||{}, pct=p.done?100:Math.round(p.pct||0);
  var n=u.n||40, w=Math.round(30+Math.min(30,Math.log2(n+1)*4)), hh=168+(h>>>8)%36;
  var busy=pdfJobs[d.id]&&pdfJobs[d.id].running;
  var label=d.title+(pct?'，已读 '+pct+'%':'')+(busy?'，翻译中':'');
  return '<div class="bk-slot"><button type="button" class="book'+(p.done?' done':'')+(busy?' busy':'')+'" data-doc="'+esc(d.id)+'" draggable="true" aria-label="'+esc(label)+'" '+
    'style="--w:'+w+'px;--h:'+hh+'px;--c:'+c[0]+';--ink:'+c[1]+';--p:'+pct+'%">'+
    '<span class="bk-band"></span><span class="bk-t">'+esc(d.title)+'</span><span class="bk-band low"></span><span class="bk-p"></span></button></div>';
}
function shelf(f,docs){
  return '<section class="shelf" data-folder="'+esc(f.id)+'" aria-label="'+esc(f.code)+'">'+
    '<header class="shelf-label"><span class="sl-code">'+esc(f.code)+'</span>'+(f.name?'<span class="sl-name">'+esc(f.name)+'</span>':'')+
      '<span class="sl-n">'+docs.length+' 本</span><button type="button" class="icon-btn sl-more" data-fmenu="'+esc(f.id)+'" title="书架操作" aria-label="书架操作"><svg class="ic" aria-hidden="true"><use href="#i-more"></use></svg></button></header>'+
    '<div class="shelf-row" data-folder="'+esc(f.id)+'">'+docs.map(book).join('')+
      '<div class="bk-slot"><button type="button" class="book-add" data-add="'+esc(f.id)+'" aria-label="在「'+esc(f.code)+'」添加读物" title="在这层添加读物"><svg class="ic" aria-hidden="true"><use href="#i-plus"></use></svg></button></div>'+
    '</div></section>';
}

// the sample book: Bacon's "Of Studies" (public domain) with an original Chinese translation, already
// translated, so it works with no AI service and no download. It is an ordinary document: it can be deleted.
export function sampleId(){ var id=null; Object.keys(userDocs).forEach(function(k){ if((userDocs[k].src||{}).kind==='sample') id=k; }); return id; }
export function addSampleBook(){
  var have=sampleId(); if(have) return Promise.resolve(have);
  if(!db) return Promise.reject({code:'no_db'});
  return fetch(new URL('samples/of-studies.json',document.baseURI).href).then(function(r){
    if(!r.ok) throw new Error('HTTP '+r.status); return r.json();
  }).then(function(j){
    var fl=folderList(), f=fl.filter(function(x){ return x.id==='mine'; })[0]||fl[0];
    var id=slug(j.title).slice(0,60), data={items:j.items}, dc;
    layoutChunks(data); pdfMem[id]=data; dc=doneCount(data);
    var meta={title:j.title,zh:j.zh,author:j.author,mla:j.mla,citeA:j.citeA,folder:f?f.id:'mine',format:'pdf',status:'done',n:dc[1],done:dc[0],
      tier:'free',src:{name:'of-studies.json',kind:'sample'},order:Date.now()/1e6,created:new Date().toISOString(),beat:Date.now(),renamed:true,named:true,glossary:[]};
    // the chunks first, so the shelf never shows a book whose text is not there yet
    return saveAllChunks(id,data).then(function(){ userDocs[id]=meta; return db.doc('docs/'+id).set(meta); }).then(function(){ return id; });
  });
}

export function viewShelf(pane){
  var folders=folderList(), shelves=folders.map(function(f){ return {f:f,docs:docsIn(f.id)}; });
  var total=0; shelves.forEach(function(s){ total+=s.docs.length; });
  var today=todayISO(), wk=weekly(readLog,(function(){ try{ return (JSON.parse(lsGet('learn-stats','null'))||{}).days||{}; }catch(e){ return {}; } })(),today,1)[0];
  var due=vocabSummary(vocab,Date.now(),today).dueNow, last=lastRead();
  var facts=[total+' 本读物'];
  if(wk.sec) facts.push('本周读了 '+duration(wk.sec));
  if(due) facts.push(due+' 个生词待复习');
  var h='<header class="dochead home-head"><p class="eyebrow">Parallel Text Library</p><h1 class="dt">我的书柜</h1>'+
    '<p class="dz">'+(total?esc(facts.join(' · ')):'把英文读物放上书架，逐段中英对照精读')+'</p>'+
    '<div class="home-act"><button type="button" class="btn primary" data-add=""><svg class="ic" aria-hidden="true"><use href="#i-plus"></use></svg><span>添加读物</span></button>'+
    (last?'<button type="button" class="btn ghost" data-open="'+esc(last)+'">继续读 '+esc(docMeta(last).title)+'</button>':'')+
    (due?'<button type="button" class="btn ghost" data-open="view:vocab">复习生词</button>':'')+
    (total||sampleId()?'':'<button type="button" class="btn ghost" data-sample>放一本示例书</button>')+'</div></header>';
  h+='<div class="case" role="region" aria-label="书柜">'+shelves.map(function(s){ return shelf(s.f,s.docs); }).join('')+
    '<button type="button" class="shelf-new" data-newshelf><svg class="ic" aria-hidden="true"><use href="#i-plus"></use></svg><span>新建书架</span></button></div>';
  h+='<p class="home-note">'+storageNote()+' <button type="button" class="lnk" data-tour>重看新手引导</button>'+
    (window.PTL&&PTL.accounts&&PTL.usage?' · <button type="button" class="lnk" data-usage>匿名统计：'+(PTL.usage.consent()==='yes'?'已允许':'未允许')+'</button>':'')+'</p>';
  pane.innerHTML=h; pane.classList.add('wide'); shownSig=signature();
  wire(pane);
}

// redraw the bookcase when what it shows has changed (runs whenever the sidebar is redrawn)
var shownSig='';
function signature(){
  return folderList().map(function(f){
    return f.id+'|'+(f.code||'')+'|'+(f.name||'')+':'+docsIn(f.id).map(function(d){ var p=progress[d.id]||{}; return d.id+'|'+(d.title||'')+'|'+(p.done?100:Math.round(p.pct||0))+'|'+(pdfJobs[d.id]&&pdfJobs[d.id].running?1:0); }).join(',');
  }).join(';');
}
export function refreshShelf(){
  var pane=document.getElementById('viewpane');
  if(current!=='view:home'||!pane||pane.hidden||!pane.querySelector('.case')||document.querySelector('.book.lifted')) return;
  if(signature()===shownSig) return;
  setKeepScrollOnce(true); show('view:home');
}

function card(btn){
  var id=btn.dataset.doc, m=docMeta(id), u=userDocs[id]||{}, p=progress[id]||{}, pct=p.done?100:Math.round(p.pct||0), ld=lastDay(id);
  var c=document.querySelector('.bk-card'); if(!c){ c=document.createElement('div'); c.className='bk-card'; c.setAttribute('role','tooltip'); document.body.appendChild(c); }
  var rows=[];
  if(m.author) rows.push(m.author);
  rows.push((KIND[(u.src||{}).kind]||(u.format==='pdf'?'PDF':'内置读物'))+(u.tier?' · '+(u.tier==='free'?'免费翻译':'AI 翻译'):''));
  c.innerHTML='<p class="bc-t"></p>'+(m.zh?'<p class="bc-z"></p>':'')+'<p class="bc-m"></p><p class="bc-p"><span class="bc-bar"><span style="width:'+pct+'%"></span></span><span>'+(p.done?'已读完':pct?'已读 '+pct+'%':'还没开始读')+'</span></p>';
  c.querySelector('.bc-t').textContent=m.title;
  if(m.zh) c.querySelector('.bc-z').textContent=m.zh;
  c.querySelector('.bc-m').textContent=rows.join(' · ')+(ld?' · 最近 '+(+ld.slice(5,7))+'月'+(+ld.slice(8))+'日':'');
  var r=btn.getBoundingClientRect(); c.hidden=false;
  var x=Math.max(8,Math.min(innerWidth-c.offsetWidth-8,r.left+r.width/2-c.offsetWidth/2)), y=r.top-c.offsetHeight-12;
  if(y<8) y=r.bottom+12;
  c.style.left=x+'px'; c.style.top=y+'px';
}
function hideCard(){ var c=document.querySelector('.bk-card'); if(c) c.hidden=true; }

var dragId=null;
function wire(pane){
  // #viewpane outlives every redraw: its own listeners go on once, and act only while it shows the bookcase
  if(!pane.dataset.shelfWired){ pane.dataset.shelfWired='1'; wirePane(pane); }
  wireBooks(pane);
}
function onShelf(pane){ return current==='view:home'&&!!pane.querySelector('.case'); }
function wirePane(pane){
  pane.addEventListener('click',function(e){
    if(!onShelf(pane)) return;
    var t=e.target.closest('button'); if(!t||!pane.contains(t)) return;
    if(t.dataset.doc){ hideCard(); show(t.dataset.doc); }
    else if(t.dataset.open){ show(t.dataset.open); }
    else if(t.hasAttribute('data-add')){ addDoc('file',t.getAttribute('data-add')||null); }
    else if(t.dataset.fmenu){ e.stopPropagation(); var f=folderList().filter(function(x){ return x.id===t.dataset.fmenu; })[0]; if(f) folderMenu(f,t); }
    else if(t.hasAttribute('data-newshelf')){ newFolder(); }
    else if(t.hasAttribute('data-tour')){ window.dispatchEvent(new Event('ptl:tour')); }
    else if(t.hasAttribute('data-usage')){ window.dispatchEvent(new Event('ptl:ask-usage')); }
    else if(t.hasAttribute('data-sample')){ t.disabled=true; addSampleBook().then(function(){ count('add_sample'); refreshShelf(); },function(){ t.disabled=false; toast('示例书没有载入，请检查网络后再试'); }); }
  });
  // right-click a book: the same menu as in the sidebar
  pane.addEventListener('contextmenu',function(e){
    if(!onShelf(pane)) return;
    var b=e.target.closest&&e.target.closest('.book'); if(!b) return;
    e.preventDefault(); hideCard();
    var d=null; folderList().forEach(function(f){ docsIn(f.id).forEach(function(x){ if(x.id===b.dataset.doc) d=x; }); });
    if(d) docMenu(d,b);
  });
}
function wireBooks(pane){
  [].slice.call(pane.querySelectorAll('.book')).forEach(function(b){
    b.addEventListener('pointerenter',function(){ if(!dragId) card(b); });
    b.addEventListener('focus',function(){ card(b); });
    b.addEventListener('pointerleave',hideCard);
    b.addEventListener('blur',hideCard);
    b.addEventListener('dragstart',function(e){ dragId=b.dataset.doc; hideCard(); e.dataTransfer.effectAllowed='move'; e.dataTransfer.setData('text/ptl-doc',dragId); b.classList.add('lifted'); });
    b.addEventListener('dragend',function(){ dragId=null; b.classList.remove('lifted'); [].slice.call(pane.querySelectorAll('.shelf-row.drop')).forEach(function(x){ x.classList.remove('drop'); }); refreshShelf(); });
  });
  [].slice.call(pane.querySelectorAll('.shelf-row')).forEach(function(row){
    row.addEventListener('dragover',function(e){ if(!dragId) return; e.preventDefault(); e.dataTransfer.dropEffect='move'; row.classList.add('drop'); });
    row.addEventListener('dragleave',function(e){ if(!row.contains(e.relatedTarget)) row.classList.remove('drop'); });
    row.addEventListener('drop',function(e){
      if(!dragId) return; e.preventDefault(); row.classList.remove('drop');
      // drop next to the book under the pointer: before it on its left half, after it on its right half
      var ref=null, after=false;
      [].slice.call(row.querySelectorAll('.book')).forEach(function(b){ var r=b.getBoundingClientRect(); if(e.clientY>=r.top-40&&e.clientY<=r.bottom+12&&e.clientX>=r.left-6&&e.clientX<=r.right+6){ ref=b.dataset.doc; after=e.clientX>r.left+r.width/2; } });
      var id=dragId; dragId=null;
      [].slice.call(pane.querySelectorAll('.book.lifted')).forEach(function(x){ x.classList.remove('lifted'); });
      if(ref===id) return;
      moveDocTo(id,row.dataset.folder,ref,after);
    });
  });
}
window.addEventListener('scroll',hideCard,{passive:true});
