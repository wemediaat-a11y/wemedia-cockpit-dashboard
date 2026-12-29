// WEMEDIA Cockpit · animierte 3D-Vektorgrafiken für die Bereichs-Kacheln und Banner
// Eigener Wemedia-Look: isometrische Szene, Blöcke mit runden Kanten aus getöntem Glas (Lichtkante, Glanz auf der
// Oberseite, durchscheinende Seiten), Symbol liegt perspektivisch auf der Oberseite, weiche Schatten.
// Die Bewegung wird je Bild aus der Zeit berechnet und läuft nur, solange die Grafik sichtbar ist.
// Einbau: <div class="iso" data-iso="admin"></div> und isoMount().
(function () {
  const LIME = '#cefb56', INK = '#141416', LAV = '#e4e4e4', PAPER = '#f4f3eb';
  const C30 = Math.cos(Math.PI / 6);
  const O = { x: 200, y: 146 };
  const P = (x, y, z) => [O.x + (x - y) * C30, O.y + (x + y) * 0.5 - z];
  const pts = (a) => a.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
  const LINE = {
    admin: 'Steuern · Freigeben · Verwalten',
    sales: 'Leads · Calls · Abschluss',
    smm: 'Planen · Freigeben · Posten',
    grafik: 'Briefing · Entwurf · Fertig',
    performance: 'Kampagnen · Ads · Reporting',
    kunde: 'Feed · Freigabe · Feedback',
    projekte: 'Aufgaben · Übergaben · Report',
    cockpit: 'Ein Login · Alle Bereiche'
  };

  /* Symbole im 24er-Raster */
  const S = {
    hub: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v6.3M12 15.2v6.3M2.5 12h6.3M15.2 12h6.3"/>',
    bars: '<path d="M5 20V11M12 20V4M19 20v-6"/>',
    insta: '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/>',
    pen: '<path d="M4 20l1.2-5.2L16 4l4 4L9.2 18.8 4 20z"/><path d="M13.5 6.5l4 4"/>',
    trend: '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    image: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="m4.5 17.5 5-5 3.5 3.5 2.5-2.5 4 4"/>',
    list: '<path d="M4 6.5l1.5 1.5L8 5.5M4 12.5l1.5 1.5L8 11.5M4 18.5l1.5 1.5L8 17.5M11.5 7H20M11.5 13H20M11.5 19H17"/>',
    chat: '<path d="M4 5h16v11H10l-6 4.5z"/><path d="M8 9h8M8 12.5h5"/>',
    euro: '<path d="M17.5 6.5A7 7 0 1 0 17.5 17.5"/><path d="M4 10.5h9M4 13.5h9"/>',
    user: '<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20.5c.8-4 3.7-6 7.5-6s6.7 2 7.5 6"/>',
    key: '<circle cx="8" cy="15.5" r="4.2"/><path d="M11 12.5l9-9M16.5 7l3 3M13.5 10l2.2 2.2"/>'
  };

  /* ---- Grundbausteine ---- */
  function shadow(u, x, y, w, d, z) {
    const c = P(x + w / 2, y + d / 2, 0), f = Math.max(0.45, 1 - z / 120);
    return `<ellipse cx="${c[0].toFixed(1)}" cy="${(c[1] + 2).toFixed(1)}" rx="${((w + d) * C30 * 0.55 * f).toFixed(1)}" ry="${((w + d) * 0.28 * f).toFixed(1)}" fill="#000" opacity="${(0.6 * f).toFixed(2)}" filter="url(#sf-${u})"/>`;
  }
  // Glas-Arten: Symbolfarbe, Lichtkante vorne, Umriss der Oberseite, Stärke des Glanzes
  const ART = {
    lime: { sy: INK, rim: 'rgba(255,255,255,.9)', edge: 'rgba(255,255,255,.45)', gl: 0.85, vl: 0.45 },
    lav: { sy: '#141416', rim: 'rgba(255,255,255,.95)', edge: 'rgba(255,255,255,.5)', gl: 0.75, vl: 0.45 },
    glas: { sy: LIME, rim: 'rgba(255,255,255,.62)', edge: 'rgba(255,255,255,.22)', gl: 0.5, vl: 0.3 },
    hell: { sy: INK, rim: '#fff', edge: 'rgba(255,255,255,.6)', gl: 0.4, vl: 0.5 }
  };
  // Farbverläufe je Glas-Art: Oberseite, linke Seite (dunkel → Kante), rechte Seite (Kante → hell)
  const TONE = {
    lime: { t: ['#f7ffc8', '#c2f038'], l: ['rgba(104,148,8,.94)', 'rgba(120,168,14,.94)', 'rgba(156,208,34,.95)'], r: ['rgba(156,208,34,.95)', 'rgba(184,232,60,.95)', 'rgba(196,240,74,.96)'] },
    lav: { t: ['#ffffff', '#dcdcdc'], l: ['rgba(120,120,120,.92)', 'rgba(135,135,135,.92)', 'rgba(165,165,165,.93)'], r: ['rgba(165,165,165,.93)', 'rgba(190,190,190,.93)', 'rgba(204,204,204,.94)'] },
    glas: { t: ['rgba(238,241,255,.36)', 'rgba(150,154,182,.13)'], l: ['rgba(9,9,13,.6)', 'rgba(22,22,28,.54)', 'rgba(86,88,104,.44)'], r: ['rgba(86,88,104,.44)', 'rgba(140,143,164,.34)', 'rgba(168,171,194,.3)'] },
    hell: { t: ['#ffffff', 'rgba(230,230,240,.88)'], l: ['rgba(96,96,110,.76)', 'rgba(112,112,126,.76)', 'rgba(160,160,174,.8)'], r: ['rgba(160,160,174,.8)', 'rgba(200,200,212,.82)', 'rgba(214,214,226,.84)'] }
  };
  const toneDefs = (u) => Object.keys(TONE).map((k) => { const c = TONE[k]; return `<linearGradient id="t-${k}-${u}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c.t[0]}"/><stop offset="1" stop-color="${c.t[1]}"/></linearGradient><linearGradient id="l-${k}-${u}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${c.l[0]}"/><stop offset=".6" stop-color="${c.l[1]}"/><stop offset="1" stop-color="${c.l[2]}"/></linearGradient><linearGradient id="r-${k}-${u}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${c.r[0]}"/><stop offset=".4" stop-color="${c.r[1]}"/><stop offset="1" stop-color="${c.r[2]}"/></linearGradient>`; }).join('');
  const f1 = (n) => n.toFixed(1);
  // Block mit runden Kanten: die Ecken sind Kreisbögen im Grundriss, in der Schrägansicht also Ellipsenbögen
  function block(u, x, y, z, w, d, h, art, sym, op) {
    art = art || 'glas';
    const a = ART[art], r = Math.min(Math.min(w, d) * 0.26, 9), rx = f1(r * 1.2247), ry = f1(r * 0.7071), T = z + h;
    const cA = [x + w - r, y + r], cB = [x + w - r, y + d - r], cC = [x + r, y + d - r], cD = [x + r, y + r];
    const q = (c, deg, zz) => { const an = (deg * Math.PI) / 180, p = P(c[0] + Math.cos(an) * r, c[1] + Math.sin(an) * r, zz); return f1(p[0]) + ' ' + f1(p[1]); };
    const arc = (c, deg, zz, sw) => `A${rx} ${ry} 0 0 ${sw} ${q(c, deg, zz)}`;
    const top = `M${q(cA, -90, T)}${arc(cA, 0, T, 1)}L${q(cB, 0, T)}${arc(cB, 90, T, 1)}L${q(cC, 90, T)}${arc(cC, 180, T, 1)}L${q(cD, 180, T)}${arc(cD, 270, T, 1)}Z`;
    const front = `M${q(cA, -45, T)}${arc(cA, 0, T, 1)}L${q(cB, 0, T)}${arc(cB, 90, T, 1)}L${q(cC, 90, T)}${arc(cC, 135, T, 1)}`;
    const right = `M${q(cA, -45, T)}${arc(cA, 0, T, 1)}L${q(cB, 0, T)}${arc(cB, 45, T, 1)}L${q(cB, 45, z)}${arc(cB, 0, z, 0)}L${q(cA, 0, z)}${arc(cA, -45, z, 0)}Z`;
    const left = `M${q(cB, 45, T)}${arc(cB, 90, T, 1)}L${q(cC, 90, T)}${arc(cC, 135, T, 1)}L${q(cC, 135, z)}${arc(cC, 90, z, 0)}L${q(cB, 90, z)}${arc(cB, 45, z, 0)}Z`;
    let o = `<g${op != null ? ` opacity="${op.toFixed(2)}"` : ''}><path d="${left}" fill="url(#l-${art}-${u})"/><path d="${right}" fill="url(#r-${art}-${u})"/>`;
    if (h >= 6) o += `<path d="${front}L${q(cC, 135, z)}${arc(cC, 90, z, 0)}L${q(cB, 90, z)}${arc(cB, 0, z, 0)}L${q(cA, 0, z)}${arc(cA, -45, z, 0)}Z" fill="url(#wv-${u})"/><path d="M${q(cB, 45, T)}L${q(cB, 45, z)}" stroke="url(#vl-${u})" stroke-width="1.3" stroke-linecap="round" opacity="${a.vl}"/>`;
    o += `<path d="${top}" fill="url(#t-${art}-${u})" stroke="${a.edge}" stroke-width=".6"/><path d="${top}" fill="url(#gl-${u})" opacity="${a.gl}"/><path d="${front}" fill="none" stroke="${a.rim}" stroke-width="1" stroke-linecap="round"/>`;
    if (sym) {
      const s = (Math.min(w, d) * 0.62) / 24, e = P(x + (w - 24 * s) / 2, y + (d - 24 * s) / 2, T);
      o += `<g transform="matrix(${(C30 * s).toFixed(4)} ${(0.5 * s).toFixed(4)} ${(-C30 * s).toFixed(4)} ${(0.5 * s).toFixed(4)} ${e[0].toFixed(2)} ${e[1].toFixed(2)}) rotate(-45 12 12)" fill="none" stroke="${a.sy}" stroke-width="${(1.35 / s).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round">${S[sym]}</g>`;
    }
    return o + '</g>';
  }
  function ball(u, x, y, z, r, art) {
    const c = P(x, y, z);
    return `<circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="${r}" fill="url(#${art === 'lav' ? 'bl' : art === 'hell' ? 'bw' : 'bk'}-${u})"/>`;
  }
  function ring(r, z, o) {
    o = o || {};
    const p = [];
    for (let i = 0; i <= 64; i++) { const a = (i / 64) * Math.PI * 2; p.push(P(Math.cos(a) * r, Math.sin(a) * r, z)); }
    return `<polyline points="${pts(p)}" fill="none" stroke="${o.c || 'rgba(255,255,255,.2)'}" stroke-width="${o.dash ? 3 : 0.9}" stroke-linecap="round"${o.dash ? ` stroke-dasharray="${o.dash}" stroke-dashoffset="${(o.off || 0).toFixed(1)}"` : ''}${o.op != null ? ` opacity="${o.op.toFixed(2)}"` : ''}/>`;
  }
  const line = (a, b, c, w, dash, op) => `<polyline points="${pts([a, b])}" fill="none" stroke="${c}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}${op != null ? ` stroke-opacity="${op}"` : ''}/>`;
  const dots = (u, t, list) => list.map((q, i) => {
    const zz = (t * 18 + i * 37) % 110, c = P(q[0], q[1], zz);
    return `<circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="${i % 2 ? 1.7 : 2.3}" fill="${i % 3 === 0 ? LIME : i % 3 === 1 ? PAPER : LAV}" opacity="${Math.sin((zz / 110) * Math.PI).toFixed(2)}"/>`;
  }).join('');

  /* ---- Szenen ---- */
  const SC = {
    /* Super-Admin: Zentrale, um die die vier Module kreisen */
    admin(u, t) {
      const z = 26 + Math.sin(t * 1.4) * 5, R = 94;
      const orb = ['bars', 'insta', 'pen', 'trend'].map((sym, i) => {
        const a = t * 0.32 + (i * Math.PI) / 2 + 0.6, x = Math.cos(a) * R, y = Math.sin(a) * R;
        return { sym, x, y, zz: 34 + Math.sin(t * 1.8 + i) * 4, deep: x + y, art: i === 1 ? 'lav' : 'glas' };
      });
      const small = (o) => shadow(u, o.x - 14, o.y - 14, 28, 28, o.zz) + line(P(0, 0, z + 18), P(o.x, o.y, o.zz + 8), LIME, 0.9, '2 3', 0.4) + block(u, o.x - 14, o.y - 14, o.zz, 28, 28, 8, o.art, o.sym);
      return ring(R, 34) + ring(118, 0, { c: LIME, dash: '0.1 9', off: -t * 10, op: 0.7 }) + orb.filter((o) => o.deep < 0).map(small).join('') +
        shadow(u, -28, -28, 56, 56, z) + block(u, -28, -28, z, 56, 56, 18, 'lime', 'hub') + orb.filter((o) => o.deep >= 0).map(small).join('');
    },
    /* Setter / Closer: Pipeline als Treppe, ein Lead springt Stufe für Stufe bis zum Abschluss */
    sales(u, t) {
      const xs = [-70, -38, -6, 26], hs = [10, 21, 33, 46], W = 28, D = 44;
      const p = (t * 0.28) % 1, n = p * 5, i = Math.min(4, Math.floor(n)), f = n - Math.floor(n);
      const sx = (j) => (j < 0 ? -112 : xs[j] + W / 2), sz = (j) => (j < 0 ? 0 : hs[j]);
      let bx, bz, op = 1;
      if (i < 4) { const e = f * f * (3 - 2 * f); bx = sx(i - 1) + (sx(i) - sx(i - 1)) * e; bz = sz(i - 1) + (sz(i) - sz(i - 1)) * e + Math.sin(f * Math.PI) * 16; op = i === 0 ? Math.min(1, f * 3) : 1; }
      else { bx = sx(3); bz = sz(3) + f * 26; op = 1 - f; }
      const hit = i === 4 ? 1 - f : 0, zf = 60 + Math.sin(t * 1.5) * 5, c = P(sx(3), 0, hs[3]);
      return ring(104, 0, { c: LIME, dash: '0.1 9', off: -t * 12, op: 0.8 }) + ring(84, 0) +
        xs.map((x, j) => block(u, x, -D / 2, 0, W, D, hs[j], j === 3 ? 'lime' : 'glas', j === 3 ? 'phone' : null)).join('') +
        (hit ? `<ellipse cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" rx="${(20 + (1 - hit) * 40).toFixed(1)}" ry="${(10 + (1 - hit) * 20).toFixed(1)}" fill="none" stroke="${LIME}" stroke-width="1.4" opacity="${hit.toFixed(2)}"/>` : '') +
        `<g opacity="${op.toFixed(2)}">${ball(u, bx, 0, bz + 6, 6, i > 2 ? 'lime' : 'hell')}</g>` +
        shadow(u, 66, -96, 30, 30, zf) + block(u, 66, -96, zf, 30, 30, 10, 'lav', 'euro') + ball(u, -100, 44, 40 + Math.sin(t * 1.7) * 6, 5, 'lav');
    },
    /* Social Media: Raster aus Beiträgen, die nacheinander „live“ gehen */
    smm(u, t) {
      const z = 40 + Math.sin(t * 1.2) * 5, cells = [];
      for (let gx = -1; gx <= 1; gx++) for (let gy = -1; gy <= 1; gy++) if (gx || gy) cells.push({ gx, gy, i: cells.length });
      cells.sort((a, b) => a.gx + a.gy - (b.gx + b.gy));
      const cell = (c) => { const ph = (t * 0.45 + c.i / 8) % 1, up = Math.max(0, Math.sin(ph * Math.PI)) * 14; return block(u, c.gx * 34 - 13, c.gy * 34 - 13, up, 26, 26, 3, up > 10 ? 'lime' : c.i % 4 === 1 ? 'lav' : 'glas'); };
      const zf = 58 + Math.sin(t * 1.6 + 1) * 4;
      return ring(94, 0, { c: LIME, dash: '0.1 9', off: -t * 10, op: 0.8 }) + cells.filter((c) => c.gx + c.gy < 0).map(cell).join('') +
        shadow(u, -20, -20, 40, 40, z) + block(u, -20, -20, z, 40, 40, 12, 'lime', 'insta') + cells.filter((c) => c.gx + c.gy >= 0).map(cell).join('') +
        shadow(u, 70, -100, 28, 28, zf) + block(u, 70, -100, zf, 28, 28, 8, 'glas', 'check');
    },
    /* Grafik: Ebenen-Stapel, darüber der Stift – Farbkugeln kreisen */
    grafik(u, t) {
      const z = 42 + Math.sin(t * 1.3) * 5, R = 96;
      const lay = [0, 1, 2].map((i) => 6 + i * 9 + Math.max(0, Math.sin(t * 1.1 - i * 0.7)) * 5);
      const sw = ['lime', 'lav', 'hell'].map((art, i) => { const a = t * 0.5 + (i * Math.PI * 2) / 3, x = Math.cos(a) * R, y = Math.sin(a) * R; return { art, x, y, deep: x + y, zz: 22 + Math.sin(t * 1.6 + i * 2) * 5 }; });
      const sph = (s) => shadow(u, s.x - 6, s.y - 6, 12, 12, s.zz) + ball(u, s.x, s.y, s.zz, 6.5, s.art);
      return ring(R, 22) + dots(u, t, [[-70, 30], [60, -60], [-40, -80], [80, 20], [10, 90]]) + sw.filter((s) => s.deep < 0).map(sph).join('') +
        block(u, -42, -42, 0, 84, 84, 6) + lay.map((ez, i) => block(u, -35 + i * 3, -35 + i * 3, ez, 70 - i * 6, 70 - i * 6, 2.5, i === 1 ? 'lav' : 'glas')).join('') +
        shadow(u, -24, -24, 48, 48, z) + block(u, -24, -24, z, 48, 48, 16, 'lime', 'pen') + sw.filter((s) => s.deep >= 0).map(sph).join('') +
        block(u, -112, 6, 22 + Math.sin(t * 1.6) * 4, 28, 28, 8, 'glas', 'image');
    },
    /* Performance: 3D-Balken wachsen, Trendlinie, Ring dreht */
    performance(u, t) {
      const hs = [26, 38, 52, 70].map((b, i) => b + Math.sin(t * 1.2 + i * 0.9) * 10 + 6), W = 20, xs = [-52, -24, 4, 32];
      const tip = hs.map((h, i) => P(xs[i] + W / 2, 0, h + 8)), z = 62 + Math.sin(t * 1.5) * 5;
      return ring(98, 0, { c: LIME, dash: '0.1 9', off: -t * 12, op: 0.8 }) + ring(80, 0) +
        xs.map((x, i) => block(u, x, -W / 2, 0, W, W, hs[i], i === 3 ? 'lime' : i === 1 ? 'lav' : 'glas')).join('') +
        `<polyline points="${pts(tip)}" fill="none" stroke="${LIME}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>` +
        tip.map((p, i) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${i === 3 ? 3.4 : 2.2}" fill="${i === 3 ? LIME : PAPER}"/>`).join('') +
        shadow(u, 64, -92, 30, 30, z) + block(u, 64, -92, z, 30, 30, 10, 'lime', 'trend') + ball(u, -98, 40, 44 + Math.sin(t * 1.7) * 6, 6, 'lime');
    },
    /* Kunde: Beiträge fliegen zur Freigabe in die Mitte und landen im Stapel */
    kunde(u, t) {
      const z = 44 + Math.sin(t * 1.3) * 5, R = 96, pulse = (t * 0.5) % 1;
      const cards = [0, 1, 2, 3].map((i) => { const p = (t * 0.22 + i / 4) % 1, w = i * (Math.PI / 2) + 0.7, r = 112 * (1 - p) + 18, x = Math.cos(w) * r, y = Math.sin(w) * r; return { i, x, y, zz: 4 + p * (z - 8), op: Math.sin(p * Math.PI), deep: x + y }; });
      const card = (c) => block(u, c.x - 10, c.y - 10, c.zz, 20, 20, 2.5, c.i % 2 ? 'lav' : 'glas', null, c.op);
      const zf = 56 + Math.sin(t * 1.6 + 2) * 4;
      return ring(R, 0, { c: LIME, dash: '0.1 9', off: -t * 12, op: 0.8 }) + ring(30 + pulse * 60, 0, { c: LIME, op: (1 - pulse) * 0.7 }) + cards.filter((c) => c.deep < 0).map(card).join('') +
        shadow(u, -26, -26, 52, 52, z) + block(u, -26, -26, z - 9, 52, 52, 3) + block(u, -26, -26, z - 4.5, 52, 52, 3) + block(u, -26, -26, z, 52, 52, 12, 'lime', 'check') +
        cards.filter((c) => c.deep >= 0).map(card).join('') + shadow(u, -116, 10, 28, 28, zf) + block(u, -116, 10, zf, 28, 28, 8, 'glas', 'chat');
    },
    /* Projekte & To-dos: Board mit drei Spalten, eine Aufgabe wandert von „Offen“ nach „Erledigt“ */
    projekte(u, t) {
      const xs = [-58, -14, 30], W = 30, D = 62, n = [3, 2, 2], H = 4, G = 2.5, top = (j) => 5 + n[j] * (H + G);
      const p = (t * 0.3) % 1, e = p * p * (3 - 2 * p), mx = xs[0] + (xs[2] - xs[0]) * e, mz = top(0) + (top(2) - top(0)) * e + Math.sin(p * Math.PI) * 34;
      const z = 70 + Math.sin(t * 1.3) * 5, zf = 54 + Math.sin(t * 1.6 + 1) * 4, land = p > 0.86 ? (p - 0.86) / 0.14 : 0, c = P(xs[2] + W / 2, 0, top(2));
      const stack = (j) => { let o = ''; for (let k = 0; k < n[j]; k++) o += block(u, xs[j], -D / 2, 5 + k * (H + G), W, D, H, j === 2 && k === n[j] - 1 ? 'lime' : j === 1 && k === 0 ? 'lav' : 'glas', j === 2 && k === n[j] - 1 ? 'check' : null); return o; };
      return ring(110, 0, { c: LIME, dash: '0.1 9', off: -t * 11, op: 0.8 }) + block(u, -70, -42, 0, 142, 84, 5) + stack(0) + stack(1) + stack(2) +
        (land ? `<ellipse cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" rx="${(18 + land * 34).toFixed(1)}" ry="${(9 + land * 17).toFixed(1)}" fill="none" stroke="${LIME}" stroke-width="1.4" opacity="${(1 - land).toFixed(2)}"/>` : '') +
        block(u, mx, -D / 2, mz, W, D, H, p > 0.6 ? 'lime' : 'hell', null, Math.min(1, Math.sin(p * Math.PI) * 4)) +
        shadow(u, -100, 30, 28, 28, zf) + block(u, -100, 30, zf, 28, 28, 8, 'glas', 'user') +
        shadow(u, 40, -104, 40, 40, z) + block(u, 40, -104, z, 40, 40, 12, 'lime', 'list') + ball(u, 104, 36, 30 + Math.sin(t * 1.7) * 6, 5, 'lav');
    },
    /* Gesamtübersicht: ein Login in der Mitte, darunter die sechs Bereiche – der Zugang wandert von Bereich zu Bereich */
    cockpit(u, t) {
      const cells = ['hub', 'phone', 'insta', 'pen', 'trend', 'chat'].map((sym, i) => ({ sym, i, cx: ((i % 3) - 1) * 47 + 9, cy: (i < 3 ? -26 : 26) + 9 }));
      const cyc = t * 0.5, k = Math.floor(cyc) % 6, f = cyc - Math.floor(cyc), z = 84 + Math.sin(t * 1.3) * 4, a = cells[k];
      const fly = Math.min(1, f / 0.32), e = fly * fly * (3 - 2 * fly), lit = f > 0.3, lift = lit ? Math.sin(((f - 0.3) / 0.7) * Math.PI) * 7 : 0;
      const from = P(0, 0, z), to = P(a.cx, a.cy, 13), hit = lit && f < 0.75 ? (f - 0.3) / 0.45 : 0;
      const cell = (c) => block(u, c.cx - 17, c.cy - 17, 5 + (c.i === k ? lift : 0), 34, 34, 8, c.i === k && lit ? 'lime' : c.i === 2 || c.i === 3 ? 'lav' : 'glas', c.sym);
      return ring(116, 0, { c: LIME, dash: '0.1 9', off: -t * 11, op: 0.8 }) + ring(96, 0) + block(u, -67, -43, 0, 152, 104, 5) +
        cells.map(cell).join('') + cells.map((c) => line(from, P(c.cx, c.cy, 13 + (c.i === k ? lift : 0)), LIME, c.i === k ? 1.3 : 0.8, '2 3', c.i === k ? 0.9 : 0.28)).join('') +
        (hit ? `<ellipse cx="${to[0].toFixed(1)}" cy="${(to[1] - lift).toFixed(1)}" rx="${(16 + hit * 30).toFixed(1)}" ry="${(8 + hit * 15).toFixed(1)}" fill="none" stroke="${LIME}" stroke-width="1.4" opacity="${(1 - hit).toFixed(2)}"/>` : '') +
        (fly < 1 ? `<circle cx="${(from[0] + (to[0] - from[0]) * e).toFixed(1)}" cy="${(from[1] + (to[1] - from[1]) * e).toFixed(1)}" r="3.6" fill="url(#bk-${u})"/>` : '') +
        block(u, -21, -21, z, 42, 42, 13, 'lime', 'key') + ball(u, -112, 30, 34 + Math.sin(t * 1.7) * 6, 5, 'lav') + ball(u, 108, -40, 46 + Math.sin(t * 1.5 + 2) * 6, 4, 'hell') +
        dots(u, t, [[-96, -58], [92, 64], [120, 6]]);
    }
  };

  /* ---- Einbau ---- */
  let seq = 0, raf = 0, frame = 0;
  const items = [];
  const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((e) => { const it = items.find((x) => x.el === e.target); if (it) it.vis = e.isIntersecting; }), { rootMargin: '80px' }) : null;
  function grid() {
    const R = 150, G = 25; let o = '';
    for (let v = -R; v <= R; v += G) o += `<polyline points="${pts([P(v, -R, 0), P(v, R, 0)])}"/><polyline points="${pts([P(-R, v, 0), P(R, v, 0)])}"/>`;
    return o;
  }
  function draw(it, t) {
    const pu = 0.85 + Math.sin(t * 1.2) * 0.15;
    it.d.innerHTML = `<ellipse cx="${O.x}" cy="${O.y}" rx="${(150 * pu).toFixed(1)}" ry="${(75 * pu).toFixed(1)}" fill="url(#lt-${it.u})"/><g mask="url(#mk-${it.u})" fill="none" stroke="rgba(255,255,255,.12)" stroke-width=".7">${it.grid}</g>` + SC[it.k](it.u, t);
  }
  function step(now) {
    raf = 0;
    for (let i = items.length - 1; i >= 0; i--) if (!items[i].el.isConnected) { if (io) io.unobserve(items[i].el); items.splice(i, 1); }
    if (!items.length) return;
    if (++frame % 2 === 0 && !document.hidden) { const t = now / 1000; for (const it of items) if (it.vis && it.el.offsetParent !== null) draw(it, t + it.ph); }
    raf = requestAnimationFrame(step);
  }
  function isoMount(root) {
    (root || document).querySelectorAll('[data-iso]:not([data-iso-on])').forEach((el) => {
      const k = SC[el.dataset.iso] ? el.dataset.iso : 'admin', u = 'iso' + ++seq, bg = el.dataset.isoBg !== '0', cap = el.dataset.isoCap !== '0';
      el.dataset.isoOn = '1';
      el.innerHTML = `<svg viewBox="0 0 400 250" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${LINE[k]}"><defs>
<radialGradient id="bg-${u}" cx="50%" cy="30%" r="80%"><stop offset="0%" stop-color="#3c3c3c"/><stop offset="48%" stop-color="#1f1f1f"/><stop offset="100%" stop-color="#0f0f11"/></radialGradient>
<radialGradient id="fl-${u}" cx="50%" cy="60%" r="50%"><stop offset="0%" stop-color="#fff" stop-opacity="1"/><stop offset="100%" stop-color="#fff" stop-opacity="0"/></radialGradient>
<mask id="mk-${u}"><rect width="400" height="250" fill="url(#fl-${u})"/></mask>
<radialGradient id="lt-${u}" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="${LIME}" stop-opacity=".34"/><stop offset="100%" stop-color="${LIME}" stop-opacity="0"/></radialGradient>
${toneDefs(u)}
<linearGradient id="gl-${u}" x1="0" y1="0" x2=".85" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="wv-${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".32"/><stop offset=".3" stop-color="#fff" stop-opacity=".04"/><stop offset=".62" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></linearGradient>
<linearGradient id="vl-${u}" gradientUnits="userSpaceOnUse" x1="0" y1="20" x2="0" y2="230"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff"/></linearGradient>
<radialGradient id="bk-${u}" cx="35%" cy="30%" r="70%"><stop offset="0%" stop-color="#f6ffd2"/><stop offset="45%" stop-color="${LIME}"/><stop offset="100%" stop-color="#6f9a08"/></radialGradient>
<radialGradient id="bl-${u}" cx="35%" cy="30%" r="70%"><stop offset="0%" stop-color="#fff"/><stop offset="45%" stop-color="${LAV}"/><stop offset="100%" stop-color="#8c8c8c"/></radialGradient>
<radialGradient id="bw-${u}" cx="35%" cy="30%" r="70%"><stop offset="0%" stop-color="#fff"/><stop offset="55%" stop-color="#e9e8e2"/><stop offset="100%" stop-color="#777777"/></radialGradient>
<filter id="sf-${u}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6"/></filter></defs>
${bg ? `<rect width="400" height="250" fill="url(#bg-${u})"/>` : ''}<g class="d"></g>${cap ? `<text x="200" y="238" text-anchor="middle" fill="rgba(244,243,235,.5)" style="font:500 8.5px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.32em;text-transform:uppercase">${LINE[k]}</text>` : ''}</svg>`;
      const it = { el, k, u, d: el.querySelector('.d'), vis: !io, grid: grid(), ph: seq * 1.7 };
      draw(it, 1.2 + it.ph);
      if (calm) return;
      items.push(it); if (io) io.observe(el);
    });
    if (items.length && !raf) raf = requestAnimationFrame(step);
  }
  window.isoMount = isoMount;
  window.ISO_LINE = LINE;
})();
