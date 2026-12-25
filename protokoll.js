// Protokoll-Editor: Werkzeugleiste, automatische Gliederung beim Einfügen, sichere Anzeige.
// Ein Text ist intern eine Liste von Blöcken: {k:'h',l:3|4,r}, {k:'p',r}, {k:'li',o,d,r}, {k:'t',z:[[r]]}; r = Textstücke {t,b,i,u,s,m,g,a}
// Gespeichert wird m.h (nur erlaubte Tags, aus Blöcken neu erzeugt) und m.x (reiner Text für Suche und Agenten).
const PR=(()=>{
  const E=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const GR={s:'fs-s',l:'fs-l',xl:'fs-xl'},WEG=/^(SCRIPT|STYLE|HEAD|TITLE|META|LINK|SVG|IMG|VIDEO|AUDIO|IFRAME|OBJECT|TEMPLATE|NOSCRIPT|BUTTON|SELECT|INPUT|TEXTAREA)$/;
  const BLOCK=/^(P|DIV|H[1-6]|UL|OL|LI|TABLE|TR|BLOCKQUOTE|PRE|SECTION|ARTICLE|HEADER|FOOTER|MAIN|HR|DL|DT|DD|FIGURE|ASIDE|NAV|BODY)$/;
  const tx=r=>r.map(x=>x.t).join(''),url=u=>/^(https?:\/\/|mailto:)/i.test(String(u||'').trim())?String(u).trim():'';
  const putz=r=>{const o=[];r.forEach(x=>{if(!x.t)return;const v=o[o.length-1];if(v&&'bisumga'.split('').every(k=>(v[k]||'')===(x[k]||'')))v.t+=x.t;else o.push({...x})});
    o.forEach((x,i)=>{x.t=x.t.replace(/[\u2060\u200b\ufeff]/g,'').replace(/\u00a0/g,' ').replace(/[ \t]+/g,' ');if(!i)x.t=x.t.replace(/^\s+/,'');if(i===o.length-1)x.t=x.t.replace(/\s+$/,'')});return o.filter(x=>x.t)};
  // HTML → Blöcke. stile=true: auch Fett/Kursiv aus style-Angaben lesen (Einfügen aus Word, Google Docs, ClickUp)
  function lesen(html,stile,ed){const B=[];let cur=null,luecke=false;const doc=new DOMParser().parseFromString(String(html||''),'text/html');
    const zu=()=>{if(!cur)return;cur.r=putz(cur.r);if(cur.r.length){if(luecke)cur.gap=true;luecke=false;B.push(cur)}else if(cur.k==='p')luecke=true;cur=null};
    const auf=c=>{if(!cur)cur=c.h?{k:'h',l:c.h,r:[]}:c.li?{k:'li',o:c.o,d:Math.max(0,c.d-1),r:[]}:{k:'p',r:[]};return cur};
    const geh=(n,c)=>{for(const x of n.childNodes){
      if(x.nodeType===3){const t=c.pre?x.data:x.data.replace(/[\n\r\t ]+/g,' ');if(!t.trim()&&!cur)continue;if(c.pre&&/\n/.test(t)){t.split('\n').forEach((z,i)=>{if(i)zu();if(z.trim())auf(c).r.push({t:z,...c.m})});continue}auf(c).r.push({t,...c.m});continue}
      if(x.nodeType!==1||WEG.test(x.tagName.toUpperCase()))continue;
      const T=x.tagName.toUpperCase(),m={...c.m},st=stile||c.ed?(x.getAttribute('style')||'').toLowerCase():'';
      if(T==='BR'){if(c.li&&cur&&cur.r.length)cur.r.push({t:' '});else{if(!cur)luecke=true;zu()}continue}
      if(T==='B'||T==='STRONG')m.b=1;if(T==='I'||T==='EM')m.i=1;if(T==='U'||T==='INS')m.u=1;if(T==='S'||T==='STRIKE'||T==='DEL')m.s=1;if(T==='MARK')m.m=1;
      if(T==='A'){const u=url(x.getAttribute('href'));if(u)m.a=u}
      if(T==='FONT'&&x.hasAttribute('size')){const z=+x.getAttribute('size');m.g=z<3?'s':z>5?'xl':z>3?'l':''}
      for(const k in GR)if(x.classList.contains(GR[k]))m.g=k;
      if(st){const w=/font-weight:\s*(\w+)/.exec(st);if(w)m.b=/bold/.test(w[1])||+w[1]>=600?1:0;if(/font-style:\s*italic/.test(st))m.i=1;if(c.ed){const g=/font-size:\s*([\d.]+)px/.exec(st);if(g)m.g=+g[1]<13.5?'s':+g[1]>21?'xl':+g[1]>=17?'l':'';if(/background(-color)?:\s*rgb\(206, 251, 86\)/.test(st))m.m=1}if(/text-decoration[^;]*underline/.test(st)&&T!=='A'&&!m.a)m.u=1;if(/text-decoration[^;]*line-through/.test(st))m.s=1}
      if(T==='TABLE'){zu();const z=[...x.querySelectorAll('tr')].map(tr=>[...tr.children].filter(q=>/^(TD|TH)$/.test(q.tagName)).map(q=>{const r=[];lesen(q.innerHTML,stile).forEach((b,i)=>{if(i)r.push({t:' '});(b.k==='t'?b.z.flat():[b.r]).forEach(y=>r.push(...y))});return putz(r)})).filter(z=>z.some(r=>r.length));
        if(z.length)(z.every(r=>r.length<2)?z.forEach(r=>B.push({k:'p',r:r[0]})):B.push({k:'t',z}));continue}
      if(T==='HR'||/^(P|DIV)$/.test(T)&&!c.li&&!x.textContent.trim()){zu();luecke=true;continue}
      if(BLOCK.test(T)){const nested=T==='P'&&c.li;if(!nested)zu();const n2={...c,m};
        if(/^H[1-6]$/.test(T)){n2.h=T==='H1'||T==='H3'&&!stile?3:4;n2.li=false}
        if(T==='UL'||T==='OL'){n2.d=(c.d||0)+1;n2.o=T==='OL';n2.li=false;n2.liste=true}
        if(T==='LI'){n2.li=true;n2.d=c.d||1;n2.h=0}
        if(T==='PRE')n2.pre=true;
        geh(x,n2);if(!nested)zu();else if(cur&&cur.r.length)cur.r.push({t:' '});continue}
      geh(x,{...c,m})}};
    geh(doc.body,{m:{},d:0,ed});zu();return B}
  // reiner Text → Blöcke (eine Zeile = ein Absatz)
  function ausText(t){const B=[];let gap=false;String(t||'').replace(/\r/g,'').split('\n').forEach(z=>{const s=z.replace(/[\u2060\u200b]/g,'').replace(/[\u00a0\t]/g,' ');if(!s.trim()){gap=true;return}B.push({k:'p',r:[{t:s.trim()}],ein:/^ */.exec(s)[0].length,gap});gap=false});return B}
  const META=/^(datum|uhrzeit|teilnehmer|ort|nächste[rs]? (call|meeting|termin)|ziel des meetings)\b/i;
  // Überschriften, Listen und „Begriff: Text“ erkennen
  function gliedern(B){B=B.map(b=>({...b,r:b.r&&b.r.map(x=>({...x}))}));const hatListe=B.some(b=>b.k==='li');let nr=0;const tiefen=[];
    // Trennlinien aus Strichen weglassen, Markdown und Aufzählungszeichen
    B=B.filter((b,i)=>{if(b.k==='p'&&/^[—–_=*\-\s]{2,}$/.test(tx(b.r))){if(B[i+1])B[i+1].gap=true;return false}return true});
    B.forEach(b=>{if(!b.r)return;if(b.r.some(x=>/\*\*[^*]+\*\*/.test(x.t)))b.r=b.r.flatMap(x=>x.t.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map(t=>/^\*\*[^*]+\*\*$/.test(t)?{...x,t:t.slice(2,-2),b:1}:{...x,t}));
      const f=b.r[0];if(!f)return;let m;
      if(b.k==='p'&&(m=/^(#{1,6})\s+/.exec(f.t))){f.t=f.t.slice(m[0].length);b.k='h';b.l=m[1].length===1?3:4}
      else if((m=/^\s*([•●▪◦‣·∙○]|[-–*→](?=\s))\s*/.exec(f.t))&&tx(b.r).length>m[0].length){f.t=f.t.slice(m[0].length);if(b.k==='p'){b.k='li';b.o=false;const e=b.ein||0;while(tiefen.length&&tiefen[tiefen.length-1]>e)tiefen.pop();if(tiefen[tiefen.length-1]!==e)tiefen.push(e);b.d=Math.min(2,tiefen.length-1)}}
      if(b.k!=='li')tiefen.length=0;b.r=putz(b.r)});
    B=B.filter(b=>b.k==='t'||b.r.length);
    // allein stehende Nummernpunkte sind Überschriften
    {const ol=b=>b&&b.k==='li'&&b.o&&!b.d;const E1=B.filter((b,i)=>ol(b)&&!ol(B[i-1])&&!ol(B[i+1])&&B[i+1]&&tx(b.r).length<90);if(E1.length>1)E1.forEach((b,i)=>{b.k='h';b.l=4;b.r.unshift({t:(i+1)+'. '})})}
    B.forEach((b,i)=>{if(b.k!=='p')return;const t=tx(b.r),n=B[i+1],v=B[i-1],voll=k=>b.r.every(x=>x[k]||!x.t.trim()),satz=/[.,;!?]$/.test(t);const kopf=()=>{b.k='h';b.l=4;b.r=putz(b.r.map(x=>({...x,b:0,u:0})));const l=b.r[b.r.length-1];l.t=l.t.replace(/:$/,'')};
      const z=/^(\d{1,2})[.)]\s*(?=[^\d\s])/.exec(t);
      if(z&&(+z[1]===1||+z[1]===nr+1)){nr=+z[1];const nt=n&&n.r?tx(n.r):'';if(t.length<90&&!satz&&n&&!new RegExp('^'+(nr+1)+'[.)]').test(nt)){b.r[0].t=b.r[0].t.replace(/^(\d{1,2}[.)])\s*/,'$1 ');kopf()}else{b.r[0].t=b.r[0].t.replace(/^\d{1,2}[.)]\s*/,'');b.r=putz(b.r);b.k='li';b.o=true;b.d=0;b.n=nr}return}
      if(META.test(t)&&/[:\d]/.test(t))return;
      if(t.length<90&&!satz&&(voll('b')||voll('u')))return kopf();
      if(t.length>4&&t.length<90&&/[A-ZÄÖÜ]{4}/.test(t)&&t===t.toUpperCase()&&!/@|https?:/i.test(t))return kopf();
      const vt=v&&v.r?tx(v.r):'';
      if(n&&t.length<62&&t.split(' ').length<8&&/^[A-ZÄÖÜ„"]/.test(t)&&!satz&&!/https?:|->|→|€|\d{2}[.:]\d{2}/.test(t)){
        if(/:$/.test(t)){b.r.forEach(x=>x.b=1);return}
        if(/: /.test(t))return;
        if(n.k==='li'||!v||b.gap||i===1&&v.k==='h'&&n.r&&tx(n.r).length>62||v.k==='li'||/[.!?:]$/.test(vt)&&n.r&&(tx(n.r).length>62||n.gap||/:/.test(tx(n.r))||/[.!?]$/.test(tx(n.r))))return kopf()}});
    // kurze Zeilen unter einer Überschrift → Aufzählung (nur wenn der Text selbst keine Listen hat)
    if(!hatListe)for(let i=1;i<B.length;i++){const dp=B[i-1].k==='p'&&/:$/.test(tx(B[i-1].r));if(B[i-1].k!=='h'&&!dp)continue;let j=i;while(j<B.length&&B[j].k==='p'&&(j===i||!B[j].gap)&&tx(B[j].r).length<=170&&!META.test(tx(B[j].r))&&!/:$/.test(tx(B[j].r)))j++;if(j-i>=(dp?2:3))for(let k=i;k<j;k++){B[k].k='li';B[k].o=false;B[k].d=0}}
    B.forEach(b=>{if(b.k!=='p'&&b.k!=='li')return;const f=b.r[0],g=b.r[1];
      if(!f.b&&!f.a){const m=/^([A-ZÄÖÜ][^:.!?\d]{1,40}):\s*(?=\S)/.exec(f.t);if(m&&m[1].trim().split(' ').length<6&&!/^\/\//.test(f.t.slice(m[0].length))){b.r=[{...f,t:m[1]+':',b:1},{...f,t:' '+f.t.slice(m[0].length)},...b.r.slice(1)]}}
      else if(f.b&&g&&!g.b&&/:$/.test(f.t)&&/^\S/.test(g.t))g.t=' '+g.t});
    B.forEach(b=>{if(b.r)b.r=b.r.flatMap(x=>x.a||!/https?:\/\//.test(x.t)?[x]:x.t.split(/(https?:\/\/[^\s<>"]+)/).filter(Boolean).map(t=>/^https?:/.test(t)?{...x,t:t.replace(/^https?:\/\/(www\.)?/,'').split('/')[0],a:t}:{...x,t}))});
    B.forEach(b=>{if(b.k==='h')b.r.forEach(x=>x.b=0);if(b.r)b.r=putz(b.r)});
    if(B[0]&&B[0].k==='h'&&B[1]&&(B[1].k==='h'||B[1].r&&META.test(tx(B[1].r))))B[0].l=3;
    return B}
  const rr=r=>r.map(x=>{let h=E(x.t);if(x.g&&GR[x.g])h=`<span class="${GR[x.g]}">${h}</span>`;if(x.m)h=`<mark>${h}</mark>`;if(x.s)h=`<s>${h}</s>`;if(x.u)h=`<u>${h}</u>`;if(x.i)h=`<i>${h}</i>`;if(x.b)h=`<b>${h}</b>`;if(x.a)h=`<a href="${E(x.a)}" target="_blank" rel="noopener noreferrer">${h}</a>`;return h}).join('');
  function html(B){let i=0;const liste=d=>{const o=!!B[i].o,n=B[i].n;let h=`<${o?'ol'+(n>1?` start="${n}"`:''):'ul'}>`;while(i<B.length&&B[i].k==='li'&&B[i].d>=d&&(B[i].d>d||!!B[i].o===o)){const b=B[i];if(b.d>d){h+=`<li class="nur">${liste(d+1)}</li>`;continue}i++;h+='<li>'+rr(b.r);if(i<B.length&&B[i].k==='li'&&B[i].d>d)h+=liste(d+1);h+='</li>'}return h+(o?'</ol>':'</ul>')};
    let h='';while(i<B.length){const b=B[i];if(b.k==='li'){h+=liste(0);continue}i++;h+=b.k==='h'?`<h${b.l}>${rr(b.r)}</h${b.l}>`:b.k==='t'?`<table><tbody>${b.z.map((z,j)=>'<tr>'+z.map(r=>j?`<td>${rr(r)}</td>`:`<th>${rr(r)}</th>`).join('')+'</tr>').join('')}</tbody></table>`:`<p>${rr(b.r)}</p>`}return h}
  const text=B=>{const R=r=>r.map(x=>x.t+(x.a&&x.a!==x.t?` (${x.a})`:'')).join('');let n=0;return B.map((b,i)=>{if(b.k==='li'&&b.o)n=b.n||n+1;else if(b.k!=='li')n=0;return b.k==='h'?(i?'\n':'')+R(b.r):b.k==='li'?'  '.repeat(b.d)+(b.o?n+'. ':'• ')+R(b.r):b.k==='t'?b.z.map(z=>z.map(R).join(' | ')).join('\n'):R(b.r)}).join('\n').trim()};
  const sauber=h=>html(lesen(h)),auto=(h,t)=>html(gliedern(h?lesen(h,true):ausText(t)));
  const zeigen=m=>m.h?sauber(m.h):auto('',m.x);
  const LEER='<h4>Besprochen</h4><p><br></p><h4>Nächste Schritte</h4><p><br></p>';
  const I=d=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const leiste=()=>`<div class="pr-bar" role="toolbar" aria-label="Text formatieren"><select data-pr="block" aria-label="Textart"><option value="p">Text</option><option value="h4">Überschrift</option><option value="h3">Titel</option></select><select data-pr="gr" aria-label="Schriftgröße"><option value="" hidden>Größe</option><option value="2">Klein</option><option value="3">Normal</option><option value="5">Groß</option><option value="6">Sehr groß</option></select><i></i>
<button type="button" data-pr="bold" title="Fett (Strg+B)"><b>F</b></button><button type="button" data-pr="italic" title="Kursiv (Strg+I)"><em>K</em></button><button type="button" data-pr="underline" title="Unterstrichen (Strg+U)"><u>U</u></button><button type="button" data-pr="mark" title="Markieren"><mark>A</mark></button><i></i>
<button type="button" data-pr="insertUnorderedList" title="Aufzählung">${I('<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>')}</button><button type="button" data-pr="insertOrderedList" title="Nummerierung">${I('<path d="M10 6h10M10 12h10M10 18h10M4 4v4M3.5 14h2l-2 4h2"/>')}</button><button type="button" data-pr="link" title="Link">${I('<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>')}</button><i></i>
<button type="button" data-pr="undo" title="Rückgängig (Strg+Z)">${I('<path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/>')}</button><button type="button" data-pr="clear" title="Formatierung entfernen">${I('<path d="M5 5h13M11 5l-3 14M14 14l6 6M20 14l-6 6"/>')}</button><button type="button" class="pr-auto" data-pr="auto" title="Überschriften und Listen automatisch erkennen">✦ Automatisch gliedern</button></div>`;
  const feld=m=>`<div class="pr-box">${leiste()}<div class="pr pr-ed" id="${m.id||'me-x'}" contenteditable="true" role="textbox" aria-multiline="true" aria-label="${m.name||'Protokoll'}" data-ph="Text schreiben oder einfügen …">${m.roh||(m.neu?LEER:zeigen(m))}</div></div>`;
  function start(box){const ed=box.querySelector('.pr-ed'),bar=box.querySelector('.pr-bar');if(!ed)return;let rg=null;const X=(c,v)=>document.execCommand(c,false,v);
    try{X('defaultParagraphSeparator','p');X('styleWithCSS',false)}catch(e){}
    // Verlauf für ganze Ersetzungen (Einfügen, Gliedern): zusätzlich zum Browser-Rückgängig
    const alt=[];const setze=h=>{alt.push(ed.innerHTML);ed.innerHTML=h||'<p><br></p>';ed._neu=ed.innerHTML};
    const merk=()=>{const s=getSelection();if(s.rangeCount&&ed.contains(s.anchorNode)){rg=s.getRangeAt(0).cloneRange();stand()}else if(!ed.isConnected)document.removeEventListener('selectionchange',merk)};
    const hin=()=>{ed.focus();if(rg&&ed.contains(rg.startContainer)){const s=getSelection();s.removeAllRanges();s.addRange(rg)}};
    const blk=()=>{let n=getSelection().anchorNode;while(n&&n!==ed&&!(n.nodeType===1&&/^(P|DIV|H3|H4|LI|TD|TH)$/.test(n.tagName)))n=n.parentNode;return n&&n!==ed&&ed.contains(n)?n:null};
    const in_=t=>{let n=getSelection().anchorNode;while(n&&n!==ed){if(n.nodeType===1&&n.tagName===t)return n;n=n.parentNode}return null};
    const stand=()=>{['bold','italic','underline','insertUnorderedList','insertOrderedList'].forEach(k=>{let a=false;try{a=document.queryCommandState(k)}catch(e){}bar.querySelector(`[data-pr="${k}"]`).classList.toggle('an',a)});bar.querySelector('[data-pr=mark]').classList.toggle('an',!!in_('MARK'));bar.querySelector('[data-pr=block]').value=in_('H3')?'h3':in_('H4')?'h4':'p'};
    document.addEventListener('selectionchange',merk);
    bar.onmousedown=e=>{if(e.target.closest('button'))e.preventDefault()};
    const tu=(k,v)=>{hin();
      if(k==='block'){if(in_('UL'))X('insertUnorderedList');if(in_('OL'))X('insertOrderedList');X('formatBlock','<'+v+'>')}
      else if(k==='gr')X('fontSize',v);
      else if(k==='mark'){const m=in_('MARK'),s=getSelection();if(m){const p=m.parentNode;while(m.firstChild)p.insertBefore(m.firstChild,m);m.remove()}else if(!s.isCollapsed&&(!s.anchorNode||blk()&&blk().contains(s.focusNode))){const r=s.getRangeAt(0),f=document.createElement('mark');f.appendChild(r.extractContents());r.insertNode(f);s.selectAllChildren(f)}else toast('Bitte Text innerhalb eines Absatzes auswählen')}
      else if(k==='link'){const a=in_('A');if(a){const r=document.createRange();r.selectNodeContents(a);const s=getSelection();s.removeAllRanges();s.addRange(r);X('unlink');return}if(getSelection().isCollapsed){toast('Bitte zuerst den Text auswählen, der zum Link werden soll');return}linkZeile()}
      else if(k==='undo'){if(alt.length&&ed.innerHTML===ed._neu){ed.innerHTML=alt.pop();ed._neu=null}else X('undo')}
      else if(k==='clear'){const lb=blk();if(lb&&getSelection().isCollapsed&&!lb.textContent.trim()){const p=document.createElement('p');p.innerHTML='<br>';if(lb.tagName==='LI')lb.innerHTML='<br>';else lb.replaceWith(p);const z=lb.isConnected?lb:p,q=document.createRange();q.setStart(z,0);const s=getSelection();s.removeAllRanges();s.addRange(q);stand();return}X('removeFormat');X('unlink');if(!in_('LI'))X('formatBlock','<p>')}
      else if(k==='auto'){const v0=ed.innerHTML,n0=html(gliedern(lesen(v0,false,true)));setze(n0);toast('Automatisch gegliedert – ↶ macht es rückgängig')}
      else X(k);stand()};
    const linkZeile=()=>{let z=box.querySelector('.pr-link');if(z)z.remove();z=document.createElement('div');z.className='pr-link';z.innerHTML='<input type="url" placeholder="https://…" aria-label="Link-Adresse"><button type="button" class="btn sm primary">Einfügen</button><button type="button" class="btn sm">Abbrechen</button>';bar.after(z);const i=z.querySelector('input'),[ok,ab]=z.querySelectorAll('button');const g=rg;i.focus();
      ok.onclick=()=>{let u=i.value.trim();if(u&&!/^[a-z]+:/i.test(u))u=/@/.test(u)&&!/\//.test(u)?'mailto:'+u:'https://'+u;if(!url(u)){toast('Bitte eine gültige Adresse eingeben');return}z.remove();rg=g;hin();X('createLink',u)};ab.onclick=()=>{z.remove();rg=g;hin()};i.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();ok.click()}if(e.key==='Escape')ab.click()}};
    bar.onclick=e=>{const b=e.target.closest('button[data-pr]');if(b)tu(b.dataset.pr)};
    bar.onchange=e=>{const s=e.target.closest('select');if(s){tu(s.dataset.pr,s.value);if(s.dataset.pr==='gr')s.value=''}};
    ed.addEventListener('paste',e=>{const c=e.clipboardData;if(!c)return;e.preventDefault();const h=c.getData('text/html'),t=c.getData('text/plain');
      if(!h&&!t.trim()){toast('Hier geht nur Text, keine Bilder');return}
      const H=/<(p|li|h[1-6]|div|br|tr)\b/i.test(h)?h:'';if(!/\n/.test(t.trim())&&!/<(li|h[1-6]|tr)\b/i.test(h)){X('insertText',t.trim());return}
      let B=gliedern(H?lesen(H,true):ausText(t));if(!B.length)B=gliedern(ausText(t));if(!B.length)return;
      const leer=ed.innerHTML===LEER||!ed.textContent.trim();if(leer){setze(html(B));ende(ed.lastElementChild)}
      else{const s=getSelection();if(!s.isCollapsed)s.getRangeAt(0).deleteContents();
        // hinter dem aktuellen Block einfügen; steht der Cursor mitten drin, wird der Block geteilt
        let top=s.anchorNode;while(top&&top!==ed&&top.parentNode!==ed)top=top.parentNode;const v0=ed.innerHTML,f=document.createElement('template');f.innerHTML=html(B);const letzt=f.content.lastElementChild;
        if(!top||top===ed)ed.appendChild(f.content);else{const r=s.getRangeAt(0).cloneRange();r.setEndAfter(top);const rest=r.extractContents();const nach=rest.textContent.trim()?rest:null;top.after(f.content);if(nach)letzt.after(nach);if(!top.textContent.trim())top.remove()}
        alt.push(v0);ed._neu=ed.innerHTML;ende(letzt)}
      stand()});
    const ende=n=>{if(!n)return;const r=document.createRange();r.selectNodeContents(n);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r);n.scrollIntoView({block:'nearest'})};
    ed.addEventListener('keydown',e=>{
      if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.key.toLowerCase()==='z'&&alt.length&&ed.innerHTML===ed._neu){e.preventDefault();tu('undo');return}
      if(e.key==='Tab'&&in_('LI')){e.preventDefault();X(e.shiftKey?'outdent':'indent');return}
      if(e.key===' '&&getSelection().isCollapsed){const b=blk();if(!b||b.tagName==='LI'||/^T/.test(b.tagName))return;const r=document.createRange();r.setStart(b,0);r.setEnd(getSelection().anchorNode,getSelection().anchorOffset);const k={'-':'insertUnorderedList','*':'insertUnorderedList','•':'insertUnorderedList','1.':'insertOrderedList','#':'h4','##':'h4'}[r.toString()];
        if(k){e.preventDefault();const s=getSelection();s.removeAllRanges();s.addRange(r);X('delete');k==='h4'?X('formatBlock','<h4>'):X(k);stand()}}});
    ed.addEventListener('drop',e=>{if(e.dataTransfer&&e.dataTransfer.files.length)e.preventDefault()});
    ed.addEventListener('click',e=>{const a=e.target.closest('a');if(a&&(e.ctrlKey||e.metaKey))window.open(a.href,'_blank','noopener')})}
  // Wert zum Speichern
  const wert=box=>{const B=lesen(box.querySelector('.pr-ed').innerHTML,false,true);return{h:html(B),x:text(B),leer:!B.some(b=>b.k==='t'||!(b.k==='h'&&/^(besprochen|nächste schritte)$/i.test(tx(b.r))))}};
  return{lesen,gliedern,ausText,html,text,sauber,auto,zeigen,feld,start,wert,LEER}})();
