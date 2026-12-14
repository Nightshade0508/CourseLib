// 学习数据: turns what the app records (reading time per day and document, paragraphs read, 生词本, reading
// progress, documents) into the figures the data page shows. Pure functions, unit-tested in tests/unit/stats.test.mjs.
//
// readLog   {'2026-12-14': {docId: seconds}}
// learnDays {'2026-12-14': {r: paragraphs read, m: of those in 学, a: in 学 without looking at the Chinese}}
// vocab     {key: {w, at (added), box (0–5, spaced review), due}}

var DAY=864e5;
function pad(n){ return (n<10?'0':'')+n; }
export function iso(t){ var d=new Date(t); return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()); }
function parse(s){ var p=s.split('-'); return new Date(+p[0],+p[1]-1,+p[2]).getTime(); }
// the n days up to and including `end`, oldest first
export function lastDays(end,n){ var out=[], t=parse(end); for(var i=n-1;i>=0;i--) out.push(iso(t-i*DAY+DAY/2)); return out; }
export function addDays(day,k){ return iso(parse(day)+k*DAY+DAY/2); }
// the Monday that starts the week of `day`
export function weekOf(day){ var t=parse(day), w=(new Date(t).getDay()+6)%7; return iso(t-w*DAY+DAY/2); }

function secOn(readLog,d){ var x=readLog[d]||{}, s=0; for(var k in x) s+=x[k]; return s; }
function inLearn(x){ return x?(x.m!=null?x.m:(x.r||0)):0; }

// one row per day: seconds read, paragraphs read, paragraphs read in 学, of those without the Chinese
export function daily(readLog,learnDays,end,n){
  return lastDays(end,n).map(function(d){
    var l=learnDays[d]||{};
    return {d:d,sec:secOn(readLog,d),paras:l.r||0,learn:inLearn(l),alone:l.a||0};
  });
}
// one row per week (Monday first), oldest first, for the last n weeks up to `end`
export function weekly(readLog,learnDays,end,n){
  var first=addDays(weekOf(end),-7*(n-1)), rows=[];
  for(var i=0;i<n;i++){
    var start=addDays(first,7*i), r={w:start,sec:0,paras:0,learn:0,alone:0,days:0};
    for(var k=0;k<7;k++){
      var d=addDays(start,k); if(d>end) break;
      var s=secOn(readLog,d), l=learnDays[d]||{};
      r.sec+=s; r.paras+=l.r||0; r.learn+=inLearn(l); r.alone+=l.a||0;
      if(s||l.r) r.days++;
    }
    r.rate=r.learn?r.alone/r.learn:null;
    rows.push(r);
  }
  return rows;
}
// days in a row with any reading, ending today (or yesterday, when today has none yet)
export function streak(readLog,learnDays,end){
  function active(d){ return secOn(readLog,d)>0||((learnDays[d]||{}).r>0); }
  var d=active(end)?end:addDays(end,-1), n=0;
  while(active(d)){ n++; d=addDays(d,-1); }
  return n;
}
// this period against the one before it
export function change(now,before){
  if(!before&&!now) return {dir:0,pct:null};
  if(!before) return {dir:1,pct:null};
  var p=(now-before)/before;
  return {dir:now>before?1:now<before?-1:0,pct:Math.round(p*100)};
}
// 生词本: how far along the review boxes the words are, and what comes due in the next week
export var BOXES=[{label:'新词',from:0,to:0},{label:'学习中',from:1,to:2},{label:'熟悉',from:3,to:3},{label:'已掌握',from:4,to:99}];
export function vocabSummary(vocab,now,end){
  var keys=Object.keys(vocab||{}), boxes=BOXES.map(function(b){ return {label:b.label,n:0}; }), due=lastDays(addDays(end,6),7).map(function(d){ return {d:d,n:0}; });
  var overdue=0, added=0, weekAgo=now-7*DAY;
  keys.forEach(function(k){
    var v=vocab[k]||{}, b=v.box||0;
    for(var i=0;i<BOXES.length;i++) if(b>=BOXES[i].from&&b<=BOXES[i].to){ boxes[i].n++; break; }
    if((v.at||0)>=weekAgo) added++;
    if(b>=4&&!(v.due)) return;
    var dd=v.due?iso(v.due):end;
    if(dd<=end) overdue++;
    else due.forEach(function(x){ if(x.d===dd) x.n++; });
  });
  due[0].n+=overdue;
  return {total:keys.length,boxes:boxes,due:due,dueNow:overdue,addedWeek:added,mastered:boxes[3].n};
}
// every document with its reading time, progress and when it was last read; most read first
export function docTable(docs,progress,readLog){
  var sec={}, last={};
  Object.keys(readLog||{}).forEach(function(d){ var x=readLog[d]; for(var k in x){ sec[k]=(sec[k]||0)+x[k]; if(!last[k]||d>last[k]) last[k]=d; } });
  return docs.map(function(x){
    var p=progress[x.id]||{};
    return {id:x.id,title:x.title,folder:x.folder,kind:x.kind,sec:sec[x.id]||0,pct:p.done?100:Math.round(p.pct||0),done:!!p.done,
      last:last[x.id]||(p.at?iso(p.at):'')};
  }).sort(function(a,b){ return (b.sec-a.sec)||(b.last>a.last?1:b.last<a.last?-1:0)||a.title.localeCompare(b.title); });
}
// how many documents came from each kind of source, largest first
export function sourceMix(docs){
  var by={}; docs.forEach(function(x){ by[x.kind]=(by[x.kind]||0)+1; });
  return Object.keys(by).map(function(k){ return {kind:k,n:by[k]}; }).sort(function(a,b){ return b.n-a.n||a.kind.localeCompare(b.kind); });
}
// "3 小时 20 分", "45 分", "不到 1 分"
export function duration(sec){
  var m=Math.round(sec/60);
  if(sec>0&&m<1) return '不到 1 分';
  if(m<60) return m+' 分';
  var h=Math.floor(m/60), r=m%60;
  return h+' 小时'+(r?' '+r+' 分':'');
}
// the daily rows as CSV, for a spreadsheet
// any table as CSV: the given columns, in order, one line per row (numbers and plain words only)
export function csvOf(cols,rows){
  return cols.join(',')+'\n'+rows.map(function(r){ return cols.map(function(c){ return r[c]==null?'':r[c]; }).join(','); }).join('\n')+'\n';
}
export function toCSV(rows){
  var head='date,minutes,paragraphs,paragraphs_in_learning_mode,without_chinese';
  return head+'\n'+rows.map(function(r){ return [r.d,(r.sec/60).toFixed(1),r.paras,r.learn,r.alone].join(','); }).join('\n')+'\n';
}
