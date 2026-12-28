// Monatsreport als PDF: Zahlen aus Meta (meta_summen_tage), veröffentlichte Beiträge und Ausblick. Entsteht im Browser, nichts wird verschickt.
// Texte dazu: clients.data.rep[Monat] = {t: „Das Wichtigste“, n: „Nächste Schritte“}. Nur JPG-Bilder und Vollfarben, damit die Handy-Vorschau stimmt.
let RP=null; // {c, ym, d, url}
const rpVor=ym=>{const [y,m]=ym.split('-').map(Number),d=new Date(y,m-2,1);return ymOf(d)},rpNach=ym=>{const [y,m]=ym.split('-').map(Number);return ymOf(new Date(y,m,1))};
const rpEnde=ym=>{const [y,m]=ym.split('-').map(Number);return ym+'-'+String(new Date(y,m,0).getDate()).padStart(2,'0')};
const rpSkript=u=>new Promise((ok,nein)=>{if(document.querySelector(`script[src="${u}"]`))return ok();const s=document.createElement('script');s.src=u;s.onload=ok;s.onerror=()=>{s.remove();nein(new Error('PDF-Baustein konnte nicht geladen werden'))};document.head.appendChild(s)});
async function rpDaten(c,ym){const v=rpVor(ym);let R=[];
  if(!LIVE)R=((S.metaDemo||{}).tage||[]).filter(x=>x.client_id===c.id&&x.tag>=v+'-01'&&x.tag<=rpEnde(ym));
  else{for(let i=0;;i+=1000){const {data,error}=await sb.from('meta_summen_tage').select('kampagne_id,tag,name,ausgaben,impressionen,klicks,ergebnisse,ergebnis_art').eq('client_id',c.id).gte('tag',v+'-01').lte('tag',rpEnde(ym)).order('tag').order('kampagne_id').range(i,i+999);if(error)throw error;R=R.concat(data);if(data.length<1000)break}
    // „Nur Kampagnen ab …“ gilt auch im Report
    if(c.metaAb&&R.length){const ids=[...new Set(R.map(x=>x.kampagne_id))],{data,error}=await sb.from('meta_summen_tage').select('kampagne_id').eq('client_id',c.id).lt('tag',c.metaAb).in('kampagne_id',ids).limit(1000);if(error)throw error;const alt=new Set(data.map(x=>x.kampagne_id));R=R.filter(x=>!alt.has(x.kampagne_id))}}
  const teil=m=>{const L=R.filter(x=>x.tag.startsWith(m)),K={};L.forEach(x=>{const k=K[x.kampagne_id]=K[x.kampagne_id]||{name:x.name,ausgaben:0,impressionen:0,klicks:0,ergebnisse:0,ergebnis_art:x.ergebnis_art};k.name=x.name||k.name;for(const f of ['ausgaben','impressionen','klicks','ergebnisse'])k[f]+=+x[f]||0;if(x.ergebnis_art)k.ergebnis_art=x.ergebnis_art});
    const A=Object.values(K).filter(k=>k.ausgaben>0).sort((a,b)=>b.ausgaben-a.ausgaben),s=mtSum(A),e=mtErg(A)[0];return {K:A,a:s.a,i:s.i,k:s.k,e:e?e.n:0,ea:e?e.a:0,art:e?e.art:''}};
  const P=S.posts.filter(p=>p.client===c.id&&!p.ad),nx=rpNach(ym);
  return {jetzt:teil(ym),vor:teil(v),live:P.filter(p=>p.status==='live'&&String(p.date).startsWith(ym)).sort((a,b)=>a.date.localeCompare(b.date)),plan:P.filter(p=>String(p.date).startsWith(nx)&&p.status!=='konzept').sort((a,b)=>a.date.localeCompare(b.date)),
    kamp:S.camps.filter(k=>k.client===c.id&&['freigegeben','aktiv','freigabe'].includes(k.status)&&(k.start||'')<=rpEnde(nx)&&(k.end||'9')>=nx+'-01')}}
const rpPr=(a,b)=>b?Math.round((a-b)/b*100):null,rpMon=ym=>ymLabel(ym).split(' ')[0];
function rpText(ym,d){const j=d.jetzt,v=d.vor,T=[];
  if(j.a){T.push(`Im ${rpMon(ym)} haben wir ${mtE(j.a)} in Werbung investiert${j.e?` und damit ${mtN(j.e)} ${j.art} erreicht, im Schnitt um ${mtE(j.ea/j.e)}`:''}.`);
    if(v.e&&j.e&&v.art===j.art){const p=rpPr(j.ea/j.e,v.ea/v.e);T.push(Math.abs(p)<5?`Die Kosten pro Ergebnis sind damit etwa gleich wie im ${rpMon(rpVor(ym))}.`:`Ein Ergebnis hat ${Math.abs(p)} % ${p<0?'weniger':'mehr'} gekostet als im ${rpMon(rpVor(ym))}.`)}}
  if(d.live.length)T.push(`Auf Social Media sind ${d.live.length===1?'1 Beitrag':d.live.length+' Beiträge'} erschienen.`);
  return T.join(' ')||`Im ${rpMon(ym)} lief keine Werbung und es ist kein Beitrag erschienen.`}
function rpSchritte(ym,d){const n=d.plan.length,m=rpMon(rpNach(ym));return [n?`Für ${m} ${n===1?'ist 1 Beitrag':'sind '+n+' Beiträge'} geplant.`:'',d.kamp.length?`${d.kamp.length===1?'Die Kampagne':'Die Kampagnen'} ${d.kamp.map(k=>'„'+k.name+'“').join(', ')} ${d.kamp.length===1?'läuft':'laufen'} im ${m}.`:''].filter(Boolean).join(' ')}

// Bild als JPG in fester Größe, auf deckendem Hintergrund
const rpZ=n=>mtN(n).replace(/[\u00a0\u202f ]/g,'.');
const rpBild=(u,w,h,bg,ganz,rund)=>new Promise(ok=>{if(!u)return ok('');const i=new Image();i.crossOrigin='anonymous';const t=setTimeout(()=>ok(''),12000);i.onerror=()=>{clearTimeout(t);ok('')};i.onload=()=>{clearTimeout(t);try{const k=document.createElement('canvas');k.width=w;k.height=h;const x=k.getContext('2d');if(rund){x.fillStyle='#141416';x.fillRect(0,0,w,h);x.beginPath();x.roundRect(0,0,w,h,rund);x.clip()}x.fillStyle=bg||'#ededed';x.fillRect(0,0,w,h);const iw=i.naturalWidth||w,ih=i.naturalHeight||h,f=ganz?Math.min(w*.8/iw,h*.8/ih):Math.max(w/iw,h/ih);x.drawImage(i,(w-iw*f)/2,(h-ih*f)/2,iw*f,ih*f);ok(k.toDataURL('image/jpeg',.86))}catch(e){ok('')}};i.src=u});

async function rpPdf(c,ym,d,txt){await Promise.all([rpSkript('vendor/jspdf.js'),rpSkript('vendor/schrift.js')]);
  const P=new window.jspdf.jsPDF({unit:'mm',format:'a4',compress:true}),W=210,R=16,B=W-2*R;for(const w of ['400','600']){P.addFileToVFS('it'+w+'.ttf',window.WM_SCHRIFT[w]);P.addFont('it'+w+'.ttf','IT',w==='600'?'bold':'normal')}
  P.setProperties({title:`Monatsreport ${ymLabel(ym)} · ${c.name}`,author:'WEMEDIA GmbH'});P.setLanguage('de-AT');
  const f=(g,s,col)=>{P.setFont('IT',g?'bold':'normal');P.setFontSize(s);P.setTextColor(col||'#141416')},t=(x,y,s,o)=>P.text(String(s).replace(/[\u202f\u2009]/g,'\u00a0'),x,y,o),box=(x,y,w,h,r,col)=>{P.setFillColor(col);P.roundedRect(x,y,w,h,r,r,'F')},kurz=(s,w)=>{s=String(s);if(P.getTextWidth(s)<=w)return s;while(s.length>1&&P.getTextWidth(s+'…')>w)s=s.slice(0,-1);return s.trimEnd()+'…'};
  const j=d.jetzt,v=d.vor,vm=rpMon(rpVor(ym));let y;
  // Kopf
  P.setFillColor('#141416');P.rect(0,0,W,66,'F');const ic=await rpBild('icon.png',160,160,'#141416',true);if(ic)P.addImage(ic,'JPEG',R-1.5,13,12,12);f(1,11,'#ffffff');t(R+12,20.5,'WEMEDIA');
  const lg=cliLogo(c);const li=lg?await rpBild(lg.src,420,420,lg.voll?'#141416':'#ffffff',!lg.voll,66):'';if(li)P.addImage(li,'JPEG',W-R-30,16,30,30);
  f(1,27,'#ffffff');t(R,46,'Monatsreport '+ymLabel(ym));f(0,13,'#c9c8d0');t(R,55,c.name);
  y=80;f(1,14);t(R,y,'Das Wichtigste');y+=7;f(0,11,'#2b2b30');const L=P.splitTextToSize(txt.t,B);P.text(L,R,y,{lineHeightFactor:1.45});y+=L.length*5.7+6;
  const seite=h=>{if(y+h>280){P.addPage();y=24}};
  if(j.a){f(1,14);t(R,y+2,'Werbung auf Facebook und Instagram');y+=8;
    const ctr=j.i?j.k/j.i*100:0,vc=v.i?v.k/v.i*100:0,kp=j.e?j.ea/j.e:0,vk=v.e?v.ea/v.e:0,gl=v.art===j.art;
    const KZ=[['Ausgaben',mtE(j.a),rpPr(j.a,v.a),0],['Einblendungen',rpZ(j.i),rpPr(j.i,v.i),1],['Klicks',rpZ(j.k),rpPr(j.k,v.k),1],['Klickrate',ctr.toLocaleString('de-AT',{maximumFractionDigits:2})+' %',rpPr(ctr,vc),1],[j.art||'Ergebnisse',rpZ(j.e),gl?rpPr(j.e,v.e):null,1],['Kosten pro Ergebnis',j.e?mtE(kp):'–',gl&&j.e?rpPr(kp,vk):null,-1]],kw=(B-8)/3;
    KZ.forEach((k,i)=>{const x=R+(i%3)*(kw+4),yy=y+Math.floor(i/3)*31;box(x,yy,kw,27,4,'#f3f3f3');f(0,9.5,'#6b6b6b');t(x+5,yy+7.5,kurz(k[0],kw-10));f(1,18);t(x+5,yy+16.5,k[1]);if(k[2]!=null&&isFinite(k[2])){const g=k[3]?k[2]*k[3]>0:null;f(0,9,k[2]===0||g===null?'#6b6b6b':g?'#1f7a45':'#b03a3a');t(x+5,yy+22.5,`${k[2]>0?'+':k[2]<0?'−':'±'}${Math.abs(k[2])} % zu ${vm}`)}});
    y+=68;const Z=j.K.slice(0,10),sp=[R+4,R+98,R+126,R+150,R+B-4];seite(16+Z.length*9);f(1,14);t(R,y,'Kampagnen');y+=5;box(R,y,B,8,2,'#141416');f(1,9,'#ffffff');t(sp[0],y+5.4,'Name');['Ausgaben','Klicks','Ergebnisse','pro Ergebnis'].forEach((s,i)=>t(sp[i+1],y+5.4,s,{align:'right'}));y+=8;
    Z.forEach((k,i)=>{if(i%2)box(R,y,B,9,0,'#f7f7f7');f(0,9.5);t(sp[0],y+5.9,kurz(k.name||'Ohne Namen',66));[mtE(k.ausgaben),rpZ(k.klicks),rpZ(k.ergebnisse),k.ergebnisse?mtE(k.ausgaben/k.ergebnisse):'–'].forEach((s,q)=>t(sp[q+1],y+5.9,s,{align:'right'}));y+=9});y+=10}
  if(d.live.length){const n=Math.min(d.live.length,12),sw=(B-5*4)/6,sh=sw*1.25,re=Math.ceil(n/6);seite(22+re*(sh+11));const G={};d.live.forEach(p=>{const a=(SL_FMT.find(x=>x[0]===p.type)||[0,p.type])[1];G[a]=(G[a]||0)+1});
    f(1,14);t(R,y,'Veröffentlichte Beiträge');f(0,10,'#6b6b6b');t(R,y+6,`${d.live.length} im ${rpMon(ym)}: ${Object.entries(G).map(([a,m])=>`${m} × ${a}`).join(', ')}`);y+=11;
    const I=await Promise.all(d.live.slice(0,n).map(p=>rpBild(postImg(p),320,400)));d.live.slice(0,n).forEach((p,i)=>{const x=R+(i%6)*(sw+4),yy=y+Math.floor(i/6)*(sh+11);if(I[i])P.addImage(I[i],'JPEG',x,yy,sw,sh);else box(x,yy,sw,sh,2,'#ededed');f(0,8,'#6b6b6b');t(x,yy+sh+4.2,dDE(p.date))});y+=re*(sh+11)+4;if(d.live.length>n){f(0,9,'#6b6b6b');t(R,y,`und ${d.live.length-n} weitere`);y+=6}y+=4}
  const S2=txt.n?P.setFont('IT','normal')&&(P.setFontSize(11),P.splitTextToSize(txt.n,B-14)):[];const pl=d.plan.slice(0,8);
  if(S2.length||pl.length){seite(26+S2.length*5.7+Math.ceil(pl.length/2)*6.5);const h=18+S2.length*5.7+(pl.length?Math.ceil(pl.length/2)*6.5+5:0);box(R,y,B,h,5,'#eef9cf');f(1,14);t(R+7,y+10,'So geht es weiter');let q=y+17;if(S2.length){f(0,11,'#2b2b30');P.text(S2,R+7,q,{lineHeightFactor:1.45});q+=S2.length*5.7+3}
    pl.forEach((p,i)=>{const x=R+7+(i%2)*(B/2-3),yy=q+Math.floor(i/2)*6.5+1;f(1,9.5);t(x,yy,dDE(p.date));f(0,9.5,'#2b2b30');t(x+17,yy,kurz(p.title,B/2-30))});y+=h}
  const N=P.getNumberOfPages();for(let i=1;i<=N;i++){P.setPage(i);f(0,8.5,'#8a8a92');t(R,289,'WEMEDIA GmbH · wemedia.at');t(W-R,289,`Seite ${i} von ${N}`,{align:'right'})}
  return P.output('blob')}

const rpName=()=>`Monatsreport ${RP.c.name.replace(/[^\p{L}\d ._-]+/gu,' ').trim()} ${ymLabel(RP.ym)}.pdf`;
async function rpAuf(c,ym){RP={c,ym};$('#rp-t').textContent=`Report ${ymLabel(ym)}`;$('#rp-k').textContent=c.name;$('#rp-err').textContent='';$('#rp-t1').value=$('#rp-t2').value='';$('#rp-ok').checked=ym<TODAY.slice(0,7);$('#rp-ok').closest('label').hidden=ym>=TODAY.slice(0,7);$('#rp-pdf').innerHTML='<p>Wird zusammengestellt …</p>';$('#rp-los').disabled=true;$('#m-rep').classList.add('open');$('#scrim').classList.add('open');const ich=RP;
  try{const d=await rpDaten(c,ym);if(RP!==ich)return;RP.d=d;const g=(c.rep||{})[ym]||{};$('#rp-t1').value=g.t||rpText(ym,d);$('#rp-t2').value=g.n!==undefined?g.n:rpSchritte(ym,d);await rpZeig()}catch(e){if(RP===ich){$('#rp-pdf').innerHTML='';$('#rp-err').textContent='Hat nicht geklappt: '+(e.message||e)}}}
let rpT=0;async function rpZeig(){const ich=RP,b=await rpPdf(RP.c,RP.ym,RP.d,{t:$('#rp-t1').value.trim(),n:$('#rp-t2').value.trim()});if(RP!==ich)return;if(RP.url)URL.revokeObjectURL(RP.url);RP.url=URL.createObjectURL(b);RP.blob=b;$('#rp-los').disabled=false;$('#rp-pdf').innerHTML=matchMedia('(max-width:860px)').matches?`<a class="btn" href="${RP.url}" target="_blank" rel="noopener">Vorschau öffnen</a>`:`<iframe title="Vorschau" src="${RP.url}#toolbar=0&navpanes=0&view=FitH"></iframe>`}
function rpMerk(){const c=RP.c,t=$('#rp-t1').value.trim(),n=$('#rp-t2').value.trim();c.rep={...(c.rep||{}),[RP.ym]:{t,n}};save()}
document.addEventListener('input',e=>{if(e.target.id==='rp-t1'||e.target.id==='rp-t2'){$('#rp-los').disabled=true;clearTimeout(rpT);rpT=setTimeout(()=>RP&&RP.d&&rpZeig().catch(x=>{$('#rp-err').textContent=x.message}),900)}});
document.addEventListener('click',e=>{const a=e.target.closest('[data-rpauf]');if(a){const [c,ym]=a.dataset.rpauf.split(':');if(cl(+c))rpAuf(cl(+c),ym||$('#rp-mon').value);return}
  if(e.target.closest('#rp-los')&&RP&&RP.blob){rpMerk();const l=document.createElement('a');l.href=RP.url;l.download=rpName();l.click();const c=RP.c;if($('#rp-ok').checked&&RP.ym<TODAY.slice(0,7)&&!(c.reports||{})[RP.ym]){c.reports={...(c.reports||{}),[RP.ym]:{by:me().user.name,at:TODAY}};save()}close();rAll();updateBell();toast('PDF gespeichert')}});
