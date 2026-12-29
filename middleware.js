// WEMEDIA · Anmeldung (Vercel Routing Middleware)
// Eine einzige Maske für alle: E-Mail und persönliches Passwort (Supabase). Danach ist die Seite 30 Tage offen.
// Ohne Anmeldung wird nur die Maske ausgeliefert, nicht das Cockpit.
export const config = { matcher: '/((?!favicon\\.png|icon\\.png|icon-green\\.png|wordmark\\.png|robots\\.txt|supabase\\.js|projekte\\.js|projekte\\.css|iso\\.js).*)' };

const SB = 'https://cviwmdvgafkvsdwjmcuv.supabase.co';
const SB_KEY = 'sb_publishable_Gi4ML9abkbhNSrSdhg5qBw_xqON8RMv'; // öffentlicher Schlüssel, steht auch in index.html
// Öffentlicher Prüfschlüssel der Datenbank-Anmeldung (…/auth/v1/.well-known/jwks.json). Wird er getauscht, lädt pruefe() den neuen nach.
let JWKS = [{ kty: 'EC', crv: 'P-256', alg: 'ES256', kid: '247b807c-cd25-4995-be18-7fa889273d41', x: 'qIRneRpcaEVg9APHoyBpbVp_B-0eTL5qNkptupY4E2o', y: '-DlK6mmulEb5rb4WJ5elkKo-qm9KfwMQB8XlD5iQnSM' }];
let jwksAm = 0;
const COOKIE = 'wm_sitzung';
const TAGE = 30; // so lange öffnet sich die Seite ohne neue Anmeldung; an Daten kommt man nur mit gültiger Sitzung in der Datenbank

const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function schluessel(kid) {
  let k = JWKS.find((x) => x.kid === kid);
  if (!k && Date.now() - jwksAm > 60000) {
    jwksAm = Date.now();
    try { const r = await fetch(SB + '/auth/v1/.well-known/jwks.json'); const j = await r.json(); if (Array.isArray(j.keys) && j.keys.length) JWKS = j.keys; } catch { /* alter Stand bleibt */ }
    k = JWKS.find((x) => x.kid === kid);
  }
  return k && k.kty === 'EC' ? crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: k.x, y: k.y }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']) : null;
}
// Echt unterschrieben von unserer Datenbank? frisch=true verlangt zusätzlich, dass die Sitzung gerade gültig ist
async function pruefe(t, frisch) {
  try {
    if (!t || t.length > 6000) return null;
    const [h, p, s, x] = t.split('.');
    if (!s || x !== undefined) return null;
    const kopf = JSON.parse(new TextDecoder().decode(b64(h))), d = JSON.parse(new TextDecoder().decode(b64(p))), jetzt = Date.now() / 1000;
    if (kopf.alg !== 'ES256' || d.iss !== SB + '/auth/v1' || d.role !== 'authenticated' || !d.sub) return null;
    if (frisch ? !(d.exp > jetzt) : !(d.iat > jetzt - TAGE * 86400)) return null;
    const k = await schluessel(kopf.kid);
    return k && (await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, b64(s), new TextEncoder().encode(h + '.' + p))) ? d : null;
  } catch { return null; }
}
const pass = () => new Response(null, { headers: { 'x-middleware-next': '1' } });
function readCookie(req) {
  const m = (req.headers.get('cookie') || '').match(new RegExp('(?:^|;\\s*)' + COOKIE + '=([^;]+)'));
  return m ? m[1] : '';
}
const datenbank = (pfad, t, init = {}) => fetch(SB + '/rest/v1/' + pfad, { ...init, headers: { apikey: SB_KEY, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' } });
const TEAM = ['admin', 'sales', 'smm', 'grafik', 'performance'];
const cookie = (v, age) => `${COOKIE}=${v}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Lax`;
// das alte Team-Passwort-Cookie gleich mit entfernen
const ALT = 'wm_auth=; Path=/; Max-Age=0; Secure; SameSite=None; Partitioned';
const antwort = (b, status, c) => { const h = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); if (c) { h.append('Set-Cookie', c); h.append('Set-Cookie', ALT); } return new Response(JSON.stringify(b), { status, headers: h }); };

// Öffentlich für Kunden: Freigabe-Seite (/kunde) und Onboarding-Fragebogen (?onboarding=…)
function isPublic(url) {
  if (url.searchParams.has('onboarding')) return true;
  // Freigabe-Seite für Kunden: enthält selbst keine Daten, die kommen erst mit dem Schlüssel aus dem Link
  return url.pathname === '/kunde' || url.pathname === '/kunde.html';
}

function maske() {
  const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Anmelden · WEMEDIA Cockpit</title><link rel="icon" href="/favicon.png">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500;600;700&display=swap">
<style>*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:20px;font-family:"Inter Tight",system-ui,sans-serif;color:#fff;background:radial-gradient(800px 380px at 90% -10%,#cefb5633,transparent 60%),linear-gradient(135deg,#1c1c1c,#141414 60%,#0e0e0e)}
body::before{content:"";position:fixed;inset:0;pointer-events:none;background-image:repeating-linear-gradient(0deg,#cefb5626 0 1px,transparent 1px 36px),repeating-linear-gradient(90deg,#cefb5626 0 1px,transparent 1px 36px);-webkit-mask-image:radial-gradient(60% 70% at 70% 10%,#000,transparent 75%);mask-image:radial-gradient(60% 70% at 70% 10%,#000,transparent 75%)}
.box{position:relative;width:min(430px,100%);background:#ffffff0f;border:1px solid #ffffff1f;border-radius:28px;padding:34px 30px;backdrop-filter:blur(8px)}
.brand{display:flex;align-items:center;gap:11px;font-weight:700;letter-spacing:.08em;margin-bottom:28px}.brand img{width:36px;height:36px}.brand small{display:block;font-size:10px;letter-spacing:.14em;color:#ffffff8c;font-weight:600;margin-top:2px}
h1{font-size:28px;margin:0 0 8px;letter-spacing:-.02em}p{margin:0 0 22px;color:#ffffffbf;font-size:15px;line-height:1.5}p b{color:#fff}
label{display:block;font-size:13px;font-weight:600;color:#ffffffbf;margin:0 0 6px}.f{margin-bottom:14px;position:relative}
input{width:100%;height:50px;border-radius:15px;border:1px solid #ffffff2e;background:#ffffff14;color:#fff;font:inherit;font-size:16px;padding:0 16px;outline:0}input:focus-visible{border-color:#cefb56;box-shadow:0 0 0 3px #cefb5633}.pw input{padding-right:92px}
input:-webkit-autofill{-webkit-text-fill-color:#fff;box-shadow:0 0 0 60px #2b2b2b inset}
.auge{position:absolute;right:6px;bottom:6px;height:38px;width:auto;margin:0;padding:0 12px;background:transparent;color:#ffffffbf;font-size:13px;font-weight:600;border-radius:11px}.auge:hover{background:#ffffff1a}
button{margin-top:6px;width:100%;height:50px;border:0;border-radius:99px;background:#cefb56;color:#141414;font:inherit;font-weight:700;font-size:16px;cursor:pointer}button:hover{background:#c2f23c}button:disabled{opacity:.6;cursor:default}button:focus-visible{outline:2px solid #fff;outline-offset:2px}
.link{background:none;color:#ffffffbf;font-weight:500;font-size:14px;height:auto;padding:12px 0 0;margin:6px 0 0}.link:hover{background:none;color:#fff;text-decoration:underline}
.err{background:#fde9e9;color:#a82626;border-radius:13px;padding:11px 14px;font-size:14px;font-weight:600;margin-bottom:16px;line-height:1.4}</style></head>
<body><main class="box"><div class="brand"><img src="/icon.png" alt=""><span>WEMEDIA<small>COCKPIT</small></span></div><div id="in"><p>Einen Moment …</p></div><noscript><p>Bitte JavaScript einschalten.</p></noscript></main>
<script src="/supabase.js"></script>
<script>
var sb=supabase.createClient('${SB}','${SB_KEY}',{auth:{flowType:'pkce',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}}),I=document.getElementById('in'),mail='';
try{mail=localStorage.getItem('wm-mail')||''}catch(e){}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function q(s){return document.querySelector(s)}
function fehler(t){var e=q('#err');e.textContent=t;e.hidden=!t}
var ERR='<div class="err" id="err" role="alert" hidden></div>';
function pwFeld(id,l,ac){return '<div class="f pw"><label for="'+id+'">'+l+'</label><input id="'+id+'" type="password" autocomplete="'+ac+'" required><button type="button" class="auge" data-a="'+id+'">Zeigen</button></div>'}
document.addEventListener('click',function(e){var a=e.target.closest('[data-a]');if(a){var f=q('#'+a.dataset.a),z=f.type==='password';f.type=z?'text':'password';a.textContent=z?'Verbergen':'Zeigen'}});
// Seite freischalten: Die Sitzung wird geprüft, dann lädt das Cockpit
async function frei(){var s=(await sb.auth.getSession()).data.session;if(!s)return login();
  var r;try{r=await fetch('/__login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:s.access_token})})}catch(e){login();fehler('Keine Verbindung. Bitte nochmal versuchen.');return}
  if(r.ok){try{localStorage.setItem('wm-mail',s.user.email)}catch(e){}
    var n=0;try{n=+sessionStorage.getItem('wm-n')||0;sessionStorage.setItem('wm-n',n+1)}catch(e){}
    if(n>3){try{sessionStorage.removeItem('wm-n')}catch(e){}login();fehler('Der Browser speichert die Anmeldung nicht. Bitte Cookies für diese Seite erlauben.');return}
    location.reload();return}
  if(r.status===403){await sb.auth.signOut();login();fehler('Für diese E-Mail gibt es noch keinen Zugang. Bitte bei Camillo melden.');return}
  if(r.status===401)await sb.auth.signOut({scope:'local'});login();if(r.status!==401)fehler('Das hat nicht geklappt. Bitte nochmal versuchen.')}
function login(){I.innerHTML='<form id="f"><h1>Anmelden</h1><p>Mit deiner E-Mail-Adresse und deinem Passwort.</p>'+ERR+'<div class="f"><label for="m">E-Mail</label><input id="m" name="email" type="email" autocomplete="username" required value="'+esc(mail)+'"></div>'+pwFeld('p','Passwort','current-password')+'<button id="los">Anmelden</button><button type="button" class="link" id="verg">Passwort vergessen oder noch keines?</button></form>';
  q(mail?'#p':'#m').focus();q('#verg').onclick=function(){mail=q('#m').value.trim();vergessen()};
  q('#f').onsubmit=async function(e){e.preventDefault();mail=q('#m').value.trim();var b=q('#los');b.disabled=true;b.textContent='Wird angemeldet …';fehler('');
    var r=await sb.auth.signInWithPassword({email:mail,password:q('#p').value});
    if(r.error){b.disabled=false;b.textContent='Anmelden';fehler(/invalid/i.test(r.error.message)?'E-Mail oder Passwort stimmt nicht.':r.error.status===429?'Zu viele Versuche. Bitte kurz warten.':'Das hat nicht geklappt. Bitte nochmal versuchen.');return}frei()}}
function vergessen(){I.innerHTML='<form id="f"><h1>Passwort festlegen</h1><p>Du bekommst einen Link per E-Mail. Damit legst du dein Passwort fest und bist gleich angemeldet.</p>'+ERR+'<div class="f"><label for="m">E-Mail</label><input id="m" type="email" autocomplete="username" required value="'+esc(mail)+'"></div><button id="los">Link schicken</button><button type="button" class="link" id="zur">Zurück zur Anmeldung</button></form>';
  q('#m').focus();q('#zur').onclick=login;q('#f').onsubmit=async function(e){e.preventDefault();mail=q('#m').value.trim();var b=q('#los');b.disabled=true;b.textContent='Wird geschickt …';fehler('');
    var r=await sb.functions.invoke('login-link',{body:{email:mail}});if(r.error){var t='Das hat nicht geklappt. Bitte nochmal versuchen.';try{t=(await r.error.context.json()).error||t}catch(x){}b.disabled=false;b.textContent='Link schicken';fehler(t);return}
    I.innerHTML='<h1>Mail ist unterwegs</h1><p>Öffne den Link in der E-Mail an <b>'+esc(mail)+'</b>. Kommt nichts an, schau im Spam nach oder frag Camillo, ob diese Adresse hinterlegt ist.</p><button id="zur">Zurück zur Anmeldung</button>';q('#zur').onclick=login}}
// Link aus der E-Mail: erst nach dem Klick einlösen, damit Mail-Programme ihn nicht verbrauchen
function ausMail(art,code){I.innerHTML='<h1>Willkommen</h1><p>Lege jetzt dein Passwort fest. Damit meldest du dich ab sofort an.</p><button id="los">Weiter</button>';
  q('#los').onclick=async function(){this.disabled=true;var r=await sb.auth.verifyOtp({token_hash:code,type:art});history.replaceState(null,'',location.pathname);if(r.error){vergessen();fehler('Der Link ist abgelaufen oder schon benutzt. Hier bekommst du einen neuen.');return}mail=r.data.user.email;neu()}}
function neu(){I.innerHTML='<form id="f"><h1>Dein Passwort</h1><p>Für <b>'+esc(mail)+'</b>. Mindestens 10 Zeichen.</p>'+ERR+'<input type="email" autocomplete="username" value="'+esc(mail)+'" hidden>'+pwFeld('p','Neues Passwort','new-password')+'<button id="los">Speichern und anmelden</button></form>';q('#p').focus();
  q('#f').onsubmit=async function(e){e.preventDefault();var p=q('#p').value,b=q('#los');if(p.length<10){fehler('Bitte mindestens 10 Zeichen.');return}b.disabled=true;b.textContent='Wird gespeichert …';fehler('');
    var r=await sb.auth.updateUser({password:p});if(r.error&&r.error.code!=='same_password'){b.disabled=false;b.textContent='Speichern und anmelden';fehler(r.error.code==='weak_password'?'Dieses Passwort ist zu einfach. Bitte ein anderes nehmen.':'Das hat nicht geklappt. Bitte nochmal versuchen.');return}frei()}}
var lk=location.hash.match(/^#anmelden\\/(magiclink|signup|invite|recovery)\\/([\\w-]+)$/);
if(lk)ausMail(lk[1],lk[2]);else frei();
</script></body></html>`;
  return new Response(html, { status: 401, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'X-Frame-Options': 'DENY' } });
}

export default async function middleware(req) {
  const url = new URL(req.url);

  // Nur eine Adresse: sonst braucht jede Adresse ihre eigene Anmeldung (Pfad und Login-Code bleiben erhalten)
  if (url.hostname === 'wemedia-cockpit-dashboard.vercel.app' && (req.method === 'GET' || req.method === 'HEAD'))
    return new Response(null, { status: 307, headers: { Location: 'https://dashboard.wemedia.at' + url.pathname + url.search, 'Cache-Control': 'no-store' } });

  if (url.pathname === '/__logout') return antwort({ ok: true }, 200, cookie('', 0));

  if (req.method === 'POST' && url.pathname === '/__login') {
    const { token } = await req.json().catch(() => ({}));
    const d = await pruefe(String(token || ''), true);
    if (!d) return antwort({ error: 'Nicht angemeldet' }, 401, cookie('', 0));
    const r = await datenbank('profiles?select=role&id=eq.' + encodeURIComponent(d.sub), token).catch(() => null);
    if (!r || !r.ok) return antwort({ error: 'Datenbank nicht erreichbar' }, r && r.status === 401 ? 401 : 502);
    const [p] = await r.json();
    if (!p || !TEAM.includes(p.role)) return antwort({ error: 'Kein Zugang' }, 403, cookie('', 0));
    return antwort({ ok: true }, 200, cookie(token, TAGE * 86400));
  }

  if (isPublic(url)) return pass();
  if (await pruefe(readCookie(req), false)) return pass();
  // Bilder, Skripte und Daten bekommen keine Maske, nur ein Nein
  if (/\.(js|css|json|jpg|jpeg|png|webp|svg|md|sql|ts|toml)$/i.test(url.pathname)) return antwort({ error: 'Nicht angemeldet' }, 401);
  return maske();
}
