// Bilder, Karussell und Videos in Beiträgen: hochladen, sortieren, abspielen.
// p.creative = Bilder in Reihenfolge (bei einem Video dessen Titelbild), p.vids = {Titelbild: Video}. So zeigen alle Vorschauen ein Bild, und nur wer abspielt, lädt das Video.
const BM_MAX=500*1024*1024;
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
function bmErsatz(){return new Promise(res=>{const c=document.createElement('canvas');c.width=1080;c.height=1920;const x=c.getContext('2d');x.fillStyle='#1c1c20';x.fillRect(0,0,1080,1920);x.fillStyle='#cefb56';x.beginPath();x.moveTo(450,820);x.lineTo(450,1100);x.lineTo(690,960);x.fill();x.fillStyle='#fff';x.font='600 54px sans-serif';x.textAlign='center';x.fillText('Video',540,1230);c.toBlob(res,'image/jpeg',.86)})}
// Dateien prüfen und vorbereiten → [{f, vid, poster, url}]
async function bmVorbereiten(files){const out=[];
  for(const f of files){const vid=isVid(f);
    if(bmHeic(f)){toast(f.name+': Das iPhone-Format HEIC zeigt der Browser nicht an. Bitte als JPG oder PNG exportieren.',7000);continue}
    if(!vid&&!isImg(f)){toast(f.name+': Hier gehen nur Bilder und Videos.',5000);continue}
    if(f.size>BM_MAX){toast(`${f.name} hat ${bmMB(f.size)}, möglich sind ${bmMB(BM_MAX)}.`,7000);continue}
    let poster=null;if(vid){poster=await bmPoster(f);if(!poster){toast(f.name+': Dieses Video kann der Browser vermutlich nicht abspielen. Am sichersten ist MP4 (H.264).',8000);poster=await bmErsatz()}}
    out.push({f,vid,poster,url:URL.createObjectURL(poster||f)})}
  return out}
const bmPfad=(cid,pid,name)=>`${cid}/creative/${pid}-up-${uid()}-${Math.random().toString(36).slice(2,7)}-${String(name).replace(/[^\w.\-]+/g,'_').slice(-60)}`;
// Eine Datei hochladen, mit Fortschritt
async function bmSenden(path,blob,type,fort){
  if(!LIVE){DB.urls=DB.urls||{};DB.urls[path]=URL.createObjectURL(blob);fort(blob.size);return}
  const {data,error}=await sb.storage.from('brand-files').createSignedUploadUrl(path);if(error)throw new Error(error.message);
  await new Promise((ok,nein)=>{const x=new XMLHttpRequest(),fd=new FormData();fd.append('cacheControl','3600');fd.append('',new File([blob],'datei',{type}));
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

// ---------- Dialog „Neuer Beitrag“ ----------
let npM=[],npArt=false,npSt=false;
function npOffen(){$('#np-err').textContent='';npZeig()}
function npLeer(ganz){npM.forEach(i=>URL.revokeObjectURL(i.url));npM=[];npArt=false;['#np-title','#np-cap','#np-date'].forEach(s=>$(s).value='');$('#np-type').value='Feed';if(ganz){npSt=false;$('#np-status').value='konzept';$('#np-time').value=''}npZeig()}
function npZeig(){const box=$('#np-med');
  if(!npArt){const v=npM.filter(i=>i.vid).length;$('#np-type').value=npM.length>1?'Carousel':v?'Reel':$('#np-type').value==='Story'?'Story':'Feed'}
  if(!npSt)$('#np-status').value=npM.length?'intern':'konzept';
  box.innerHTML=npM.map((i,k)=>`<div class="bm-i" draggable="true" data-k="${k}"><img src="${esc(i.url)}" alt="">${i.vid?'<span class="bm-v">▶ Video</span>':''}<span class="bm-n">${k+1}</span><button type="button" class="bm-x" data-npx="${k}" aria-label="${esc(i.f.name)} entfernen">×</button>${npM.length>1?`<div class="bm-p"><button type="button" data-npl="${k}" ${k?'':'disabled'} aria-label="nach vorne">‹</button><button type="button" data-npr="${k}" ${k<npM.length-1?'':'disabled'} aria-label="nach hinten">›</button></div>`:''}</div>`).join('');
  const tausch=(a,b)=>{const x=npM.splice(a,1)[0];npM.splice(b,0,x);npZeig()};
  box.querySelectorAll('[data-npx]').forEach(b=>b.onclick=()=>{URL.revokeObjectURL(npM[+b.dataset.npx].url);npM.splice(+b.dataset.npx,1);npZeig()});
  box.querySelectorAll('[data-npl]').forEach(b=>b.onclick=()=>tausch(+b.dataset.npl,+b.dataset.npl-1));
  box.querySelectorAll('[data-npr]').forEach(b=>b.onclick=()=>tausch(+b.dataset.npr,+b.dataset.npr+1));
  box.querySelectorAll('.bm-i').forEach(d=>{d.ondragstart=e=>{e.dataTransfer.setData('text/x-bm',d.dataset.k)};d.ondragover=e=>e.preventDefault();d.ondrop=e=>{const a=e.dataTransfer.getData('text/x-bm');if(a==='')return;e.preventDefault();e.stopPropagation();tausch(+a,+d.dataset.k)}})}
async function npDazu(files){const d=$('#np-drop');if(bmBusy||!files.length)return;d.classList.add('wart');const n=await bmVorbereiten([...files]);d.classList.remove('wart');npM.push(...n);npZeig()}
function npInit(){const d=$('#np-drop'),i=$('#np-files');
  i.onchange=()=>{const f=[...i.files];i.value='';npDazu(f)};
  ['dragover','dragenter'].forEach(x=>d.addEventListener(x,e=>{e.preventDefault();d.classList.add('over')}));['dragleave','drop'].forEach(x=>d.addEventListener(x,()=>d.classList.remove('over')));
  d.addEventListener('drop',e=>{e.preventDefault();npDazu(e.dataTransfer.files)});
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
  toast(status==='freigabe'?`„${t}“ angelegt und an ${c.name} zur Freigabe geschickt`:`„${t}“ angelegt`);
  if(weiter){$('#m-post').classList.add('open');$('#scrim').classList.add('open');$('#m-post .box').scrollTop=0;$('#np-date').focus()}}

// ---------- Im geöffneten Beitrag ----------
function bmGalerie(p,edit){const L=p.creative||[];return `<div class="bm-g">${L.map((x,k)=>{const v=bmVid(p,x),u=esc(mUrl(p.client,x));return `<div class="bm-i gross">${v?`<video src="${esc(mUrl(p.client,v))}" poster="${u}" controls playsinline preload="none"></video>`:`<a href="${u}" target="_blank" rel="noopener"><img src="${u}" alt=""></a>`}${edit?`<button type="button" class="bm-x" data-bmx="${k}" aria-label="entfernen">×</button>${L.length>1?`<div class="bm-p"><button type="button" data-bml="${k}" ${k?'':'disabled'} aria-label="nach vorne">‹</button><button type="button" data-bmr="${k}" ${k<L.length-1?'':'disabled'} aria-label="nach hinten">›</button></div>`:''}`:''}</div>`}).join('')}</div>`}
// Videos, deren Titelbild weg ist, nicht mehr mitführen
function bmSauber(p){if(!p.vids)return;const v={};(p.creative||[]).forEach(x=>{if(p.vids[x])v[x]=p.vids[x]});if(Object.keys(v).length)p.vids=v;else delete p.vids}
function bmBinden(p){const neu=()=>{bmSauber(p);p.creativeAt=TODAY;save();rAll();if(cur===p)openPost(p.id)};
  const tausch=(a,b)=>{const L=p.creative.slice();L.splice(b,0,L.splice(a,1)[0]);p.creative=L;neu()};
  $$('#dr-body [data-bmx]').forEach(b=>b.onclick=()=>{if(!confirm('Aus dem Beitrag entfernen?'))return;p.creative=p.creative.filter((_,k)=>k!==+b.dataset.bmx);neu()});
  $$('#dr-body [data-bml]').forEach(b=>b.onclick=()=>tausch(+b.dataset.bml,+b.dataset.bml-1));$$('#dr-body [data-bmr]').forEach(b=>b.onclick=()=>tausch(+b.dataset.bmr,+b.dataset.bmr+1));
  const u=$('#cr-up');if(u)u.onchange=async()=>{const fs=[...u.files];u.value='';if(bmBusy||!fs.length)return;const lab=$('#cr-lab'),it=await bmVorbereiten(fs);if(!it.length)return;
    try{const r=await bmHoch(p.client,p.id,it,s=>{if(lab&&lab.isConnected)lab.textContent=s});p.creative=(p.creative||[]).concat(r.creative);p.vids={...(p.vids||{}),...r.vids};neu();toast('Hochgeladen')}
    catch(e){toast('Hochladen hat nicht geklappt: '+e.message,7000);if(lab&&lab.isConnected)lab.textContent=BM_LAB}finally{it.forEach(i=>URL.revokeObjectURL(i.url))}};
  const d=$('#act-del');if(d)d.onclick=()=>{if(!confirm(`„${p.title}“ wirklich löschen?`+(['freigabe','aenderung','freigegeben','geplant'].includes(p.status)?' Der Beitrag verschwindet auch beim Kunden.':'')))return;S.posts=S.posts.filter(x=>x!==p);save();close();rAll();updateBell();toast('Beitrag gelöscht')}}
const BM_LAB='Bild, Karussell oder Video hochladen';
