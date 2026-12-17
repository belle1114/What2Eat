{
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store={
  get(k,d){try{const v=localStorage.getItem('w2e_'+k);return v?JSON.parse(v):d}catch{return d}},
  set(k,v){try{localStorage.setItem('w2e_'+k,JSON.stringify(v))}catch{toast('Could not save on this phone')}}
};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);

const TYPES=['Malay','Chinese','Indian','Mamak','Nyonya','Japanese','Korean','Thai','Western','Fast food','Cafe','Seafood','Dessert','Vegetarian','Hawker'];
const TAGS=['rainy day','date night','quick','family','aircond','easy parking','halal','pork-free','late night','supper','try again'];
const PRICES=[['$','under RM15'],['$$','RM15–40'],['$$$','RM40–80'],['$$$$','RM80+']];
const PL=['INEXPENSIVE','MODERATE','EXPENSIVE','VERY_EXPENSIVE'];
const DAYS=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const DEF_F={q:'',maxKm:0,maxMin:0,prices:[],types:[],tags:[],openNow:false,hideRecent:false,minRating:0,sort:'near',mood:''};
const DEF_MOODS=[
  {id:'cheap',name:'Cheap eats',f:{prices:[1]}},
  {id:'quick',name:'Quick lunch',f:{maxMin:15,openNow:true}},
  {id:'date',name:'Date night',f:{prices:[3,4],sort:'rating'}},
  {id:'near',name:'Walking distance',f:{maxKm:1}},
  {id:'rain',name:'Rainy day',f:{tags:['rainy day']}},
  {id:'new',name:'Something new',f:{hideRecent:true}}
];
const G_FIELDS=['id','displayName','formattedAddress','location','rating','userRatingCount','priceLevel','primaryTypeDisplayName','googleMapsURI','regularOpeningHours','businessStatus'];

let S=Object.assign({home:null,key:'',avoidDays:3,origin:'home',cap:300},store.get('settings',{}));
let favs=store.get('favs',[]);
let hist=store.get('hist',[]);
let moods=store.get('moods',DEF_MOODS);
let F=Object.assign({fav:{...DEF_F},ex:{...DEF_F,sort:'rating'}},store.get('filters',{}));
let exResults=[], exQueryDone=false, here=null, tab='fav';
let usage=store.get('usage',{month:'',n:0});
const saveS=()=>store.set('settings',S), saveFavs=()=>store.set('favs',favs), saveHist=()=>store.set('hist',hist), saveF=()=>store.set('filters',F);

/* ---------- helpers ---------- */
let tt;function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('on'),2600)}
function km(a,b){const R=6371,r=x=>x*Math.PI/180,dl=r(b.lat-a.lat),dn=r(b.lng-a.lng);const h=Math.sin(dl/2)**2+Math.cos(r(a.lat))*Math.cos(r(b.lat))*Math.sin(dn/2)**2;return 2*R*Math.asin(Math.sqrt(h))}
const driveMin=d=>Math.round(d*1.35/28*60+3);
const fmtKm=d=>d<1?Math.round(d*1000)+' m':d.toFixed(d<10?1:0)+' km';
function origin(){return (S.origin==='here'&&here)?here:(S.home||here||null)}
function getHere(){return new Promise((res,rej)=>{if(!navigator.geolocation)return rej(new Error('none'));navigator.geolocation.getCurrentPosition(p=>{here={lat:p.coords.latitude,lng:p.coords.longitude};res(here)},e=>rej(e),{enableHighAccuracy:true,timeout:12000,maximumAge:60000})})}
function isOpen(r,now=new Date()){
  const mw=now.getDay()*1440+now.getHours()*60+now.getMinutes();
  if(r.periods&&r.periods.length){
    for(const p of r.periods){
      if(!p.c)return true;
      const o=p.o.d*1440+p.o.h*60+p.o.m;let c=p.c.d*1440+p.c.h*60+p.c.m;if(c<=o)c+=10080;
      if((mw>=o&&mw<c)||(mw+10080>=o&&mw+10080<c))return true;
    }
    return false;
  }
  const h=r.hours;if(!h||!h.open||!h.close)return null;
  const tm=s=>{const[a,b]=s.split(':').map(Number);return a*60+b};
  const o=tm(h.open),c=tm(h.close),m=now.getHours()*60+now.getMinutes(),d=now.getDay(),yd=(d+6)%7;
  const closed=h.closed||[];
  if(c<=o){ // past midnight
    if(m>=o)return !closed.includes(d);
    if(m<c)return !closed.includes(yd);
    return false;
  }
  return !closed.includes(d)&&m>=o&&m<c;
}
const keyOf=r=>r.id||('g:'+r.gid);
function lastAte(r){const k=keyOf(r);let t=0;for(const h of hist)if(h.key===k||(r.gid&&h.key==='g:'+r.gid))t=Math.max(t,h.date);return t}
function recent(r){const t=lastAte(r);return t&&Date.now()-t<S.avoidDays*864e5}
function ago(t){const d=Math.floor((Date.now()-t)/864e5);return d<=0?'today':d===1?'yesterday':d+' days ago'}
function placeArea(r){const ad=(r.address||'').replace(/^Sample address.*/,'');if(!ad)return '';
  const parts=ad.split(',').map(x=>x.trim()).filter(x=>x&&!/^\d+[A-Za-z-]*$/.test(x)&&!/^\d{5}$/.test(x)&&x!=='Malaysia');
  return parts.slice(-2).join(', ')}
function gmaps(r){if(r.gid&&!String(r.gid).startsWith('osm:')&&r.gUrl)return r.gUrl;
  const q=[r.name,placeArea(r)].filter(Boolean).join(', ')||(r.lat!=null?`${r.lat},${r.lng}`:'');return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`}
function waze(r){return r.lat!=null?`https://waze.com/ul?ll=${r.lat},${r.lng}&navigate=yes`:`https://waze.com/ul?q=${encodeURIComponent([r.name,r.address].filter(Boolean).join(', '))}&navigate=yes`}

function enrich(r){const o=origin();const d=(o&&r.lat!=null)?km(o,r):null;return {...r,d,t:d==null?null:driveMin(d),open:isOpen(r)}}
function applyFilter(list,f,mode){
  const q=(f.q||'').toLowerCase().trim();
  const out=list.map(enrich).filter(r=>{
    if((mode==='fav'||!S.key)&&q&&![r.name,r.type,r.cuisine,r.menu,r.notes,r.address,(r.tags||[]).join(' ')].join(' ').toLowerCase().includes(q))return false;
    if(f.maxKm&&(r.d==null||r.d>f.maxKm))return false;
    if(f.maxMin&&(r.t==null||r.t>f.maxMin))return false;
    const freeEx=mode==='ex'&&(!S.key||exResults.some(r=>String(r.gid).startsWith('osm:')));
    if(!freeEx&&f.prices.length&&!f.prices.includes(r.price))return false;
    if((mode==='fav'||!S.key)&&f.types.length&&!f.types.some(t=>(r.type||'').toLowerCase()===t.toLowerCase()))return false;
    if(mode==='fav'&&f.tags.length&&!f.tags.some(t=>(r.tags||[]).some(x=>x.toLowerCase()===t.toLowerCase())))return false;
    if(f.openNow&&r.open===false)return false;
    if(!freeEx&&f.minRating&&(r.rating||r.myRating||0)<f.minRating)return false;
    if(f.hideRecent&&recent(r))return false;
    return true;
  });
  const by={near:(a,b)=>(a.d??1e9)-(b.d??1e9),rating:(a,b)=>((b.rating||b.myRating||0)-(a.rating||a.myRating||0))||((a.d??1e9)-(b.d??1e9)),name:(a,b)=>a.name.localeCompare(b.name)};
  return out.sort(by[f.sort]||by.near);
}

/* ---------- cards ---------- */
function stars(r){if(r.rating)return `<span class="star">★ ${r.rating.toFixed(1)}</span>${r.ratingCount?` <span>(${r.ratingCount.toLocaleString()})</span>`:''}`;if(r.myRating)return `<span class="star">★ ${r.myRating}</span> <span>(mine)</span>`;return ''}
function card(r,mode){
  const fav=mode==='fav';const t=lastAte(r);
  const meta=[r.type&&`<b>${esc(r.type)}</b>`,r.price&&`<b>${PRICES[r.price-1][0]}</b> <span>${esc(r.priceNote||PRICES[r.price-1][1])}</span>`,stars(r),r.d!=null&&`<span>${fmtKm(r.d)} · ~${r.t} min drive</span>`,r.open===true?'<span class="open">Open now</span>':r.open===false?'<span class="closed">Closed now</span>':''].filter(Boolean);
  const tags=(r.tags||[]).map(x=>`<span class="tag">${esc(x)}</span>`).join('')+(t?`<span class="tag ${recent(r)?'recent':''}">Ate ${ago(t)}</span>`:'');
  const k=esc(fav?r.id:r.gid);
  return `<article class="card">
    <div class="ct"><h3>${esc(r.name)}</h3>${fav?'':`<button class="heart" data-act="addfav" data-k="${k}" aria-label="Add to favourites"><svg viewBox="0 0 24 24"><path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z" fill="none" stroke="currentColor" stroke-width="2"/></svg></button>`}</div>
    <div class="meta">${meta.join('')}</div>
    ${r.address?`<p class="addr">${esc(r.address)}</p>`:''}
    ${r.hoursText&&r.open==null?`<p class="addr">Hours: ${esc(r.hoursText)}</p>`:''}
    ${tags?`<div class="tags">${tags}</div>`:''}
    ${r.menu?`<p class="note"><b>Menu / must try:</b> ${esc(r.menu)}</p>`:''}
    ${r.notes?`<p class="note">${esc(r.notes)}</p>`:''}
    <div class="acts">
      <a class="btn sm" href="${esc(gmaps(r))}" target="_blank" rel="noopener">Google Maps</a>
      <a class="btn sm" style="background:#33ccff;color:#06283d" href="${esc(waze(r))}" target="_blank" rel="noopener">Waze</a>
      <button class="btn ghost sm" data-act="ate" data-k="${k}" data-m="${mode}">We ate here</button>
      ${r.lat!=null?`<button class="btn ghost sm" data-act="showmap" data-k="${k}" data-m="${mode}">Map</button>`:''}
      ${fav?`<button class="btn ghost sm" data-act="edit" data-k="${k}">Edit</button>`:''}
    </div>
  </article>`;
}
const findR=(k,m)=>m==='ex'?exResults.find(r=>r.gid===k):favs.find(r=>r.id===k);

/* ---------- filters UI ---------- */
function fsummary(f,mode){const a=[];if(f.maxKm)a.push('≤'+f.maxKm+' km');if(f.maxMin)a.push('≤'+f.maxMin+' min');if(f.prices.length)a.push(f.prices.map(p=>PRICES[p-1][0]).join(' '));if(f.types.length)a.push(f.types.join(', '));if(mode==='fav'&&f.tags.length)a.push(f.tags.join(', '));if(f.openNow)a.push('open now');if(f.minRating)a.push('★'+f.minRating+'+');if(f.hideRecent)a.push('skip recent');return a.join(' · ')||'Any'}
function chips(list,sel,name,label=x=>x,val=x=>x){return `<div class="chips">${list.map((x,i)=>{const v=val(x,i);return `<button class="chip ${sel.includes(v)?'on':''}" data-chip="${name}" data-v="${esc(v)}">${esc(label(x,i))}</button>`}).join('')}</div>`}
function allTags(){const s=new Set(TAGS);favs.forEach(r=>(r.tags||[]).forEach(t=>s.add(t.toLowerCase())));return [...s]}
function allTypes(){const s=new Set(TYPES);favs.forEach(r=>r.type&&s.add(r.type));return [...s]}
const fOpen={};
function renderFilters(mode){
  const box=$(`.filters[data-list="${mode}"]`);if(!box)return;const f=F[mode];const ex=mode==='ex';
  const wasOpen=fOpen[mode];
  const sel=(name,opts,cur)=>`<select data-sel="${name}">${opts.map(([v,l])=>`<option value="${v}" ${String(cur)===String(v)?'selected':''}>${l}</option>`).join('')}</select>`;
  box.innerHTML=`<details ${wasOpen?'open':''}><summary><span>Filters</span><span class="sum">${esc(fsummary(f,mode))}</span></summary><div class="fbody">
    ${ex?'':`<div><input type="search" data-in="q" placeholder="Search name, menu, notes" value="${esc(f.q)}"></div>`}
    <div><div class="fl">Distance from</div>${chips([['home','Home'],['here','Where I am now']],[S.origin],'origin',x=>x[1],x=>x[0])}</div>
    <div class="row"><div><div class="fl">Max distance</div>${sel('maxKm',[[0,'Any'],[1,'1 km'],[2,'2 km'],[3,'3 km'],[5,'5 km'],[10,'10 km'],[20,'20 km']],f.maxKm)}</div>
    <div><div class="fl">Max travel time</div>${sel('maxMin',[[0,'Any'],[5,'5 min'],[10,'10 min'],[15,'15 min'],[20,'20 min'],[30,'30 min'],[45,'45 min']],f.maxMin)}</div></div>
    ${ex&&!S.key?'':`<div><div class="fl">Price</div>${chips(PRICES,f.prices.map(String),'prices',(x)=>x[0]+' '+x[1],(x,i)=>String(i+1))}</div>`}
    <div><div class="fl">Food type</div>${chips(ex?TYPES:allTypes(),f.types,'types')}</div>
    ${ex?'':`<div><div class="fl">Tags</div>${chips(allTags(),f.tags,'tags')}</div>`}
    <div class="row">${ex&&!S.key?'':`<div><div class="fl">Min rating</div>${sel('minRating',[[0,'Any'],[3.5,'3.5+'],[4,'4.0+'],[4.3,'4.3+'],[4.5,'4.5+']],f.minRating)}</div>`}
    <div><div class="fl">Sort by</div>${sel('sort',ex&&!S.key?[['near','Nearest'],['name','Name']]:[['near','Nearest'],['rating','Top rated'],['name','Name']],f.sort)}</div></div>
    <label class="toggle">Open now only<input type="checkbox" data-tg="openNow" ${f.openNow?'checked':''}></label>
    ${ex?'':`<label class="toggle">Skip places eaten in last ${S.avoidDays} days<input type="checkbox" data-tg="hideRecent" ${f.hideRecent?'checked':''}></label>`}
    <div class="row"><button class="btn ghost sm" data-act="fclear" data-m="${mode}">Clear filters</button><button class="btn ghost sm" data-act="savemood" data-m="${mode}">Save as mood</button></div>
    ${ex?'':'<p class="hint">Travel time is an estimate for driving. Places with no opening hours saved still show when "Open now" is on.</p>'}
  </div></details>`;
  const dt=box.querySelector('details');dt.addEventListener('toggle',()=>{fOpen[mode]=dt.open});
  box.oninput=box.onchange=e=>{
    const t=e.target;
    if(t.dataset.in){f.q=t.value;f.mood='';afterFilter(mode,true);return}
    if(t.dataset.sel&&e.type==='change'){f[t.dataset.sel]=Number.isNaN(+t.value)?t.value:+t.value;f.mood='';afterFilter(mode)}
    if(t.dataset.tg&&e.type==='change'){f[t.dataset.tg]=t.checked;f.mood='';afterFilter(mode)}
  };
  box.onclick=e=>{
    const c=e.target.closest('[data-chip]');if(!c)return;const n=c.dataset.chip,v=c.dataset.v;
    if(n==='origin'){setOrigin(v);return}
    const arr=f[n];const val=n==='prices'?+v:v;const i=arr.indexOf(val);i<0?arr.push(val):arr.splice(i,1);f.mood='';afterFilter(mode);
  };
}
async function setOrigin(v){
  if(v==='here'){try{await getHere();}catch{toast('Could not get your location. Allow location for this app.');return}}
  else if(!S.home){toast('Set your home address in Settings first');}
  S.origin=v;saveS();render();
}
function afterFilter(mode,keepInput){saveF();if(mode==='ex')refreshMap();if(keepInput){renderList(mode);renderMoods(mode);updateSum(mode)}else{render()}}
function updateSum(mode){const s=$(`.filters[data-list="${mode}"] .sum`);if(s)s.textContent=fsummary(F[mode],mode)}
function renderMoods(mode){
  const box=$(`.moods[data-list="${mode}"]`);if(!box)return;
  box.innerHTML=moods.map(m=>`<button class="chip ${F[mode].mood===m.id?'on':''}" data-mood="${esc(m.id)}">${esc(m.name)}</button>`).join('');
  box.onclick=e=>{const b=e.target.closest('[data-mood]');if(!b)return;const m=moods.find(x=>x.id===b.dataset.mood);
    if(F[mode].mood===m.id){F[mode]={...DEF_F,sort:F[mode].sort,q:F[mode].q};}
    else F[mode]={...DEF_F,q:F[mode].q,...JSON.parse(JSON.stringify(m.f)),mood:m.id};
    afterFilter(mode);
    if(mode==='ex'&&exQueryDone)runExplore();
  };
}

/* ---------- favourites list ---------- */
function renderList(mode){
  if(mode==='fav'){
    const el=$('#favList');
    if(!favs.length){el.innerHTML=`<div class="empty"><h2>No favourites yet</h2><p>Add the places you love: tap <b>+ Add place</b>, or go to the Map and drop a pin.</p>${S.home?'':'<p>Tip: set your home address in Settings so distances work.</p>'}<button class="btn" data-act="new">+ Add your first place</button><p class="hint" style="margin-top:14px">Want to try it out first?</p><button class="btn ghost sm" data-act="sample">Add 3 sample places</button></div>`;return}
    const list=applyFilter(favs,F.fav,'fav');
    el.innerHTML=`<p class="count">${list.length} of ${favs.length} places</p>`+(list.length?list.map(r=>card(r,'fav')).join(''):'<div class="empty"><p>Nothing matches these filters.</p></div>');
  } else renderExList();
}

/* ---------- explore ---------- */
function renderExplore(){
  const b=$('#exBody');const free=!S.key;
  b.innerHTML=`<div class="row" style="margin-bottom:12px"><input type="search" id="exQ" placeholder="${free?'e.g. ramen, nasi lemak':'What are you craving? e.g. nasi lemak'}" value="${esc(F.ex.q)}"><button class="btn" id="exGo" style="flex:none">Search</button></div>
    <div class="moods" data-list="ex"></div><div class="filters" data-list="ex"></div><div class="list" id="exList"></div>`;
  $('#exQ').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();runExplore()}});
  $('#exGo').onclick=runExplore;
  renderMoods('ex');renderFilters('ex');renderExList();
}
function renderExList(){
  const el=$('#exList');if(!el)return;
  if(!exQueryDone){el.innerHTML=(S.key?usageBanner():'')+`<div class="empty"><p>Pick filters, then tap <b>Search</b> to find restaurants near you. Your favourites are left out so you only see new places.</p><p class="hint">${S.key?`Google searches this month: ${monthUsage()} of ${S.cap}`:'Free mode: places come from OpenStreetMap. Tap Google Maps on any place to see its rating and reviews.'}</p></div>`;return}
  const list=applyFilter(exResults.filter(r=>!isFav(r)),F.ex,'ex');
  const osmRes=exResults.some(r=>String(r.gid).startsWith('osm:'));
  el.innerHTML=(S.key?usageBanner():'')+`<p class="count">${list.length} new places${osmRes?' · from OpenStreetMap (free)':` · Google searches this month: ${monthUsage()} of ${S.cap}`}</p>`+(list.length?list.map(r=>card(r,'ex')).join(''):'<div class="empty"><p>No new places match. Try a bigger distance or fewer filters.</p></div>');
}
const isFav=r=>favs.some(f=>(f.gid&&f.gid===r.gid)||(f.lat!=null&&r.lat!=null&&km(f,r)<0.06&&f.name.toLowerCase().slice(0,6)===r.name.toLowerCase().slice(0,6)));
function monthUsage(){const m=new Date().toISOString().slice(0,7);if(usage.month!==m)usage={month:m,n:0};return usage.n}
function countCall(){monthUsage();usage.n++;store.set('usage',usage);
  if(usage.n===Math.ceil(S.cap*.8))setTimeout(()=>toast(`Heads up: ${usage.n} of ${S.cap} Google searches used this month`),400);
  if(usage.n===S.cap)setTimeout(()=>toast('Monthly Google limit reached. Google features are paused until next month.'),400)}
function usageBanner(){const n=monthUsage();if(n>=S.cap)return `<div class="box warn"><b>Google features are paused.</b> You used all ${S.cap} searches you allowed this month, so nothing more will be charged. They come back on the 1st, or you can allow more. <div class="row" style="margin-top:8px"><button class="btn sm" data-act="capmore">Allow 50 more this month</button></div></div>`;
  if(n>=S.cap*.8)return `<div class="box warn"><b>Almost at your limit:</b> ${n} of ${S.cap} Google searches used this month. Searches you've done in the last 7 days are free to repeat.</div>`;return ''}

let gReady=null;
function loadGoogle(){
  if(!S.key)return Promise.reject(new Error('nokey'));
  if(gReady)return gReady;
  gReady=new Promise((res,rej)=>{
    window.__w2eG=()=>res();
    window.gm_authFailure=()=>toast('Google refused the key. Check it in Settings.');
    const s=document.createElement('script');
    s.src=`https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(S.key)}&v=weekly&loading=async&callback=__w2eG`;
    s.onerror=()=>{gReady=null;rej(new Error('load'))};
    document.head.appendChild(s);
  }).then(()=>google.maps.importLibrary('places'));
  return gReady;
}
function convPlace(p){
  const loc=p.location;
  const per=p.regularOpeningHours?.periods?.map(x=>({o:{d:x.open.day,h:x.open.hour,m:x.open.minute},c:x.close?{d:x.close.day,h:x.close.hour,m:x.close.minute}:null}));
  const pl=PL.indexOf(String(p.priceLevel||'').toUpperCase());
  return {gid:p.id,name:p.displayName||'Unnamed',address:p.formattedAddress||'',lat:loc?.lat(),lng:loc?.lng(),rating:p.rating||0,ratingCount:p.userRatingCount||0,price:pl>=0?pl+1:0,type:p.primaryTypeDisplayName||'',gUrl:p.googleMapsURI||'',periods:per||null,closedForGood:p.businessStatus==='CLOSED_PERMANENTLY'};
}
async function gSearch(text,center,radiusKm,extra={}){
  const cache=store.get('gcache',{});const ck=JSON.stringify([text,center&&[center.lat.toFixed(3),center.lng.toFixed(3)],radiusKm,extra]);
  const hit=cache[ck];if(hit&&Date.now()-hit.t<7*864e5)return hit.r;
  if(monthUsage()>=S.cap)throw new Error('cap');
  const {Place}=await loadGoogle();
  const req={textQuery:text,fields:G_FIELDS,maxResultCount:20,language:'en',region:'my',...extra};
  if(center)req.locationBias={center,radius:Math.min(Math.max(radiusKm,1)*1000,50000)};
  countCall();
  const {places}=await Place.searchByText(req);
  const r=(places||[]).map(convPlace).filter(x=>!x.closedForGood&&x.lat!=null);
  for(const k in cache)if(Date.now()-cache[k].t>7*864e5)delete cache[k];
  const keys=Object.keys(cache);if(keys.length>60)delete cache[keys[0]];
  cache[ck]={t:Date.now(),r};store.set('gcache',cache);
  return r;
}
async function runExplore(){
  const q=$('#exQ');if(q)F.ex.q=q.value.trim();saveF();
  const o=origin();if(!o){toast('Set your home address in Settings, or choose "Where I am now"');return}
  if(!S.key)return runFreeExplore(o);
  const f=F.ex;const types=f.types.length?f.types.slice(0,3):[''];
  const extra={};if(f.prices.length)extra.priceLevels=f.prices.map(p=>PL[p-1]);if(f.openNow)extra.isOpenNow=true;if(f.minRating)extra.minRating=f.minRating;
  const el=$('#exList');el.innerHTML='<div class="empty"><p>Searching Google…</p></div>';
  try{
    const all=new Map();
    for(const t of types){const text=[f.q,t,(f.q||t)?'':'restaurant'].filter(Boolean).join(' ')+((f.q||t)?' food':'');
      (await gSearch(text,o,f.maxKm||5,extra)).forEach(r=>all.set(r.gid,r));}
    exResults=[...all.values()];exQueryDone=true;renderExList();refreshMap();
  }catch(e){
    console.error(e);toast(e.message==='cap'?'Google limit reached, showing free results instead':'Google not available, showing free results instead');
    useFree=true;try{await runFreeExplore(o)}finally{useFree=false}return;
    exQueryDone=false;
    el.innerHTML=`<div class="empty"><p>${e.message==='cap'?`You've reached your limit of ${S.cap} Google searches this month. You can change it in Settings.`:e.message==='load'?'Could not reach Google. Check your internet connection.':'Google search failed. Check that your key is right and "Places API (New)" is turned on.'}</p></div>`;
    console.error(e);
  }
}


/* ---------- free explore (OpenStreetMap) ---------- */
const CUIS=[[/malay|nasi|indonesian|padang/,'Malay'],[/chinese|dim_sum|cantonese|hainan|noodle|dumpling|hot_pot|bak_kut_teh/,'Chinese'],[/indian|banana_leaf/,'Indian'],[/mamak/,'Mamak'],[/nyonya|peranakan/,'Nyonya'],[/japanese|sushi|ramen/,'Japanese'],[/korean/,'Korean'],[/thai/,'Thai'],[/western|american|italian|pizza|burger|steak|french|mexican|pasta|grill/,'Western'],[/seafood|fish/,'Seafood'],[/dessert|ice_cream|cake|bubble_tea|donut/,'Dessert'],[/vegetarian|vegan/,'Vegetarian'],[/coffee|cafe|tea/,'Cafe'],[/chicken|fried|kebab/,'Fast food']];
function osmType(t){const c=(t.cuisine||'').toLowerCase();for(const tok of c.split(/[;,]/))for(const [re,n] of CUIS)if(re.test(tok.trim()))return n;
  if(t.amenity==='fast_food')return 'Fast food';if(t.amenity==='cafe')return 'Cafe';if(t.amenity==='food_court')return 'Hawker';
  return c?c.split(/[;,]/)[0].replace(/_/g,' ').replace(/^./,x=>x.toUpperCase()):'Restaurant'}
const OD={Mo:1,Tu:2,We:3,Th:4,Fr:5,Sa:6,Su:0};
function osmPeriods(oh){
  if(!oh)return null;oh=oh.trim();if(oh==='24/7')return [{o:{d:0,h:0,m:0},c:null}];
  const per=[];
  for(const rule of oh.split(';').map(x=>x.trim()).filter(Boolean)){
    const m=rule.match(/^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?,?)+)?\s*(.*)$/);if(!m)return null;
    let days=[0,1,2,3,4,5,6];
    if(m[1]){days=[];for(const part of m[1].split(',').filter(Boolean)){const [a,b]=part.split('-');if(!(a in OD))return null;
      if(b){let d=OD[a];for(let i=0;i<7;i++){days.push(d);if(d===OD[b])break;d=(d+1)%7}}else days.push(OD[a])}}
    const t=m[2].trim();if(t==='off'||t==='closed'){continue}
    const times=t.split(',').map(x=>x.trim().match(/^(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})$/));if(!times.length||times.some(x=>!x))return null;
    for(const d of days)for(const x of times){const oh2=+x[1],om=+x[2];let ch=+x[3],cm=+x[4];let cd=d;if(ch*60+cm<=oh2*60+om||ch>=24){cd=(d+1)%7;if(ch>=24)ch-=24}
      per.push({o:{d,h:oh2,m:om},c:{d:cd,h:ch,m:cm}})}
  }
  return per.length?per:null;
}
let useFree=false;
const addrCache=store.get('addrcache',{});let filling=false;
async function fillAddresses(){
  if(filling)return;filling=true;
  try{
    const todo=applyFilter(exResults.filter(r=>!isFav(r)),F.ex,'ex').filter(r=>!r.address).slice(0,15).map(x=>exResults.find(y=>y.gid===x.gid)).filter(Boolean);
    for(const r of todo){
      if(tab!=='ex'||!exResults.includes(r))break;
      const a=await revgeo(r);const short=a.split(', ').filter(x=>x!==r.name).slice(0,4).join(', ');
      if(short){r.address=short;addrCache[r.gid]=short;store.set('addrcache',addrCache);renderExList()}
      await new Promise(ok=>setTimeout(ok,1100));
    }
  }finally{filling=false}
}
async function runFreeExplore(o){
  const f=F.ex;const km=Math.min(f.maxKm||3,10);const el=$('#exList');
  el.innerHTML='<div class="empty"><p>Looking for restaurants near you…</p></div>';
  const ck=`${o.lat.toFixed(3)},${o.lng.toFixed(3)},${km}`;const cache=store.get('osmcache',{});
  let raw=cache[ck]&&Date.now()-cache[ck].t<7*864e5?cache[ck].r:null;
  try{
    if(!raw){
      const q=`[out:json][timeout:25];nwr(around:${km*1000},${o.lat},${o.lng})["amenity"~"^(restaurant|fast_food|cafe|food_court)$"]["name"];out center tags 400;`;
      const res=await fetch('https://overpass-api.de/api/interpreter',{method:'POST',body:'data='+encodeURIComponent(q),headers:{'Content-Type':'application/x-www-form-urlencoded'}});
      if(!res.ok)throw new Error('http '+res.status);
      raw=(await res.json()).elements.map(e=>{const t=e.tags||{};const lat=e.lat??e.center?.lat,lng=e.lon??e.center?.lon;
        const addr=[[t['addr:housenumber'],t['addr:street']].filter(Boolean).join(' '),t['addr:suburb']||t['addr:city'],t['addr:postcode']].filter(Boolean).join(', ');
        return {gid:'osm:'+e.type+e.id,name:t.name,address:addr,lat,lng,type:osmType(t),cuisine:t.cuisine||'',oh:t.opening_hours||'',halal:/yes|only/.test(t['diet:halal']||'')}}).filter(r=>r.lat!=null);
      for(const k in cache)if(Date.now()-cache[k].t>7*864e5)delete cache[k];
      const ks=Object.keys(cache);if(ks.length>8)delete cache[ks[0]];
      cache[ck]={t:Date.now(),r:raw};store.set('osmcache',cache);
    }
    exResults=raw.map(r=>({...r,periods:osmPeriods(r.oh),hoursText:r.oh,tags:r.halal?['halal']:[],
      address:r.address||addrCache[r.gid]||''}));
    exQueryDone=true;renderExList();refreshMap();fillAddresses();
  }catch(e){console.error(e);exQueryDone=false;el.innerHTML='<div class="empty"><p>Could not load nearby places right now. Check your internet and try again in a minute.</p></div>'}
}

/* ---------- map ---------- */
let map,layer,exLayer,meMarker,pickCb=null,mapReady=false;
const icon=c=>L.divIcon({className:'',html:`<div class="pin ${c}"></div>`,iconSize:[28,28],iconAnchor:[14,28],popupAnchor:[0,-26]});
function initMap(){
  if(mapReady||!window.L)return;mapReady=true;
  const c=S.home||{lat:3.139,lng:101.6869};
  map=L.map('map',{zoomControl:false}).setView([c.lat,c.lng],S.home?14:12);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap contributors'}).addTo(map);
  layer=L.layerGroup().addTo(map);
  exLayer=L.markerClusterGroup?L.markerClusterGroup({showCoverageOnHover:false,maxClusterRadius:45,disableClusteringAtZoom:17,
    iconCreateFunction:c=>L.divIcon({className:'',html:`<div class="clus">${c.getChildCount()}</div>`,iconSize:[38,38]})}).addTo(map):L.layerGroup().addTo(map);
  map.on('click',e=>{if(pickCb){const cb=pickCb;endPick();cb({lat:e.latlng.lat,lng:e.latlng.lng})}});
  refreshMap();
}
function refreshMap(){
  if(!mapReady)return;layer.clearLayers();exLayer.clearLayers();
  if(S.home)L.marker([S.home.lat,S.home.lng],{icon:icon('home')}).bindTooltip('Home').addTo(layer);
  applyFilter(exResults.filter(r=>!isFav(r)),F.ex,'ex').forEach(r=>L.marker([r.lat,r.lng],{icon:icon('ex')}).bindTooltip(r.name).on('click',()=>openSheet(card(r,'ex'))).addTo(exLayer));
  favs.filter(r=>r.lat!=null).forEach(r=>L.marker([r.lat,r.lng],{icon:icon('fav')}).bindTooltip(r.name).on('click',()=>openSheet(card(enrich(r),'fav'))).addTo(layer));
}
function startPick(cb){showTab('map');pickCb=cb;$('#pickBar').hidden=false}
function endPick(){pickCb=null;$('#pickBar').hidden=true}

/* ---------- geocoding (free, OpenStreetMap) ---------- */
async function geocode(q){
  const u=c=>`https://nominatim.openstreetmap.org/search?format=json&limit=5${c}&q=${encodeURIComponent(q)}`;
  let r=await (await fetch(u('&countrycodes=my'))).json();
  if(!r.length)r=await (await fetch(u(''))).json();
  return r.map(x=>({lat:+x.lat,lng:+x.lon,label:x.display_name}));
}
async function revgeo(p){try{const r=await (await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=18&lat=${p.lat}&lon=${p.lng}`)).json();return r.display_name||''}catch{return ''}}

/* ---------- sheet ---------- */
function openSheet(html,bind){$('#sheetBody').innerHTML=html;$('#sheet').hidden=false;bind&&bind($('#sheetBody'));$('#sheet .panel').scrollTop=0}
function closeSheet(){$('#sheet').hidden=true;$('#sheetBody').innerHTML='';$('#sheet .panel').style.transform=''}
{const pn=$('#sheet .panel');let y0=null,dy=0,drag=false;
  pn.addEventListener('touchstart',e=>{const t=e.target;const onHead=t.closest('.grab')||(e.touches[0].clientY-pn.getBoundingClientRect().top<70);
    if(pn.scrollTop<=0&&(onHead||!t.closest('input,textarea,select'))){y0=e.touches[0].clientY;dy=0;drag=false}else y0=null},{passive:true});
  pn.addEventListener('touchmove',e=>{if(y0==null)return;dy=e.touches[0].clientY-y0;
    if(dy>8&&pn.scrollTop<=0){drag=true;pn.style.transition='none';pn.style.transform=`translateY(${dy}px)`;e.preventDefault()}else if(dy<0&&!drag)y0=null},{passive:false});
  pn.addEventListener('touchend',()=>{if(y0==null)return;pn.style.transition='transform .2s';
    if(drag&&dy>110){pn.style.transform='translateY(100%)';setTimeout(()=>{pn.style.transition='';closeSheet()},180)}else pn.style.transform='';y0=null;drag=false});
}

/* ---------- add / edit form ---------- */
let draft=null;
function openForm(r){
  draft=r?JSON.parse(JSON.stringify(r)):{id:'',name:'',address:'',lat:null,lng:null,type:'',price:0,priceNote:'',menu:'',notes:'',tags:[],hours:{open:'',close:'',closed:[]},myRating:0};
  draft.hours=draft.hours||{open:'',close:'',closed:[]};
  renderForm();
}
function renderForm(gList){
  const d=draft;const edit=!!d.id;
  openSheet(`<form class="form" id="pf" autocomplete="off">
    <h2>${edit?'Edit place':'Add a place'}</h2>
    <div><label for="fName">Name</label><input type="text" id="fName" value="${esc(d.name)}" placeholder="e.g. Village Park Nasi Lemak" required></div>
    ${S.key?`<div><button type="button" class="btn ghost sm" id="fG">Fill in details from Google</button><div class="gres" id="gList">${gList||''}</div></div>`:''}
    <div><label for="fAddr">Address</label><input type="text" id="fAddr" value="${esc(d.address)}" placeholder="Street, area">
      <p class="${d.lat!=null?'locok':'locno'}" id="locMsg">${d.lat!=null?'Location on map is set':'Location not set yet, so distance and map won\'t work'}</p>
      <div class="row"><button type="button" class="btn ghost sm" id="fFind">Find address</button><button type="button" class="btn ghost sm" id="fPick">Pick on map</button><button type="button" class="btn ghost sm" id="fHere">I'm here now</button></div>
      <div class="gres" id="addrList"></div></div>
    <div><label for="fType">Food type</label><input type="text" id="fType" list="typeList" value="${esc(d.type)}" placeholder="e.g. Malay, Japanese"><datalist id="typeList">${allTypes().map(t=>`<option value="${esc(t)}">`).join('')}</datalist></div>
    <div><label>Price range</label>${chips(PRICES,[String(d.price)],'fprice',x=>x[0]+' '+x[1],(x,i)=>String(i+1))}
      <input type="text" id="fPN" style="margin-top:8px" value="${esc(d.priceNote)}" placeholder="Your own note, e.g. RM12 per set"></div>
    <div><label for="fMenu">Menu / must try</label><textarea id="fMenu" placeholder="e.g. Nasi lemak ayam goreng, teh tarik">${esc(d.menu)}</textarea></div>
    <div><label>Tags</label>${chips(allTags(),d.tags.map(t=>t.toLowerCase()),'ftag')}<input type="text" id="fTagNew" style="margin-top:8px" placeholder="Add your own tags, separated by commas"></div>
    <div><label>Opening hours</label><div class="row"><input type="time" id="fOpen" value="${esc(d.hours.open)}" aria-label="Opens"><span style="flex:none">to</span><input type="time" id="fClose" value="${esc(d.hours.close)}" aria-label="Closes"></div>
      <div class="fl" style="margin-top:8px">Closed on</div>${chips(DAYS,d.hours.closed.map(String),'fclosed',x=>x,(x,i)=>String(i))}
      ${d.periods?'<p class="hint">Google opening hours are saved for this place and are used first.</p>':''}</div>
    <div><label>My rating</label>${chips(['1','2','3','4','5'],[String(d.myRating)],'fmy',x=>'★ '+x)}${d.rating?`<p class="hint">Google rating: ★ ${d.rating} (${d.ratingCount})</p>`:''}</div>
    <div><label for="fNotes">Notes</label><textarea id="fNotes" placeholder="e.g. Go before 12 or no parking">${esc(d.notes)}</textarea></div>
    <button class="btn wide" type="submit">${edit?'Save changes':'Add to favourites'}</button>
    ${edit?'<button class="btn ghost wide" type="button" id="fDel">Delete this place</button>':''}
    <button class="btn ghost wide" type="button" data-act="close">Cancel</button>
  </form>`,el=>{
    const f=$('#pf',el);
    f.onclick=e=>{const c=e.target.closest('[data-chip]');if(!c)return;e.preventDefault();readForm();const n=c.dataset.chip,v=c.dataset.v;
      if(n==='fprice')draft.price=draft.price==+v?0:+v;
      if(n==='fmy')draft.myRating=draft.myRating==+v?0:+v;
      if(n==='ftag'){const i=draft.tags.map(t=>t.toLowerCase()).indexOf(v);i<0?draft.tags.push(v):draft.tags.splice(i,1)}
      if(n==='fclosed'){const i=draft.hours.closed.indexOf(+v);i<0?draft.hours.closed.push(+v):draft.hours.closed.splice(i,1)}
      $$('[data-chip="'+n+'"]',f).forEach(b=>{const on=n==='fprice'?+b.dataset.v===draft.price:n==='fmy'?+b.dataset.v===draft.myRating:n==='ftag'?draft.tags.map(t=>t.toLowerCase()).includes(b.dataset.v):draft.hours.closed.includes(+b.dataset.v);b.classList.toggle('on',on)});
    };
    f.onsubmit=e=>{e.preventDefault();readForm();if(!draft.name.trim()){toast('Please type a name');return}
      if(draft.id){favs=favs.map(x=>x.id===draft.id?draft:x)}else{draft.id=uid();draft.addedAt=Date.now();favs.push(draft)}
      saveFavs();closeSheet();render();refreshMap();toast(edit?'Saved':'Added to favourites');};
    $('#fFind',el).onclick=async()=>{readForm();const q=draft.address||draft.name;if(!q){toast('Type an address first');return}
      const box=$('#addrList',el);box.innerHTML='<p class="hint">Searching…</p>';
      try{const r=await geocode(q);box.innerHTML=r.length?r.map((x,i)=>`<button type="button" data-i="${i}">${esc(x.label)}</button>`).join(''):'<p class="hint">Not found. Try a shorter address, or use Pick on map.</p>';
        box.onclick=ev=>{const b=ev.target.closest('[data-i]');if(!b)return;const x=r[+b.dataset.i];draft.lat=x.lat;draft.lng=x.lng;if(!draft.address)draft.address=x.label;box.innerHTML='';setLoc(el)}}
      catch{box.innerHTML='<p class="hint">Could not search. Check your internet.</p>'}};
    $('#fPick',el).onclick=()=>{readForm();const keep=draft;closeSheet();toast('Tap the map where the place is');
      startPick(async p=>{draft=keep;draft.lat=p.lat;draft.lng=p.lng;if(!draft.address)draft.address=await revgeo(p);renderForm()});
      if(keep.lat!=null)map.setView([keep.lat,keep.lng],17)};
    $('#fHere',el).onclick=async()=>{readForm();try{const p=await getHere();draft.lat=p.lat;draft.lng=p.lng;if(!draft.address){draft.address=await revgeo(p);$('#fAddr',el).value=draft.address}setLoc(el)}catch{toast('Could not get your location')}};
    const g=$('#fG',el);if(g)g.onclick=async()=>{readForm();if(!draft.name){toast('Type the name first');return}
      const box=$('#gList',el);box.innerHTML='<p class="hint">Searching Google…</p>';
      try{const r=await gSearch(draft.name+(draft.address?' '+draft.address:''),origin(),20);
        box.innerHTML=r.length?r.slice(0,6).map((x,i)=>`<button type="button" data-i="${i}"><b>${esc(x.name)}</b>${x.rating?` <span class="star">★ ${x.rating}</span>`:''}<small>${esc(x.address)}</small></button>`).join(''):'<p class="hint">No match on Google.</p>';
        box.onclick=ev=>{const b=ev.target.closest('[data-i]');if(!b)return;const x=r[+b.dataset.i];
          Object.assign(draft,{gid:x.gid,name:draft.name||x.name,address:x.address,lat:x.lat,lng:x.lng,rating:x.rating,ratingCount:x.ratingCount,gUrl:x.gUrl,periods:x.periods,gAt:Date.now()});
          if(!draft.price&&x.price)draft.price=x.price;if(!draft.type&&x.type)draft.type=x.type.replace(/ restaurant$/i,'');
          renderForm();toast('Filled in from Google')}}
      catch(e){box.innerHTML=`<p class="hint">${e.message==='cap'?'Monthly Google limit reached.':'Google search failed. Check your key in Settings.'}</p>`}};
    const del=$('#fDel',el);if(del)del.onclick=()=>{if(del.dataset.sure){favs=favs.filter(x=>x.id!==draft.id);saveFavs();closeSheet();render();refreshMap();toast('Deleted')}else{del.dataset.sure=1;del.textContent='Tap again to delete';del.style.background='var(--red)';del.style.color='#fff'}};
  });
}
function setLoc(el){const m=$('#locMsg',el);m.className='locok';m.textContent='Location on map is set'}
function readForm(){const v=id=>($('#'+id)?.value??'');if(!$('#pf'))return;
  Object.assign(draft,{name:v('fName').trim(),address:v('fAddr').trim(),type:v('fType').trim(),priceNote:v('fPN').trim(),menu:v('fMenu').trim(),notes:v('fNotes').trim()});
  draft.hours.open=v('fOpen');draft.hours.close=v('fClose');
  const nt=v('fTagNew').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);nt.forEach(t=>{if(!draft.tags.includes(t))draft.tags.push(t)});if($('#fTagNew'))$('#fTagNew').value='';
}

/* ---------- decide for me ---------- */
function decide(){
  const mode=tab==='ex'?'ex':'fav';
  let pool=mode==='ex'?applyFilter(exResults.filter(r=>!isFav(r)),F.ex,'ex'):applyFilter(favs,F.fav,'fav');
  if(!pool.length){toast(mode==='ex'?'Search for places first':favs.length?'Nothing matches your filters':'Add some favourites first');return}
  const fresh=pool.filter(r=>!recent(r));let note='';
  if(fresh.length)pool=fresh;else note=`You've eaten at all of these in the last ${S.avoidDays} days, so repeats are allowed.`;
  const pick=pool[Math.floor(Math.random()*pool.length)];
  const sp=$('#spin'),nm=$('#reelName'),res=$('#spinResult');sp.hidden=false;res.innerHTML='';
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const names=pool.length>1?pool:[pick,pick];let i=0,delay=50,elapsed=0;
  const step=()=>{
    if(reduce||elapsed>2300){nm.textContent=pick.name;nm.className='';void nm.offsetWidth;nm.className='land';
      try{navigator.vibrate&&navigator.vibrate(60)}catch{}
      res.innerHTML=card(pick,mode)+(note?`<p class="hint" style="color:#fff">${esc(note)}</p>`:'')+`<div class="row" style="margin-top:12px"><button class="btn ghost" data-act="spinagain">Spin again</button><button class="btn ghost" data-act="spinclose">Close</button></div>`;return}
    nm.textContent=names[i++%names.length].name;nm.className='';void nm.offsetWidth;nm.className='tick';
    elapsed+=delay;delay*=1.12;setTimeout(step,delay);
  };step();
}

/* ---------- history ---------- */
const VERDICTS=[['love','Loved it'],['ok','It was OK'],['meh','Not again']];
const hid=h=>h.id||String(h.date);
function ate(r,mode){$('#spin').hidden=true;openMealForm({key:keyOf(r),name:r.name,date:Date.now(),dish:'',spent:'',verdict:'',note:'',_menu:r.menu||'',_mode:mode})}
function timeVal(t){const d=new Date(t);return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`}
function fmtTime(t){return new Date(t).toLocaleTimeString('en-MY',{hour:'numeric',minute:'2-digit',hour12:true})}
function mealOf(t){const h=new Date(t).getHours();return h<5?'Supper':h<11?'Breakfast':h<15?'Lunch':h<18?'Tea time':h<22?'Dinner':'Supper'}
function dateVal(t){const d=new Date(t);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
function openMealForm(h,isEdit){
  const m={...h};const menu=(m._menu||'').split(/[,;\n]/).map(x=>x.trim()).filter(Boolean).slice(0,8);
  const favOpts=isEdit||m.key?'':`<div><label for="mPlace">Where?</label><input type="text" id="mPlace" list="favNames" placeholder="Restaurant name"><datalist id="favNames">${favs.map(f=>`<option value="${esc(f.name)}">`).join('')}</datalist></div>`;
  openSheet(`<form class="form" id="mealf"><h2>${isEdit?'Edit meal':m.name?'What did you eat at '+esc(m.name)+'?':'Add a meal'}</h2>
    ${favOpts}
    <div><label for="mDish">What did you eat?</label><input type="text" id="mDish" value="${esc(m.dish)}" placeholder="e.g. Nasi lemak ayam, teh ais">
      ${menu.length?`<div class="chips" style="margin-top:8px">${menu.map(x=>`<button type="button" class="chip" data-dish="${esc(x)}">${esc(x)}</button>`).join('')}</div>`:''}</div>
    <div><label>How was it?</label><div class="chips">${VERDICTS.map(([v,l])=>`<button type="button" class="chip ${m.verdict===v?'on':''}" data-verdict="${v}">${l}</button>`).join('')}</div></div>
    <div><label for="mSpent">Spent (RM)</label><input type="number" id="mSpent" inputmode="decimal" min="0" step="0.1" value="${esc(m.spent)}" placeholder="optional"></div>
    <div class="row"><div><label for="mDate">Date</label><input type="date" id="mDate" value="${dateVal(m.date)}" class="dt"></div>
      <div><label for="mTime">Time</label><input type="time" id="mTime" value="${timeVal(m.date)}" class="dt"></div></div>
    <div><label for="mNote">Note</label><input type="text" id="mNote" value="${esc(m.note)}" placeholder="e.g. Too salty today, go earlier next time"></div>
    <button class="btn wide">Save</button>
    ${isEdit?'<button type="button" class="btn ghost wide" id="mDel">Delete this meal</button>':''}
    <button type="button" class="btn ghost wide" data-act="close">Cancel</button></form>`,el=>{
    const f=$('#mealf',el);
    f.onclick=e=>{const d=e.target.closest('[data-dish]');if(d){const i=$('#mDish',el);const cur=i.value.split(',').map(x=>x.trim()).filter(Boolean);if(!cur.includes(d.dataset.dish))cur.push(d.dataset.dish);i.value=cur.join(', ');d.classList.add('on');return}
      const v=e.target.closest('[data-verdict]');if(v){m.verdict=m.verdict===v.dataset.verdict?'':v.dataset.verdict;$$('[data-verdict]',el).forEach(b=>b.classList.toggle('on',b.dataset.verdict===m.verdict))}};
    f.onsubmit=e=>{e.preventDefault();
      if(!m.key){const n=$('#mPlace',el).value.trim();if(!n){toast('Type where you ate');return}const fv=favs.find(x=>x.name.toLowerCase()===n.toLowerCase());m.name=fv?fv.name:n;m.key=fv?fv.id:'n:'+n.toLowerCase()}
      m.dish=$('#mDish',el).value.trim();m.spent=$('#mSpent',el).value;m.note=$('#mNote',el).value.trim();
      const dv=$('#mDate',el).value||dateVal(m.date),tv=$('#mTime',el).value||timeVal(m.date);if(dv!==dateVal(m.date)||tv!==timeVal(m.date)){const [y,mo,da]=dv.split('-').map(Number);const [hh,mm]=tv.split(':').map(Number);m.date=new Date(y,mo-1,da,hh,mm).getTime()}
      const mode=m._mode;delete m._menu;delete m._mode;
      if(isEdit){hist=hist.map(x=>hid(x)===hid(h)?m:x)}else{m.id=uid();hist.push(m);if(hist.length>1000)hist=hist.slice(-1000)}
      hist.sort((a,b)=>a.date-b.date);saveHist();closeSheet();render();toast(isEdit?'Meal updated':`Saved to your history`);
      if(!isEdit&&mode==='ex'&&!favs.some(x=>x.name===m.name))setTimeout(()=>toast('Liked it? Tap the heart to add it to favourites'),2800)};
    const del=$('#mDel',el);if(del)del.onclick=()=>{if(del.dataset.sure){hist=hist.filter(x=>hid(x)!==hid(h));saveHist();closeSheet();render();toast('Deleted')}else{del.dataset.sure=1;del.textContent='Tap again to delete';del.style.background='var(--red)';del.style.color='#fff'}};
  });
}
function dayLabel(t){const d=new Date(t),n=new Date();const a=new Date(d.getFullYear(),d.getMonth(),d.getDate()),b=new Date(n.getFullYear(),n.getMonth(),n.getDate());const diff=Math.round((b-a)/864e5);
  return diff===0?'Today':diff===1?'Yesterday':d.toLocaleDateString('en-MY',{weekday:'short',day:'numeric',month:'short',year:d.getFullYear()===n.getFullYear()?undefined:'numeric'})}
let histQ='';
function renderHistory(){
  const b=$('#histBody');const now=new Date();
  const month=hist.filter(h=>{const d=new Date(h.date);return d.getMonth()===now.getMonth()&&d.getFullYear()===now.getFullYear()});
  const spent=month.reduce((s,h)=>s+(+h.spent||0),0);
  const cnt={};hist.forEach(h=>cnt[h.name]=(cnt[h.name]||0)+1);const top=Object.entries(cnt).sort((a,b)=>b[1]-a[1]).slice(0,3);
  const q=histQ.toLowerCase();
  const list=[...hist].reverse().filter(h=>!q||[h.name,h.dish,h.note].join(' ').toLowerCase().includes(q));
  let lastDay='',rows='';
  for(const h of list){const dl=dayLabel(h.date);if(dl!==lastDay){rows+=`<h3 class="day">${esc(dl)}</h3>`;lastDay=dl}
    const v=VERDICTS.find(x=>x[0]===h.verdict);
    rows+=`<button class="meal" data-act="edithist" data-v="${esc(hid(h))}"><span class="when">${fmtTime(h.date)} · ${mealOf(h.date)}</span><span class="mt"><b>${esc(h.name)}</b>${h.spent?`<span class="rm">RM${(+h.spent).toFixed(2).replace(/\.00$/,'')}</span>`:''}</span>
      ${h.dish?`<span class="dish">${esc(h.dish)}</span>`:'<span class="dish none">Tap to add what you ate</span>'}
      ${v||h.note?`<span class="mn">${v?`<span class="vd ${v[0]}">${v[1]}</span>`:''}${h.note?esc(h.note):''}</span>`:''}</button>`}
  b.innerHTML=`<div class="stats"><div><b>${month.length}</b><span>meals this month</span></div><div><b>RM${spent.toFixed(2).replace(/\.00$/,"")}</b><span>spent this month</span></div></div>
    ${top.length?`<div class="box"><div class="fl">Most visited</div>${top.map(([n,c],i)=>`<div class="toprow"><span>${i+1}. ${esc(n)}</span><b>${c}×</b></div>`).join('')}</div>`:''}
    <div class="row" style="margin-bottom:12px"><input type="search" id="hQ" placeholder="Search dishes or places" value="${esc(histQ)}"><button class="btn" data-act="addmeal" style="flex:none">+ Add</button></div>
    ${list.length?rows:`<div class="empty"><h2>${hist.length?'No matches':'No meals yet'}</h2><p>${hist.length?'Try another word.':'Tap <b>We ate here</b> on a restaurant, or <b>+ Add</b> to log a meal.'}</p></div>`}`;
  const hq=$('#hQ');hq.oninput=()=>{histQ=hq.value;const pos=hq.selectionStart;renderHistory();const n=$('#hQ');n.focus();n.setSelectionRange(pos,pos)};
}

/* ---------- settings ---------- */
function renderSettings(){
  const b=$('#setBody');
  const hl=[...hist].reverse().slice(0,30);
  b.innerHTML=`
  <div class="box"><h2>Home address</h2>
    <p>${S.home?esc(S.home.label):'Not set yet. Distances are measured from here.'}</p>
    <div class="row"><input type="text" id="sHomeQ" placeholder="Type your address or area"><button class="btn" id="sHomeFind" style="flex:none">Find</button></div>
    <div class="gres" id="sHomeList"></div>
    <div class="row" style="margin-top:8px"><button class="btn ghost sm" id="sHomeHere">Use where I am now</button><button class="btn ghost sm" id="sHomePick">Pick on map</button></div></div>

  <div class="box"><h2>Meal history</h2>
    <label class="toggle">Avoid repeats for <select id="sAvoid" style="width:auto;margin-left:auto">${[1,2,3,4,5,7,10,14].map(n=>`<option ${n==S.avoidDays?'selected':''} value="${n}">${n} day${n>1?'s':''}</option>`).join('')}</select></label>
    <p class="hint">"Decide for me" skips places you ate at in this time.</p>
    <button class="btn ghost sm" style="margin-top:8px" data-act="tab" data-v="hist">See what you ate</button></div>

  <div class="box"><h2>Moods</h2><p class="hint">Shortcuts at the top of your list. Make your own with Filters → Save as mood.</p>
    <div class="hist" style="margin-top:8px">${moods.map(m=>`<div><span>${esc(m.name)}</span><button data-act="delmood" data-v="${esc(m.id)}" aria-label="Remove">✕</button></div>`).join('')}</div>
    <button class="btn ghost sm" style="margin-top:8px" data-act="resetmoods">Reset to default moods</button></div>

  <div class="box"><h2>Google key</h2>
    <p>Optional. Explore already works for free using OpenStreetMap. A Google key adds star ratings, prices and more complete opening hours inside the app.</p>
    <input type="text" id="sKey" placeholder="Paste your key here (starts with AIza)" value="${esc(S.key)}" autocapitalize="off" spellcheck="false">
    <div class="row" style="margin-top:8px"><button class="btn" id="sKeySave">Save key</button>${S.key?'<button class="btn ghost" id="sRefresh">Refresh ratings</button>':''}</div>
    <label class="toggle" style="margin-top:8px">Max Google searches per month <input type="number" id="sCap" min="0" max="5000" value="${S.cap}" style="width:100px;flex:none"></label>
    <p class="hint">Used this month: <b>${monthUsage()}</b>. You get a warning at 80%, and the app pauses Google features at this number. Results are remembered for 7 days so repeat searches are free. Google gives about 1,000 free searches a month, so 300 keeps you well under.</p>
    <details style="margin-top:10px"><summary><b>How to get a free key (about 10 minutes)</b></summary>
    <ol>
      <li>On a computer, go to <a href="https://console.cloud.google.com/google/maps-apis/start" target="_blank" rel="noopener">Google Maps Platform</a> and sign in with your Google account.</li>
      <li>Create a project (name it What2Eat) and add a billing card when asked. Personal use like this normally costs nothing, and you'll set hard limits below.</li>
      <li>Go to <b>APIs &amp; Services → Library</b>, search <b>Places API (New)</b> and press <b>Enable</b>. Also enable <b>Maps JavaScript API</b>.</li>
      <li>Go to <b>APIs &amp; Services → Credentials → Create credentials → API key</b>. Copy the key.</li>
      <li>Click the key to edit it. Under <b>Application restrictions</b> choose <b>Websites</b> and add <code>${esc(location.origin)}/*</code>. Under <b>API restrictions</b> pick Places API (New) and Maps JavaScript API. Save.</li>
      <li><b>Set a hard cap:</b> go to <b>APIs &amp; Services → Places API (New) → Quotas</b>. Edit <b>"SearchTextRequest per day"</b> and set it to <b>30</b>. Do the same for <b>"GetPlaceRequest per day"</b> (30). Google then blocks anything over this, so you can't be charged above the free tier.</li>
      <li>Optional: <b>Billing → Budgets &amp; alerts</b>, make a RM5 budget to get an email if anything is ever charged.</li>
      <li>Paste the key above and press Save.</li>
    </ol></details></div>

  <div class="box"><h2>Install on your phone</h2>
    <p><b>iPhone:</b> open this page in Safari → tap the Share button → <b>Add to Home Screen</b>.</p>
    <p><b>Android:</b> open in Chrome → tap ⋮ → <b>Add to Home screen</b> or <b>Install app</b>.</p>
    <button class="btn" id="sInstall" ${window.__w2eInstall?'':'hidden'}>Install now</button></div>

  <div class="box"><h2>Back up your list</h2>
    <p>Your places are saved on this phone only. Save a backup file now and then, so you can restore it on a new phone.</p>
    <div class="row"><button class="btn ghost" id="sExport">Save backup</button><label class="btn ghost">Restore backup<input type="file" id="sImport" accept=".json,application/json" hidden></label></div></div>
  <p class="hint" style="text-align:center">What2Eat · map © OpenStreetMap contributors</p>`;

  $('#sHomeFind').onclick=async()=>{const q=$('#sHomeQ').value.trim();if(!q)return;const box=$('#sHomeList');box.innerHTML='<p class="hint">Searching…</p>';
    try{const r=await geocode(q);box.innerHTML=r.length?r.map((x,i)=>`<button data-i="${i}">${esc(x.label)}</button>`).join(''):'<p class="hint">Not found. Try a shorter address or use Pick on map.</p>';
      box.onclick=e=>{const bt=e.target.closest('[data-i]');if(!bt)return;setHome(r[+bt.dataset.i])}}catch{box.innerHTML='<p class="hint">Could not search. Check your internet.</p>'}};
  $('#sHomeQ').onkeydown=e=>{if(e.key==='Enter')$('#sHomeFind').click()};
  $('#sHomeHere').onclick=async()=>{try{const p=await getHere();setHome({...p,label:await revgeo(p)||'My location'})}catch{toast('Could not get your location')}};
  $('#sHomePick').onclick=()=>{toast('Tap your home on the map');startPick(async p=>{setHome({...p,label:await revgeo(p)||'Pinned location'});showTab('set')})};
  $('#sAvoid').onchange=e=>{S.avoidDays=+e.target.value;saveS();render()};
  $('#sCap').onchange=e=>{S.cap=Math.max(0,+e.target.value||0);saveS();toast('Limit saved')};
  $('#sKeySave').onclick=()=>{const k=$('#sKey').value.trim();const changed=k!==S.key;S.key=k;saveS();toast(k?'Key saved':'Key removed');if(changed&&gReady){setTimeout(()=>location.reload(),900)}else render()};
  const rf=$('#sRefresh');if(rf)rf.onclick=refreshRatings;
  const ins=$('#sInstall');ins.onclick=async()=>{const p=window.__w2eInstall;if(!p)return;p.prompt();await p.userChoice;window.__w2eInstall=null;ins.hidden=true};
  $('#sExport').onclick=()=>{const data=JSON.stringify({app:'what2eat',v:1,settings:{...S,key:''},favs,hist,moods},null,1);
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));a.download=`what2eat-backup-${new Date().toLocaleDateString('en-CA')}.json`;document.body.appendChild(a);a.click();a.remove();toast('Backup saved to your downloads')};
  $('#sImport').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{const d=JSON.parse(await file.text());if(d.app!=='what2eat')throw 0;
    favs=d.favs||[];hist=d.hist||[];moods=d.moods||DEF_MOODS;const key=S.key;S={...S,...d.settings,key:key||d.settings.key||''};saveFavs();saveHist();store.set('moods',moods);saveS();render();refreshMap();toast(`Restored ${favs.length} places`)}catch{toast('That file is not a What2Eat backup')}};
}
function setHome(p){S.home={lat:p.lat,lng:p.lng,label:p.label};saveS();toast('Home address saved');if(mapReady)map.setView([p.lat,p.lng],15);render();refreshMap()}
async function refreshRatings(){
  const list=favs.filter(r=>r.gid&&!String(r.gid).startsWith('osm:')&&(!r.gAt||Date.now()-r.gAt>7*864e5));
  if(!list.length){toast('Ratings are already up to date (refreshed within 7 days)');return}
  if(monthUsage()+list.length>S.cap){toast('This would go over your monthly Google limit');return}
  try{const {Place}=await loadGoogle();let n=0;
    for(const r of list){const p=new Place({id:r.gid});countCall();await p.fetchFields({fields:['rating','userRatingCount','regularOpeningHours','googleMapsURI','priceLevel']});
      const c=convPlace({...p,id:r.gid,location:null,displayName:r.name,rating:p.rating,userRatingCount:p.userRatingCount,regularOpeningHours:p.regularOpeningHours,googleMapsURI:p.googleMapsURI,priceLevel:p.priceLevel});
      Object.assign(r,{rating:c.rating||r.rating,ratingCount:c.ratingCount||r.ratingCount,periods:c.periods||r.periods,gUrl:c.gUrl||r.gUrl,gAt:Date.now()});n++}
    saveFavs();render();toast(`Updated ${n} places from Google`)}
  catch(e){console.error(e);toast('Could not refresh. Check your key.')}
}

/* ---------- global actions ---------- */
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-act]');if(!b)return;const a=b.dataset.act,k=b.dataset.k,m=b.dataset.m;
  if(a==='close'){closeSheet();return}
  if(a==='new'){openForm();return}
  if(a==='edit'){closeSheet();openForm(findR(k,'fav'));return}
  if(a==='ate'){const r=findR(k,m);if(r)ate(r,m);return}
  if(a==='showmap'){const r=findR(k,m);closeSheet();$('#spin').hidden=true;showTab('map');if(r)setTimeout(()=>map.setView([r.lat,r.lng],17),60);return}
  if(a==='addfav'){const r=findR(k,'ex');if(!r)return;if(isFav(r)){toast('Already in favourites');return}
    const n={id:uid(),addedAt:Date.now(),name:r.name,address:r.address,lat:r.lat,lng:r.lng,type:(r.type||'').replace(/ restaurant$/i,''),price:r.price,priceNote:'',menu:'',notes:'',tags:[],hours:{open:'',close:'',closed:[]},myRating:0,gid:r.gid,rating:r.rating,ratingCount:r.ratingCount,gUrl:r.gUrl,periods:r.periods,gAt:Date.now(),hoursText:r.hoursText||''};if(r.halal&&!n.tags.includes('halal'))n.tags.push('halal');
    if(!n.address&&n.lat!=null)revgeo(n).then(a=>{if(a){n.address=a.split(', ').filter(x=>x!==n.name).slice(0,4).join(', ');saveFavs();render()}});
    favs.push(n);saveFavs();hist.forEach(h=>{if(h.key==='g:'+r.gid)h.key=n.id});saveHist();closeSheet();$('#spin').hidden=true;render();refreshMap();toast(`${r.name} added to favourites`);return}
  if(a==='fclear'){F[m]={...DEF_F,sort:F[m].sort};afterFilter(m);return}
  if(a==='savemood'){const f=F[m];openSheet(`<form class="form" id="mf"><h2>Save as mood</h2><p class="hint">${esc(fsummary(f,m))}</p><input type="text" id="mName" placeholder="Name, e.g. Payday treat" required><button class="btn wide">Save mood</button><button type="button" class="btn ghost wide" data-act="close">Cancel</button></form>`,el=>{
      $('#mName',el).focus();$('#mf',el).onsubmit=ev=>{ev.preventDefault();const name=$('#mName',el).value.trim();if(!name)return;const {q,mood,...rest}=f;const id=uid();moods.push({id,name,f:JSON.parse(JSON.stringify(rest))});store.set('moods',moods);f.mood=id;saveF();closeSheet();render();toast('Mood saved')}});return}
  if(a==='delmood'){moods=moods.filter(x=>x.id!==b.dataset.v);store.set('moods',moods);render();return}
  if(a==='resetmoods'){moods=JSON.parse(JSON.stringify(DEF_MOODS));store.set('moods',moods);render();return}
  if(a==='edithist'){const h=hist.find(x=>hid(x)===b.dataset.v);if(h){const f=favs.find(x=>x.id===h.key);openMealForm({...h,_menu:f?.menu||''},true)}return}
  if(a==='addmeal'){openMealForm({key:'',name:'',date:Date.now(),dish:'',spent:'',verdict:'',note:''});return}
  if(a==='capmore'){S.cap=monthUsage()+50;saveS();render();toast(`Limit raised to ${S.cap} for this month`);return}
  if(a==='spinagain'){decide();return}
  if(a==='spinclose'){$('#spin').hidden=true;return}
  if(a==='tab'){showTab(b.dataset.v);return}
  if(a==='sample'){addSamples();return}
});
function addSamples(){
  const c=S.home||{lat:3.139,lng:101.6869};const off=(a,b)=>({lat:c.lat+a,lng:c.lng+b});
  const now=Date.now();
  favs.push(
    {id:uid(),addedAt:now,name:'Sample: Nasi Lemak Corner',address:'Sample address, change me',...off(.004,.003),type:'Malay',price:1,priceNote:'RM8–12',menu:'Nasi lemak ayam goreng, teh tarik',notes:'Sample place. Edit or delete me.',tags:['quick','halal'],hours:{open:'07:00',close:'14:00',closed:[1]},myRating:5},
    {id:uid(),addedAt:now,name:'Sample: Ramen House',address:'Sample address, change me',...off(-.01,.012),type:'Japanese',price:2,priceNote:'',menu:'Tonkotsu ramen, gyoza',notes:'',tags:['rainy day','aircond'],hours:{open:'11:30',close:'22:00',closed:[]},myRating:4},
    {id:uid(),addedAt:now,name:'Sample: Rooftop Grill',address:'Sample address, change me',...off(.02,-.015),type:'Western',price:3,priceNote:'',menu:'Ribeye, truffle fries',notes:'Book a table on weekends',tags:['date night'],hours:{open:'17:00',close:'00:30',closed:[0]},myRating:4}
  );saveFavs();render();refreshMap();toast('Added 3 sample places');
}

/* ---------- tabs & render ---------- */
function showTab(t){
  tab=t;$$('.view').forEach(v=>v.classList.toggle('on',v.id==='v-'+t));$$('nav button').forEach(b=>b.classList.toggle('on',b.dataset.tab===t));
  $('#decide').hidden=!(t==='fav'||t==='ex');
  if(t==='map'){initMap();setTimeout(()=>map&&map.invalidateSize(),50)}else endPick();
  if(t!=='map')window.scrollTo(0,0);
  render();
}
function render(){
  if(tab==='fav'){renderMoods('fav');renderFilters('fav');renderList('fav')}
  if(tab==='ex')renderExplore();
  if(tab==='set')renderSettings();
  if(tab==='hist')renderHistory();
}
$$('nav button').forEach(b=>b.onclick=()=>showTab(b.dataset.tab));
$('#decide').onclick=decide;
$('#pickCancel').onclick=()=>{endPick();if(draft&&!$('#pf')){renderForm()}};
$('#mHome').onclick=()=>{if(S.home)map.setView([S.home.lat,S.home.lng],15);else toast('Set your home address in Settings')};
$('#mLoc').onclick=async()=>{try{const p=await getHere();if(meMarker)meMarker.remove();meMarker=L.marker([p.lat,p.lng],{icon:L.divIcon({className:'',html:'<div class="pin me"></div>',iconSize:[18,18],iconAnchor:[9,9]})}).addTo(map);map.setView([p.lat,p.lng],16)}catch{toast('Could not get your location. Allow location for this app.')}};
$('#mAdd').onclick=()=>{draft=null;toast('Tap the map where the restaurant is');startPick(async p=>{openForm();draft.lat=p.lat;draft.lng=p.lng;draft.address=await revgeo(p);renderForm()})};
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!$('#sheet').hidden)closeSheet();else $('#spin').hidden=true}});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();window.__w2eInstall=e;if(tab==='set')renderSettings()});
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
if(S.origin==='here')getHere().then(render).catch(()=>{});
showTab(!S.home&&!favs.length?'fav':'fav');
}
