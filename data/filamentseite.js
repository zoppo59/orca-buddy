(function(){
var KEY='k2-filamentprofile-v1', TXT={g:'vorhanden',y:'geht zur Neige',r:'leer'}, NEXT={'':'g',g:'y',y:'r',r:'g'};
var state={}, stored=null;
try{stored=JSON.parse(localStorage.getItem(KEY)||'null');}catch(e){stored=null;}
Object.keys(DEFAULTS).forEach(function(k){state[k]=DEFAULTS[k];});
if(stored&&stored.profiles){Object.keys(stored.profiles).forEach(function(k){state[k]=stored.profiles[k];});}
Object.keys(state).forEach(function(k){if(state[k]&&state[k].s>4)state[k].s=4;});
var cards=[].slice.call(document.querySelectorAll('.card'));
var persist=function(){try{localStorage.setItem(KEY,JSON.stringify({version:1,profiles:state}));}catch(e){toast('Speichern im Browser nicht möglich – bitte „Sichern“ nutzen');}};
function get(c){return state[c.dataset.key]||{a:'',s:0};}
function paint(c){var st=get(c),a=st.a||'';var amp=c.querySelector('.amp');amp.dataset.a=a;
 amp.title=a?('Bestand: '+TXT[a]+' (Klick schaltet weiter)'):'Bestand setzen (Klick)';c.querySelector('.amptxt').textContent=a?TXT[a]:'';
 c.querySelectorAll('.star').forEach(function(b){b.classList.toggle('on',+b.dataset.n<=(st.s||0));});c.dataset.a=a;c.dataset.s=st.s||0;}
cards.forEach(function(c){paint(c);
 c.querySelector('.amp').addEventListener('click',function(){var st=get(c);state[c.dataset.key]={a:NEXT[st.a||''],s:st.s||0};persist();paint(c);applyFilter();if(cur==='amp')sortBy(cur,true);});
 c.querySelectorAll('.star').forEach(function(b){b.addEventListener('click',function(){var st=get(c),n=+b.dataset.n;state[c.dataset.key]={a:st.a||'',s:(st.s===n?0:n)};persist();paint(c);if(cur==='s')sortBy(cur,true);});});
});
var secs=[document.getElementById('pla'),document.getElementById('petg')], sorted=document.getElementById('sorted'), sgrid=sorted.querySelector('.grid'),
 stitle=document.getElementById('stitle'), home={}, cur=null, dir=1;
cards.forEach(function(c){home[c.dataset.order]=c.parentNode;});
var AMPRANK={g:0,y:1,r:2,'':3};
var KEYS={
 sorte:{t:'Sorte',f:function(c){return [c.dataset.type==='PETG'?1:0,c.dataset.sorte,c.dataset.vendor,c.dataset.label];}},
 vendor:{t:'Hersteller',f:function(c){return [c.dataset.vendor,c.dataset.type==='PETG'?1:0,c.dataset.sorte,c.dataset.label];}},
 t:{t:'Düse',n:1},flow:{t:'Fluss',n:1},pa:{t:'PA',n:1},vol:{t:'Volumen',n:1},
 s:{t:'Sternen',d:-1,f:function(c){return [+c.dataset.s,-AMPRANK[c.dataset.a||''],c.dataset.label];}},
 amp:{t:'Ampel',f:function(c){return [AMPRANK[c.dataset.a||''],-(+c.dataset.s),c.dataset.label];}}
};
function cmp(a,b){for(var i=0;i<a.length;i++){if(a[i]<b[i])return -1;if(a[i]>b[i])return 1;}return 0;}
function keyOf(k,c){var K=KEYS[k];if(K.n){var v=parseFloat(c.dataset[k]);return [isNaN(v)?Infinity:v,c.dataset.label];}return K.f(c);}
function sortBy(k,keep){
 if(!keep){if(cur===k)dir=-dir;else{cur=k;dir=KEYS[k].d||1;}}
 var list=cards.slice().sort(function(a,b){var x=keyOf(k,a),y=keyOf(k,b);
   var r=cmp(x.slice(0,1),y.slice(0,1))*dir;return r||cmp(x.slice(1),y.slice(1))||(+a.dataset.order-+b.dataset.order);});
 list.forEach(function(c){sgrid.appendChild(c);});
 secs.forEach(function(s){s.classList.add('hidden');});sorted.classList.remove('hidden');
 stitle.textContent='Sortiert nach '+KEYS[k].t+(dir>0?' ↑':' ↓');
 document.querySelectorAll('[data-sort]').forEach(function(b){var on=b.dataset.sort===cur;b.classList.toggle('on',on);
   b.querySelector('.dir').textContent=on?(dir>0?'↑':'↓'):'';});
}
function unsort(){cur=null;dir=1;cards.slice().sort(function(a,b){return a.dataset.order-b.dataset.order;}).forEach(function(c){home[c.dataset.order].appendChild(c);});
 sorted.classList.add('hidden');secs.forEach(function(s){s.classList.remove('hidden');});applyFilter();
 document.querySelectorAll('[data-sort]').forEach(function(b){b.classList.remove('on');b.querySelector('.dir').textContent='';});}
function reset(){unsort();setType('all');setVendor('all');setFilter('all');}
var filt='all';
var ftype='all';
function applyFilter(){cards.forEach(function(c){c.classList.toggle('hidden',(filt!=='all'&&(c.dataset.a||'')!==filt)||(ftype!=='all'&&c.dataset.type!==ftype)||(fvend!=='all'&&c.dataset.vendor!==fvend));});
 if(!cur)secs.forEach(function(s){s.classList.toggle('hidden',!s.querySelector('.card:not(.hidden)'));});}
var fvend='all';
function setVendor(v){fvend=v;document.querySelectorAll('[data-vendor-filter]').forEach(function(b){b.classList.toggle('on',b.dataset.vendorFilter===v);});applyFilter();}
function setType(t){ftype=t;document.querySelectorAll('[data-type-filter]').forEach(function(b){b.classList.toggle('on',b.dataset.typeFilter===t);});applyFilter();}
function setFilter(f){filt=f;document.querySelectorAll('[data-filter]').forEach(function(b){b.classList.toggle('on',b.dataset.filter===f);});applyFilter();}
document.querySelectorAll('[data-sort]').forEach(function(b){b.addEventListener('click',function(){sortBy(b.dataset.sort);});
 b.addEventListener('contextmenu',function(e){e.preventDefault();if(b.dataset.sort===cur)unsort();});});
document.querySelectorAll('[data-filter]').forEach(function(b){b.addEventListener('click',function(){setFilter(b.dataset.filter);});});
document.querySelectorAll('[data-type-filter]').forEach(function(b){b.addEventListener('click',function(){setType(b.dataset.typeFilter);});});
document.querySelectorAll('[data-vendor-filter]').forEach(function(b){b.addEventListener('click',function(){setVendor(b.dataset.vendorFilter);});});
document.getElementById('reset').addEventListener('click',reset);
/* ---- Sichern nach _assets: Datei-Zugriff des Browsers (Chrome/Edge), sonst Download ---- */
var FS=('showSaveFilePicker' in window), handle=null, savest=document.getElementById('savest');
function idb(mode,fn){return new Promise(function(res){try{var rq=indexedDB.open('k2-filamentprofile',1);
 rq.onupgradeneeded=function(){rq.result.createObjectStore('h');};
 rq.onsuccess=function(){try{var tx=rq.result.transaction('h',mode),st=tx.objectStore('h'),r=fn(st);
   tx.oncomplete=function(){res(r&&r.result);};tx.onerror=function(){res(null);};}catch(e){res(null);}};
 rq.onerror=function(){res(null);};}catch(e){res(null);}});}
function payload(){return JSON.stringify({version:1,saved:new Date().toISOString(),profiles:state},null,2);}
function stamp(t){savest.textContent=t;}
function hm(){var d=new Date();return ('0'+d.getHours()).slice(-2)+':'+('0'+d.getMinutes()).slice(-2);}
function writeTo(h){return h.createWritable().then(function(w){return w.write(payload()).then(function(){return w.close();});})
 .then(function(){stamp('gesichert in '+h.name+' · '+hm());dirty=false;});}
var dirty=false;
function download(){var blob=new Blob([payload()],{type:'application/json'});var a=document.createElement('a');
 a.href=URL.createObjectURL(blob);a.download='filamentbestand.json';document.body.appendChild(a);a.click();
 setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},500);toast('filamentbestand.json im Download-Ordner – nach _assets/ verschieben');dirty=false;stamp('');}
function pick(){return window.showSaveFilePicker({suggestedName:'filamentbestand.json',id:'k2bestand',
 types:[{description:'Filamentbestand',accept:{'application/json':['.json']}}]}).then(function(h){handle=h;idb('readwrite',function(st){return st.put(h,'file');});return h;});}
function save(){
 if(!FS){download();return;}
 pick().then(writeTo).then(function(){toast('Gesichert');}).catch(function(e){if(e&&e.name==='AbortError')return;toast('Sichern fehlgeschlagen – Datei wird heruntergeladen');download();});}
function autosave(){dirty=true;stamp('nicht gesichert');if(!FS||!handle)return;
 handle.queryPermission({mode:'readwrite'}).then(function(r){if(r==='granted')writeTo(handle).catch(function(){});});}
if(FS){idb('readonly',function(st){return st.get('file');}).then(function(h){if(h){handle=h;stamp('Sichern schreibt nach '+h.name);}});}
var _persist=persist;persist=function(){_persist();autosave();};
document.getElementById('save').addEventListener('click',save);
var fin=document.getElementById('loadfile');
function applyLoaded(txt){try{var d=JSON.parse(txt),p=d.profiles||d;Object.keys(p).forEach(function(k){state[k]={a:p[k].a||'',s:+p[k].s||0};});
 _persist();cards.forEach(paint);applyFilter();if(cur)sortBy(cur,true);toast('Bestand geladen');}catch(e){toast('Datei nicht lesbar');}}
document.getElementById('load').addEventListener('click',function(){
 if(!('showOpenFilePicker' in window)){fin.click();return;}
 window.showOpenFilePicker({id:'k2bestand',types:[{description:'Filamentbestand',accept:{'application/json':['.json']}}]})
  .then(function(hs){handle=hs[0];idb('readwrite',function(st){return st.put(handle,'file');});return handle.getFile();})
  .then(function(f){return f.text();}).then(function(t){applyLoaded(t);stamp('Sichern schreibt nach '+handle.name);})
  .catch(function(e){if(!(e&&e.name==='AbortError'))fin.click();});});
fin.addEventListener('change',function(){var f=fin.files[0];if(!f)return;var rd=new FileReader();
 rd.onload=function(){applyLoaded(rd.result);fin.value='';};rd.readAsText(f);});
var tt;function toast(m){var t=document.getElementById('toast');t.textContent=m;t.classList.add('show');clearTimeout(tt);tt=setTimeout(function(){t.classList.remove('show');},2600);}
})();
