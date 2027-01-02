/* Material Receipt Tracker - UI + storage (Firebase / Local). Logic is in core.js, config in firebase-config.js */
(function(){
'use strict';
const $=(s,el=document)=>el.querySelector(s), $$=(s,el=document)=>[...el.querySelectorAll(s)];
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>n?Number(n).toLocaleString('en-US'):'';
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const sum=Core.sumMap, SIZES=Core.SIZES, ITEMS=Core.ITEMS, DEF=Core.DEFAULT_ITEMS, ILAB=Core.ITEM_LABEL;
const clone=x=>JSON.parse(JSON.stringify(x));
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const dmy=iso=>{if(!iso)return '';const [y,m,d]=iso.split('-');return d+'-'+MON[+m-1]+'-'+y;};
const todayISO=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const monthRange=()=>{const d=new Date(),y=d.getFullYear(),m=d.getMonth();const last=new Date(y,m+1,0).getDate();const p=n=>String(n).padStart(2,'0');return [y+'-'+p(m+1)+'-01',y+'-'+p(m+1)+'-'+p(last)];};
const colTag=c=>c?'<span class="colr">'+esc(c)+'</span>':'';
const ordName=o=>o.orderNo+(o.color?' ['+o.color+']':'');

/* ---------------- state ---------------- */
const [mFrom,mTo]=monthRange();
function loadPeriod(){try{const p=JSON.parse(localStorage.getItem('ost_period')||'null');if(p&&p.mode)return p;}catch(e){}return {mode:'recent2',from:'',to:''};}
function loadShowCh(){try{const v=localStorage.getItem('ost_showch');return v===null?null:v==='1';}catch(e){return null;}}
const S={settings:{},ship:{date:'',article:'',item:'all',metric:'ph'},st:{article:'',item:'',onlyShort:false},period:loadPeriod(),showCh:loadShowCh(),
  orders:[],entries:[],adjs:[],base:[],sizeShift:{},articleItems:{},itemOverride:{},tab:'status',q:'',fStatus:'',fArticle:'',open:new Set(),logQ:'',ver:0,
  up:{fileName:'',wb:null,from:mFrom,to:mTo,parsed:null,sheetOn:{},includeNew:{},choice:{},countAll:{},err:''},
  add:{fileName:'',plan:null,errors:[]},
  bs:{fileName:'',parsed:null,err:''},
  loaded:false, user:null, authNeeded:false};

/* ---------------- storage ---------------- */
function loadScript(src){return new Promise((res,rej)=>{const s=document.createElement('script');const t=setTimeout(()=>rej(new Error('Timeout (internet/firewall?): '+src)),20000);s.src=src;s.onload=()=>{clearTimeout(t);res();};s.onerror=()=>{clearTimeout(t);rej(new Error('Load hoy nai: '+src));};document.head.appendChild(s);});}
function bootMsg(m){S.bootMsg=m;if(!S.loaded){const c=$('#bootmsg');if(c)c.textContent=m;}}
const Local={
  mode:'local',mem:null,
  read(){try{const t=localStorage.getItem('ost_v2');return t?JSON.parse(t):(this.mem||{});}catch(e){return this.mem||{};}},
  write(d){this.mem=d;try{localStorage.setItem('ost_v2',JSON.stringify(d));}catch(e){}},
  emit(){const d=this.read();this.cb({orders:d.orders||[],entries:d.entries||[],adjs:d.adj||[],base:d.base||[],settings:d.settings||{},sizeShift:d.sizeShift||{},articleItems:d.articleItems||{},itemOverride:d.itemOverride||{}});},
  async init(cb){this.cb=cb;this.emit();},
  async put(col,items){const d=this.read();d[col]=d[col]||[];items.forEach(it=>{const i=d[col].findIndex(x=>x.id===it.id);if(i>=0)d[col][i]=clone(it);else d[col].push(clone(it));});this.write(d);this.emit();},
  async del(col,ids){const d=this.read();d[col]=(d[col]||[]).filter(x=>!ids.includes(x.id));this.write(d);this.emit();},
  async setArticleItems(m){const d=this.read();d.articleItems=m;this.write(d);this.emit();},
  async setItemOverride(m){const d=this.read();d.itemOverride=m;this.write(d);this.emit();},
  async setSizeShift(m){const d=this.read();d.sizeShift=m;this.write(d);this.emit();},
  async setSettings(m){const d=this.read();d.settings=m;this.write(d);this.emit();}
};
const FB={
  mode:'firebase',
  async init(cb,cfg){
    const v='10.12.2';
    await loadScript('https://www.gstatic.com/firebasejs/'+v+'/firebase-app-compat.js');
    await loadScript('https://www.gstatic.com/firebasejs/'+v+'/firebase-auth-compat.js');
    await loadScript('https://www.gstatic.com/firebasejs/'+v+'/firebase-firestore-compat.js');
    bootMsg('Firebase connect hochche...');
    firebase.initializeApp(cfg);this.auth=firebase.auth();this.db=firebase.firestore();
    try{this.db.settings({experimentalAutoDetectLongPolling:true,merge:true});}catch(e){}
    this.cb=cb;this.d={orders:[],entries:[],adjs:[],base:[],sizeShift:{},articleItems:{},itemOverride:{},settings:{}};
    return new Promise((resolve,reject)=>{
      const wd=setTimeout(()=>reject(new Error('Login status ashe nai (internet ba API key somossa)')),15000);
      this.auth.onAuthStateChanged(u=>{clearTimeout(wd);
        S.user=u;
        if(!u){this.stop&&this.stop();S.authNeeded=true;S.loaded=true;resolve();render();return;}
        S.authNeeded=false;this.listen();resolve();render();
      });
    });
  },
  listen(){
    const db=this.db,self=this,u=[];
    self.got=0;const push=()=>{if(self.got!==3)return;self.cb({orders:self.d.orders,entries:self.d.entries,adjs:self.d.adjs,base:self.d.base,settings:self.d.settings,sizeShift:self.d.sizeShift,articleItems:self.d.articleItems,itemOverride:self.d.itemOverride});};
    const fail=e=>{S.loadErr=e.code+': '+e.message;if(!S.loaded)bootMsg('Data porte parchi na: '+S.loadErr);else toast('Read error: '+e.message,8000);};
    const snap=(name,key,bit,errf)=>u.push(db.collection('ost_'+name).onSnapshot(s=>{self.d[key]=s.docs.map(x=>Object.assign({id:x.id},x.data()));if(bit)self.got|=bit;push();},errf||(e=>toast(name+' read error: '+e.message,6000))));
    snap('orders','orders',1,fail);snap('entries','entries',2,fail);snap('adj','adjs',0);snap('base','base',0);
    u.push(db.collection('ost_meta').doc('articleItems').onSnapshot(s=>{self.d.articleItems=(s.exists&&s.data().map)||{};push();}));
    u.push(db.collection('ost_meta').doc('sizeShift').onSnapshot(s=>{self.d.sizeShift=(s.exists&&s.data().map)||{};push();}));
    u.push(db.collection('ost_meta').doc('settings').onSnapshot(s=>{self.d.settings=(s.exists&&s.data().map)||{};push();}));
    u.push(db.collection('ost_meta').doc('itemOverride').onSnapshot(s=>{self.d.itemOverride=(s.exists&&s.data().map)||{};push();}));
    this.stop=()=>u.forEach(f=>f());
  },
  async put(col,items){
    for(let i=0;i<items.length;i+=400){const b=this.db.batch();items.slice(i,i+400).forEach(it=>{const o=clone(it);b.set(this.db.collection('ost_'+col).doc(it.id),o);});await b.commit();}
  },
  async del(col,ids){for(let i=0;i<ids.length;i+=400){const b=this.db.batch();ids.slice(i,i+400).forEach(id=>b.delete(this.db.collection('ost_'+col).doc(id)));await b.commit();}},
  async setArticleItems(m){await this.db.collection('ost_meta').doc('articleItems').set({map:m});},
  async setItemOverride(m){await this.db.collection('ost_meta').doc('itemOverride').set({map:m});},
  async setSizeShift(m){await this.db.collection('ost_meta').doc('sizeShift').set({map:m});},
  async setSettings(m){await this.db.collection('ost_meta').doc('settings').set({map:m});}
};
let Store=Local;
function onData(d){S.orders=d.orders;S.entries=d.entries;S.adjs=d.adjs||[];S.settings=d.settings||{};S.base=d.base||[];S.sizeShift=d.sizeShift||{};S.articleItems=d.articleItems;S.itemOverride=d.itemOverride||{};Core.setItemMap(S.settings.itemMap);S.loaded=true;S.ver++;render();}

/* ---------------- helpers ---------------- */
let toastT;function toast(msg,ms){const t=$('#toast');t.textContent=msg;t.style.display='block';clearTimeout(toastT);toastT=setTimeout(()=>t.style.display='none',ms||3500);}
function dl(buf,name){const b=new Blob([buf],{type:'application/octet-stream'});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},600);}
function readXlsx(file){return new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>{try{res(XLSX.read(new Uint8Array(r.result),{type:'array'}));}catch(e){rej(e);}};r.onerror=()=>rej(new Error('File porte pari nai'));r.readAsArrayBuffer(file);});}
const PERIODS=[['recent1','Ei mash'],['recent2','Last 2 mash'],['recent3','Last 3 mash'],['recent6','Last 6 mash'],['custom','Custom range'],['all','Shob']];
function periodCutoff(){const m=/^recent(\d+)$/.exec(S.period.mode);if(!m)return null;const n=+m[1],d=new Date(),c=new Date(d.getFullYear(),d.getMonth()-(n-1),1);return c.getFullYear()+'-'+String(c.getMonth()+1).padStart(2,'0')+'-01';}
function inPeriod(o){
  const P=S.period;if(P.mode==='all'||!o.exFactory)return true;
  if(P.mode==='custom')return (!P.from||o.exFactory>=P.from)&&(!P.to||o.exFactory<=P.to);
  return o.exFactory>=periodCutoff();
}
function visibleRows(v){
  const q=S.q.trim().toLowerCase();
  return v.rows.filter(r=>!r.order.closed).filter(r=>inPeriod(r.order)).filter(r=>{
    if(S.fStatus&&r.status!==S.fStatus)return false;
    if(S.fArticle&&r.order.article!==S.fArticle)return false;
    if(q){const hay=[r.order.article,r.order.color,r.order.orderNo].concat(ITEMS.map(i=>r.alloc[i].refs.join(' '))).join(' ').toLowerCase();if(!hay.includes(q))return false;}
    return true;});
}
/* opening stock lines of the baseline behave like challan lines */
let _ae=null;
function allEntries(){if(_ae&&_ae.ver===S.ver)return _ae.v;const v=Core.effEntries(S.entries,S.sizeShift).concat(Core.openingEntries(S.base));_ae={ver:S.ver,v};return v;}
let _sh=null;
function sizeHints(){if(_sh&&_sh.ver===S.ver)return _sh.v;const v=Core.detectShifts(S.entries,S.orders,S.sizeShift);_sh={ver:S.ver,v};return v;}
const SHIFT_LAB={'0':'Same (order size = report size)','1':'Report size = order size + 0.5 (order 7 = report 7.5)','-1':'Report size = order size - 0.5 (order 7.5 = report 7)'};
function hintHTML(hints,cls){hints=hints.filter(h=>!((S.settings.shiftIgnore||{})[h.key]));if(!hints.length)return '';return '<div class="note '+(cls||'e')+'" style="margin:0 0 10px"><b>Size milche na (half size shift):</b><br>'+hints.map(h=>esc(h.article)+' '+esc(ILAB[h.item])+': challan er sathe order er size '+(h.best>0?'<b>adha size upore (report 7.5 = order 7)</b>':'<b>adha size niche (report 7 = order 7.5)</b>')+' dile mile ('+Math.round(h.scores[h.best]*100)+'% match, ekhon '+Math.round(h.scores[h.current]*100)+'%, '+h.n+' ta challan e PO diye check). <button class="btn sm" data-act="setshift" data-key="'+esc(h.key)+'" data-v="'+h.best+'">Ei mapping lagao</button> <button class="btn sec sm" data-act="hideshift" data-key="'+esc(h.key)+'" title="Ami manually adjust korbo, ei hint dekhaio na">Lagbe na (hide)</button>').join('<br>')+'<div class="muted" style="margin-top:4px">Lagale oi article/item er challan gulo abar size mapping diye boshbe, hishab abar auto hoye jabe. Na lagle "Lagbe na" chapo - tokhon ami shudhu Manual adjust diye size/article milabe.</div></div>';}
let _gv=null;
function getView(){if(_gv&&_gv.ver===S.ver)return _gv.v;const v=Core.buildView(S.orders,allEntries(),S.articleItems,S.itemOverride,S.adjs,S.base,{stockAuto:!!S.settings.stockAuto});_gv={ver:S.ver,v};return v;}
const nextSeq=()=>S.orders.reduce((m,o)=>Math.max(m,o.seq||0),0)+1;
function savePeriod(){try{localStorage.setItem('ost_period',JSON.stringify(S.period));}catch(e){}}
function modal(html){closeModal();const m=document.createElement('div');m.className='modal';m.id='modal';m.innerHTML='<div class="box">'+html+'</div>';m.addEventListener('mousedown',e=>{if(e.target===m)closeModal();});document.body.appendChild(m);return m;}
function closeModal(){const m=$('#modal');if(m)m.remove();}
const bal=(a)=>sum(a.ph)-sum(a.ch);
const shortHTML=n=>n>0?'<span class="short">'+fmt(n)+'</span>':'0';
const balHTML=n=>n===0?'0':'<span class="'+(n<0?'neg':'pos')+'">'+(n>0?'+':'')+fmt(n)+'</span>';
function baseWarnCount(v){return v.opening.checks.filter(c=>c.over.length).length;}
function showChOn(n){return S.showCh===null?n<=2:S.showCh;}

/* ---------------- shell ---------------- */
const TABS=[['status','Status'],['stock','WH Stock & Coverage'],['ship','Shipment'],['base','Baseline'],['recv','Receipts Upload'],['add','Orders'],['closed','Closed'],['log','Challan Log'],['set','Settings']];
function renderShell(){
  $('#mode').textContent=Store.mode==='firebase'?'Firebase: connected':'Local mode (data ei browser e)';
  const w=$('#who'),so=$('#signout');
  if(S.user){w.textContent=S.user.email;w.classList.remove('hide');so.classList.remove('hide');}else{w.classList.add('hide');so.classList.add('hide');}
  $('#nav').innerHTML=TABS.map(([k,l])=>'<button data-tab="'+k+'" class="'+(S.tab===k?'on':'')+'">'+l+(k==='closed'&&S.orders.some(o=>o.closed)?' ('+S.orders.filter(o=>o.closed).length+')':'')+'</button>').join('');
}
function render(){
  try{renderInner();}catch(err){console.error(err);showFatal('Render error: '+(err&&(err.name+': '+err.message))+'\n'+(err&&err.stack||''));}
}
function showFatal(msg){const m=document.getElementById('main');if(m)m.innerHTML='<div class="card"><h2 style="color:#b3261e">Page e error hoyeche</h2><p>Ei lekha ta copy kore (ba screenshot nie) amake pathao:</p><pre style="white-space:pre-wrap;font-size:12px;background:#fde3e1;padding:10px;border-radius:6px">'+String(msg).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))+'</pre><button class="btn" onclick="location.reload()">Reload</button></div>';}
window.addEventListener('error',e=>{if(!window.__booted)showFatal('Script error: '+e.message+' ('+(e.filename||'').split('/').pop()+':'+e.lineno+')');});
window.addEventListener('unhandledrejection',e=>{if(!window.__booted)showFatal('Promise error: '+(e.reason&&e.reason.stack||e.reason));});
function renderInner(){
  renderShell();
  const m=$('#main');
  if(!S.loaded){m.innerHTML='<div class="card">Loading...<div id="bootmsg" class="muted" style="margin-top:8px">'+esc(S.bootMsg||'')+'</div><div id="bootbtn"></div></div>';if(S.bootErr)bootFail();return;}
  if(S.authNeeded&&S.tab!=='set'){m.innerHTML=loginHTML();return;}
  const keep=document.activeElement&&document.activeElement.id==='q'?document.activeElement.selectionStart:null;
  m.innerHTML=({status:statusHTML,stock:stockHTML,ship:shipHTML,base:baseHTML,recv:recvHTML,add:addHTML,closed:closedHTML,log:logHTML,set:setHTML}[S.tab]||statusHTML)();
  if(keep!=null){const q=$('#q');if(q){q.focus();q.setSelectionRange(keep,keep);}}
}

/* ---------------- login ---------------- */
function loginHTML(){return '<div class="card login"><h2>Sign in</h2><p class="hint">Firebase e banano email ar password diye dhuko.</p><input id="em" type="email" placeholder="Email"><input id="pw" type="password" placeholder="Password"><button class="btn" data-act="login" style="width:100%;margin-top:8px">Sign in</button><div id="lerr" class="note e hide"></div></div>';}

/* ---------------- STATUS ---------------- */
function itemsInUse(rows){return ITEMS.filter(it=>rows.some(r=>r.items.includes(it)||sum(r.alloc[it].ph)||sum(r.alloc[it].ch)));}
function statusHTML(){
  const v=getView();
  const openRows=v.rows.filter(r=>!r.order.closed),closedN=v.rows.length-openRows.length;
  const inP=openRows.filter(r=>inPeriod(r.order)),hid=openRows.filter(r=>!inPeriod(r.order));
  const cnt={all:inP.length,Received:0,Partial:0,'Not Received':0};inP.forEach(r=>cnt[r.status]++);
  const arts=[...new Set(inP.map(r=>r.order.article))].sort();
  if(S.fArticle&&!arts.includes(S.fArticle))S.fArticle='';
  const rows=visibleRows(v);
  const its=itemsInUse(rows.length?rows:inP.length?inP:openRows),showCh=showChOn(its.length);
  const per=showCh?4:2;
  let h='<div class="chips">'+[['','All',cnt.all],['Received','Received',cnt.Received],['Partial','Partial',cnt.Partial],['Not Received','Not Received',cnt['Not Received']]].map(([k,l,n])=>'<div class="chip '+(S.fStatus===k?'on':'')+'" data-act="fstatus" data-v="'+k+'"><b>'+n+'</b>'+l+'</div>').join('')+'</div>';
  h+='<div class="card"><div class="row" style="margin-bottom:10px"><label>Period (Ex-Factory): <select id="fper">'+PERIODS.map(([k,l])=>'<option value="'+k+'" '+(S.period.mode===k?'selected':'')+'>'+l+'</option>').join('')+'</select></label>'+(S.period.mode==='custom'?'<input type="date" id="fperFrom" value="'+esc(S.period.from)+'"> <span>theke</span> <input type="date" id="fperTo" value="'+esc(S.period.to)+'">':'')+'<label style="margin-left:10px"><input type="checkbox" id="showch" '+(showCh?'checked':'')+'> Challan ar Balance column dekhao</label></div><div class="row" style="margin-bottom:10px"><input id="q" placeholder="Search article / color / order no / challan no" value="'+esc(S.q)+'" style="min-width:260px"><select id="fart"><option value="">All articles</option>'+arts.map(a=>'<option '+(S.fArticle===a?'selected':'')+'>'+esc(a)+'</option>').join('')+'</select><span class="sp" style="flex:1"></span><button class="btn sec" data-act="closeship">Shipment close</button><button class="btn" data-act="export">Download Excel ('+rows.length+' order)</button></div>'
    +(hid.length?'<div class="note" style="margin:0 0 10px">'+hid.length+' ta order hide kora ('+(S.period.mode==='custom'?'range er baire':'Ex-Factory '+dmy(periodCutoff())+' er age')+').'+(()=>{const pend=hid.filter(r=>r.status!=='Received').length;return pend?' <b>Er moddhe '+pend+' ta Not Received / Partial.</b>':'';})()+' <a href="#" data-act="showall">Shob dekhao</a></div>':'')
    +(closedN?'<div class="muted" style="margin:0 0 10px">'+closedN+' ta order closed (hide kora). "Closed" tab e dekhte ba abar open korte paro.</div>':'');
  h+=hintHTML(sizeHints());
  const bw=baseWarnCount(v);
  if(bw)h+='<div class="note e" style="margin:0 0 10px"><b>Baseline warning:</b> '+bw+' ta item e kichu size e Receive Balance Order Qty er beshi. <a href="#" data-act="gotobase">Baseline tab e dekho</a></div>';
  const multiNoColor=openRows.filter(r=>!r.order.color&&r.items.some(it=>v.multi.has(r.order.article+'|'+it)));
  if(multiNoColor.length)h+='<div class="note w" style="margin:0 0 10px"><b>Color dorkar:</b> '+[...new Set(multiNoColor.map(r=>r.order.article))].join(', ')+' e ekadhik color ache kintu order e color nai. "Edit order" e color boshao, noile ei order e challan/stock boshbe na.</div>';
  if(!S.orders.length)return h+'<div class="note">Ekhono kono order nai. "Orders" tab e template download kore order add koro, tarpor "Baseline" tab e baseline file dao.</div></div>';
  h+='<div class="scroll"><table><thead><tr><th>S/N</th><th>Status</th><th>Article</th><th>Order No</th><th class="n">Shoe Qty</th><th>Ex-Factory</th>'+its.map(it=>showCh?'<th class="n">'+it+' Challan</th><th class="n">'+it+' Physical</th><th class="n" title="Physical - Challan: minus = challan er cheye kom (short), plus = beshi (excess)">'+it+' Ch Short/Excess</th><th class="n" title="Order Qty - Physical">'+it+' Order Short</th>':'<th class="n">'+it+' Physical</th><th class="n">'+it+' Order Short</th>').join('')+'</tr></thead><tbody>';
  const nc=6+its.length*per;
  rows.forEach(r=>{ try{
    const o=r.order,a=r.alloc,open=S.open.has(o.id);
    const cell=it=>r.items.includes(it)||sum(a[it].ch)||sum(a[it].ph)?(showCh?'<td class="n">'+fmt(sum(a[it].ch))+'</td><td class="n">'+fmt(sum(a[it].ph))+'</td><td class="n">'+balHTML(bal(a[it]))+'</td>':'<td class="n">'+fmt(sum(a[it].ph))+'</td>')+'<td class="n">'+shortHTML(sum(o.sizes)-sum(a[it].ph))+'</td>':'<td class="n muted" colspan="'+per+'" style="text-align:center">'+(r.manual?'Use hoy na':'-')+'</td>';
    h+='<tr class="ord" data-act="toggle" data-id="'+o.id+'"><td>'+r.sn+'</td><td><span class="st s-'+r.status.replace(' ','')+'">'+r.status+'</span>'+(o.statusOverride?'<span class="tag">manual</span>':'')+'</td><td>'+esc(o.article)+colTag(o.color)+'</td><td>'+esc(o.orderNo)+(r.adjs.length?'<span class="adjb" title="Manual adjustment ache">adj</span>':'')+'</td><td class="n">'+fmt(o.shoeQty)+'</td><td>'+dmy(o.exFactory)+'</td>'+its.map(cell).join('')+'</tr>';
    if(open)h+='<tr><td colspan="'+nc+'" class="detail">'+detailHTML(r)+'</td></tr>';
  }catch(err){console.error(err);h+='<tr><td colspan="'+nc+'" style="color:#b3261e">Order '+esc(r.order&&r.order.orderNo)+' dekhate error: '+esc(err.name+': '+err.message)+'</td></tr>';}});
  h+='</tbody></table></div>';
  const visArts=new Set(inP.map(r=>r.order.article));
  const free=(v.leftovers||[]).filter(l=>l.left>0&&l.entry.articles.some(a=>visArts.has(a)));
  if(free.length){h+='<div class="note" style="margin-top:12px"><b>WH Stock:</b> '+free.length+' ta challan/stock line er '+fmt(free.reduce((t,l)=>t+l.left,0))+' pcs ekhon kono order e jay nai (PO ba FIFO te open balance nai). <a href="#" data-act="gotostock">WH Stock tab e dekho</a></div>';}
  return h+'</div>';
}
function adjCell(x,k,s){const ad=x.adj&&x.adj[k][s];return '<td'+(ad?' class="adjc" title="Manual adj '+(ad>0?'+':'')+ad+'"':'')+'>'+fmt(x[k][s])+'</td>';}
const srcTag=p=>p.manual?'<span class="tag">Manual</span>':p.opening?'<span class="tag">Opening</span>':p.byPo?'<span class="tag ok">PO</span>':'<span class="tag">FIFO</span>';
const shEx=n=>!n?'':n<0?'<span class="neg">'+fmt(n)+'</span>':'<span class="pos">+'+fmt(n)+'</span>';   // Physical - Challan
const shOrd=n=>n>0?'<span class="short">'+fmt(n)+'</span>':n<0?'<span class="pos">+'+fmt(-n)+'</span>':'';   // Order - Physical
function partsOf(r,it){
  const a=r.alloc[it],m={};
  a.parts.filter(p=>sum(p.ph)||sum(p.ch)).forEach(p=>{
    const k=p.eid;
    if(!m[k])m[k]={eid:p.eid,challanNo:p.challanNo,adate:p.adate,po:p.po,opening:p.opening,manual:p.manual,byPo:p.byPo,ch:{},ph:{}};
    ['ch','ph'].forEach(x=>{for(const s in p[x])m[k][x][s]=(m[k][x][s]||0)+p[x][s];});
  });
  return Object.values(m).sort((x,y)=>(y.opening?1:0)-(x.opening?1:0)||(x.manual?1:0)-(y.manual?1:0)||String(x.adate).localeCompare(String(y.adate))||String(x.challanNo).localeCompare(String(y.challanNo)));
}
function detailHTML(r){
  const o=r.order,a=r.alloc,v=getView();
  const sizes=SIZES.filter(s=>o.sizes[s]||ITEMS.some(it=>a[it].ch[s]||a[it].ph[s]));
  const show=r.items.length?r.items:DEF;
  let h='<div class="scroll"><table class="grid"><tr><th class="l">Row</th>'+sizes.map(s=>'<th>'+s+'</th>').join('')+'<th>Total</th></tr>';
  h+='<tr class="h"><td class="l">1. Order Qty</td>'+sizes.map(s=>'<td>'+fmt(o.sizes[s])+'</td>').join('')+'<td>'+fmt(sum(o.sizes))+'</td></tr>';
  show.forEach(it=>{
    const x=a[it];
    h+='<tr class="sep"><td class="l"><b>'+it+'</b> 2. Challan Qty</td>'+sizes.map(s=>adjCell(x,'ch',s)).join('')+'<td>'+fmt(sum(x.ch))+'</td></tr>';
    h+='<tr><td class="l">'+it+' 3. Physical Qty</td>'+sizes.map(s=>adjCell(x,'ph',s)).join('')+'<td>'+fmt(sum(x.ph))+'</td></tr>';
    h+='<tr><td class="l">'+it+' 4. Challan Short(-)/Excess(+)</td>'+sizes.map(s=>'<td>'+shEx((x.ph[s]||0)-(x.ch[s]||0))+'</td>').join('')+'<td>'+shEx(sum(x.ph)-sum(x.ch))+'</td></tr>';
    h+='<tr><td class="l"><b>'+it+' 5. Order Short</b> (Order - Physical)</td>'+sizes.map(s=>'<td>'+shOrd((o.sizes[s]||0)-(x.ph[s]||0))+'</td>').join('')+'<td>'+shOrd(sum(o.sizes)-sum(x.ph))+'</td></tr>';
  });
  h+='</table></div>';
  show.forEach(it=>{
    const ps=partsOf(r,it),x=a[it];
    h+='<div style="margin:16px 0 6px"><b>'+it+': kon challan theke koto neya hoyeche</b> <span class="muted">(PO = challan er PO ei order er sathe mile gese, FIFO = PO chara / PO er beshi qty, Ex-Factory krome)</span></div>';
    if(!ps.length){h+='<div class="note">Ekhono kono challan ei order e boshe nai.</div>';return;}
    h+='<div class="scroll"><table><thead><tr><th>Challan</th><th>A.Date</th><th>PO</th><th>Kivabe</th><th class="n">Challan Qty (ei order e)</th><th class="n">Physical (ei order e)</th><th class="n">Short(-)/Excess(+)</th><th class="n">Challan er mot Physical</th><th class="n">Shob order e use</th><th class="n">Baki (WH Stock)</th></tr></thead><tbody>';
    let tc=0,tp=0;
    ps.forEach(p=>{const c=sum(p.ch),ph=sum(p.ph),inf=v.entryInfo[p.eid];tc+=c;tp+=ph;
      h+='<tr><td>'+(p.manual?'<i>Manual adjust</i>':p.opening?'<i>Opening (baseline)</i>':'<b>'+esc(p.challanNo)+'</b>')+'</td><td>'+(p.adate?dmy(p.adate):'')+'</td><td>'+esc(Core.poTokens(p.po).join(', '))+'</td><td>'+srcTag(p)+'</td><td class="n">'+fmt(c)+'</td><td class="n">'+fmt(ph)+'</td><td class="n">'+shEx(ph-c)+'</td><td class="n">'+(inf?fmt(inf.total):'')+'</td><td class="n">'+(inf?fmt(inf.used):'')+'</td><td class="n">'+(inf?(inf.left?'<b>'+fmt(inf.left)+'</b>':'0'):'')+'</td></tr>';});
    h+='<tr class="sep"><td colspan="4"><b>Total ('+ps.length+' ta challan)</b></td><td class="n"><b>'+fmt(tc)+'</b></td><td class="n"><b>'+fmt(tp)+'</b></td><td class="n">'+shEx(tp-tc)+'</td><td colspan="3" class="n">Order Short: '+(sum(o.sizes)-tp>0?shortHTML(sum(o.sizes)-tp):'0')+'</td></tr></tbody></table></div>';
    h+='<details style="margin-top:6px"><summary class="muted" style="cursor:pointer">'+it+' challan wise, size wise dekho</summary><div class="scroll"><table class="grid"><tr><th class="l">'+it+'</th>'+sizes.map(s=>'<th>'+s+'</th>').join('')+'<th>Total</th></tr>'
      +'<tr class="h"><td class="l">Order Qty</td>'+sizes.map(s=>'<td>'+fmt(o.sizes[s])+'</td>').join('')+'<td>'+fmt(sum(o.sizes))+'</td></tr>'
      +ps.map(p=>{const lab=(p.manual?'Manual adjust':p.opening?'Opening (baseline)':'Challan '+esc(p.challanNo))+(p.adate?' ('+dmy(p.adate)+')':'');
        return '<tr class="sep"><td class="l"><b>'+lab+'</b> Challan</td>'+sizes.map(s=>'<td>'+fmt(p.ch[s])+'</td>').join('')+'<td>'+fmt(sum(p.ch))+'</td></tr>'
        +'<tr><td class="l">&nbsp;&nbsp;Physical</td>'+sizes.map(s=>'<td>'+fmt(p.ph[s])+'</td>').join('')+'<td>'+fmt(sum(p.ph))+'</td></tr>'
        +'<tr><td class="l">&nbsp;&nbsp;Short(-)/Excess(+)</td>'+sizes.map(s=>'<td>'+shEx((p.ph[s]||0)-(p.ch[s]||0))+'</td>').join('')+'<td>'+shEx(sum(p.ph)-sum(p.ch))+'</td></tr>';}).join('')
      +'<tr class="sep"><td class="l"><b>Total Physical</b></td>'+sizes.map(s=>'<td><b>'+fmt(x.ph[s])+'</b></td>').join('')+'<td><b>'+fmt(sum(x.ph))+'</b></td></tr>'
      +'<tr><td class="l"><b>Order Short</b></td>'+sizes.map(s=>'<td>'+shOrd((o.sizes[s]||0)-(x.ph[s]||0))+'</td>').join('')+'<td>'+shOrd(sum(o.sizes)-sum(x.ph))+'</td></tr></table></div></details>';
  });
  if(r.adjs.length)h+='<div class="note" style="margin-top:8px"><b>Manual adjustment:</b><br>'+r.adjs.map(a=>esc(Core.describeAdj(a,S.orders))+' <a href="#" data-act="deladj" data-id="'+a.id+'">[delete]</a>').join('<br>')+'</div>';
  h+='<div class="row" style="margin-top:10px"><span><b>Article '+esc(o.article)+' e use hoy:</b> '+ITEMS.map(it=>'<label style="margin-left:8px"><input type="checkbox" data-act="itemtoggle" data-article="'+esc(o.article)+'" data-item="'+it+'" '+(r.items.includes(it)?'checked':'')+'> '+ILAB[it]+'</label>').join('')+'</span></div>';
  h+='<div class="row" style="margin-top:10px"><label>Status: <select data-act="override" data-id="'+o.id+'">'+['','Not Received','Partial','Received'].map(v=>'<option value="'+v+'" '+((o.statusOverride||'')===v?'selected':'')+'>'+(v||'Auto (ami calculate korbo)')+'</option>').join('')+'</select></label><button class="btn sm" data-act="adjust" data-id="'+o.id+'">Manual adjust</button><button class="btn sec sm" data-act="edit" data-id="'+o.id+'">Edit order</button><button class="btn sec sm" data-act="closeorder" data-id="'+o.id+'">Close this order</button><button class="btn red sm" data-act="delorder" data-id="'+o.id+'">Delete order</button></div>';
  return h;
}

/* ---------------- WH STOCK & COVERAGE ---------------- */
function stockHTML(){
  const v=getView(),cov=Core.stockAndCoverage(v),cf=S.st;
  const arts=[...new Set(cov.map(g=>g.article))].sort();
  let list=cov.filter(g=>(!cf.article||g.article===cf.article)&&(!cf.item||g.item===cf.item));
  if(cf.onlyShort)list=list.filter(g=>g.ships.some(s=>s.shortT>0));
  let h=hintHTML(sizeHints())+'<div class="card"><h2>WH Stock ar Shipment Coverage</h2><p class="hint">WH Stock = je Received qty kono order e jay nai (Baseline er WH Stock + cutoff er por asha challan, order e allocate howar por ja baki). Stock ta shipment er open balance er upor Ex-Factory age-pore krome boshiye dekhano hoyeche: kon shipment er jonno material ache, kon size e short.</p>'
   +'<div class="row" style="gap:12px;flex-wrap:wrap"><label>Article <select id="stA"><option value="">Shob</option>'+arts.map(a=>'<option '+(cf.article===a?'selected':'')+'>'+esc(a)+'</option>').join('')+'</select></label>'
   +'<label>Item <select id="stI"><option value="">Shob</option>'+ITEMS.map(i=>'<option value="'+i+'" '+(cf.item===i?'selected':'')+'>'+ILAB[i]+'</option>').join('')+'</select></label>'
   +'<label><input type="checkbox" id="stS" '+(cf.onlyShort?'checked':'')+'> Shudhu short ache emon</label><span style="flex:1"></span><button class="btn" data-act="stockexport">Download Excel</button></div></div>';
  if(!list.length)return h+'<div class="card"><div class="note">Dekhanor moto stock ba open shipment nai.</div></div>';
  list.forEach(g=>{
    const key=g.article+'|'+g.item+'|'+g.color;
    h+='<div class="grp"><div class="gh"><b style="font-size:15px">'+esc(g.article)+colTag(g.color)+'</b><span>'+ILAB[g.item]+'</span><span>WH Stock: <b>'+fmt(g.stockT)+'</b></span><span>Shipment cover korar por baki (free): <b>'+fmt(g.freeT)+'</b></span><span style="flex:1"></span><button class="btn sec sm" data-act="stockadj" data-article="'+esc(g.article)+'" data-item="'+g.item+'">Manual adjust</button></div><div class="gb">';
    if(!g.ships.length)h+='<div class="muted">Ei article/item er kono open shipment nai, stock ta free ache.</div>';
    else{
      h+='<div class="scroll"><table class="small"><thead><tr><th>Ex-Factory</th><th>Order</th><th class="n">Open balance</th><th class="n">Stock theke cover</th><th class="n">Short</th><th>State</th></tr></thead><tbody>';
      g.ships.forEach((s,i)=>{const k=key+'|'+i,op=S.open.has(k);
        h+='<tr class="ord" data-act="togglek" data-k="'+esc(k)+'"><td>'+dmy(s.exFactory)+'</td><td>'+esc(s.orders.map(ordName).join(', '))+'</td><td class="n">'+fmt(s.needT)+'</td><td class="n">'+fmt(s.covT)+'</td><td class="n">'+shortHTML(s.shortT)+'</td><td><span class="stt '+s.state+'">'+s.state+'</span></td></tr>';
        if(op){const sz=SIZES.filter(z=>s.need[z]||g.stock[z]);
          h+='<tr><td colspan="6" class="detail"><div class="scroll"><table class="grid"><tr><th class="l">Size</th>'+sz.map(z=>'<th>'+z+'</th>').join('')+'<th>Total</th></tr><tr class="h"><td class="l">Open balance</td>'+sz.map(z=>'<td>'+fmt(s.need[z])+'</td>').join('')+'<td>'+fmt(s.needT)+'</td></tr><tr><td class="l">Stock theke cover</td>'+sz.map(z=>'<td>'+fmt(s.cov[z])+'</td>').join('')+'<td>'+fmt(s.covT)+'</td></tr><tr><td class="l"><b>Short</b></td>'+sz.map(z=>'<td>'+(s.short[z]?'<span class="short">'+fmt(s.short[z])+'</span>':'')+'</td>').join('')+'<td>'+shortHTML(s.shortT)+'</td></tr></table></div></td></tr>';}
      });
      h+='</tbody></table></div>';
    }
    const sz=SIZES.filter(z=>g.stock[z]||g.free[z]);
    h+='<div class="scroll" style="margin-top:8px"><table class="grid"><tr><th class="l">WH Stock (size wise)</th>'+sz.map(z=>'<th>'+z+'</th>').join('')+'<th>Total</th></tr><tr><td class="l">Stock</td>'+sz.map(z=>'<td>'+fmt(g.stock[z])+'</td>').join('')+'<td>'+fmt(g.stockT)+'</td></tr><tr><td class="l">Free (cover er por)</td>'+sz.map(z=>'<td>'+fmt(g.free[z])+'</td>').join('')+'<td>'+fmt(g.freeT)+'</td></tr></table></div></div></div>';
  });
  const sa=S.adjs.filter(a=>(a.from&&a.from.t==='stock')||(a.to&&a.to.t==='stock'));
  if(sa.length)h+='<div class="card"><h2>WH Stock manual adjustment</h2>'+sa.map(a=>esc(Core.describeAdj(a,S.orders))+' <a href="#" data-act="deladj" data-id="'+a.id+'">[delete]</a>').join('<br>')+'</div>';
  return h;
}
async function stockExport(){
  const v=getView(),cov=Core.stockAndCoverage(v);
  const wb=new ExcelJS.Workbook();
  const st=wb.addWorksheet('WH Stock');
  st.addRow(['Article','Color','Item','Row'].concat(SIZES).concat(['Total']));st.getRow(1).font={bold:true};
  cov.filter(g=>g.stockT).forEach(g=>{st.addRow([g.article,g.color,g.item,'WH Stock'].concat(SIZES.map(s=>g.stock[s]||null)).concat([g.stockT]));st.addRow([g.article,g.color,g.item,'Free (cover er por)'].concat(SIZES.map(s=>g.free[s]||null)).concat([g.freeT]));});
  st.getColumn(4).width=26;
  const cv=wb.addWorksheet('Coverage');
  cv.addRow(['Article','Color','Item','Ex-Factory','Order','Open balance','Covered','Short','State']);cv.getRow(1).font={bold:true};
  cov.forEach(g=>g.ships.forEach(s=>{const r=cv.addRow([g.article,g.color,g.item,s.exFactory,s.orders.map(ordName).join(', '),s.needT,s.covT,s.shortT,s.state]);if(s.shortT>0)r.getCell(8).font={bold:true,color:{argb:'FFC00000'}};}));
  [10,10,10,12,34,12,10,10,10].forEach((w,i)=>cv.getColumn(i+1).width=w);
  dl(await wb.xlsx.writeBuffer(),'WH_Stock_Coverage_'+todayISO()+'.xlsx');
}

/* ---------------- BASELINE ---------------- */
function baseChecksHTML(v){
  const ch=v.opening.checks;
  if(!ch.length)return '<div class="note">Ekhono baseline nai.</div>';
  let h='<div class="scroll"><table class="small"><thead><tr><th>Article</th><th>Item</th><th>Ex-Factory</th><th class="n">Order Qty (shipment)</th><th class="n">Receive Balance</th><th class="n">Opening received</th><th class="n">WH Stock</th><th>Cutoff challan</th><th>Check</th></tr></thead><tbody>';
  ch.slice().sort((a,b)=>a.base.article.localeCompare(b.base.article)||String(a.base.exFactory).localeCompare(String(b.base.exFactory))).forEach(c=>{
    const d=c.base;let st;
    if(c.over.length){const noOrd=c.over.some(o=>!o.order);st='<span class="warnred">Kichu size e Receive Balance Order Qty er cheye beshi (mot hishabe noy, size wise): '+esc(c.over.map(o=>'size '+o.size+' - balance '+o.balance+', order '+(o.order||'nai')).join(' | '))+'</span><div class="muted" style="margin-top:4px">'+(noOrd?'Order e ei size gulo nai - order er size breakdown ba Ex-Factory/article baseline er sathe mile nai, Orders tab e check koro. ':'Choto parthokko - hoyto PO qty ar baseline er size qty er tafat. ')+'Ei size e Opening received 0 dhora hoyeche.</div>';}
    else if(c.note==='noship')st='<span class="tag">Ex-Factory nai, shudhu stock</span>';
    else if(c.note==='noorder')st='<span class="tag bad">Ei article + Ex-Factory te order nai</span>';
    else st='<span class="tag ok">OK ('+c.orders.length+' order)</span>';
    h+='<tr><td>'+esc(d.article)+colTag(d.color)+'</td><td>'+ILAB[d.item]+'</td><td>'+dmy(d.exFactory)+'</td><td class="n">'+fmt(c.orderQty)+'</td><td class="n">'+fmt(c.balance)+'</td><td class="n">'+fmt(c.opening)+'</td><td class="n">'+fmt(sum(d.stock))+'</td><td>'+esc(d.cutoff)+'</td><td>'+st+'</td></tr>';});
  return h+'</tbody></table></div>';
}
function baseHTML(){
  const B=S.bs;
  let h='<div class="card"><h2>1. Baseline file upload</h2><p class="hint">Je file e protita article/item er <b>Receive Balance</b> (oi shipment er ja ekhono receive hoy nai), <b>WH Stock</b> (size wise) ar <b>Remarks</b> e cutoff challan no ache. Ei challan porjonto (ar tar ager) challan hishab e ashbe na; tar por je challan asbe sheigulo count hobe. Notun baseline save korle ager baseline muche jabe.</p><div class="row"><input type="file" id="baseFile" accept=".xlsx,.xls"></div>';
  if(B.err)h+='<div class="note e">'+esc(B.err)+'</div>';
  if(B.parsed){
    const p=B.parsed;
    h+='<p style="margin:12px 0 4px"><b>'+esc(B.fileName)+'</b> (sheet: '+esc(p.sheet)+'): <b>'+p.docs.length+'</b> ta article/item block, WH Stock mot <b>'+fmt(p.docs.reduce((t,d)=>t+sum(d.stock),0))+'</b>, Receive Balance mot <b>'+fmt(p.docs.reduce((t,d)=>t+sum(d.balance),0))+'</b>.</p>';
    if(p.warnings.length)h+='<div class="note w"><b>Warning:</b><br>'+p.warnings.map(esc).join('<br>')+'</div>';
    h+='<div class="scroll"><table class="small"><thead><tr><th>Article</th><th>Color</th><th>Item</th><th>Ex-Factory</th><th class="n">Receive Balance</th><th class="n">WH Stock</th><th>Cutoff challan</th></tr></thead><tbody>'+p.docs.map(d=>'<tr><td>'+esc(d.article)+'</td><td>'+esc(d.color)+'</td><td>'+ILAB[d.item]+'</td><td>'+dmy(d.exFactory)+'</td><td class="n">'+fmt(sum(d.balance))+'</td><td class="n">'+fmt(sum(d.stock))+'</td><td>'+esc(d.cutoff)+'</td></tr>').join('')+'</tbody></table></div>';
    h+='<div class="row" style="margin-top:12px"><button class="btn" data-act="dobase" '+(p.docs.length?'':'disabled')+'>Baseline save korbo</button><button class="btn sec" data-act="cancelbase">Cancel</button></div>';
  }
  h+='</div><div class="card"><h2>2. Ekhon ja save ache (order er sathe milano)</h2><p class="hint">Opening received = shipment er Order Qty - Receive Balance (size wise). Eta order gulo jei krome add hoyeche shei krome boshe. Receive Balance Order Qty er beshi hole lal warning dekhabe (order qty ba baseline thik koro).</p>'+baseChecksHTML(getView())+'</div>';
  return h;
}

/* ---------------- ORDERS (template) ---------------- */
function addHTML(){
  const A=S.add;
  let h='<div class="card"><h2>Notun order add (template)</h2><p class="hint">Template download koro, fill koro, upload koro. Size wise ja qty dibe sheitai Order Qty hobe. Je article e ekadhik color ache (jemon 200112 Camel / Coyote) sheikhane Color column e color likho; color gulo kokhono mix hobe na.</p><div class="row"><button class="btn sec" data-act="tpl">Download template</button><input type="file" id="addFile" accept=".xlsx,.xls"></div>';
  if(A.err)h+='<div class="note e">'+esc(A.err)+'</div>';
  if(A.plan){
    h+='<p style="margin:12px 0 4px"><b>'+esc(A.fileName)+'</b>: '+A.plan.length+' ta order porlam.</p>';
    if(A.errors.length)h+='<div class="note e"><b>Ei row gulo add hobe na:</b><br>'+A.errors.map(e=>'Row '+e.row+': '+esc(e.problems.join(', '))).join('<br>')+'</div>';
    h+='<div class="scroll"><table><thead><tr><th>Row</th><th>Article</th><th>Color</th><th>Order No</th><th>Ex-Factory</th><th class="n">Order Qty</th><th>Ki hobe</th></tr></thead><tbody>';
    A.plan.forEach((p,i)=>{
      const r=p.row;let act='';
      if(p.needsAsk){const ex=p.clash[0];act='<div class="note w" style="margin:0 0 4px">Same Order No, Ex-Factory ar Color age ache (S/N '+(S.orders.slice().sort((a,b)=>a.seq-b.seq).findIndex(o=>o.id===ex.id)+1)+', qty '+fmt(sum(ex.sizes))+')</div><select data-act="adec" data-i="'+i+'"><option value="">-- bachai koro --</option><option value="new" '+(p.decision==='new'?'selected':'')+'>Notun alada order</option><option value="merge" '+(p.decision==='merge'?'selected':'')+'>Agertar sathe jog koro</option><option value="skip" '+(p.decision==='skip'?'selected':'')+'>Skip</option></select>';}
      else act='<span class="tag ok">notun order</span>'+(p.sameOrderNo.length?' <span class="muted">(same Order No, Ex-Factory/Color alada)</span>':'');
      h+='<tr><td>'+r.row+'</td><td>'+esc(r.article)+'</td><td>'+esc(r.color)+'</td><td>'+esc(r.orderNo)+'</td><td>'+dmy(r.exFactory)+'</td><td class="n">'+fmt(sum(r.sizes))+'</td><td>'+act+'</td></tr>';
    });
    h+='</tbody></table></div><div class="row" style="margin-top:12px"><button class="btn" data-act="doadd" '+(A.plan.length?'':'disabled')+'>Add korbo</button><button class="btn sec" data-act="canceladd">Cancel</button></div>';
  }
  return h+'</div>';
}

/* ---------------- RECEIPTS UPLOAD ---------------- */
function relevantInfo(){
  const U=S.up,p=U.parsed;if(!p)return null;
  const arts=new Set(S.orders.map(o=>o.article));
  const allowed=(a,it)=>{const ov=S.itemOverride[a];if(ov&&ov.length)return ov.includes(it);const fx=Core.fixedItems(a);return !fx||fx.includes(it);};
  const onFor=l=>l.articles.some(a=>(arts.has(a)||S.base.some(d=>d.article===a&&d.item===l.item))&&allowed(a,l.item));
  const rel=p.lines.filter(onFor);
  const off=p.lines.filter(l=>l.articles.some(a=>arts.has(a))&&!onFor(l));
  const noOrder={};p.lines.filter(l=>!l.articles.some(a=>arts.has(a)||S.base.some(d=>d.article===a))).forEach(l=>{const k=l.articles.join('+')+' ('+l.item+')';noOrder[k]=(noOrder[k]||0)+1;});
  const groups={};rel.forEach(l=>{const k=l.item+'|'+l.articles.join('+');(groups[k]=groups[k]||{item:l.item,articles:l.articles,sheets:{}}).sheets[l.sheet]=(groups[k].sheets[l.sheet]||0)+1;});
  const multi=Object.values(groups).filter(g=>Object.keys(g.sheets).length>1);
  return {rel,noOrder,multi,off};
}
function poNote(l){
  const t=Core.poTokens(l.po);if(!t.length)return '<span class="tag">PO chara</span>';
  const ords=S.orders.filter(o=>l.articles.includes(o.article)).map(o=>o.orderNo);
  const hit=t.filter(x=>ords.includes(x));
  return hit.length?'<span class="tag ok">PO match: '+esc(hit.join(', '))+(t.length>hit.length?' (baki '+(t.length-hit.length)+' ta PO system e nai)':'')+'</span>'
                   :'<span class="tag">PO system e nai: '+esc(t.join(', '))+'</span>';
}
function selectedLines(){
  const info=relevantInfo();if(!info)return [];
  return info.rel.filter(l=>S.up.sheetOn[l.sheet]!==false);
}
function sheetCheckHTML(p){
  const arts=new Set(S.orders.map(o=>o.article));
  const rows=p.sheetInfo.filter(i=>i.articles.some(a=>arts.has(a)||S.base.some(d=>d.article===a&&d.item===i.item)));
  if(!rows.length)return '';
  const U=S.up;
  let h='<h2 style="margin-top:14px;font-size:14px">File check (baseline cutoff onujayi)</h2><div class="scroll"><table class="small"><thead><tr><th>Sheet</th><th>Item</th><th>Cutoff challan (baseline)</th><th class="n">Sheet e challan</th><th class="n">Cutoff porjonto skip</th><th class="n">Notun (count hobe)</th><th>Check</th></tr></thead><tbody>';
  rows.forEach(i=>{
    let st;
    if(i.status==='cut')st='<span class="tag ok">Cutoff row '+i.cutoffRow+' e peyechi</span>';
    else if(i.status==='notfound')st='<span class="tag bad">Cutoff challan ei sheet e nai</span> <label style="margin-left:6px"><input type="checkbox" data-act="cntall" data-sheet="'+esc(i.sheet)+'" '+(U.countAll[i.sheet]?'checked':'')+'> tobuo sob count koro</label>';
    else if(i.status==='nocutoff')st='<span class="tag">Baseline e cutoff nai</span>';
    else if(i.status==='notuse')st='<span class="tag bad">Item map e ei article e ei item lage na (skip)</span>';
    else if(i.status==='noitem')st='<span class="tag bad">Baseline e ei item nai (skip)</span> <label style="margin-left:6px"><input type="checkbox" data-act="cntall" data-sheet="'+esc(i.sheet)+'" '+(U.countAll[i.sheet]?'checked':'')+'> tobuo count koro</label>';
    else st='<span class="tag">Baseline nai (date range onujayi)</span>';
    h+='<tr><td>'+esc(i.sheet)+'</td><td>'+ILAB[i.item]+'</td><td>'+esc(i.cutoffNo)+'</td><td class="n">'+i.total+'</td><td class="n">'+i.skipped+'</td><td class="n"><b>'+i.kept+'</b></td><td>'+st+'</td></tr>';});
  h+='</tbody></table></div><div class="muted" style="margin:6px 0">"Cutoff challan nai" hole bujhte hobe file ta baseline er cheye purono; sob challan baseline e dhora dhore skip kora hoyeche. Jodi sheet e challan ache kintu baseline e nei, tick diye count koro.</div>';
  return h;
}
function recvHTML(){
  const U=S.up;
  let h='<div class="card"><h2>Receive report upload</h2><p class="hint">"AMG Outsole Insocks Shoe last size wise rcv report" file ta dao. Midsole→IMEVA, Rubber/Outsole→Rubber, Insocks sheet theke data jabe. Baseline thakle cutoff challan porjonto skip hobe; challan no + A.Date dekhe shudhu notun challan add hobe. Calculation shob Physical (Total Received Good) diye.</p><div class="row"><input type="file" id="upFile" accept=".xlsx,.xls"><label>From (A.Date) <input type="date" id="upFrom" value="'+U.from+'"></label><label>To <input type="date" id="upTo" value="'+U.to+'"></label>'+(U.wb?'<button class="btn sec" data-act="reparse">Abar porbo</button>':'')+'</div><div class="muted" style="margin-top:6px">From/To shudhu baseline nai emon sheet er jonno kaj kore.</div>';
  if(!S.orders.length&&!S.base.length)h+='<div class="note w">Age order ("Orders" tab) ar baseline ("Baseline" tab) dao.</div>';
  if(U.err)h+='<div class="note e">'+esc(U.err)+'</div>';
  if(!U.parsed){return h+'</div>';}
  const p=U.parsed,info=relevantInfo();
  h+='<p style="margin:12px 0 4px"><b>'+esc(U.fileName)+'</b>: '+p.sheets.length+' ta Midsole/Rubber/Outsole/Insocks sheet, cutoff er por <b>'+p.lines.length+'</b> ta challan line.</p>';
  if(p.warnings.length)h+='<div class="note w"><b>Warning:</b><br>'+p.warnings.map(esc).join('<br>')+'</div>';
  h+=sheetCheckHTML(p);
  if(Object.keys(info.noOrder).length)h+='<div class="note">Ei article gulor order/baseline nai, tai skip: '+Object.entries(info.noOrder).map(([k,n])=>esc(k)+' - '+n+' challan').join(', ')+'.</div>';
  if(info.off.length){const c={};info.off.forEach(l=>{const k=l.articles.join('+')+' ('+l.item+')';c[k]=(c[k]||0)+1;});h+='<div class="note">Ei item gulo article e "use hoy na" set kora, tai skip: '+Object.entries(c).map(([k,n])=>esc(k)+' - '+n+' challan').join(', ')+'.</div>';}
  if(info.multi.length){
    h+='<div class="note w"><b>Ekoi article e ekadhik sheet ache. Kon kon sheet er challan nibo?</b>';
    info.multi.forEach(g=>{h+='<div style="margin-top:6px">'+esc(g.item)+' - article '+esc(g.articles.join('+'))+': '+Object.entries(g.sheets).map(([sh,n])=>'<label style="margin-right:14px"><input type="checkbox" data-act="sheetsel" data-sheet="'+esc(sh)+'" '+(U.sheetOn[sh]!==false?'checked':'')+'> '+esc(sh)+' ('+n+' challan)</label>').join('')+'</div>';});
    h+='</div>';
  }
  const sel=selectedLines();
  const rec=Core.reconcile(sel,S.entries);
  U.rec=rec;
  h+=hintHTML(Core.detectShifts(sel,S.orders,S.sizeShift),'w');
  const mc=Core.multiColors(S.entries.concat(sel).concat([]),S.base);
  const noCol=sel.filter(l=>l.articles.some(a=>mc.has(a+'|'+l.item)&&!S.orders.some(o=>o.article===a&&Core.colorKey(o.color)===Core.colorKey(l.color))));
  if(noCol.length)h+='<div class="note w"><b>Color check:</b> '+[...new Set(noCol.map(l=>l.sheet))].map(esc).join(', ')+' er color er order nai. Order e oi color boshale tobei ei challan order e boshbe; na hole WH Stock e thakbe.</div>';
  h+='<div class="row" style="margin:10px 0"><span class="tag ok">'+rec.fresh.length+' notun</span><span class="tag">'+rec.conflicts.length+' conflict</span><span class="tag" style="background:#eee;color:#555">'+rec.dup.length+' agei add kora (skip)</span>'+(rec.poUpdates.length?'<span class="tag" style="background:#eef5fc;color:#26435f">'+rec.poUpdates.length+' challan er PO-NO update hobe</span>':'')+'</div>';
  if(rec.conflicts.length){
    h+='<div class="note w"><b>Same challan no + date, kintu qty alada. Ki korbo?</b></div><div class="scroll"><table><thead><tr><th>Sheet</th><th>Challan</th><th>A.Date</th><th class="n">Ager Challan/Recv</th><th class="n">Notun Challan/Recv</th><th>Decision</th></tr></thead><tbody>';
    rec.conflicts.forEach((c,i)=>{const ck=Core.keyOf(c.line)+'|'+Core.sigOf(c.line);const ch=U.choice[ck]||'';h+='<tr><td>'+esc(c.line.sheet)+'</td><td>'+esc(c.line.challanNo)+'</td><td>'+dmy(c.line.adate)+'</td><td class="n">'+fmt(sum(c.existing.inv))+' / '+fmt(sum(c.existing.good))+'</td><td class="n">'+fmt(sum(c.line.inv))+' / '+fmt(sum(c.line.good))+'</td><td><select data-act="cchoice" data-k="'+esc(ck)+'"><option value="">-- bachai koro --</option><option value="add" '+(ch==='add'?'selected':'')+'>Alada entry hishebe add</option><option value="update" '+(ch==='update'?'selected':'')+'>Ager ta update koro</option><option value="skip" '+(ch==='skip'?'selected':'')+'>Skip</option></select></td></tr>';});
    h+='</tbody></table></div>';
  }
  if(rec.fresh.length){
    h+='<h2 style="margin-top:14px;font-size:14px">Notun challan</h2><div class="scroll"><table><thead><tr><th></th><th>Item</th><th>Article</th><th>Sheet</th><th>Challan</th><th>A.Date</th><th class="n">Challan Qty</th><th class="n">Received (Good)</th><th>Check</th></tr></thead><tbody>';
    rec.fresh.forEach((l,i)=>{const on=U.includeNew[l.sheet+'|'+l.challanNo+'|'+l.adate+'|'+Core.sigOf(l)]!==false;
      h+='<tr><td><input type="checkbox" data-act="inc" data-k="'+esc(l.sheet+'|'+l.challanNo+'|'+l.adate+'|'+Core.sigOf(l))+'" '+(on?'checked':'')+'></td><td>'+l.item+'</td><td>'+esc(l.articles.join('+'))+'</td><td>'+esc(l.sheet)+'</td><td>'+esc(l.challanNo)+'</td><td>'+dmy(l.adate)+'</td><td class="n">'+fmt(sum(l.inv))+'</td><td class="n">'+fmt(sum(l.good))+'</td><td>'+poNote(l)+l.flags.map(f=>'<span class="tag">'+esc(f)+'</span>').join('')+'</td></tr>';});
    h+='</tbody></table></div><div class="muted" style="margin:6px 0">Yellow tag wala line gulo ekbar dekhe niyo; dorkar na hole tick tule dao.</div>';
  }
  const canSave=rec.fresh.length||rec.conflicts.length||rec.poUpdates.length;
  h+='<div class="row" style="margin-top:12px"><button class="btn" data-act="dosave" '+(canSave?'':'disabled')+'>Save korbo</button><button class="btn sec" data-act="cancelup">Cancel</button></div></div>';
  return h;
}

/* ---------------- SHIPMENT (challan wise) ---------------- */
function shipRowsData(r,it,metric){
  const o=r.order,a=r.alloc[it],k=metric;
  const sizes=SIZES.filter(z=>o.sizes[z]||a.parts.some(p=>p[k][z]));
  const parts=a.parts.filter(p=>sum(p[k])).sort((x,y)=>(y.opening?1:0)-(x.opening?1:0)||(x.manual?1:0)-(y.manual?1:0)||String(x.adate).localeCompare(String(y.adate))||String(x.challanNo).localeCompare(String(y.challanNo)));
  const got={};sizes.forEach(z=>{got[z]=a[k][z]||0;});
  const bl={};sizes.forEach(z=>{bl[z]=(o.sizes[z]||0)-got[z];});
  return {sizes,parts,got,bal:bl,order:sum(o.sizes),gotT:sum(got),balT:sum(bl)};
}
const partLabel=p=>p.manual?'<i>Manual adjust</i>':p.opening?'<i>Opening (baseline)</i>':'Challan <b>'+esc(p.challanNo)+'</b>';
function shipBlockHTML(r,it,metric){
  const d=shipRowsData(r,it,metric),o=r.order,lab=metric==='ph'?'Received (Physical)':'Challan Qty';
  let h='<div class="scroll"><table class="grid"><tr><th class="l">'+it+'</th><th class="l">A.Date</th>'+d.sizes.map(z=>'<th>'+z+'</th>').join('')+'<th>Total</th></tr>';
  h+='<tr class="h"><td class="l">Order Qty</td><td></td>'+d.sizes.map(z=>'<td>'+fmt(o.sizes[z])+'</td>').join('')+'<td>'+fmt(d.order)+'</td></tr>';
  if(!d.parts.length)h+='<tr><td class="l muted" colspan="'+(d.sizes.length+3)+'">Ekhono kono challan ei order e boshe nai.</td></tr>';
  d.parts.forEach(p=>{h+='<tr><td class="l">'+partLabel(p)+'</td><td class="l">'+(p.adate?dmy(p.adate):'')+'</td>'+d.sizes.map(z=>'<td>'+fmt(p[metric][z])+'</td>').join('')+'<td>'+fmt(sum(p[metric]))+'</td></tr>';});
  h+='<tr class="sep"><td class="l"><b>Total '+lab+'</b></td><td></td>'+d.sizes.map(z=>'<td><b>'+fmt(d.got[z])+'</b></td>').join('')+'<td><b>'+fmt(d.gotT)+'</b></td></tr>';
  h+='<tr><td class="l"><b>Balance (Order - '+(metric==='ph'?'Received':'Challan')+')</b></td><td></td>'+d.sizes.map(z=>'<td>'+(d.bal[z]>0?'<span class="short">'+fmt(d.bal[z])+'</span>':d.bal[z]<0?'<span class="pos">+'+fmt(-d.bal[z])+'</span>':'')+'</td>').join('')+'<td>'+(d.balT>0?'<span class="short">'+fmt(d.balT)+'</span>':fmt(d.balT))+'</td></tr></table></div>';
  return h;
}
function shipDates(){return [...new Set(S.orders.map(o=>o.exFactory).filter(Boolean))].sort();}
function shipData(){
  const cf=S.ship,v=getView(),dates=shipDates();
  if(!dates.includes(cf.date)){const t=todayISO();cf.date=dates.find(d=>d>=t)||dates[dates.length-1]||'';}
  const rows=v.rows.filter(r=>r.order.exFactory===cf.date&&(!cf.article||r.order.article===cf.article));
  return {v,dates,rows};
}
/* one group = article + colour + item of the selected shipment (Ex-Factory) */
function shipGroups(rows,itemF){
  const G={};
  rows.forEach(r=>{(r.items.length?r.items:DEF).filter(it=>itemF==='all'||itemF===it).forEach(it=>{
    const k=r.order.article+'|'+(r.order.color||'')+'|'+it;
    const g=G[k]=G[k]||{article:r.order.article,color:r.order.color||'',item:it,orders:[],ch:{},qty:0,alloc:0};
    const a=r.alloc[it],q=sum(r.order.sizes),ph=sum(a.ph);
    g.orders.push({r,qty:q,ph,ch:sum(a.ch)});g.qty+=q;g.alloc+=ph;
    partsOf(r,it).forEach(p=>{
      const c=g.ch[p.eid]=g.ch[p.eid]||{p,chA:0,phA:0,po:0,fifo:0,other:0,orders:{}};
      const ph2=sum(p.ph);c.chA+=sum(p.ch);c.phA+=ph2;
      if(p.opening||p.manual)c.other+=ph2;else if(p.byPo)c.po+=ph2;else c.fifo+=ph2;
      c.orders[r.order.orderNo]=(c.orders[r.order.orderNo]||0)+ph2;
    });
  });});
  return Object.values(G).sort((a,b)=>a.article.localeCompare(b.article)||String(a.color).localeCompare(b.color)||ITEMS.indexOf(a.item)-ITEMS.indexOf(b.item)).map(g=>{
    g.challans=Object.values(g.ch).sort((x,y)=>(y.p.opening?1:0)-(x.p.opening?1:0)||(x.p.manual?1:0)-(y.p.manual?1:0)||String(x.p.adate).localeCompare(String(y.p.adate))||String(x.p.challanNo).localeCompare(String(y.p.challanNo)));
    g.short=g.qty-g.alloc;return g;});
}
const plab=p=>p.manual?'Manual adjust':p.opening?'Opening (baseline)':p.challanNo;
function shipHTML(){
  const cf=S.ship,{v,dates,rows}=shipData();
  if(!dates.length)return '<div class="card"><h2>Shipment wise challan details</h2><div class="note">Ekhono order nai.</div></div>';
  const arts=[...new Set(v.rows.filter(r=>r.order.exFactory===cf.date).map(r=>r.order.article))].sort();
  let h='<div class="card"><h2>Shipment wise: Shipment Qty → challan wise Physical, PO ar Allocated → Short</h2><p class="hint">Ek shipment date (Ex-Factory) select koro. Protita article/item er Shipment Qty, kon challan theke (PO te ar FIFO te) koto allocate hoyeche, challan e koto baki, ar Short koto.</p>'
   +'<div class="row" style="gap:12px;flex-wrap:wrap;margin-bottom:10px"><label>Shipment date <select id="shDate">'+dates.map(d=>'<option value="'+d+'" '+(cf.date===d?'selected':'')+'>'+dmy(d)+'</option>').join('')+'</select></label>'
   +'<label>Article <select id="shArt"><option value="">Shob</option>'+arts.map(a=>'<option '+(cf.article===a?'selected':'')+'>'+esc(a)+'</option>').join('')+'</select></label>'
   +'<label>Item <select id="shItem"><option value="all">Shob item</option>'+ITEMS.map(i=>'<option value="'+i+'" '+(cf.item===i?'selected':'')+'>'+i+'</option>').join('')+'</select></label>'
   +'<label>Size wise block <select id="shMetric"><option value="ph" '+(cf.metric==='ph'?'selected':'')+'>Received (Physical)</option><option value="ch" '+(cf.metric==='ch'?'selected':'')+'>Challan Qty</option></select></label><span style="flex:1"></span><button class="btn" data-act="shipexport">Download Excel</button></div>';
  if(!rows.length)return h+'<div class="note">Ei date e kono order nai.</div></div>';
  const groups=shipGroups(rows,cf.item);
  h+='<div class="scroll"><table><thead><tr><th>Article</th><th>Item</th><th>Order (PO)</th><th class="n">Shipment Qty</th><th class="n">Allocated (Physical)</th><th class="n">Short</th><th class="n">Challan</th></tr></thead><tbody>';
  groups.forEach(g=>{h+='<tr><td>'+esc(g.article)+colTag(g.color)+'</td><td>'+g.item+'</td><td>'+esc(g.orders.map(x=>x.r.order.orderNo+(x.r.order.closed?' (closed)':'')).join(', '))+'</td><td class="n">'+fmt(g.qty)+'</td><td class="n">'+fmt(g.alloc)+'</td><td class="n">'+(g.short>0?shortHTML(g.short):g.short<0?'<span class="pos">+'+fmt(-g.short)+'</span>':'0')+'</td><td class="n">'+g.challans.length+'</td></tr>';});
  h+='</tbody></table></div>';
  groups.forEach(g=>{
    h+='<h3 style="margin:20px 0 6px;font-size:14px">'+esc(g.article)+(g.color?' ['+esc(g.color)+']':'')+' | '+g.item+' | Ex-Factory '+dmy(cf.date)+'</h3>'
     +'<div class="chips" style="margin:0 0 8px"><div class="chip"><b>'+fmt(g.qty)+'</b>Shipment Qty</div><div class="chip"><b>'+fmt(g.alloc)+'</b>Allocated</div><div class="chip '+(g.short>0?'on':'')+'"><b>'+fmt(Math.max(0,g.short))+'</b>Short</div></div>';
    h+='<div class="scroll"><table><thead><tr><th>Order (PO)</th><th class="n">Order Qty</th><th class="n">Challan Qty</th><th class="n">Physical</th><th class="n">Ch Short/Excess</th><th class="n">Order Short</th></tr></thead><tbody>'
     +g.orders.map(x=>'<tr><td>'+esc(x.r.order.orderNo)+'</td><td class="n">'+fmt(x.qty)+'</td><td class="n">'+fmt(x.ch)+'</td><td class="n">'+fmt(x.ph)+'</td><td class="n">'+shEx(x.ph-x.ch)+'</td><td class="n">'+(x.qty-x.ph>0?shortHTML(x.qty-x.ph):shOrd(x.qty-x.ph)||'0')+'</td></tr>').join('')+'</tbody></table></div>';
    if(!g.challans.length){h+='<div class="note">Ekhono kono challan ei shipment e boshe nai.</div>';return;}
    const oth=g.challans.some(c=>c.other);
    h+='<div class="scroll" style="margin-top:8px"><table><thead><tr><th>Challan</th><th>A.Date</th><th>PO</th><th class="n">Challan Qty</th><th class="n">Physical</th><th class="n">Short(-)/Excess(+)</th><th class="n">Allocated PO wise</th><th class="n">Allocated FIFO</th>'+(oth?'<th class="n">Opening / Manual</th>':'')+'<th class="n">Allocated total</th><th>Kon order e</th><th class="n">Challan e baki</th></tr></thead><tbody>';
    let tpo=0,tf=0,to=0,tt=0;
    g.challans.forEach(c=>{const p=c.p,inf=v.entryInfo[p.eid];tpo+=c.po;tf+=c.fifo;to+=c.other;tt+=c.phA;
      const whole=inf?{ch:inf.totalCh,ph:inf.total}:{ch:c.chA,ph:c.phA};
      h+='<tr><td>'+(p.manual||p.opening?'<i>'+plab(p)+'</i>':'<b>'+esc(p.challanNo)+'</b>')+'</td><td>'+(p.adate?dmy(p.adate):'')+'</td><td>'+esc(Core.poTokens(p.po).join(', '))+'</td><td class="n">'+fmt(whole.ch)+'</td><td class="n">'+fmt(whole.ph)+'</td><td class="n">'+shEx(whole.ph-whole.ch)+'</td><td class="n">'+fmt(c.po)+'</td><td class="n">'+fmt(c.fifo)+'</td>'+(oth?'<td class="n">'+fmt(c.other)+'</td>':'')+'<td class="n"><b>'+fmt(c.phA)+'</b></td><td>'+esc(Object.keys(c.orders).map(k=>k+': '+fmt(c.orders[k])).join(', '))+'</td><td class="n">'+(inf?(inf.left?'<b>'+fmt(inf.left)+'</b>':'0'):'')+'</td></tr>';});
    h+='<tr class="sep"><td colspan="6"><b>Total Allocated</b></td><td class="n"><b>'+fmt(tpo)+'</b></td><td class="n"><b>'+fmt(tf)+'</b></td>'+(oth?'<td class="n"><b>'+fmt(to)+'</b></td>':'')+'<td class="n"><b>'+fmt(tt)+'</b></td><td colspan="2">Shipment Qty '+fmt(g.qty)+' | Short: '+(g.short>0?shortHTML(g.short):'0')+'</td></tr></tbody></table></div>';
  });
  h+='<details style="margin-top:18px"><summary style="cursor:pointer"><b>Size wise detail (order wise, challan wise)</b></summary>';
  groups.forEach(g=>g.orders.forEach(x=>{const r=x.r;h+='<h3 style="margin:14px 0 6px;font-size:13px">'+esc(r.order.article)+(r.order.color?' ['+esc(r.order.color)+']':'')+' | Order '+esc(r.order.orderNo)+' | '+g.item+'</h3>'+shipBlockHTML(r,g.item,cf.metric);}));
  return h+'</details></div>';
}
async function shipExport(){
  const cf=S.ship,{v,rows}=shipData();if(!rows.length)return toast('Export korar moto data nai.');
  const groups=shipGroups(rows,cf.item);
  const wb=new ExcelJS.Workbook(),ws0=wb.addWorksheet('Shipment Summary'),ws=wb.addWorksheet('Size wise');
  const hdFill=c=>{c.font={bold:true,color:{argb:'FFFFFFFF'}};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF1F4E79'}};c.alignment={horizontal:'center',wrapText:true};};
  ws0.addRow(['Shipment Ex-Factory '+dmy(cf.date)+' | Shipment Qty -> Challan wise Physical / PO / Allocated -> Short']).font={bold:true,size:12};
  groups.forEach(g=>{
    ws0.addRow([]);
    ws0.addRow(['Article '+g.article+(g.color?' ['+g.color+']':'')+' | '+g.item]).font={bold:true,size:11};
    const a=ws0.addRow(['Shipment Qty',g.qty]);a.font={bold:true};
    const hd=ws0.addRow(['Order (PO)','Order Qty','Challan Qty','Physical','Challan Short(-)/Excess(+)','Order Short']);hd.eachCell(hdFill);
    g.orders.forEach(x=>{const rr=ws0.addRow([x.r.order.orderNo,x.qty,x.ch,x.ph,x.ph-x.ch,x.qty-x.ph]);if(x.qty-x.ph>0)rr.getCell(6).font={bold:true,color:{argb:'FFC00000'}};});
    ws0.addRow([]);
    const h2=ws0.addRow(['Challan','A.Date','PO','Challan Qty','Physical','Short(-)/Excess(+)','Allocated PO wise','Allocated FIFO','Opening/Manual','Allocated total','Kon order e','Challan e baki']);h2.eachCell(hdFill);
    let tpo=0,tf=0,to=0,tt=0;
    g.challans.forEach(c=>{const p=c.p,inf=v.entryInfo[p.eid],whole=inf?{ch:inf.totalCh,ph:inf.total}:{ch:c.chA,ph:c.phA};tpo+=c.po;tf+=c.fifo;to+=c.other;tt+=c.phA;
      ws0.addRow([plab(p),p.adate||'',Core.poTokens(p.po).join(', '),whole.ch,whole.ph,whole.ph-whole.ch,c.po||null,c.fifo||null,c.other||null,c.phA,Object.keys(c.orders).map(k=>k+': '+c.orders[k]).join(', '),inf?inf.left:null]);});
    const tr=ws0.addRow(['Total Allocated','','','','','',tpo,tf,to,tt,'Short: '+Math.max(0,g.short)]);tr.font={bold:true};
    const sr=ws0.addRow(['Shipment Qty',g.qty,'Allocated',g.alloc,'Short',g.short]);sr.font={bold:true,color:{argb:g.short>0?'FFC00000':'FF000000'}};
  });
  ws0.getColumn(1).width=24;ws0.getColumn(2).width=13;ws0.getColumn(3).width=16;for(let c=4;c<=10;c++)ws0.getColumn(c).width=15;ws0.getColumn(11).width=34;ws0.getColumn(12).width=14;
  ws.addRow(['Shipment Ex-Factory '+dmy(cf.date)+' | '+(cf.metric==='ph'?'Received (Physical)':'Challan Qty')]).font={bold:true,size:12};
  rows.forEach(row=>{(row.items.length?row.items:DEF).filter(it=>cf.item==='all'||cf.item===it).forEach(it=>{
    const d=shipRowsData(row,it,cf.metric),o=row.order;ws.addRow([]);
    const t=ws.addRow(['Article '+o.article+(o.color?' ['+o.color+']':'')+' | Order '+o.orderNo+' | '+it]);t.font={bold:true};
    const hd=ws.addRow(['Row','A.Date'].concat(d.sizes).concat(['Total']));hd.eachCell(hdFill);
    const q=ws.addRow(['Order Qty',''].concat(d.sizes.map(z=>o.sizes[z]||null)).concat([d.order]));q.font={bold:true};q.eachCell(c=>{c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFDDEBF7'}};});
    d.parts.forEach(p=>ws.addRow([p.manual?'Manual adjust':p.opening?'Opening (baseline)':'Challan '+p.challanNo,p.adate||''].concat(d.sizes.map(z=>p[cf.metric][z]||null)).concat([sum(p[cf.metric])])));
    ws.addRow(['Total '+(cf.metric==='ph'?'Received':'Challan'),''].concat(d.sizes.map(z=>d.got[z]||null)).concat([d.gotT])).font={bold:true};
    const b=ws.addRow(['Balance (Order - '+(cf.metric==='ph'?'Received':'Challan')+')',''].concat(d.sizes.map(z=>d.bal[z]||null)).concat([d.balT]));b.font={bold:true,color:{argb:'FFC00000'}};
  });});
  ws.getColumn(1).width=34;ws.getColumn(2).width=12;for(let c=3;c<=30;c++)ws.getColumn(c).width=8;
  dl(await wb.xlsx.writeBuffer(),'Shipment_'+cf.date+'_'+todayISO()+'.xlsx');
}

/* ---------------- MANUAL ADJUST ---------------- */
function openAdjust(orderId,pre){
  const base=S.orders.find(o=>o.id===orderId);if(!base)return;
  pre=pre||{};
  const art=base.article,v=getView();
  const rows=v.rows.slice().sort((a,b)=>(a.order.article===art?0:1)-(b.order.article===art?0:1)||String(a.order.article).localeCompare(b.order.article)||(a.order.exFactory||'').localeCompare(b.order.exFactory||''));
  const me=rows.find(r=>r.order.id===orderId);
  const arts=[...new Set(rows.map(r=>r.order.article))];
  const ordOpt=sel=>{
    let h='';arts.forEach(a=>{h+='<optgroup label="Article '+esc(a)+'">'+rows.filter(r=>r.order.article===a).map(r=>'<option value="o:'+r.order.id+'" '+(sel===r.order.id?'selected':'')+'>'+esc(ordName(r.order))+' | Ex-F '+dmy(r.order.exFactory)+(r.order.closed?' | closed':'')+'</option>').join('')+'</optgroup>';});
    return h;};
  const stockOpt=sel=>'<optgroup label="WH Stock (article wise)">'+arts.map(a=>'<option value="s:'+esc(a)+'" '+(sel==='s:'+a?'selected':'')+'>WH Stock: '+esc(a)+'</option>').join('')+'</optgroup>';
  const other=(rows.find(r=>r.order.id!==orderId&&r.order.article===art)||{order:{}}).order.id;
  const szOpt=(sel)=>SIZES.map(z=>'<option value="'+z+'" '+(sel===z?'selected':'')+'>'+z+'</option>').join('');
  const items=me.items.length?me.items:DEF;
  const h='<h2>Manual adjust</h2><p class="hint">Ekta jaygar qty onno jaygay niye jao. <b>Size</b> bodlano jay (jemon 7 theke 7H), ar <b>onno article</b> er order ba <b>WH Stock</b> theke o nite/dite paro (jemon 200454 er stock er kichu size 200454W e). "Notun add" mane manually jog kora, "Remove" mane bad dewa. Auto hishab er por eta add/minus hoy, tai notun challan upload korleo ei adjustment thakbe.</p>'
   +'<div class="row" style="gap:12px;flex-wrap:wrap"><label>Item <select id="adItem">'+ITEMS.map(i=>'<option value="'+i+'" '+((pre.item||items[0])===i?'selected':'')+'>'+ILAB[i]+'</option>').join('')+'</select></label>'
   +'<label>Kon qty <select id="adKind"><option value="ph">Physical (Received)</option><option value="ch">Challan</option><option value="both">Duto-i</option></select></label></div>'
   +'<div class="row" style="gap:18px;flex-wrap:wrap;margin-top:12px;align-items:flex-start">'
   +'<fieldset style="border:1px solid var(--line);padding:8px 12px"><legend><b>Kotha theke (From)</b></legend><select id="adFromT"><option value="n">Notun add (kothaw theke na)</option>'+stockOpt('s:'+(pre.fromStock||''))+ordOpt(pre.fromStock?'':orderId)+'</select> <label>Size <select id="adFromS">'+szOpt(pre.size)+'</select></label></fieldset>'
   +'<fieldset style="border:1px solid var(--line);padding:8px 12px"><legend><b>Kothay (To)</b></legend><select id="adToT"><option value="n">Remove (kothaw jabe na)</option>'+stockOpt('')+ordOpt(pre.fromStock?orderId:other)+'</select> <label>Size <select id="adToS">'+szOpt(pre.toSize)+'</select></label></fieldset></div>'
   +'<div class="row" style="gap:12px;margin-top:12px"><label>Qty <input id="adQty" type="number" min="1" style="width:100px"></label><label style="flex:1">Note <input id="adNote" style="width:100%" placeholder="keno (optional)"></label></div>'
   +'<div id="adPrev" class="note" style="margin-top:12px"></div>'
   +'<div class="row" style="margin-top:14px"><button class="btn" id="adGo">Save</button><button class="btn sec" id="adNo">Cancel</button></div>';
  modal(h);
  if(pre.fromStock)$('#adFromT').value='s:'+pre.fromStock;
  const ep=(tid,sid)=>{const t=$(tid).value,sz=$(sid).value;return t==='n'?{t:'none'}:t[0]==='s'?{t:'stock',article:t.slice(2),size:sz}:{t:'order',id:t.slice(2),size:sz};};
  const cur=(e,item,kind)=>{ if(e.t==='none')return null;
    if(e.t==='stock')return kind==='ph'?Core.stockAt(v,e.article,item,e.size):null;
    const r=rows.find(x=>x.order.id===e.id);return r?(r.alloc[item][kind][e.size]||0):0;};
  const lab={ph:'Physical',ch:'Challan'};
  const upd=()=>{
    const f0=ep('#adFromT','#adFromS'),t0=ep('#adToT','#adToS'),st=f0.t==='stock'||t0.t==='stock';
    $('#adFromS').style.visibility=f0.t==='none'?'hidden':'visible';$('#adToS').style.visibility=t0.t==='none'?'hidden':'visible';
    if(st){$('#adKind').value='ph';}$('#adKind').disabled=st;
    const item=$('#adItem').value,k=$('#adKind').value,q=+$('#adQty').value||0,f=f0,t=t0;
    const kinds=k==='both'?['ph','ch']:[k];let p='';
    kinds.forEach(kk=>{const a=cur(f,item,kk),b=cur(t,item,kk);
      const fn=f.t==='stock'?'WH Stock '+f.article:'From',tn=t.t==='stock'?'WH Stock '+t.article:'To';
      if(a!==null)p+=fn+' '+lab[kk]+': '+fmt(a)+' -> <b>'+fmt(a-q)+'</b>'+(a-q<0?' <span class="short">(minus hobe)</span>':'')+'<br>';
      if(b!==null)p+=tn+' '+lab[kk]+': '+fmt(b)+' -> <b>'+fmt(b+q)+'</b><br>';});
    [f,t].forEach(e=>{if(e.t==='order'){const r=rows.find(x=>x.order.id===e.id);if(r&&r.items.length&&!r.items.includes(item))p+='<span class="short">'+esc(r.order.article)+' '+esc(r.order.orderNo)+' e '+ILAB[item]+' use hoy na (Item map) - adjust korleo status e dekhabe na.</span><br>';}});
    if(st)p+='<span class="muted">WH Stock e shudhu Physical qty thake.</span>';
    $('#adPrev').innerHTML=p||'Qty din.';
  };
  $('#modal').addEventListener('input',upd);$('#modal').addEventListener('change',upd);upd();
  $('#adNo').onclick=closeModal;
  $('#adGo').onclick=async()=>{
    const q=Math.round(+$('#adQty').value||0),f=ep('#adFromT','#adFromS'),t=ep('#adToT','#adToS'),item=$('#adItem').value,k=$('#adKind').value;
    if(q<=0)return toast('Qty dao (1 ba tar beshi).');
    if(f.t==='none'&&t.t==='none')return toast('From ar To duto-i faka hole kichu hobe na.');
    if(f.t===t.t&&f.size===t.size&&f.id===t.id&&f.article===t.article)return toast('From ar To ek-i jayga.');
    const neg=(k==='both'?['ph','ch']:[k]).some(kk=>{const a=cur(f,item,kk);return a!==null&&a-q<0;});
    if(neg&&!confirm('From jaygay eto qty nai, minus hoye jabe. Tobuo save korbo?'))return;
    const a={id:'adj'+Date.now()+Math.floor(Math.random()*1000),createdAt:Date.now(),item,kind:k,qty:q,note:$('#adNote').value.trim(),from:f,to:t};
    await Store.put('adj',[a]);closeModal();toast('Adjustment save hoyeche.');
  };
}

/* ---------------- CLOSED ---------------- */
function shortOf(r){return (r.items.length?r.items:DEF).reduce((t,it)=>t+Math.max(0,sum(r.order.sizes)-sum(r.alloc[it].ph)),0);}
function closedHTML(){
  const v=getView(),rows=v.rows.filter(r=>r.order.closed);
  let h='<div class="card"><h2>Closed order / shipment</h2><p class="hint">Close kora order Status, Excel ar onno kothaw dekhay na ar notun challan oi order e boshe na. Vul hole ekhan theke abar Open koro.</p>';
  if(!rows.length)return h+'<div class="note">Kono order closed nai.</div></div>';
  const g={};rows.forEach(r=>{(g[r.order.exFactory||'-']=g[r.order.exFactory||'-']||[]).push(r);});
  Object.keys(g).sort().forEach(d=>{
    h+='<h2 style="margin:14px 0 6px;font-size:14px">Ex-Factory '+dmy(d)+' <button class="btn sec sm" data-act="reopenship" data-d="'+esc(d)+'" style="margin-left:8px">Shob open koro</button></h2><div class="scroll"><table><thead><tr><th>Article</th><th>Order No</th><th class="n">Order Qty</th><th>Final status</th><th class="n">Short</th><th>Closed</th><th></th></tr></thead><tbody>';
    g[d].forEach(r=>{h+='<tr><td>'+esc(r.order.article)+colTag(r.order.color)+'</td><td>'+esc(r.order.orderNo)+'</td><td class="n">'+fmt(sum(r.order.sizes))+'</td><td><span class="st s-'+r.status.replace(' ','')+'">'+r.status+'</span></td><td class="n">'+shortHTML(shortOf(r))+'</td><td class="muted">'+(r.order.closedAt?dmy(new Date(r.order.closedAt).toISOString().slice(0,10)):'')+'</td><td><button class="btn sec sm" data-act="reopen" data-id="'+r.order.id+'">Open koro</button></td></tr>';});
    h+='</tbody></table></div>';
  });
  return h+'</div>';
}

/* ---------------- LOG ---------------- */
function logHTML(){
  const q=S.logQ.trim().toLowerCase();
  const list=S.entries.filter(e=>!q||[e.challanNo,e.sheet,e.articles.join(' ')].join(' ').toLowerCase().includes(q)).sort((a,b)=>b.adate.localeCompare(a.adate)||String(a.challanNo).localeCompare(String(b.challanNo)));
  let h='<div class="card"><h2>Challan Log ('+S.entries.length+')</h2><p class="hint">Je challan gulo add hoyeche (baseline er cutoff er por). Vul hole delete korle ar auto allocate hobe na.</p><div class="row" style="margin-bottom:10px"><input id="lq" placeholder="Search challan / sheet / article" value="'+esc(S.logQ)+'" style="min-width:260px"></div><div class="scroll"><table><thead><tr><th>Item</th><th>Article</th><th>Sheet</th><th>Challan</th><th>A.Date</th><th>PO-NO</th><th class="n">Challan Qty</th><th class="n">Received</th><th></th></tr></thead><tbody>';
  list.forEach(e=>{h+='<tr><td>'+e.item+'</td><td>'+esc(e.articles.join('+'))+'</td><td>'+esc(e.sheet)+'</td><td>'+esc(e.challanNo)+'</td><td>'+dmy(e.adate)+'</td><td>'+esc(Core.poTokens(e.po).join(', '))+'</td><td class="n">'+fmt(sum(e.inv))+'</td><td class="n">'+fmt(sum(e.good))+'</td><td><button class="btn red sm" data-act="delentry" data-id="'+e.id+'">Delete</button></td></tr>';});
  h+='</tbody></table></div></div>';
  h+='<div class="card"><h2>Manual adjustments ('+S.adjs.length+')</h2><p class="hint">Order detail e "Manual adjust" diye kora. Delete korle ager hishab phire ashbe.</p>';
  if(!S.adjs.length)return h+'<div class="note">Kono manual adjustment nai.</div></div>';
  h+=S.adjs.slice().sort((a,b)=>(b.createdAt||0)-(a.createdAt||0)).map(a=>'<div style="padding:6px 0;border-bottom:1px solid var(--line)"><span class="muted">'+dmy(new Date(a.createdAt||0).toISOString().slice(0,10))+'</span> &nbsp;'+esc(Core.describeAdj(a,S.orders))+' <button class="btn red sm" data-act="deladj" data-id="'+a.id+'" style="margin-left:8px">Delete</button></div>').join('');
  return h+'</div>';
}

/* ---------------- SETTINGS ---------------- */
function setHTML(){
  const saved=localStorage.getItem('ost_fbcfg');
  return '<div class="card"><h2>Storage</h2><p class="hint">Ekhon: <b>'+(Store.mode==='firebase'?'Firebase (shared)':'Local mode (shudhu ei browser e save hocche)')+'</b>'+(saved?' &nbsp;(ei browser e save kora config use hocche)':'')+'</p>'
  +'<p>Firebase e connect korte Firebase console theke web app config copy kore ekhane paste koro (ba <code>firebase-config.js</code> e boshao):</p><textarea id="fbcfg" rows="7" style="width:100%" placeholder=\'{ apiKey: "...", authDomain: "...", projectId: "...", storageBucket: "...", messagingSenderId: "...", appId: "..." }\'>'+esc(saved||'')+'</textarea><div class="row" style="margin-top:8px"><button class="btn" data-act="savefb">Save ar reload</button>'+(saved?'<button class="btn sec" data-act="clearfb">Firebase disconnect</button>':'')+'</div></div>'
  +allocCardHTML()+itemMapCardHTML()+shiftCardHTML()+articleCardHTML()+'<div class="card"><h2>Data muchhe fela</h2><p class="hint">Sabdhan: Firebase mode e eta shobar jonno muche dey. Notun kore shuru korte hole serial: challan, order, baseline.</p><div class="row"><button class="btn red" data-act="clearentries">Shob challan entry muchbo</button><button class="btn red" data-act="clearorders">Shob order muchbo</button><button class="btn red" data-act="clearbase">Baseline muchbo</button><button class="btn red" data-act="clearall">Shob kichu muchbo</button></div></div>';
}
function allocCardHTML(){
  return '<div class="card"><h2>Allocation niyom (auto)</h2><p class="hint"><b>1.</b> Challan e PO no thakle seta age sei PO er order e jay (order er baki qty porjonto). <b>2.</b> PO te na gele / PO er beshi hole baki qty ta ei article er open order e <b>Ex-Factory age-pore (FIFO)</b> krome jay. <b>3.</b> Pore notun PO challan ashle seta age tar PO order dhore, baki ta FIFO te. Kono manual allocate nai - shob kichu auto hishab hoy. Je qty kothao jay na, seta WH Stock.</p>'
  +'<label><input type="checkbox" data-act="stockauto" '+(S.settings.stockAuto?'checked':'')+'> Baseline er WH Stock o open shipment e FIFO te auto boshao</label>'
  +'<p class="muted" style="margin:6px 0 0">Default OFF: baseline e shipment er Receive Balance dewa thake, mane oi shipment er ja ashar tar hishab Opening e ache. Tai baseline er WH Stock alada stock hishabe thake (WH Stock tab). ON korle oi stock o open order gulo te FIFO te dhukbe.</p></div>';
}
function shiftCardHTML(){
  const keys=new Set(Object.keys(S.sizeShift));
  S.entries.forEach(e=>e.articles.forEach(a=>{if(S.orders.some(o=>o.article===a))keys.add(a+'|'+e.item);}));
  let h='<div class="card"><h2>Size mapping (challan size vs order size)</h2><p class="hint">Kono kono article e supplier / receive report er size order er size theke adha size (0.5) upore ba niche thake (jemon 200112 Outsole: order 7 = report 7.5). Shetar jonno ekhane mapping dao; challan er qty order er size e boshar age shift hobe. Mapping bodlale oi article/item er hishab abar auto kora hoy. Challan e PO thakle system nijei mismatch dhore upore lal note e dekhay.</p>';
  const hid=Object.keys(S.settings.shiftIgnore||{}).filter(k=>S.settings.shiftIgnore[k]);
  if(hid.length)h+='<div class="note" style="margin-bottom:8px">Hint bondho kora: '+hid.map(k=>esc(k.replace('|',' '))+' <a href="#" data-act="showshift" data-key="'+esc(k)+'">[abar chalu]</a>').join(', ')+'</div>';
  if(!keys.size)return h+'<div class="note">Ekhono challan nai.</div></div>';
  h+='<div class="scroll"><table class="small"><thead><tr><th>Article</th><th>Item</th><th>Mapping</th></tr></thead><tbody>';
  [...keys].sort().forEach(k=>{const [a,it]=k.split('|'),cur=S.sizeShift[k]||0;
    h+='<tr><td>'+esc(a)+'</td><td>'+esc(ILAB[it]||it)+'</td><td><select data-act="shiftsel" data-key="'+esc(k)+'">'+['0','1','-1'].map(v=>'<option value="'+v+'" '+(String(cur)===v?'selected':'')+'>'+SHIFT_LAB[v]+'</option>').join('')+'</select></td></tr>';});
  return h+'</tbody></table></div></div>';
}
function itemMapCardHTML(){
  const map=Core.getItemMap(),keys=Object.keys(map).sort(),custom=!!(S.settings.itemMap&&Object.keys(S.settings.itemMap).length);
  const orderArts=[...new Set(S.orders.map(o=>o.article))];
  const missing=orderArts.filter(a=>!Core.fixedItems(a)).sort();
  let h='<div class="card"><h2>Article → Item map (fixed)</h2><p class="hint">Kon article e kon item (Insocks / Midsole IMEVA / Outsole Rubber) lagbe - eta fixed. Ei map er baire item er challan/stock count hobe na. Notun article ashle file e add kore abar upload koro (file e 3 ta column: Insocks, Midsole (IMEVA), Outsole (Rubber); niche article gulo). Ekhon: <b>'+(custom?'tomar upload kora map':'default map (Bottom Local Supplier file, Sheet6)')+'</b>, '+keys.length+' ta article.</p>'
   +'<div class="row" style="gap:10px;margin-bottom:10px"><label class="btn sec" style="cursor:pointer">Item map file upload<input type="file" id="mapFile" accept=".xlsx,.xls" style="display:none"></label>'+(custom?'<button class="btn sec" data-act="mapreset">Default e phire jao</button>':'')+'</div>'
   +(missing.length?'<div class="note w" style="margin:0 0 10px">Order e ache kintu map e nai: <b>'+missing.map(esc).join(', ')+'</b>. Tader item baseline / sheet theke auto dhora hoy. Map e add korte file update kore upload koro.</div>':'')
   +'<div class="scroll"><table><thead><tr><th>Article</th>'+ITEMS.map(i=>'<th>'+ILAB[i]+'</th>').join('')+'</tr></thead><tbody>'
   +keys.map(a=>'<tr><td>'+esc(a)+(orderArts.some(x=>String(x).toUpperCase()===a)?'':' <span class="muted">(order nai)</span>')+'</td>'+ITEMS.map(i=>'<td>'+(map[a].includes(i)?'&#10003;':'')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div></div>';
  return h;
}
function articleCardHTML(){
  const arts=[...new Set(S.orders.map(o=>o.article))].sort();
  let h='<div class="card"><h2>Article wise item</h2><p class="hint">Kon article e kon item (Midsole/Outsole/Insocks) use hoy na, oita untick koro. Taile status, Short ar Excel e oi item ashbe na. Challan gulo Log e thakbe, abar tick korle phire ashbe.</p>';
  if(!arts.length)return h+'<div class="note">Ekhono order nai.</div></div>';
  h+='<div class="scroll"><table><thead><tr><th>Article</th>'+ITEMS.map(i=>'<th>'+ILAB[i]+'</th>').join('')+'<th>Source</th><th></th></tr></thead><tbody>';
  const v=getView();
  arts.forEach(a=>{const on=Core.enabledItems(a,v.articleItems,allEntries(),S.itemOverride),man=!!(S.itemOverride[a]&&S.itemOverride[a].length);
    h+='<tr><td>'+esc(a)+'</td>'+ITEMS.map(it=>'<td><input type="checkbox" data-act="itemtoggle" data-article="'+esc(a)+'" data-item="'+it+'" '+(on.includes(it)?'checked':'')+'></td>').join('')+'<td class="muted">'+(man?'manual':Core.fixedItems(a)?'Item map (fixed)':'baseline / sheet theke auto (map e nai)')+'</td><td>'+(man?'<button class="btn sec sm" data-act="itemauto" data-article="'+esc(a)+'">Auto</button>':'')+'</td></tr>';});
  return h+'</tbody></table></div></div>';
}

/* ---------------- events ---------------- */
document.addEventListener('click',async e=>{
  const nb=e.target.closest('#nav button');if(nb){S.tab=nb.dataset.tab;render();return;}
  const t=e.target.closest('[data-act]');if(!t)return;
  const act=t.dataset.act;
  if(t.tagName==='SELECT'||(t.tagName==='INPUT'&&t.type!=='button'))return; // handled by change
  try{await actions[act]&&actions[act](t,e);}catch(err){console.error(err);toast('Error: '+err.message,6000);}
});
document.addEventListener('change',async e=>{
  const t=e.target;
  try{
    if(t.id==='addFile'&&t.files[0])return loadTemplate(t.files[0]);
    if(t.id==='baseFile'&&t.files[0])return loadBaseline(t.files[0]);
    if(t.id==='mapFile'&&t.files[0]){const f=t.files[0];t.value='';const r=Core.parseItemMapWorkbook(XLSX,await readXlsx(f));
      if(!confirm(r.count+' ta article paoa gese (sheet '+r.sheet+'). Ager item map replace kore eta boshabo?'))return;
      const m=clone(S.settings);m.itemMap=r.map;await Store.setSettings(m);toast('Item map save hoyeche ('+r.count+' article). Hishab abar auto hoye geche.',5000);return;}
    if(t.id==='upFile'&&t.files[0])return loadReceive(t.files[0]);
    if(t.id==='upFrom'){S.up.from=t.value;return;}
    if(t.id==='upTo'){S.up.to=t.value;return;}
    if(t.id==='fart'){S.fArticle=t.value;return render();}
    if(t.id==='showch'){S.showCh=t.checked;try{localStorage.setItem('ost_showch',t.checked?'1':'0');}catch(x){}return render();}
    if(t.id==='stA'){S.st.article=t.value;return render();}
    if(t.id==='stI'){S.st.item=t.value;return render();}
    if(t.id==='stS'){S.st.onlyShort=t.checked;return render();}
    if(t.id==='shDate'){S.ship.date=t.value;return render();}
    if(t.id==='shArt'){S.ship.article=t.value;return render();}
    if(t.id==='shItem'){S.ship.item=t.value;return render();}
    if(t.id==='shMetric'){S.ship.metric=t.value;return render();}
    if(t.id==='fper'){S.period.mode=t.value;savePeriod();return render();}
    if(t.id==='fperFrom'){S.period.from=t.value;savePeriod();return render();}
    if(t.id==='fperTo'){S.period.to=t.value;savePeriod();return render();}
    const act=t.dataset&&t.dataset.act;if(!act)return;
    if(act==='override'){const o=S.orders.find(x=>x.id===t.dataset.id);const n=clone(o);n.statusOverride=t.value||null;await Store.put('orders',[n]);}
    else if(act==='adec'){S.add.plan[+t.dataset.i].decision=t.value||null;}
    else if(act==='cchoice'){S.up.choice[t.dataset.k]=t.value;}
    else if(act==='stockauto'){const m=clone(S.settings);m.stockAuto=t.checked;await Store.setSettings(m);}
    else if(act==='shiftsel'){await applyShift(t.dataset.key,+t.value);}
    else if(act==='sheetsel'){S.up.sheetOn[t.dataset.sheet]=t.checked;render();}
    else if(act==='cntall'){S.up.countAll[t.dataset.sheet]=t.checked;try{doParse(true);}catch(x){S.up.err=x.message;}render();}
    else if(act==='inc'){S.up.includeNew[t.dataset.k]=t.checked;}
    else if(act==='itemtoggle'){
      const a=t.dataset.article,it=t.dataset.item;
      let cur=Core.enabledItems(a,getView().articleItems,allEntries(),S.itemOverride).slice();
      cur=t.checked?[...new Set(cur.concat(it))]:cur.filter(x=>x!==it);
      if(!cur.length){t.checked=true;return toast('Kom pokkhe ekta item rakhte hobe.');}
      const m=clone(S.itemOverride);m[a]=ITEMS.filter(x=>cur.includes(x));await Store.setItemOverride(m);
    }
  }catch(err){console.error(err);toast('Error: '+err.message,6000);}
});
document.addEventListener('input',e=>{
  if(e.target.id==='q'){S.q=e.target.value;render();}
  if(e.target.id==='lq'){S.logQ=e.target.value;const p=e.target.selectionStart;render();const x=$('#lq');if(x){x.focus();x.setSelectionRange(p,p);}}
});
$('#signout').addEventListener('click',()=>FB.auth&&FB.auth.signOut());

async function applyShift(key,k){
  const m=clone(S.sizeShift);if(k)m[key]=k;else delete m[key];
  const [a,it]=key.split('|');
  await Store.setSizeShift(m);
  toast('Size mapping lagano hoyeche ('+a+' '+it+'). Hishab abar auto hoye geche.',5000);
}
async function loadTemplate(file){
  S.add={fileName:file.name,plan:null,errors:[],err:''};
  try{const wb=await readXlsx(file);const r=Core.parseTemplateWorkbook(XLSX,wb);S.add.errors=r.errors;S.add.plan=Core.planNewOrders(r.rows,S.orders);}catch(e){S.add.err=e.message;}
  render();
}
async function loadBaseline(file){
  S.bs={fileName:file.name,parsed:null,err:''};
  try{const wb=await readXlsx(file);S.bs.parsed=Core.parseBaselineWorkbook(XLSX,wb);}catch(e){S.bs.err=e.message;}
  render();
}
async function loadReceive(file){
  const U=S.up;U.fileName=file.name;U.err='';U.parsed=null;U.choice={};U.sheetOn={};U.includeNew={};U.countAll={};
  toast('File porchi... (kichu second lagte pare)',2500);
  await new Promise(r=>setTimeout(r,30));
  try{U.wb=await readXlsx(file);doParse();}catch(e){U.err=e.message;}
  render();
}
function doParse(keep){
  const U=S.up;
  if(!U.from||!U.to||U.from>U.to)throw new Error('From/To date thik koro.');
  U.parsed=Core.parseReceiveWorkbook(XLSX,U.wb,{from:U.from,to:U.to,base:S.base,countAll:U.countAll});
  if(!keep){U.choice={};U.sheetOn={};U.includeNew={};}
}

const actions={
  fstatus(t){S.fStatus=t.dataset.v;render();},
  toggle(t){const id=t.dataset.id;S.open.has(id)?S.open.delete(id):S.open.add(id);render();},
  togglek(t){const k=t.dataset.k;S.open.has(k)?S.open.delete(k):S.open.add(k);render();},
  showall(t,e){e.preventDefault();S.period.mode='all';savePeriod();render();},
  async setshift(t,e){await applyShift(t.dataset.key,+t.dataset.v);},
  gotobase(t,e){e&&e.preventDefault&&e.preventDefault();S.tab='base';render();},
  async export(){
    const v=getView(),rows=visibleRows(v);if(!rows.length)return toast('Ei filter e kono order nai, Excel e kichu jabe na.');
    const arts=new Set(rows.map(r=>r.order.article));
    const sub={rows:rows,leftovers:(v.leftovers||[]).filter(l=>l.entry.articles.some(a=>arts.has(a)))};
    const ent=S.entries.filter(e=>e.articles.some(a=>arts.has(a)));
    const adjT=S.adjs.filter(a=>rows.some(r=>(a.from&&a.from.id===r.order.id)||(a.to&&a.to.id===r.order.id))).map(a=>[dmy(new Date(a.createdAt||0).toISOString().slice(0,10)),Core.describeAdj(a,S.orders)]);
    const cov=Core.stockAndCoverage(v).filter(g=>arts.has(g.article));
    const wb=await Core.buildExport(ExcelJS,sub,ent,{renumber:true,adjustmentTexts:adjT,coverage:cov});const buf=await wb.xlsx.writeBuffer();dl(buf,'Material_Status_'+todayISO()+'.xlsx');},
  async stockexport(){await stockExport();},
  async tpl(){const wb=await Core.buildTemplate(ExcelJS);dl(await wb.xlsx.writeBuffer(),'New_Orders_Template.xlsx');},
  canceladd(){S.add={fileName:'',plan:null,errors:[]};render();},
  cancelbase(){S.bs={fileName:'',parsed:null,err:''};render();},
  cancelup(){S.up={fileName:'',wb:null,from:S.up.from,to:S.up.to,parsed:null,sheetOn:{},includeNew:{},choice:{},countAll:{},err:''};render();},
  reparse(){try{doParse();}catch(e){S.up.err=e.message;}render();},
  async doadd(){
    const A=S.add;if(A.plan.some(p=>p.needsAsk&&!p.decision))return toast('Jar jar jonno proshno ache, ager sob gulor uttor dao.',4000);
    let seq=nextSeq();const add=[],upd=[];
    A.plan.forEach(p=>{
      if(p.decision==='skip')return;
      if(p.decision==='merge'){const ex=clone(S.orders.find(o=>o.id===p.clash[0].id));for(const s in p.row.sizes)ex.sizes[s]=(ex.sizes[s]||0)+p.row.sizes[s];ex.shoeQty=(ex.shoeQty||0)+p.row.shoeQty;upd.push(ex);return;}
      add.push({id:uid(),seq:seq++,article:p.row.article,orderNo:p.row.orderNo,shoeQty:p.row.shoeQty,exFactory:p.row.exFactory,color:p.row.color||'',sizes:p.row.sizes,statusOverride:null,createdAt:Date.now()});
    });
    await Store.put('orders',add.concat(upd));
    toast(add.length+' ta notun order add, '+upd.length+' ta merge hoyeche.'+' WH Stock theke / challan theke auto allocate hoyeche.');S.add={fileName:'',plan:null,errors:[]};S.tab='status';render();
  },
  async dobase(){
    const B=S.bs;if(!B.parsed)return;
    const baseDate=todayISO(),seen={};
    const docs=B.parsed.docs.map(d=>{let id=Core.baseKey(d);if(seen[id])id+='|r'+d.row;seen[id]=1;return Object.assign({},d,{id,baseDate});});
    const stale=Core.staleEntries(S.entries,docs);
    let delStale=false;
    if(S.base.length&&!confirm('Ager baseline ('+S.base.length+' block) muche notun baseline ('+docs.length+' block) boshbe. Thik ache?'))return;
    if(stale.length)delStale=confirm(stale.length+' ta challan age thekei save kora ache ja baseline er cutoff challan porjonto (ar tar ager) - mane baseline e ager-i dhora. Eigulo delete kore dibo? (OK = delete, Cancel = rekhe dao)');
    const keep=new Set(docs.map(d=>d.id)),old=S.base.filter(d=>!keep.has(d.id)).map(d=>d.id);
    if(old.length)await Store.del('base',old);
    await Store.put('base',docs);
    if(delStale){const ids=stale.map(x=>x.id);await Store.del('entries',ids);}
    toast('Baseline save hoyeche ('+docs.length+' block).'+(delStale?' '+stale.length+' ta ager challan delete hoyeche.':''),6000);
    S.bs={fileName:'',parsed:null,err:''};S.tab='base';render();
  },
  async dosave(){
    const U=S.up,rec=U.rec;if(!rec)return;
    const cKey=c=>Core.keyOf(c.line)+'|'+Core.sigOf(c.line);
    if(rec.conflicts.some(c=>!U.choice[cKey(c)]))return toast('Conflict er proti ta line er jonno ki korbo bachai koro.',4000);
    const now=Date.now();let n=0;const toPut=[];const mk=(l,i)=>({id:uid(),key:Core.keyOf(l),item:l.item,articles:l.articles,color:l.color||'',sheet:l.sheet,challanNo:l.challanNo,adate:l.adate,rdate:l.rdate,inv:l.inv,good:l.good,ctn:l.ctn,po:l.po,remark:l.remark,row:l.row,addedAt:now+i,active:true});
    rec.fresh.forEach((l,i)=>{if(U.includeNew[l.sheet+'|'+l.challanNo+'|'+l.adate+'|'+Core.sigOf(l)]===false)return;toPut.push(mk(l,n++));});
    let upd=0;const updIds=[];
    rec.conflicts.forEach((c,i)=>{const ch=U.choice[cKey(c)];if(ch==='add'){toPut.push(mk(c.line,n++));}else if(ch==='update'){const e=clone(c.existing);e.inv=c.line.inv;e.good=c.line.good;e.rdate=c.line.rdate;e.remark=c.line.remark;e.ctn=c.line.ctn;toPut.push(e);upd++;updIds.push(e.id);}});
    const poUp=rec.poUpdates.filter(x=>!toPut.some(t=>t.id===x.existing.id)).map(x=>Object.assign(clone(x.existing),{po:x.po}));
    if(toPut.length||poUp.length)await Store.put('entries',toPut.concat(poUp));
    const merged=clone(S.articleItems);toPut.forEach(e=>e.articles.forEach(a=>{merged[a]=[...new Set((merged[a]||[]).concat([e.item]))];}));
    await Store.setArticleItems(merged);
    toast((toPut.length-upd)+' ta challan add, '+upd+' ta update hoyeche. '+'PO onujayi order e, baki FIFO te auto allocate hoyeche; je qty te order nai ta WH Stock e.',8000);
    U.parsed=null;U.wb=null;U.fileName='';S.tab='status';render();
  },
  edit(t){editOrder(t.dataset.id);},
  closeorder(t){const o=S.orders.find(x=>x.id===t.dataset.id);const r=getView().rows.find(x=>x.order.id===o.id);
    if(!confirm('Order '+o.orderNo+' ('+o.article+') close korbo?'+(shortOf(r)>0?'\n\nEkhono '+fmt(shortOf(r))+' pcs short ache.':'')+'\n\nClose korle eta kothaw dekhabe na ar notun challan eta e boshbe na.'))return;
    const n=clone(o);n.closed=true;n.closedAt=Date.now();Store.put('orders',[n]).then(()=>toast('Order closed.'));},
  closeship(){
    const v=getView(),open=v.rows.filter(r=>!r.order.closed);if(!open.length)return toast('Close korar moto order nai.');
    const g={};open.forEach(r=>{(g[r.order.exFactory||'-']=g[r.order.exFactory||'-']||[]).push(r);});
    let h='<h2>Shipment close</h2><p class="hint">Je shipment (Ex-Factory date) ship hoye geche, tar order gulo close koro. Close korle oi order gulo kothaw dekhabe na ar notun challan oi gulote boshbe na.</p><div class="scroll"><table><thead><tr><th></th><th>Ex-Factory</th><th class="n">Order</th><th>Received</th><th>Partial</th><th>Not Received</th><th class="n">Total short</th></tr></thead><tbody>';
    Object.keys(g).sort().forEach(d=>{const rs=g[d];const c=st=>rs.filter(r=>r.status===st).length;
      h+='<tr><td><input type="checkbox" data-shipd="'+esc(d)+'"></td><td>'+dmy(d)+'</td><td class="n">'+rs.length+'</td><td>'+c('Received')+'</td><td>'+c('Partial')+'</td><td>'+c('Not Received')+'</td><td class="n">'+shortHTML(rs.reduce((t,r)=>t+shortOf(r),0))+'</td></tr>';});
    h+='</tbody></table></div><div class="row" style="margin-top:14px"><button class="btn" id="shipGo">Close koro</button><button class="btn sec" id="shipNo">Cancel</button></div>';
    modal(h);$('#shipNo').onclick=closeModal;
    $('#shipGo').onclick=async()=>{
      const ds=$$('#modal [data-shipd]').filter(x=>x.checked).map(x=>x.dataset.shipd);if(!ds.length)return toast('Kon shipment close korbe bachai koro.');
      const list=open.filter(r=>ds.includes(r.order.exFactory||'-'));
      const short=list.reduce((t,r)=>t+shortOf(r),0);
      if(!confirm(list.length+' ta order close hobe.'+(short?'\nEkhono mot '+fmt(short)+' pcs short ache.':'')+'\nThik ache?'))return;
      const now=Date.now();await Store.put('orders',list.map(r=>Object.assign(clone(r.order),{closed:true,closedAt:now})));
      closeModal();toast(list.length+' ta order closed.');};
  },
  async reopen(t){const o=S.orders.find(x=>x.id===t.dataset.id);const n=clone(o);n.closed=false;n.closedAt=null;await Store.put('orders',[n]);toast('Order open hoyeche.');},
  async reopenship(t){const d=t.dataset.d;const list=S.orders.filter(o=>o.closed&&(o.exFactory||'-')===d).map(o=>Object.assign(clone(o),{closed:false,closedAt:null}));await Store.put('orders',list);toast(list.length+' ta order open hoyeche.');},
  async itemauto(t){const m=clone(S.itemOverride);delete m[t.dataset.article];await Store.setItemOverride(m);},
  async delorder(t){const o=S.orders.find(x=>x.id===t.dataset.id);if(!confirm('Order '+o.orderNo+' ('+o.article+') delete korbo?'))return;await Store.del('orders',[o.id]);},
  adjust(t){openAdjust(t.dataset.id);},
  async mapreset(){if(!confirm('Default item map e phire jabo?'))return;const m=clone(S.settings);delete m.itemMap;await Store.setSettings(m);toast('Default map e phire gelo.');},
  async hideshift(t){const m=clone(S.settings);m.shiftIgnore=Object.assign({},m.shiftIgnore,{[t.dataset.key]:true});await Store.setSettings(m);},
  async showshift(t,e){e&&e.preventDefault&&e.preventDefault();const m=clone(S.settings);m.shiftIgnore=Object.assign({},m.shiftIgnore);delete m.shiftIgnore[t.dataset.key];await Store.setSettings(m);},
  stockadj(t){const o=S.orders.find(x=>x.article===t.dataset.article)||S.orders[0];if(!o)return toast('Ekhono order nai.');openAdjust(o.id,{fromStock:t.dataset.article,item:t.dataset.item});},
  gotostock(t,e){e&&e.preventDefault&&e.preventDefault();S.tab='stock';render();},
  async shipexport(){await shipExport();},
  async deladj(t,e){e&&e.preventDefault&&e.preventDefault();const a=S.adjs.find(x=>x.id===t.dataset.id);if(!a||!confirm('Ei adjustment delete korbo?\n'+Core.describeAdj(a,S.orders)))return;await Store.del('adj',[a.id]);toast('Adjustment delete hoyeche.');},
  async delentry(t){const e=S.entries.find(x=>x.id===t.dataset.id);if(!confirm('Challan '+e.challanNo+' ('+e.sheet+') delete korbo?'))return;await Store.del('entries',[e.id]);},
  async clearentries(){if(!confirm('Shob challan entry muche jabe. Thik ache?'))return;await Store.del('entries',S.entries.map(e=>e.id));await Store.setArticleItems({});toast('Muche feleche');},
  async clearorders(){if(!confirm('Shob order muche jabe. Thik ache?'))return;await Store.del('orders',S.orders.map(e=>e.id));toast('Muche feleche');},
  async clearbase(){if(!confirm('Baseline muche jabe. Thik ache?'))return;await Store.del('base',S.base.map(d=>d.id));toast('Baseline muche feleche');},
  async clearall(){if(!confirm('Order, challan, baseline, adjustment SHOB muche jabe. Thik ache?'))return;if(!confirm('Sotti shob muchbo? Eta ar phire pawa jabe na.'))return;
    await Store.del('orders',S.orders.map(x=>x.id));await Store.del('entries',S.entries.map(x=>x.id));await Store.del('base',S.base.map(x=>x.id));await Store.del('adj',S.adjs.map(x=>x.id));await Store.setArticleItems({});await Store.setItemOverride({});toast('Shob muche feleche');},
  savefb(){
    const txt=$('#fbcfg').value;const cfg={};
    for(const m of txt.matchAll(/["']?(\w+)["']?\s*:\s*["']([^"']+)["']/g))cfg[m[1]]=m[2];
    if(!cfg.apiKey||!cfg.projectId)return toast('apiKey ar projectId paoa jay nai. Config ta puro paste koro.',4000);
    localStorage.setItem('ost_fbcfg',JSON.stringify(cfg));location.reload();
  },
  clearfb(){localStorage.removeItem('ost_fbcfg');location.reload();},
  async login(){
    const em=$('#em').value.trim(),pw=$('#pw').value;
    try{await FB.auth.signInWithEmailAndPassword(em,pw);}catch(e){const b=$('#lerr');const c=e.code||'';
      b.textContent=/invalid-api-key|api-key-not-valid/.test(c+e.message)?'Firebase apiKey thik na. "Settings" tab e giye config abar paste koro.':/invalid-credential|wrong-password|user-not-found|invalid-email/.test(c)?'Email ba password thik na.':/unauthorized-domain/.test(c)?'Ei domain Firebase "Authorized domains" e nai.':e.message;
      b.classList.remove('hide');}
  }
};
function editOrder(id){
  const o=S.orders.find(x=>x.id===id);
  modal('<h2>Edit order</h2><div class="row"><label>Article<br><input id="eA" value="'+esc(o.article)+'"></label><label>Color<br><input id="eC" value="'+esc(o.color||'')+'" placeholder="faka (jodi ekadhik color na thake)"></label><label>Order No<br><input id="eO" value="'+esc(o.orderNo)+'"></label><label>Shoe Qty<br><input id="eQ" type="number" value="'+(o.shoeQty||'')+'"></label><label>Ex-Factory<br><input id="eD" type="date" value="'+(o.exFactory||'')+'"></label></div><div class="sizes">'+SIZES.map(s=>'<div><label>'+s+'</label><input type="number" min="0" data-s="'+s+'" value="'+(o.sizes[s]||'')+'"></div>').join('')+'</div><div class="row" style="margin-top:14px"><button class="btn" id="eSave">Save</button><button class="btn sec" id="eCancel">Cancel</button></div>');
  $('#eCancel').onclick=closeModal;
  $('#eSave').onclick=async()=>{
    const n=clone(o);n.article=$('#eA').value.trim().toUpperCase();n.color=$('#eC').value.trim();n.orderNo=$('#eO').value.trim();n.shoeQty=+$('#eQ').value||0;n.exFactory=$('#eD').value||null;
    n.sizes={};$$('#modal [data-s]').forEach(i=>{const q=+i.value;if(q>0)n.sizes[i.dataset.s]=q;});
    if(!n.article||!n.orderNo||!n.exFactory)return toast('Article, Order No ar Ex-Factory dorkar.');
    await Store.put('orders',[n]);closeModal();toast('Save hoyeche');
  };
}

/* ---------------- boot ---------------- */
function bootFail(){
  if(S.loaded)return;const b=$('#bootbtn');if(!b)return;
  b.innerHTML='<div class="note w" style="margin-top:10px"><b>Data load hochche na.</b> Possible karon: Firestore rules/Database na thaka, internet/VPN, ba Firebase config er vul. Error: '+esc(S.bootMsg||'')+'</div><div class="row" style="margin-top:10px"><button class="btn" id="bfRetry">Abar try koro</button><button class="btn sec" id="bfSet">Settings (Firebase config)</button><button class="btn sec" id="bfLocal">Local mode e kholo</button></div>';
  $('#bfRetry').onclick=()=>location.reload();
  $('#bfSet').onclick=()=>{S.loaded=true;S.authNeeded=false;S.tab='set';render();};
  $('#bfLocal').onclick=async()=>{try{FB.stop&&FB.stop();}catch(e){}Store=Local;S.bootErr=false;await Local.init(onData);render();};
}
(async function boot(){
  setTimeout(()=>{window.__booted=true;},20000);
  let cfg=null;
  try{cfg=JSON.parse(localStorage.getItem('ost_fbcfg')||'null');}catch(e){}
  if(!cfg&&typeof FIREBASE_CONFIG!=='undefined')cfg=FIREBASE_CONFIG;
  render();
  if(cfg){
    setTimeout(()=>{if(!S.loaded){S.bootErr=true;bootFail();}},12000);
    try{Store=FB;await FB.init(onData,cfg);}catch(e){console.error(e);S.bootErr=true;bootMsg('Firebase connect hoy nai: '+e.message);bootFail();return;}
  }else{await Local.init(onData);}
  render();
})();
})();
