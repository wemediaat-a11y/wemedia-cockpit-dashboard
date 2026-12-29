// Angebote: Das CRM schickt den Inhalt, hier entsteht das PDF. Beim Verschicken legt die Funktion „angebot“ es zuerst in sevDesk an (dort kommt die Nummer her) und schickt es dann per E-Mail.
// Verschickt wird nur auf Klick. „Test an mich“ geht nur an die eigene Adresse und legt in sevDesk nichts an.
let AG=null; // {m: Inhalt aus dem CRM, z: Zeile aus „angebote“, blob, url}
let agSD=null; // Stand von sevDesk {sevdesk, hinweis, meine}
const agE=n=>new Intl.NumberFormat('de-AT',{style:'currency',currency:'EUR',minimumFractionDigits:Math.abs(n%1)>.004?2:0,maximumFractionDigits:2}).format(n).replace(/[\u202f\u2009]/g,'\u00a0');
const agD=iso=>new Date(String(iso).slice(0,10)+'T12:00').toLocaleDateString('de-AT',{day:'numeric',month:'long',year:'numeric'});
const ag20=n=>Math.round(n*20)/100;
async function agFn(body){const {data,error}=await sb.functions.invoke('angebot',{body});if(error){let m='Das hat nicht geklappt. Bitte nochmal versuchen.';try{m=(await error.context.json()).error||m}catch(_){}throw new Error(m)}if(data&&data.error)throw new Error(data.error);return data}

async function agPdf(m,nr,am){await Promise.all([rpSkript('vendor/jspdf.js'),rpSkript('vendor/schrift.js'),rpSkript('vendor/schrift-titel.js')]);
  const P=new window.jspdf.jsPDF({unit:'mm',format:'a4',compress:true}),W=210,R=20,B=W-2*R,GR='#2ae3a2',SW='#141416',GA='#606060';
  for(const w of ['400','600']){P.addFileToVFS('it'+w+'.ttf',window.WM_SCHRIFT[w]);P.addFont('it'+w+'.ttf','IT',w==='600'?'bold':'normal')}P.addFileToVFS('ax.ttf',window.WM_TITEL);P.addFont('ax.ttf','AX','normal');
  P.setProperties({title:`Angebot ${nr||'Entwurf'} · ${m.kunde}`,author:'WEMEDIA GmbH'});P.setLanguage('de-AT');
  const f=(g,s,c)=>{P.setFont('IT',g?'bold':'normal');P.setFontSize(s);P.setTextColor(c||SW)},t=(x,y,s,o)=>P.text(String(s).replace(/[\u202f\u2009]/g,'\u00a0'),x,y,o),lin=(y,c,w)=>{P.setDrawColor(c||'#dcdcdc');P.setLineWidth(w||.2);P.line(R,y,W-R,y)},pkt=(x,y,s)=>{P.setFillColor(GR);P.rect(x,y,s,s,'F')};
  const wm=await rpBild('vendor/wortmarke.jpg',1200,131,'#ffffff',false),nT=nr?`Angebot ${nr}`:'Angebot, Entwurf';let y=0;
  const kopf=()=>{if(wm)P.addImage(wm,'JPEG',R,15,50,50*131/1200);f(0,8.5,GA);t(W-R,17.5,'Wemedia GmbH · Wien',{align:'right'});t(W-R,21.5,'wemedia.at',{align:'right'});y=34};
  const platz=h=>{if(y+h>276){P.addPage();kopf()}};
  const h2=(s,h)=>{platz((h||0)+14);y+=5;P.setFont('AX','normal');P.setFontSize(13);P.setTextColor(SW);t(R,y,s);pkt(R+P.getTextWidth(s)+1,y-1.5,1.5);y+=6.5};
  const absatz=(s,g,c)=>{f(0,g||10,c);const L=P.splitTextToSize(String(s),B);platz(L.length*(g||10)*.5);P.text(L,R,y,{lineHeightFactor:1.4});y+=L.length*(g||10)*.494+2};
  // Aufzählung mit fettem Anfang
  const punkt=(fett,s)=>{f(0,10);const x=R+5,b=B-5;let L;if(fett){f(1,10);const fw=P.getTextWidth(fett+'  ');f(0,10);const wo=String(s).split(' ');let z='',w=b-fw;L=[];for(const q of wo){const n=z?z+' '+q:q;if(P.getTextWidth(n)>w&&z){L.push(z);z=q;w=b}else z=n}L.push(z);platz(L.length*4.95+1);pkt(R,y-2.3,1.6);f(1,10);t(x,y,fett);f(0,10);t(x+fw,y,L[0]);L.slice(1).forEach((q,i)=>t(x,y+(i+1)*4.95,q))}else{L=P.splitTextToSize(String(s),b);platz(L.length*4.95+1);pkt(R,y-2.3,1.6);P.text(L,x,y,{lineHeightFactor:1.4})}y+=L.length*4.95+1.6};
  const tab=(k1,k2,Z,su,netto)=>{platz(9+Z.length*7.5+24);f(1,9);t(R,y,k1);t(W-R,y,k2,{align:'right'});lin(y+2.2,SW,.45);y+=7.6;Z.forEach(z=>{f(0,10);const L=P.splitTextToSize(z[0],B-36);P.text(L,R,y,{lineHeightFactor:1.3});t(W-R,y,agE(z[1]),{align:'right'});y+=(L.length-1)*4.6;lin(y+2.6);y+=7.6});
    f(1,10);t(R,y,su+' netto');t(W-R,y,agE(netto),{align:'right'});lin(y+2.6);y+=7.6;f(0,10);t(R,y,'20 % USt');t(W-R,y,agE(ag20(netto)),{align:'right'});lin(y+2.6,SW,.45);y+=8;f(1,11.5);t(R,y,su+' brutto');t(W-R,y,agE(netto+ag20(netto)),{align:'right'});y+=9};
  kopf();
  pkt(R,41.8,1.9);f(1,8.5);P.setCharSpace(.35);t(R+4,43.6,`${nr?'ANGEBOT '+nr:'ENTWURF, NOCH OHNE NUMMER'}`);P.setCharSpace(0);f(0,8.5,GA);t(W-R,43.6,agD(am||m.datum),{align:'right'});
  P.setFont('AX','normal');P.setFontSize(33);P.setTextColor(SW);t(R-.6,58,'Angebot');pkt(R+P.getTextWidth('Angebot')+1.4,54.3,3.7);f(1,13);const sl=P.splitTextToSize(`${m.pkgName} für ${m.firma.legal||m.kunde}`,B);P.text(sl,R,67,{lineHeightFactor:1.3});y=67+sl.length*6+4;
  const y0=y,sp=(x,k,L)=>{let q=y0;f(1,7.5,GA);P.setCharSpace(.3);t(x,q,k);P.setCharSpace(0);q+=5;L.filter(Boolean).forEach((s,i)=>{f(!i&&k==='KUNDE',9.5);const Z=P.splitTextToSize(s,B/2-8);P.text(Z,x,q,{lineHeightFactor:1.4});q+=Z.length*4.7});return q};
  y=Math.max(sp(R,'KUNDE',[m.firma.legal||m.kunde,m.firma.street,[m.firma.zip,m.firma.city].filter(Boolean).join(' '),m.firma.uid?'UID '+m.firma.uid:'',m.firma.contact,m.firma.email]),sp(R+B/2+4,'KONDITIONEN',['Laufzeit 6 Monate ab Vertragsstart, danach monatlich kündbar',m.pay,'Gültig bis '+agD(m.validUntil),'Erstellt von '+m.by]))+4;
  h2('Leistungsumfang',10);m.leistungen.forEach(s=>punkt('',s));y+=2;
  h2('Preise',50);tab('Monatlich','Preis pro Monat netto',m.monat,'Monatlich',m.monthly);if(m.einmal.length)tab('Einmalig mit der ersten Rechnung','Preis netto',m.einmal,'Einmalig',m.einmalNetto);absatz(m.hinweis,9,GA);
  h2('So arbeiten wir zusammen',10);m.regeln.forEach(r=>punkt(r[0],r[1]));y+=2;
  h2('Zahlung und Laufzeit',10);m.zahlung.forEach(s=>punkt('',s));
  platz(36);y+=13;P.setDrawColor(SW);P.setLineWidth(.3);P.line(R,y,R+B/2-8,y);P.line(R+B/2+4,y,W-R,y);f(0,8.5,GA);t(R,y+4.5,'Ort, Datum · Wemedia GmbH');t(R+B/2+4,y+4.5,P.splitTextToSize('Ort, Datum · '+(m.firma.legal||m.kunde),B/2-6));y+=12;absatz(m.annahme,9,GA);
  const N=P.getNumberOfPages();for(let i=1;i<=N;i++){P.setPage(i);lin(283);f(0,8.5,GA);t(R,288,'Wemedia GmbH · Wien · wemedia.at');t(W-R,288,`${nT} · Seite ${i} von ${N}`,{align:'right'})}
  return P.output('blob')}
const agB64=b=>new Promise((ok,nein)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]);r.onerror=()=>nein(new Error('PDF konnte nicht gelesen werden'));r.readAsDataURL(b)});
const agText=m=>`Guten Tag${m.firma.contact?' '+m.firma.contact:''},\n\nvielen Dank für das gute Gespräch. Wie besprochen bekommen Sie unser Angebot „${m.pkgName}“.\n\nIm Anhang finden Sie alle Leistungen und Preise. Das Angebot gilt bis ${agD(m.validUntil)}.\n\nWenn Sie Fragen haben oder starten möchten, antworten Sie einfach auf diese E-Mail.\n\nLiebe Grüße\n${m.by}\nWEMEDIA GmbH`;
const agBetr=(m,nr)=>`Ihr Angebot von WEMEDIA${nr?' ('+nr+')':''}`;
const agVer=()=>!!(AG&&AG.z&&AG.z.status==='verschickt');

function agKnopf(){const l=$('#an-los'),t=$('#an-test'),v=agVer(),da=!!(AG&&AG.blob);l.textContent=v?'Nochmal schicken':'An Kunden verschicken';l.disabled=!da||!!AG.lauf||!v&&!(AG.z&&AG.z.nummer)&&!(agSD&&agSD.sevdesk);t.disabled=!da||!!AG.lauf;
  const s=$('#an-sd');if(v)s.innerHTML=`<b class="ok">Verschickt</b> an ${esc(AG.z.empfaenger||'')} ${eiZeit(AG.z.verschickt_am)}${AG.z.sevdesk_ok?'':'. In sevDesk steht es noch als Entwurf, bitte dort als verschickt markieren.'}`;
  else s.innerHTML=!agSD?'sevDesk wird geprüft …':agSD.sevdesk?'<b class="ok">sevDesk ist verbunden.</b> Beim Verschicken wird das Angebot dort angelegt und bekommt seine Nummer.':`<b class="zu">sevDesk ist noch nicht verbunden.</b> ${esc(agSD.hinweis||'')} Bis dahin geht nur der Test an dich.`}
async function agZeig(){const ich=AG,b=await agPdf(AG.m,AG.z&&AG.z.nummer||'',AG.z&&AG.z.nummer?AG.z.verschickt_am||AG.z.created_at:'');if(AG!==ich)return;if(AG.url)URL.revokeObjectURL(AG.url);AG.blob=b;AG.url=URL.createObjectURL(b);
  const n=`Angebot ${AG.z&&AG.z.nummer||'Entwurf'} ${AG.m.kunde.replace(/[^\p{L}\d ._-]+/gu,' ').trim()}.pdf`;$('#an-dl').href=AG.url;$('#an-dl').download=n;$('#an-dl').hidden=false;
  $('#an-pdf').innerHTML=matchMedia('(max-width:860px)').matches?`<a class="btn" href="${AG.url}" target="_blank" rel="noopener">PDF ansehen</a>`:`<iframe title="Vorschau des Angebots" src="${AG.url}#toolbar=0&navpanes=0&view=FitH"></iframe>`}
async function agAuf(m){AG={m,z:null};const ich=AG;$('#an-t').textContent='Angebot für '+m.kunde;$('#an-k').textContent=`${m.pkgName} · ${agE(m.netto)} netto in 6 Monaten`;$('#an-an').value=m.firma.email||'';$('#an-be').value=agBetr(m);$('#an-tx').value=agText(m);$('#an-err').textContent='';$('#an-dl').hidden=true;$('#an-pdf').innerHTML='<p>Wird erstellt …</p>';$('#m-ang').classList.add('open');$('#scrim').classList.add('open');agKnopf();
  try{if(LIVE){const [z]=await Promise.all([sb.from('angebote').select('*').eq('deal_id',String(m.dealId)).eq('fassung',String(m.fassung)).maybeSingle(),agStand()]);if(AG!==ich)return;if(z.error)throw z.error;if(z.data&&z.data.nummer){AG.z=z.data;$('#an-be').value=agBetr(m,z.data.nummer);if(z.data.empfaenger)$('#an-an').value=z.data.empfaenger;if(agVer())agMeld()}}await agZeig()}
  catch(e){if(AG===ich){$('#an-pdf').innerHTML='';$('#an-err').textContent='Hat nicht geklappt: '+(e.message||e)}}if(AG===ich)agKnopf()}
async function agStand(){if(!LIVE){agSD=S.angSd||{sevdesk:false,hinweis:'Demo'};return agSD}try{agSD=await agFn({action:'stand'})}catch(e){agSD={sevdesk:false,hinweis:e.message}}crmAn({type:'wemedia.angebot.sevdesk',an:!!agSD.sevdesk,hinweis:agSD.hinweis||''});return agSD}
// dem CRM sagen, dass es wirklich draußen ist
function agMeld(){const z=AG.z;crmAn({type:'wemedia.angebot.verschickt',dealId:AG.m.dealId,fassung:String(AG.m.fassung),nummer:z.nummer,am:z.verschickt_am,an:z.empfaenger})}
async function agLos(){if(!AG||AG.lauf)return;const ich=AG,m=AG.m,an=$('#an-an').value.trim(),tx=$('#an-tx').value.trim(),er=$('#an-err'),b=$('#an-los'),noch=agVer();er.textContent='';
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(an)){er.textContent='Bitte eine gültige E-Mail-Adresse eintragen.';$('#an-an').focus();return}if(!tx||!$('#an-be').value.trim()){er.textContent='Betreff und Text dürfen nicht leer sein.';return}
  if(!confirm(`${noch?'Angebot '+AG.z.nummer+' nochmal':'Angebot über '+agE(m.netto)+' netto'} an ${an} schicken?`))return;
  AG.lauf=1;agKnopf();
  try{if(!AG.z||!AG.z.nummer){b.textContent='Wird in sevDesk angelegt …';const r=await agFn({action:'anlegen',deal_id:String(m.dealId),fassung:String(m.fassung),firma:m.firma,titel:m.pkgName+' für '+(m.firma.legal||m.kunde),positionen:m.positionen,netto:m.netto,text:`Laufzeit 6 Monate ab Vertragsstart, danach monatlich kündbar.\nZahlung: ${m.pay}\nGültig bis ${agD(m.validUntil)}`});
      ich.z={id:r.id,nummer:r.nummer,created_at:r.am,status:'angelegt'};if(AG===ich){if($('#an-be').value===agBetr(m))$('#an-be').value=agBetr(m,r.nummer);await agZeig()}}
    if(AG!==ich){toast(`Angebot ${ich.z.nummer} ist in sevDesk angelegt, aber noch nicht verschickt.`,7000);return}
    b.textContent='Wird verschickt …';const r=await agFn({action:'senden',id:ich.z.id,an,betreff:$('#an-be').value.trim(),text:tx,pdf:await agB64(ich.blob),nochmal:noch});
    Object.assign(ich.z,{status:'verschickt',empfaenger:r.an,verschickt_am:r.am,sevdesk_ok:r.sevdesk_ok});if(AG===ich)agMeld();toast(`Angebot ${r.nummer} ist an ${r.an} verschickt ✓`,6000);if(AG===ich){ich.lauf=0;agKnopf()}}
  catch(e){if(AG===ich)er.textContent=e.message;else toast(e.message,7000)}finally{ich.lauf=0;if(AG===ich)agKnopf()}}
async function agTest(){if(!AG||AG.lauf)return;const ich=AG,b=$('#an-test');AG.lauf=1;agKnopf();b.textContent='Wird geschickt …';$('#an-err').textContent='';
  try{const r=await agFn({action:'test',betreff:$('#an-be').value.trim(),text:$('#an-tx').value.trim(),pdf:await agB64(AG.blob)});toast('Test ist an '+r.an+' unterwegs. In sevDesk wurde nichts angelegt.',6000)}catch(e){$('#an-err').textContent=e.message}finally{ich.lauf=0;b.textContent='Test an mich';if(AG===ich)agKnopf()}}
document.addEventListener('click',e=>{if(e.target.closest('#an-los'))agLos();if(e.target.closest('#an-test'))agTest()});
window.addEventListener('message',e=>{const f=$('#crm-frame'),m=e.data;if(e.origin!==CRM_URL||!f||e.source!==f.contentWindow||!m||!S||!S.role||!S.access[S.role].includes('crm'))return;
  if(m.type==='wemedia.angebot.oeffnen'&&m.inhalt&&m.inhalt.firma&&Array.isArray(m.inhalt.positionen))agAuf(m.inhalt);if(m.type==='wemedia.angebot.stand')agStand()});
