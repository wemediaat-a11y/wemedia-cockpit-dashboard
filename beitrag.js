// Bilder, Karussell und Videos in Beiträgen: hochladen, sortieren, abspielen.
// p.creative = Bilder in Reihenfolge (bei einem Video dessen Titelbild), p.vids = {Titelbild: Video}. So zeigen alle Vorschauen ein Bild, und nur wer abspielt, lädt das Video.
const BM_MAX=500*1024*1024,BM_TEIL=6*1024*1024; // tatsächliche Grenze: Supabase → Storage → Settings (Global file size limit); lehnt der Speicher ab, kommt die Meldung sofort
const bmMB=n=>(n/1048576).toLocaleString('de-AT',{maximumFractionDigits:n<1e7?1:0})+' MB';
const bmVid=(p,x)=>((p&&p.vids)||{})[x]||'';
const bmHeic=f=>/hei[cf]/i.test(f.type||'')||/\.hei[cf]$/i.test(f.name||'');
let bmBusy=false;
// Titelbild aus dem Video holen; geht das nicht (z. B. iPhone-Format HEVC), kommt null
function bmPoster(f){return new Promise(res=>{const v=document.createElement('video'),u=URL.createObjectURL(f);let fertig=false;
  const ende=b=>{if(fertig)return;fertig=true;clearTimeout(t);URL.revokeObjectURL(u);res(b)};const t=setTimeout(()=>ende(null),15000);
  v.muted=true;v.playsInline=true;v.preload='auto';v.onerror=()=>ende(null);
  v.onloadeddata=()=>{if(!v.videoWidth)return ende(null);v.currentTime=Math.min(1,(v.duration||1)/3)};
  v.onseeked=()=>{const k=Math.min(1,1080/v.videoWidth),c=document.createElement('canvas');c.width=Math.round(v.videoWidth*k);c.height=Math.round(v.videoHeight*k);
    try{c.getContext('2d').drawImage(v,0,0,c.width,c.height);c.toBlob(ende,'image/jpeg',.86)}catch(e){ende(null)}};v.src=u})}
function bmErsatz(){return new Promise(res=>{const c=document.createElement('canvas');c.width=1080;c.height=1920;const x=c.getContext('2d');x.fillStyle='#1c1c1c';x.fillRect(0,0,1080,1920);x.fillStyle='#cefb56';x.beginPath();x.moveTo(450,820);x.lineTo(450,1100);x.lineTo(690,960);x.fill();x.fillStyle='#fff';x.font='600 54px sans-serif';x.textAlign='center';x.fillText('Video',540,1230);c.toBlob(res,'image/jpeg',.86)})}
// Dateien prüfen und vorbereiten → [{f, vid, poster, url}]
async function bmVorbereiten(files){const out=[];
  for(const f of files){const vid=isVid(f);
    if(bmHeic(f)){toast(f.name+': Das iPhone-Format HEIC zeigt der Browser nicht an. Bitte als JPG oder PNG exportieren.',7000);continue}
    if(!vid&&!isImg(f)){toast(f.name+': Hier gehen nur Bilder und Videos.',5000);continue}
    if(f.size>BM_MAX){toast(`${f.name} hat ${bmMB(f.size)}, möglich sind ${bmMB(BM_MAX)}. Bitte kleiner exportieren.`,7000);continue}
    let poster=null;if(vid){poster=await bmPoster(f);if(!poster){toast(f.name+': Dieses Video kann der Browser vermutlich nicht abspielen. Am sichersten ist MP4 (H.264).',8000);poster=await bmErsatz()}}
    out.push({f,vid,poster,url:URL.createObjectURL(poster||f)})}
  return out}
const bmPfad=(cid,pid,name)=>`${cid}/creative/${pid}-up-${uid()}-${Math.random().toString(36).slice(2,7)}-${String(name).replace(/[^\w.\-]+/g,'_').slice(-60)}`;
// Große Dateien in Teilen hochladen (TUS): Nach einer Unterbrechung geht es beim letzten Teil weiter. Zu große Dateien lehnt der Speicher ab, bevor etwas gesendet wird.
async function bmTeile(path,blob,type,token,fort){const b64=t=>btoa(String.fromCharCode(...new TextEncoder().encode(t))),kopf={'x-signature':token,apikey:SB_KEY,'Tus-Resumable':'1.0.0'};
  const warte=ms=>new Promise(r=>setTimeout(r,ms));
  const zuGross=()=>new Error(`Die Datei hat ${bmMB(blob.size)}, das lässt der Speicher gerade nicht zu. Bitte Camillo Bescheid geben oder kleiner exportieren.`);
  let url='';for(let v=0;!url;v++){let r=null;try{r=await fetch(SB_URL+'/storage/v1/upload/resumable/sign',{method:'POST',headers:{...kopf,'Upload-Length':String(blob.size),'Upload-Metadata':[['bucketName','brand-files'],['objectName',path],['contentType',type],['cacheControl','3600']].map(([k,w])=>k+' '+b64(w)).join(',')}})}catch(e){}
    if(r&&r.status===201){url=new URL(r.headers.get('Location'),SB_URL).href;break}
    if(r&&r.status===413)throw zuGross();
    if(r&&r.status<500)throw new Error('Fehler '+r.status+' '+(await r.text()).slice(0,120));
    if(v>=4)throw new Error('Verbindung unterbrochen');await warte(1000*2**v)}
  let ab=0,fehl=0;while(ab<blob.size){const stueck=blob.slice(ab,ab+BM_TEIL);
    const st=await new Promise(ok=>{const x=new XMLHttpRequest();x.open('PATCH',url);for(const k in kopf)x.setRequestHeader(k,kopf[k]);x.setRequestHeader('Upload-Offset',String(ab));x.setRequestHeader('Content-Type','application/offset+octet-stream');
      x.upload.onprogress=e=>fort(Math.min(blob.size,ab+e.loaded));x.onload=()=>ok({s:x.status,o:+x.getResponseHeader('Upload-Offset')});x.onerror=()=>ok({s:0});x.send(stueck)});
    if(st.s===204&&st.o>ab){ab=st.o;fehl=0;continue}
    if(st.s===413)throw zuGross();
    if(++fehl>6)throw new Error(st.s?'Fehler '+st.s:'Verbindung unterbrochen');await warte(1000*2**Math.min(fehl,4));
    try{const h=await fetch(url,{method:'HEAD',headers:kopf});if(h.ok){const o=+h.headers.get('Upload-Offset');if(o>=0)ab=o}}catch(e){}}
  fort(blob.size)}
// Eine Datei hochladen, mit Fortschritt
async function bmSenden(path,blob,type,fort){
  if(!LIVE){DB.urls=DB.urls||{};DB.urls[path]=URL.createObjectURL(blob);fort(blob.size);return}
  const {data,error}=await sb.storage.from('brand-files').createSignedUploadUrl(path);if(error)throw new Error(error.message);
  if(blob.size>BM_TEIL)await bmTeile(path,blob,type,data.token,fort);
  else await new Promise((ok,nein)=>{const x=new XMLHttpRequest(),fd=new FormData();fd.append('cacheControl','3600');fd.append('',new File([blob],'datei',{type}));
    x.open('PUT',data.signedUrl);x.upload.onprogress=e=>fort(Math.min(blob.size,e.loaded));
    x.onload=()=>{if(x.status<300)return ok();let m='';try{m=JSON.parse(x.responseText).message}catch(_){}nein(new Error(x.status===413||/size/i.test(m)?'Die Datei ist zu groß für den Speicher ('+bmMB(blob.size)+').':m||'Fehler '+x.status))};
    x.onerror=()=>nein(new Error('Verbindung unterbrochen'));x.send(fd)});
  const s=await sb.storage.from('brand-files').createSignedUrl(path,60*60*24*7);if(s.data)DB.urls[path]=s.data.signedUrl}
// Alles hochladen → {creative, vids}. Bei einem Fehler wird nichts halb Fertiges übernommen.
async function bmHoch(cid,pid,items,sag){const ges=items.reduce((n,i)=>n+i.f.size,0)||1;let vor=0;const creative=[],vids={},alle=[];bmBusy=true;
  try{for(let k=0;k<items.length;k++){const it=items[k],melde=n=>sag(`Lädt ${k+1} von ${items.length} hoch … ${Math.min(99,Math.round((vor+n)/ges*100))} %`);melde(0);
      const haupt=bmPfad(cid,pid,it.f.name);let bild=haupt;alle.push(haupt);
      if(it.vid){bild=bmPfad(cid,pid,'titelbild.jpg');alle.push(bild);await bmSenden(bild,it.poster,'image/jpeg',()=>{});vids[bild]=haupt}
      await bmSenden(haupt,it.f,it.f.type||(it.vid?'video/mp4':'image/jpeg'),melde);vor+=it.f.size;creative.push(bild)}
    return {creative,vids}}
  catch(e){if(LIVE&&alle.length)sb.storage.from('brand-files').remove(alle).then(()=>{},()=>{});throw e}
  finally{bmBusy=false}}
window.addEventListener('beforeunload',e=>{if(bmBusy){e.preventDefault();e.returnValue=''}});

// Ausgewählte Dateien zeigen, sortieren, entfernen
function bmListe(box,L,neu){box.innerHTML=L.map((i,k)=>`<div class="bm-i" draggable="true" data-k="${k}"><img src="${esc(i.url)}" alt="">${i.vid?'<span class="bm-v">▶ Video</span>':''}<span class="bm-n">${k+1}</span><button type="button" class="bm-x" data-x="${k}" aria-label="${esc(i.f.name)} entfernen">×</button>${L.length>1?`<div class="bm-p"><button type="button" data-l="${k}" ${k?'':'disabled'} aria-label="nach vorne">‹</button><button type="button" data-r="${k}" ${k<L.length-1?'':'disabled'} aria-label="nach hinten">›</button></div>`:''}</div>`).join('');
  const tausch=(a,b)=>{L.splice(b,0,L.splice(a,1)[0]);neu()};
  box.querySelectorAll('[data-x]').forEach(b=>b.onclick=()=>{URL.revokeObjectURL(L[+b.dataset.x].url);L.splice(+b.dataset.x,1);neu()});
  box.querySelectorAll('[data-l]').forEach(b=>b.onclick=()=>tausch(+b.dataset.l,+b.dataset.l-1));box.querySelectorAll('[data-r]').forEach(b=>b.onclick=()=>tausch(+b.dataset.r,+b.dataset.r+1));
  box.querySelectorAll('.bm-i').forEach(d=>{d.ondragstart=e=>{e.dataTransfer.setData('text/x-bm',d.dataset.k)};d.ondragover=e=>e.preventDefault();d.ondrop=e=>{const a=e.dataTransfer.getData('text/x-bm');if(a==='')return;e.preventDefault();e.stopPropagation();tausch(+a,+d.dataset.k)}})}
// Feld zum Klicken und Hineinziehen
function bmZone(zone,feld,dazu){const d=$(zone),i=$(feld);const rein=async fs=>{if(bmBusy||!fs.length)return;d.classList.add('wart');const n=await bmVorbereiten(fs);d.classList.remove('wart');dazu(n)};
  i.onchange=()=>{const f=[...i.files];i.value='';rein(f)};
  ['dragover','dragenter'].forEach(x=>d.addEventListener(x,e=>{e.preventDefault();d.classList.add('over')}));['dragleave','drop'].forEach(x=>d.addEventListener(x,()=>d.classList.remove('over')));
  d.addEventListener('drop',e=>{e.preventDefault();rein([...e.dataTransfer.files])})}

// ---------- Dialog „Neuer Beitrag“ ----------
let npM=[],npArt=false,npSt=false;
function npOffen(){$('#np-err').textContent='';npZeig()}
function npLeer(ganz){npM.forEach(i=>URL.revokeObjectURL(i.url));npM=[];npArt=false;['#np-title','#np-cap','#np-date'].forEach(s=>$(s).value='');$('#np-type').value='Feed';if(ganz){npSt=false;$('#np-status').value='konzept';$('#np-time').value=''}npZeig()}
function npZeig(){const box=$('#np-med');
  if(!npArt){const v=npM.filter(i=>i.vid).length;$('#np-type').value=npM.length>1?'Carousel':v?'Reel':$('#np-type').value==='Story'?'Story':'Feed'}
  if(!npSt)$('#np-status').value=npM.length?'intern':'konzept';
  bmListe(box,npM,npZeig)}
function npInit(){bmZone('#np-drop','#np-files',n=>{npM.push(...n);npZeig()});
  $('#np-type').onchange=()=>{npArt=true};$('#np-status').onchange=()=>{npSt=true};
  $('#np-save').onclick=()=>npSpeichern(false);$('#np-next').onclick=()=>npSpeichern(true)}
async function npSpeichern(weiter){if(bmBusy)return;const err=$('#np-err');err.textContent='';
  const c=cl($('#np-client').value),cap=$('#np-cap').value.trim(),t=$('#np-title').value.trim()||cap.split('\n')[0].slice(0,70),date=$('#np-date').value,status=$('#np-status').value;
  if(!t){err.textContent='Bitte einen Titel oder eine Caption eingeben.';$('#np-title').focus();return}
  if(!date){err.textContent='Bitte das Datum wählen.';$('#np-date').focus();return}
  if(status==='freigabe'&&!npM.length&&!confirm('Der Beitrag hat noch kein Bild und kein Video. Trotzdem gleich an den Kunden schicken?'))return;
  const id=Date.now(),kn=[$('#np-save'),$('#np-next')];let med={creative:[],vids:{}};
  if(npM.length){kn.forEach(b=>b.disabled=true);$('#m-post').classList.add('laedt');
    try{med=await bmHoch(c.id,id,npM,s=>{$('#np-save').textContent=s})}catch(e){err.textContent='Hochladen hat nicht geklappt: '+e.message+' Der Beitrag ist noch nicht angelegt, bitte nochmal versuchen.';return}
    finally{kn.forEach(b=>b.disabled=false);$('#np-save').textContent='Anlegen';$('#m-post').classList.remove('laedt')}}
  const p={id,client:c.id,title:t,type:$('#np-type').value,date,pf:$('#np-pf').value,status,v:Math.ceil(Math.random()*8),caption:cap||(status==='konzept'?captionFor(c,t):''),hashtags:'#'+c.handle.replace('.',''),comments:[]};
  if($('#np-time').value)p.time=$('#np-time').value;if(med.creative.length){p.creative=med.creative;p.creativeAt=TODAY;if(Object.keys(med.vids).length)p.vids=med.vids}
  S.posts.push(p);save();updateBell();
  planClient=profClient=c.id;kpTab='plan';planMonth=date.slice(0,7);if(!PLAN_MONTHS.some(m=>m.ym===planMonth))planMonth=PLAN_MONTHS[0].ym;
  npLeer(!weiter);if(!weiter)close();location.hash='kunde';if(location.hash==='#kunde')route();
  if(status==='freigabe')fgGesendet(c,`„${t}“ angelegt und an ${c.name} zur Freigabe geschickt`);else toast(`„${t}“ angelegt${status==='intern'?' – noch nicht beim Kunden sichtbar':''}`);
  if(weiter){$('#m-post').classList.add('open');$('#scrim').classList.add('open');$('#m-post .box').scrollTop=0;$('#np-date').focus()}}

// ---------- Im geöffneten Beitrag ----------
function bmGalerie(p,edit,neu){const L=p.creative||[];return `<div class="bm-g">${L.map((x,k)=>{const v=bmVid(p,x),u=esc(mUrl(p.client,x));return `<div class="bm-i gross">${v?`<video src="${esc(mUrl(p.client,v))}" poster="${u}" controls playsinline preload="none"></video>`:`<a href="${u}" target="_blank" rel="noopener"><img src="${u}" alt=""></a>`}${neu&&neu.includes(x)?'<span class="bm-n">neu, noch nicht freigegeben</span>':''}${edit?`<button type="button" class="bm-x" data-bmx="${k}" aria-label="entfernen">×</button>${L.length>1?`<div class="bm-p"><button type="button" data-bml="${k}" ${k?'':'disabled'} aria-label="nach vorne">‹</button><button type="button" data-bmr="${k}" ${k<L.length-1?'':'disabled'} aria-label="nach hinten">›</button></div>`:''}`:''}</div>`}).join('')}</div>`}
// Videos, deren Titelbild weg ist, nicht mehr mitführen
function bmSauber(p){if(!p.vids)return;const v={};(p.creative||[]).forEach(x=>{if(p.vids[x])v[x]=p.vids[x]});if(Object.keys(v).length)p.vids=v;else delete p.vids}
// Nach einer Korrektur ersetzt der erste Upload das bemängelte Bild (die alte Fassung liegt in p.versionen). Sonst ginge das alte Bild mit an den Kunden.
// Ergebnis: Stellen, die ersetzt werden, oder null = anhängen
function bmKorrStellen(p,n){const L=p.creative||[],V=p.versionen||[],a=V.length&&V[V.length-1].creative||[];if(!L.length||!(p.korrektur||p.gr&&p.gr.st==='korr')||L.join()!==a.join())return null;
  if(n===L.length)return L.map((_,k)=>k);const m=[...new Set((p.pins||[]).filter(x=>x.k!=null&&x.k<L.length).map(x=>x.k))].sort((x,y)=>x-y);return m.length===n?m:'fragen'}
// Nicht eindeutig (z. B. 1 neue Slide zu 3 alten): kurz fragen, was die neuen Dateien ersetzen → Liste der Stellen, 'alle' oder null = dazulegen
function bmWahl(p,n){return new Promise(res=>{const L=p.creative,W=new Set(),d=document.createElement('div');d.className='modal open';d.id='m-wahl';d.style.zIndex=99;
  const zeig=()=>{d.innerHTML=`<div class="box"><h2>Was ersetzen die neuen Dateien?</h2><p class="sub">${n===1?'1 neue Datei':n+' neue Dateien'}, bisher ${L.length===1?'1 Bild':L.length+' Bilder'}. ${n<L.length?`Klick ${n===1?'das Bild an, das':`die ${n} Bilder an, die`} ersetzt werden ${n===1?'soll':'sollen'}.`:''}</p>
    <div class="bm-g">${L.map((x,k)=>`<button type="button" class="bm-i" data-wk="${k}" aria-pressed="${W.has(k)}" ${n<L.length?'':'disabled'} style="padding:0;cursor:pointer;opacity:1;${W.has(k)?'outline:3px solid #111;outline-offset:2px':''}"><img src="${esc(mUrl(p.client,x))}" alt="Bild ${k+1}"><span class="bm-n">${W.has(k)?'wird ersetzt':k+1}</span></button>`).join('')}</div>
    <div class="mf">${n<L.length?`<button class="btn primary" data-we="wahl" ${W.size===n?'':'disabled'}>Ausgewählte ersetzen</button>`:''}<button class="btn ${n<L.length?'':'primary'}" data-we="alle">Alle alten ersetzen</button><button class="btn ghost" data-we="dazu">Nur dazulegen</button></div></div>`;
    d.querySelectorAll('[data-wk]').forEach(b=>b.onclick=()=>{const k=+b.dataset.wk;if(W.has(k))W.delete(k);else{if(W.size>=n)W.delete([...W][0]);W.add(k)}zeig()});
    d.querySelectorAll('[data-we]').forEach(b=>b.onclick=()=>{d.remove();res(b.dataset.we==='wahl'?[...W].sort((x,y)=>x-y):b.dataset.we==='alle'?'alle':null)})};
  zeig();document.body.appendChild(d)})}
function bmBinden(p,wieder){const neu=()=>{bmSauber(p);p.creativeAt=TODAY;if(!wieder&&cur===p&&$('#dr-cap')&&!$('#dr-cap').readOnly){p.caption=$('#dr-cap').value;p.hashtags=$('#dr-tags').value;if($('#dr-date').value)p.date=$('#dr-date').value;p.headline=$('#dr-h1').value.trim();p.subline=$('#dr-subl').value.trim()}save();rAll();if(wieder)wieder();else if(cur===p)openPost(p.id)};
  const tausch=(a,b)=>{const L=p.creative.slice();L.splice(b,0,L.splice(a,1)[0]);p.creative=L;neu()};
  $$('#dr-body [data-bmx]').forEach(b=>b.onclick=()=>{if(!confirm(wieder?'Aus der Kampagne entfernen?':'Aus dem Beitrag entfernen?'))return;p.creative=p.creative.filter((_,k)=>k!==+b.dataset.bmx);neu()});
  $$('#dr-body [data-bml]').forEach(b=>b.onclick=()=>tausch(+b.dataset.bml,+b.dataset.bml-1));$$('#dr-body [data-bmr]').forEach(b=>b.onclick=()=>tausch(+b.dataset.bmr,+b.dataset.bmr+1));
  const u=$('#cr-up');if(u)u.onchange=async()=>{const fs=[...u.files];u.value='';if(bmBusy||!fs.length)return;const lab=$('#cr-lab'),it=await bmVorbereiten(fs);if(!it.length)return;
    try{const r=await bmHoch(p.client,p.id,it,s=>{if(lab&&lab.isConnected)lab.textContent=s});let wo=bmKorrStellen(p,r.creative.length);if(wo==='fragen')wo=await bmWahl(p,r.creative.length);const alt=p.creative||[];p.creative=wo==='alle'?r.creative:wo?alt.map((x,k)=>wo.includes(k)?r.creative[wo.indexOf(k)]:x):alt.concat(r.creative);p.vids={...(p.vids||{}),...r.vids};neu();toast(wo&&wo!=='alle'&&wo.length<alt.length?`Bild ${wo.map(k=>k+1).join(' und ')} ${wo.length===1?'ist':'sind'} ersetzt`:wo?'Neue Version ist da, die alte ist ersetzt':'Hochgeladen')}
    catch(e){toast('Hochladen hat nicht geklappt: '+e.message,7000);if(lab&&lab.isConnected)lab.textContent=BM_LAB}finally{it.forEach(i=>URL.revokeObjectURL(i.url))}};
  const d=$('#act-del');if(d)d.onclick=()=>{if(!confirm(`„${p.title}“ wirklich löschen?`+(['freigabe','aenderung','freigegeben','geplant'].includes(p.status)?' Der Beitrag verschwindet auch beim Kunden.':'')))return;S.posts=S.posts.filter(x=>x!==p);save();close();rAll();updateBell();toast('Beitrag gelöscht')}}
// Dateien aus dem Monats-Material als fertige Bilder übernehmen: Bilder direkt, Videos bekommen ein Titelbild. Nur p.creative/p.vids sieht der Kunde.
async function bmAusMaterial(p,pfade){pfade=pfade.filter(x=>{const f=mFile(p.client,x)||{name:x};return (isImg(f)&&!bmHeic(f))||isVid(f)}); // PDF und HEIC bleiben Rohmaterial
  const nm=x=>(mFile(p.client,x)||{}).name||x,L=[...pfade].sort((a,b)=>nm(a).localeCompare(nm(b),'de',{numeric:true}));const creative=(p.creative||[]).slice(),vids={...(p.vids||{})};
  for(const x of L){if(creative.includes(x)||Object.values(vids).includes(x))continue;const f=mFile(p.client,x)||{name:x};
    if(!isVid(f)){creative.push(x);continue}
    let bild=null;try{const r=await fetch(mUrl(p.client,x));if(!r.ok)throw new Error(r.status);bild=await bmPoster(await r.blob())}catch(e){console.warn('Titelbild',e)}
    const t=bmPfad(p.client,p.id,'titelbild.jpg');await bmSenden(t,bild||await bmErsatz(),'image/jpeg',()=>{});creative.push(t);vids[t]=x}
  p.creative=creative;p.vids=vids;bmSauber(p);p.creativeAt=TODAY;p.media=(p.media||[]).filter(x=>!pfade.includes(x));if(creative.length>1&&p.type==='Feed')p.type='Carousel'}
// Vor dem Schicken an den Kunden: Material übernehmen; Beiträge ohne Datei nur auf Nachfrage mitschicken. Ergebnis: die Beiträge, die raus dürfen.
async function bmFuerKunde(ps){for(const p of ps)if(!p.br&&!(p.creative||[]).length&&(p.media||[]).length)await bmAusMaterial(p,p.media);
  const leer=ps.filter(p=>!(p.creative||[]).length);if(!leer.length)return ps;
  const n=leer.map(p=>'– '+p.title).join('\n');
  return confirm(`Ohne Bild oder Video:\n${n}\n\nTrotzdem an den Kunden schicken? Bei „Abbrechen“ ${leer.length>1?'bleiben diese':'bleibt dieser'} in der internen Prüfung.`)?ps:ps.filter(p=>!leer.includes(p))}
const BM_LAB='Bild, Karussell oder Video hochladen';

// ---------- Kampagnen: Werbemittel ----------
let ncM=[];
// Nach der Freigabe dazugekommene Werbemittel (approval.cre = freigegebene Dateien)
const ncNeu=k=>['freigegeben','aktiv'].includes(k.status)?(k.creative||[]).filter(x=>!((k.approval||{}).cre||[]).includes(x)):[];
const ncText=k=>{const n=ncNeu(k).length;return n===1?'1 neues Werbemittel wartet':n+' neue Werbemittel warten'};
function ncZeig(){bmListe($('#nc-med'),ncM,ncZeig)}
function ncInit(){bmZone('#nc-drop','#nc-files',n=>{ncM.push(...n);ncZeig()});$('#nc-save').onclick=ncSpeichern}
async function ncSpeichern(){if(bmBusy)return;const err=$('#nc-err');err.textContent='';const n=$('#nc-name').value.trim(),c=cl($('#nc-client').value),start=$('#nc-start').value,end=$('#nc-end').value,budget=+$('#nc-budget').value||0,status=$('#nc-status').value;
  if(!n){err.textContent='Bitte einen Kampagnennamen eingeben.';$('#nc-name').focus();return}
  if(!start||!end||end<start){err.textContent='Bitte Start und Ende wählen, das Ende darf nicht vor dem Start liegen.';$('#nc-start').focus();return}
  if(status==='freigabe'&&!budget){err.textContent='Für die Freigabe braucht die Kampagne ein Budget.';$('#nc-budget').focus();return}
  if(status==='freigabe'&&!ncM.length&&!confirm('Die Kampagne hat noch keine Werbemittel. Trotzdem gleich an den Kunden schicken?'))return;
  const id=Date.now(),b=$('#nc-save');let med={creative:[],vids:{}};
  if(ncM.length){b.disabled=true;$('#m-camp').classList.add('laedt');
    try{med=await bmHoch(c.id,'k'+id,ncM,s=>{b.textContent=s})}catch(e){err.textContent='Hochladen hat nicht geklappt: '+e.message+' Die Kampagne ist noch nicht angelegt, bitte nochmal versuchen.';return}
    finally{b.disabled=false;b.textContent='Anlegen';$('#m-camp').classList.remove('laedt')}}
  const k={id,client:c.id,name:n,goal:$('#nc-goal').value,pf:$('#nc-pf').value,start,end,budget,aud:$('#nc-aud').value.trim(),cre:$('#nc-cre').value.split(',').map(x=>x.trim()).filter(Boolean),status,comments:[]};
  if(med.creative.length){k.creative=med.creative;k.creativeAt=TODAY;if(Object.keys(med.vids).length)k.vids=med.vids}
  if(status==='freigabe')k.comments.push({who:me().user.name.split(' ')[0],text:`Zur Freigabe gesendet: ${eur(budget)}, ${dDE(start)} – ${dDE(end)}.`,at:'Heute'});
  S.camps.push(k);save();updateBell();ncM.forEach(i=>URL.revokeObjectURL(i.url));ncM=[];ncZeig();['#nc-name','#nc-aud','#nc-cre','#nc-start','#nc-end'].forEach(x=>$(x).value='');$('#nc-status').value='entwurf';
  close();if(location.hash.startsWith('#performance')){const z='#performance/'+c.id;if(location.hash===z)route();else location.hash=z}else{profClient=planClient=c.id;kpTab='camps';location.hash='kunde';if(location.hash==='#kunde')route()}toast(status==='freigabe'?`„${n}“ angelegt und an ${c.name} zur Freigabe geschickt`:'Kampagne angelegt – als Entwurf, noch nicht beim Kunden')}

// ---------- Eigene Kommentare ändern oder löschen (Kundenkommentare und Freigabe-Vermerke bleiben) ----------
const cmMein=x=>S.role!=='kunde'&&!x.kunde&&!['Kunde','Agent'].includes(x.who)&&String(x.who).split(' ')[0]===me().user.name.split(' ')[0]&&!/^(Zur (Budget-)?Freigabe|Zusammengelegt|Fertig –|Briefing final|Abgabe zurück|Korrektur: |Budget|Kampagne )/.test(x.text||'');
const cmKn=(x,o)=>cmMein(x)?`<div class="cm-k"><button type="button" data-cm="edit:${o.comments.indexOf(x)}">Bearbeiten</button><button type="button" data-cm="del:${o.comments.indexOf(x)}">Löschen</button></div>`:'';
function cmBinden(o,neu){$$('#dr-body [data-cm]').forEach(b=>b.onclick=()=>{const [a,i]=b.dataset.cm.split(':'),x=o.comments[+i];if(!x||!cmMein(x))return;
  if(a==='del'){if(!confirm('Diesen Kommentar löschen?'))return;o.comments=o.comments.filter(y=>y!==x);save();neu();toast('Kommentar gelöscht');return}
  const box=b.closest('.cmt').lastElementChild;box.innerHTML='<textarea class="cm-t" aria-label="Kommentar bearbeiten"></textarea><div class="cm-k"><button type="button" data-z="1">Speichern</button><button type="button" data-z="0">Abbrechen</button></div>';const t=box.querySelector('textarea');t.value=x.text;t.focus();
  box.querySelectorAll('[data-z]').forEach(z=>z.onclick=()=>{if(z.dataset.z==='1'){const v=t.value.trim();if(!v){t.focus();return}x.text=v;save()}neu()})})}
