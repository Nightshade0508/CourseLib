// Anonymous usage counts for the site owner, kept only after the visitor says yes (localStorage 'ptl:usage').
// A visit adds small whole numbers to one shared record per day, stats/<YYYY-MM-DD>: how many visits, which
// features were used, how many minutes people read. No account, device id, document, title, text or word is
// sent, so a count cannot be traced back to anyone. Only accounts with a record owners/<uid> can read the totals
// (firebase/firestore.rules, which also caps every addition). Off when accounts are off.
import './user-ui.js';
import { cloud, cloudOn } from './cloud.js';
import { user } from './db.js';
import { acct } from './ai-account.js';

// every counter there is; firebase/firestore.rules lists the same names
export var USAGE_KEYS=[
  'visits','visitors_new','signed_in','phone','dark','ai',
  'read_min','paras','paras_learn','words_added','reviews','lookups','marks','tts',
  'add_file','add_url','add_paste','add_find','add_sample','find_search',
  'view_library','view_stats','tour_start','tour_done','tour_skip'
];
var KEY='ptl:usage', SEEN='ptl:usage-seen', CAP=1000;
function lsGet(k){ try{ return localStorage.getItem(k)||''; }catch(e){ return ''; } }
function lsSet(k,v){ try{ localStorage.setItem(k,v); }catch(e){} }
function today(){ var d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }

// '' = not asked yet, 'yes', 'no'
export function usageConsent(){ return cloudOn?lsGet(KEY):'no'; }
export function usageSet(yes){
  lsSet(KEY,yes?'yes':'no');
  if(yes) startVisit(); else { pending={}; clearTimeout(timer); timer=0; }
  window.dispatchEvent(new Event('ptl:usage'));
}

var pending={}, timer=0, started=false, flushing=null;
export function usageBump(k,n){
  if(!cloudOn||lsGet(KEY)!=='yes'||USAGE_KEYS.indexOf(k)<0) return;
  n=Math.round(n==null?1:n); if(!(n>0)) return;
  pending[k]=Math.min(CAP,(pending[k]||0)+n);
  schedule(5*60000);
}
function schedule(ms){ if(!timer) timer=setTimeout(function(){ timer=0; usageFlush(); },ms); }
export function usageFlush(){
  if(flushing) return flushing;
  var keys=Object.keys(pending);
  if(!keys.length||lsGet(KEY)!=='yes') return Promise.resolve();
  var send=pending; pending={};
  flushing=cloud().then(function(c){
    var o={}; keys.forEach(function(k){ o[k]=c.fb.increment(send[k]); });
    return c.fb.setDoc(c.fb.doc(c.fs,'stats',today()),o,{merge:true});
  }).catch(function(){
    // try again with the next batch (still within the cap)
    keys.forEach(function(k){ pending[k]=Math.min(CAP,(pending[k]||0)+send[k]); });
  }).then(function(){ flushing=null; });
  return flushing;
}
function startVisit(){
  if(started||!cloudOn||lsGet(KEY)!=='yes') return;
  started=true;
  usageBump('visits');
  if(!lsGet(SEEN)){ lsSet(SEEN,'1'); usageBump('visitors_new'); }
  if(user) usageBump('signed_in');
  if(matchMedia('(max-width:900px)').matches) usageBump('phone');
  var t=document.documentElement.getAttribute('data-theme');
  if(t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches)) usageBump('dark');
  if(acct) usageBump('ai');
  clearTimeout(timer); timer=0; schedule(15000);
}
// send what has been counted when the page is put away (and every few minutes while it stays open)
document.addEventListener('visibilitychange',function(){ if(document.visibilityState==='hidden'){ clearTimeout(timer); timer=0; usageFlush(); } });

// Is the signed-in account one of the site's owners? Each account may read its own owners/<uid>, which
// exists only for the owners (created in the Firebase console).
var ownerP=null;
export function usageOwner(){
  if(!cloudOn||!user) return Promise.resolve(false);
  if(!ownerP){
    ownerP=cloud().then(function(c){
      return c.auth.authStateReady().then(function(){
        var u=c.auth.currentUser; if(!u) return false;
        return c.fb.getDoc(c.fb.doc(c.fs,'owners',u.uid)).then(function(s){ return s.exists(); });
      });
    }).catch(function(){ return false; });
  }
  return ownerP;
}
// → [{d:'YYYY-MM-DD', visits:…, …}] for the days from `from` on (owners only)
export function usageRead(from){
  return cloud().then(function(c){
    var f=c.fb;
    return f.getDocs(f.query(f.collection(c.fs,'stats'),f.where(f.documentId(),'>=',from),f.orderBy(f.documentId())));
  }).then(function(s){ return s.docs.map(function(d){ return Object.assign({d:d.id},d.data()); }); });
}

function boot(){ if(usageConsent()==='yes') startVisit(); }
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot); else boot();
