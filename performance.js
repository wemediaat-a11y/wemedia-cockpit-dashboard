// Performance: zuerst die Kunden als Kacheln, ein Klick öffnet alles zu einem Kunden (#performance/<Kunde>).
// „Zu tun“ entsteht aus den Kampagnen im Cockpit, den Zahlen aus Meta und den Monatsreports.
const PF_REPORT_AB='2026-12'; // Reports werden ab diesem Monat abgehakt, ältere gelten als erledigt
let pfTab='kunden',pfD=null,pfLauf=0;
const pfOffen=()=>{const m=/^#performance\/(\d+)/.exec(location.hash);return m?cl(+m[1]):null};
async function pfDaten(neu){if(!neu&&pfD&&pfD.tage===mtTage&&Date.now()-pfD.t<12e4)return pfD;
  const [d,m]=await Promise.all([mtLaden(),LIVE?sb.rpc('meta_monate',{ab:PF_REPORT_AB+'-01'}):{data:(S.metaDemo||{}).monate||[]}]);if(m.error)throw m.error;
  return pfD={t:Date.now(),tage:mtTage,summen:d.summen,konten:d.konten,monate:m.data||[]}}
// Monate mit Werbung, für die ein Report ansteht (erst wenn der Monat vorbei ist)
const pfReports=(c,d)=>(d?d.monate:[]).filter(m=>m.client_id===c.id).sort((a,b)=>b.monat.localeCompare(a.monat)).map(m=>({ym:m.monat,a:+m.ausgaben,ok:(c.reports||{})[m.monat]||null,fertig:m.monat<TODAY.slice(0,7)}));
// wer: wir = Wemedia ist dran, kunde = wartet auf den Kunden
function pfTodo(c,d){const T=[],dazu=(wer,t,s,x)=>T.push({wer,t,s,...x});
  const ks=S.camps.filter(k=>k.client===c.id),kd=CONTACT[c.id]||c.contact||'den Kunden';
  for(const k of ks){const n=`„${k.name}“`;
    if(k.status==='aenderung')dazu('wir',n+': Änderung vom Kunden einarbeiten',(k.comments||[]).filter(x=>x.kunde||x.who==='Kunde').slice(-1)[0]?.text||'',{camp:k.id,g:'aen',rot:1});
    else if(k.status==='freigegeben')dazu('wir',n+' in Meta starten','Vom Kunden freigegeben'+(k.start?' · Start '+dDE(k.start):''),{camp:k.id,g:'start'});
    else if(k.status==='entwurf')dazu('wir',n+' an '+kd+' schicken',(k.creative||[]).length?'Entwurf, noch nicht beim Kunden':'Entwurf, Werbemittel fehlen noch',{camp:k.id,g:'ent'});
    else if(k.status==='freigabe')dazu('kunde',n+' wartet auf Freigabe',k.budget?eur(k.budget)+' Budget':'',{camp:k.id,g:'frei'});
    else if(k.status==='aktiv'&&k.end&&k.end<TODAY)dazu('wir',n+' ist seit '+dDE(k.end)+' vorbei','Auf „Beendet“ stellen oder verlängern',{camp:k.id,g:'ende'});
    if(k.change)dazu('kunde',n+': neues Budget wartet auf Freigabe',eur(k.change.from)+' → '+eur(k.change.budget),{camp:k.id,g:'frei'});
    if(ncNeu(k).length)dazu('kunde',n+': '+ncText(k)+' auf Freigabe','',{camp:k.id,g:'frei'})}
  if(d){for(const x of d.summen)if(x.client_id===c.id&&/ISSUES|DISAPPROVED/.test(x.status||''))dazu('wir',`Meta meldet ein Problem bei „${x.name}“`,'Im Werbeanzeigenmanager prüfen',{g:'meta',rot:1});
    for(const k of d.konten)if(k.client_id===c.id&&k.art==='werbekonto'&&k.fehler)dazu('wir',`Werbekonto „${k.name}“ kann nicht abgerufen werden`,k.fehler,{g:'meta',rot:1});
    for(const r of pfReports(c,d))if(r.fertig&&!r.ok)dazu('wir','Report '+ymLabel(r.ym)+' erstellen',mtE(r.a)+' ausgegeben',{rep:r.ym,g:'rep'})}
  return T.sort((a,b)=>(b.rot||0)-(a.rot||0)||(a.wer==='wir'?0:1)-(b.wer==='wir'?0:1))}
const PF_G={aen:['Änderung einarbeiten','Änderungen einarbeiten'],start:['Kampagne in Meta starten','Kampagnen in Meta starten'],ent:['Entwurf an den Kunden schicken','Entwürfe an den Kunden schicken'],ende:['Kampagne abgelaufen','Kampagnen abgelaufen'],meta:['Problem in Meta','Probleme in Meta'],rep:['Report erstellen','Reports erstellen'],frei:['Freigabe wartet beim Kunden','Freigaben warten beim Kunden']};
const pfAktiv=(c,d)=>d.summen.filter(x=>x.client_id===c.id&&x.status==='ACTIVE').length;
function pfStand(c,d,T){const w=T.filter(t=>t.wer==='wir').length,k=T.length-w;
  return w?[0,w+' zu tun',T.some(t=>t.rot)?'rose':'warn']:k?[1,'Beim Kunden','violet']:!d?[2,'',''] :pfAktiv(c,d)?[2,'Läuft','good']:[3,'Keine Werbung aktiv','']}
function pfKachel(c,d,T){const st=pfStand(c,d,T),L=d?d.summen.filter(x=>x.client_id===c.id):[],s=mtSum(L),e=mtErg(L)[0],G={};T.forEach(t=>G[t.g]=(G[t.g]||0)+1);
  const zeilen=Object.entries(G).slice(0,3).map(([g,n])=>`<li class="${g==='frei'?'k':g==='aen'||g==='meta'?'r':''}">${n} ${PF_G[g][n>1?1:0]}</li>`).join('');
  return `<div class="card cl pf-k" data-pfk="${c.id}" tabindex="0" role="link" aria-label="${esc(c.name)} öffnen"><div class="hd">${cliTile(c)}<div><b>${esc(c.name)}</b><span>${esc(brand(c.id).adBudget?eur(brand(c.id).adBudget)+' Werbebudget / Monat':c.branche||'')}</span></div>${st[1]?`<span class="pill ${st[2]}">${st[1]}</span>`:''}</div>
   <div class="nums"><div><span>Aktiv</span><b class="num">${d?pfAktiv(c,d):'…'}</b></div><div><span>Ausgaben</span><b class="num">${d?mtE(s.a):'…'}</b></div><div><span title="${esc(e?e.art:'')}">${esc(e?e.art:'Ergebnisse')}</span><b class="num">${d?e?mtN(e.n):'–':'…'}</b></div></div>
   ${zeilen?`<ul class="pf-z">${zeilen}</ul>`:'<p class="pf-ok">Nichts zu tun</p>'}<div class="plan"><span>${e&&e.n?mtE(e.a/e.n)+' pro Ergebnis':''}</span><span class="go">Öffnen →</span></div></div>`}
const pfLeiste=(d,t)=>{const st=d&&d.konten.map(k=>k.stand).filter(Boolean).sort().pop();return `<span class="mt-a"><span class="pf-st">${st?'Stand '+new Date(st).toLocaleString('de-AT',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Vienna'}):''}</span><select class="sel" data-mttage aria-label="Zeitraum">${[7,30,90].map(n=>`<option value="${n}" ${n===mtTage?'selected':''}>Letzte ${n} Tage</option>`).join('')}</select>${LIVE?`<button class="btn sm" data-mtruf ${mtLauf?'disabled':''}>${mtLauf?'Wird abgerufen …':'Jetzt abrufen'}</button>`:''}</span>`};
function rPerf(){const c=pfOffen();$('#pf-start').hidden=!!c;$('#pf-kunde').hidden=!c;if(c){rPfKunde(c);return}
  $$('#pf-tabs button').forEach(b=>b.classList.toggle('active',b.dataset.t===pfTab));$('#pf-kunden').hidden=pfTab!=='kunden';$('#pf-wrap').hidden=pfTab!=='alle';
  if(pfTab==='alle'){rKamp();rMetaAlle();return}
  const zeig=(d,fehler)=>{const Z=allClients().map(c=>{const T=pfTodo(c,d);return {c,T,o:pfStand(c,d,T)[0],a:d?mtSum(d.summen.filter(x=>x.client_id===c.id)).a:0}}).sort((x,y)=>x.o-y.o||y.a-x.a||x.c.name.localeCompare(y.c.name,'de'));
    const wir=Z.reduce((n,z)=>n+z.T.filter(t=>t.wer==='wir').length,0),kd=Z.reduce((n,z)=>n+z.T.filter(t=>t.wer==='kunde').length,0),nw=Z.filter(z=>z.o===0).length;
    const sg=openSugg(x=>x.agent==='Performance-Agent');
    $('#pf-kunden').innerHTML=`<div class="grid g-4" style="margin-bottom:var(--gap)">${[['Zu tun',wir,wir?`bei ${nw} Kunde${nw>1?'n':''}`:'alles erledigt'],['Wartet auf Kunden',kd,'Freigaben offen'],['Aktive Kampagnen',d?Z.reduce((n,z)=>n+pfAktiv(z.c,d),0):'…','laut Meta'],['Ausgaben',d?mtE(mtSum(d.summen).a):'…',`letzte ${mtTage} Tage, alle Kunden`]].map(x=>`<div class="card kpi"><div class="k">${x[0]}</div><div class="v num">${x[1]}</div><div class="d">${x[2]}</div></div>`).join('')}</div>
     ${fehler?`<div class="card" style="margin-bottom:var(--gap)">Meta-Zahlen konnten nicht geladen werden: ${esc(fehler)}</div>`:''}<div class="pf-l">${pfLeiste(d)}</div><div class="client-grid">${Z.map(z=>pfKachel(z.c,d,z.T)).join('')}</div>
     ${sg.length?`<div class="section-title">✦ Empfehlungen des Performance-Agents</div><div class="sg-grid">${sg.map(suggCard).join('')}</div>`:''}`;
    mtBind($('#pf-kunden'),()=>{pfD=null;if(location.hash==='#performance')rPerf()})};
  const n=++pfLauf;zeig(pfD&&pfD.tage===mtTage?pfD:null);pfDaten().then(d=>{if(n===pfLauf&&location.hash==='#performance'&&pfTab==='kunden')zeig(d)}).catch(e=>{if(n===pfLauf)zeig(null,e.message||String(e))})}
// Ein Kunde: was zu tun ist, Kampagnen, Reports, Zahlen aus Meta
function rPfKunde(c){const lg=cliLogo(c),b=brand(c.id),ks=S.camps.filter(k=>k.client===c.id),order={aenderung:0,freigegeben:1,entwurf:2,freigabe:3,aktiv:4,beendet:5};
  const box=$('#pf-kunde'),neu=box.dataset.c!==String(c.id);
  if(neu){box.dataset.c=c.id;box.innerHTML='<div id="pfk-kopf"></div><div id="pfk-todo"></div><div class="toolbar" style="margin-top:var(--gap)"><h2 style="margin:0">Kampagnen</h2><button class="btn primary" id="pfk-neu">＋ Neue Kampagne</button></div><div class="client-grid" id="pfk-ks"></div><div id="pfk-rep"></div><div id="pfk-meta" style="margin-top:var(--gap)"></div>'}
  $('#pfk-kopf').innerHTML=`<div class="page-head"><div class="kp-head"><span class="co" id="pfk-av">${lg?avLogo(lg):esc(c.name[0])}</span><div><div class="eyebrow"><button class="link" data-pfz style="color:var(--muted)">← Alle Kunden</button> · Performance</div><h1 style="margin:2px 0">${esc(c.name)}</h1><p style="margin:0">${[b.adBudget?eur(b.adBudget)+' Werbebudget / Monat':'',c.kamp?esc(c.kamp)+' Kampagnen pro '+esc(c.kampZeit||'Monat'):'','Ansprechperson '+esc(CONTACT[c.id]||c.contact||'—')].filter(Boolean).join(' · ')}</p></div></div>${S.access[S.role].includes('social')?`<div class="actions"><button class="btn" data-go="kunde:${c.id}">Kundenprofil</button></div>`:''}</div>`;
  $('#pfk-ks').innerHTML=ks.slice().sort((x,y)=>order[x.status]-order[y.status]||String(x.start).localeCompare(String(y.start))).map(k=>campCard(k,true)).join('')||'<div class="card" style="color:var(--muted)">Im Cockpit ist noch keine Kampagne angelegt. Was in Meta läuft, steht unten.</div>';
  $('#pfk-neu').onclick=()=>pfNeu(c);
  const zeig=d=>{const T=pfTodo(c,d),R=pfReports(c,d);
    $('#pfk-todo').innerHTML=`<div class="card"><div class="card-head"><h2>Was ist zu tun?</h2></div>${T.length?`<ul class="bf-l pf-t">${T.map(t=>`<li><button type="button" ${t.camp?`data-camp="${t.camp}"`:t.rep?`data-pfrep="${t.rep}"`:'disabled'}><span class="t"><b>${esc(t.t)}</b>${t.s?`<small>${esc(t.s)}</small>`:''}</span><span class="pill ${t.rot?'rose':t.wer==='wir'?'warn':'violet'}">${t.wer==='wir'?'Wir sind dran':'Beim Kunden'}</span>${t.rep?'<span class="btn sm">Als erledigt abhaken</span>':t.camp?'<span class="go">Öffnen →</span>':''}</button></li>`).join('')}</ul>`:`<p class="bf-leer">${d?'Nichts offen.'+(pfAktiv(c,d)?'':' Gerade läuft in Meta keine Werbung.'):'Wird geladen …'}</p>`}</div>`;
    $('#pfk-rep').innerHTML=`<div class="card" style="margin-top:var(--gap)"><div class="card-head"><div><h2>Monatsreports</h2><div class="sub">Für jeden Monat mit Werbung, ab dem 1. des nächsten Monats.</div></div><div class="rp-m"><select class="sel" id="rp-mon" aria-label="Monat">${[1,2,3,4,5,6].map(n=>ymOf(new Date(NOW.getFullYear(),NOW.getMonth()-n,1))).map(m=>`<option value="${m}">${ymLabel(m)}</option>`).join('')}</select><button type="button" class="btn sm" data-rpauf="${c.id}">PDF erstellen</button></div></div><ul class="pf-r">${R.map(r=>`<li><b>${ymLabel(r.ym)}</b><span>${mtE(r.a)} ausgegeben</span>${r.ok?`<span class="pill good">Erledigt · ${esc(r.ok.by)}, ${dDE(r.ok.at)}</span><button type="button" class="btn sm ghost" data-pfrep="${r.ym}">Rückgängig</button>`:r.fertig?`<span class="pill warn">Offen</span><button type="button" class="btn sm ghost" data-pfrep="${r.ym}">Abhaken</button>`:'<span class="pill">Monat läuft noch</span>'}<button type="button" class="btn sm" data-rpauf="${c.id}:${r.ym}">${r.fertig?'PDF erstellen':'Vorschau'}</button></li>`).join('')}</ul></div>`;
    box.querySelectorAll('[data-pfrep]').forEach(z=>z.onclick=()=>{const ym=z.dataset.pfrep;c.reports={...(c.reports||{})};if(c.reports[ym])delete c.reports[ym];else c.reports[ym]={by:me().user.name,at:TODAY};save();toast(c.reports[ym]?'Report '+ymLabel(ym)+' erledigt ✓':'Report '+ymLabel(ym)+' wieder offen');zeig(pfD)})};
  const da=()=>{const o=pfOffen();return !!o&&o.id===c.id};
  zeig(pfD);pfDaten().then(d=>{if(da())zeig(d)}).catch(()=>{if(da())zeig({summen:[],konten:[],monate:[]})});
  rMetaKunde(c,$('#pfk-meta'),da)}
function pfNeu(c){$('#nc-client').innerHTML=allClients().map(o=>`<option value="${o.id}" ${o.id===c.id?'selected':''}>${esc(o.name)}</option>`).join('');$('#nc-err').textContent='';$('#m-camp').classList.add('open');$('#scrim').classList.add('open')}
document.addEventListener('click',e=>{const k=e.target.closest('[data-pfk]');if(k)location.hash='performance/'+k.dataset.pfk;if(e.target.closest('[data-pfz]'))location.hash='performance'});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches&&e.target.matches('[data-pfk]'))e.target.click()});
function pfInit(){$('#pf-tabs').onclick=e=>{const b=e.target.closest('button');if(b){pfTab=b.dataset.t;rPerf()}}}
