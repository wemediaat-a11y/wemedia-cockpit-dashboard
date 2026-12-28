// Briefings einzeln anlegen: ein Briefing = ein Beitrag im Redaktionsplan.
// Automatik (Gesamt-Briefing, Agent plant und schreibt) ist vorerst ausgeblendet. Auf true setzen, dann ist alles wieder da.
const BRIEF_AUTO=false;
// p.br = {see, links, by, at} heißt: von Hand geschrieben. S.briefs[p.id] ist die Ansicht für die Grafik, p.media das Rohmaterial (sieht der Kunde nie).
let bfId=null,bfCid=null,bfM=[],bfNeu=[],bfZurueck=false;
const bfZeigbar=n=>isImg({name:n})&&!bmHeic({name:n});
const bfName=x=>String(x).split('/').pop().replace(/^\d{10,}-/,'');
const bfLinks=t=>String(t||'').split(/\s+/).filter(x=>/^https?:\/\/\S+$/.test(x));
function bfHtml(p){const b=p.br,l=bfLinks(b.links);return `${b.see?`<h4>Was soll zu sehen sein?</h4><div style="white-space:pre-line">${esc(b.see)}</div>`:''}${l.length?`<h4>Links</h4>${l.map(x=>`<a href="${esc(x)}" target="_blank" rel="noopener" style="overflow-wrap:anywhere">${esc(x)}</a>`).join('<br>')}`:''}<div style="margin-top:12px;font-size:11.5px;color:var(--muted)">Briefing von ${esc(b.by||'')} · ${dDE(b.at)}</div>`}
// Rohmaterial mit Link zum Öffnen und Laden
function bfRoh(c,paths,weg){return (paths||[]).map(x=>{const f=mFile(c.id,x)||{name:x},u=mUrl(c.id,x),n=bfName(f.name||x);return `<span class="mm-th" title="${esc(n)}"><a href="${esc(u||'#')}" target="_blank" rel="noopener" aria-label="${esc(n)} öffnen">${isVid(f)?'<span class="vid">▶</span>':u&&bfZeigbar(f.name||x)?`<img src="${esc(u)}" alt="">`:`<span class="bf-dat">${esc((n.split('.').pop()||'Datei').toUpperCase())}</span>`}</a>${weg?`<button type="button" data-${weg}="${esc(x)}" aria-label="${esc(n)} entfernen">×</button>`:''}</span>`}).join('')}

// ---------- Liste im Redaktionsplan ----------
function bfListe(c,ym,m,ph){const all=mPosts(c.id,ym).slice().sort((a,b)=>String(a.date).localeCompare(String(b.date)));
  const arbeit=p=>['konzept','themen','briefing','produktion'].includes(p.status),L=all.filter(p=>arbeit(p)||p.br),rest=all.length-L.length;
  const alt=(m.files||[]).filter(f=>isImg(f)||isVid(f));
  return `<div class="bf-kopf"><span>${L.length?`${L.length} Briefing${L.length>1?'s':''} · anklicken zum Bearbeiten`:'Ein Briefing = ein Beitrag'}</span><button type="button" class="btn sm ${ph==='briefing'?'':'primary'}" data-bfneu="${c.id}">＋ Neues Briefing</button></div>
   ${L.length?`<ul class="bf-l">${L.map(p=>`<li><button type="button" data-bfauf="${p.id}"><span class="num">${dDE(p.date)}</span><span class="t"><b>${esc(p.title)}</b><small>${esc((SL_FMT.find(f=>f[0]===p.type)||[0,p.type])[1])}${(p.media||[]).length?` · ${p.media.length} Datei${p.media.length>1?'en':''}`:''}</small></span><span class="pill ${S.briefs[p.id]?'good':'warn'}">${S.briefs[p.id]?'Briefing ✓':'Briefing fehlt'}</span><span class="pill ${stPill(p.status)}">${stName(p.status)}</span></button></li>`).join('')}</ul>`:`<p class="bf-leer">${rest?`Kein offenes Briefing. ${rest} Beitr${rest===1?'ag ist':'äge sind'} schon in Prüfung oder weiter.`:`Noch kein Briefing für ${ymLabel(ym)}.`}</p>`}
   ${m.brief||m.links?`<details class="bf-alt"><summary>Frühere Monats-Notizen</summary><div style="white-space:pre-line">${esc([m.brief,m.links].filter(Boolean).join('\n\n'))}</div></details>`:''}
   ${alt.length?`<details class="bf-alt"><summary>Monats-Material · ${alt.length}</summary><div class="pm">${bfRoh(c,alt.map(f=>f.path||f.name))}</div></details>`:''}`}
document.addEventListener('click',e=>{const n=e.target.closest('[data-bfneu]'),a=e.target.closest('[data-bfauf]');if(n)bfOffen(null,+n.dataset.bfneu);if(a)bfOffen(+a.dataset.bfauf)});

// ---------- Fenster „Briefing“ ----------
const BF_F=['#bf-title','#bf-date','#bf-due','#bf-see','#bf-h1','#bf-sub','#bf-slides','#bf-cap','#bf-links'];
const bfLeer=()=>{BF_F.forEach(x=>$(x).value='');$('#bf-type').value='Feed';bfNeu.forEach(i=>i.url&&URL.revokeObjectURL(i.url));bfNeu=[];bfM=[]};
const bfVoll=()=>BF_F.some(x=>$(x).value.trim())||bfNeu.length>0;
function bfOffen(id,cid,zurueck){const p=id?post(id):null;if(id&&!p)return;bfZurueck=!!zurueck;$('#bf-err').textContent='';
  // Angefangenes neues Briefing bleibt stehen, falls das Fenster aus Versehen zugegangen ist
  if(p||bfId||bfCid!==cid||!bfVoll()){bfLeer();if(p){$('#bf-title').value=p.title||'';$('#bf-date').value=p.date||'';$('#bf-due').value=p.due||'';$('#bf-type').value=SL_FMT.some(f=>f[0]===p.type)?p.type:'Feed';$('#bf-h1').value=p.headline||'';$('#bf-sub').value=p.subline||'';$('#bf-slides').value=p.slides||'';$('#bf-cap').value=p.caption||'';
      // Briefing vom Agent als Text übernehmen, damit nichts verloren geht
      $('#bf-see').value=p.br?p.br.see||'':S.briefs[p.id]?bfText(S.briefs[p.id]):p.idea||'';$('#bf-links').value=p.br&&p.br.links||'';$('#bf-pf').value=p.pf||'Instagram';if(!$('#bf-pf').value)$('#bf-pf').value='Instagram';bfM=(p.media||[]).slice()}}
  bfId=p?p.id:null;bfCid=p?p.client:cid;const c=cl(bfCid),g=teamName('grafik','die Grafik');
  $('#bf-kopf').textContent=p?'Briefing bearbeiten':'Neues Briefing';$('#bf-kunde').textContent=c.name;
  $('#bf-next').hidden=!!p;$('#bf-an').textContent='An '+g+' übergeben';$('#bf-an').hidden=!!p&&!['konzept','themen'].includes(p.status)&&!(['intern','aenderung'].includes(p.status)&&!(p.creative||[]).length);
  $('#bf-save').classList.toggle('primary',$('#bf-an').hidden);
  $('#drawer').classList.remove('open');$('#m-brief').classList.add('open');$('#scrim').classList.add('open');$('#m-brief .box').scrollTop=0;bfZeig()}
function bfText(h){const d=document.createElement('div');d.innerHTML=String(h).replace(/<h4>/g,'\n\n').replace(/<\/h4>/g,'\n').replace(/<li>/g,'\n• ').replace(/<br\s*\/?>/g,'\n');return d.textContent.replace(/[ \t]+/g,' ').replace(/ ?\n ?/g,'\n').replace(/\n{3,}/g,'\n\n').trim()}
function bfZeig(){$('#bf-f-slides').hidden=$('#bf-type').value!=='Carousel';
  $('#bf-med').innerHTML=bfRoh(cl(bfCid),bfM,'bfweg')+bfNeu.map((i,k)=>`<span class="mm-th" title="${esc(i.f.name)}">${i.url?`<img src="${esc(i.url)}" alt="">`:isVid(i.f)?'<span class="vid">▶</span>':`<span class="bf-dat">${esc((i.f.name.split('.').pop()||'Datei').toUpperCase())}</span>`}<button type="button" data-bfnweg="${k}" aria-label="${esc(i.f.name)} entfernen">×</button></span>`).join('');
  $$('#bf-med [data-bfweg]').forEach(b=>b.onclick=()=>{bfM=bfM.filter(x=>x!==b.dataset.bfweg);bfZeig()});
  $$('#bf-med [data-bfnweg]').forEach(b=>b.onclick=()=>{const i=bfNeu.splice(+b.dataset.bfnweg,1)[0];if(i.url)URL.revokeObjectURL(i.url);bfZeig()})}
function bfInit(){const d=$('#bf-drop'),i=$('#bf-files');const rein=fs=>{if(bmBusy)return;for(const f of fs){if(f.size>BM_MAX){toast(`${f.name} hat ${bmMB(f.size)}, möglich sind ${bmMB(BM_MAX)}.`,7000);continue}if(!isImg(f)&&!isVid(f)&&!/\.pdf$/i.test(f.name)){toast(f.name+': Hier gehen Bilder, Videos und PDFs.',5000);continue}bfNeu.push({f,url:isImg(f)&&!bmHeic(f)?URL.createObjectURL(f):''})}bfZeig()};
  i.onchange=()=>{const f=[...i.files];i.value='';rein(f)};
  ['dragover','dragenter'].forEach(x=>d.addEventListener(x,e=>{e.preventDefault();d.classList.add('over')}));['dragleave','drop'].forEach(x=>d.addEventListener(x,()=>d.classList.remove('over')));d.addEventListener('drop',e=>{e.preventDefault();rein([...e.dataTransfer.files])});
  $('#bf-type').onchange=bfZeig;$('#bf-save').onclick=()=>bfSpeichern('');$('#bf-next').onclick=()=>bfSpeichern('weiter');$('#bf-an').onclick=()=>bfSpeichern('an');
  if(!BRIEF_AUTO)$('#btn-brief-all').hidden=true}
async function bfSpeichern(art){if(bmBusy)return;const err=$('#bf-err');err.textContent='';const v=x=>$(x).value.trim(),c=cl(bfCid),t=v('#bf-title'),date=v('#bf-date'),see=v('#bf-see'),links=v('#bf-links');
  const fehlt=(txt,feld)=>{err.textContent=txt;$(feld).focus()};
  if(!t)return fehlt('Bitte ein Thema eingeben.','#bf-title');
  if(!date)return fehlt('Bitte das Datum wählen, an dem gepostet wird.','#bf-date');
  if(art==='an'&&!see)return fehlt('Bitte kurz beschreiben, was zu sehen sein soll.','#bf-see');
  if($('#bf-due').value&&$('#bf-due').value>date)return fehlt('Die Abgabe muss vor dem Posting-Datum liegen.','#bf-due');
  if(links&&!bfLinks(links).length)return fehlt('Links bitte vollständig einfügen, mit https:// am Anfang.','#bf-links');
  let p=bfId?post(bfId):null;if(bfId&&!p){err.textContent='Der Beitrag wurde inzwischen gelöscht.';return}
  const id=p?p.id:uid(),media=bfM.slice();
  if(bfNeu.length){const kn=[$('#bf-save'),$('#bf-next'),$('#bf-an')],alt=$('#bf-save').textContent;kn.forEach(b=>b.disabled=true);$('#m-brief').classList.add('laedt');bmBusy=true;
    try{const n=bfNeu.length;for(let k=0;bfNeu.length;k++){const f=bfNeu[0].f,path=`${c.id}/m-${date.slice(0,7)}/${uid()}-${f.name.replace(/[^\w.\-]+/g,'_')}`;
        await bmSenden(path,f,f.type||'application/octet-stream',x=>{$('#bf-save').textContent=`Lädt ${k+1} von ${n} hoch … ${Math.min(99,Math.round(x/(f.size||1)*100))} %`});
        media.push(path);bfM.push(path);const i=bfNeu.shift();if(i.url)URL.revokeObjectURL(i.url)}}
    catch(e){err.textContent='Hochladen hat nicht geklappt: '+e.message+' Bitte nochmal auf Speichern drücken.';bfZeig();return}
    finally{bmBusy=false;kn.forEach(b=>b.disabled=false);$('#bf-save').textContent=alt;$('#m-brief').classList.remove('laedt')}}
  const neu=!p;if(p&&!post(p.id)){err.textContent='Der Beitrag wurde inzwischen gelöscht.';return}
  if(neu){p={id,client:c.id,status:'konzept',v:Math.ceil(Math.random()*8),hashtags:brand(c.id).tags||'',comments:[]};S.posts.push(p)}else p=post(p.id);
  Object.assign(p,{title:t,type:$('#bf-type').value,date,pf:$('#bf-pf').value,caption:$('#bf-cap').value.trim(),headline:v('#bf-h1'),subline:v('#bf-sub'),slides:$('#bf-type').value==='Carousel'?v('#bf-slides'):'',media});
  if($('#bf-due').value)p.due=$('#bf-due').value;else delete p.due;
  S.briefs=S.briefs||{};
  if(see||links){p.br={see,links,by:me().user.name,at:TODAY};S.briefs[p.id]=bfHtml(p)}else{delete p.br;delete S.briefs[p.id]}
  if(art==='an'){p.status='briefing';delete p.themeNote;p.comments.push({who:me().user.name,text:'Briefing final – an '+teamName('grafik','Grafik')+' übergeben.',at:'Heute'})}
  save();const zurueck=bfZurueck;planClient=c.id;planMonth=date.slice(0,7);planAll=false;mSec['bf-'+c.id+'-'+planMonth]=true;
  bfLeer();bfId=null;rAll();updateBell();
  toast(art==='an'?`„${t}“ an ${teamName('grafik','die Grafik')} übergeben`:neu?`Briefing „${t}“ angelegt`:'Briefing gespeichert');
  if(art==='weiter'){bfOffen(null,c.id);$('#bf-title').focus();return}
  close();if(zurueck)openPost(p.id)}
