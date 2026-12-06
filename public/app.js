/* Kubb — kasta pinnen, välta fem kubbar, och till sist kungen.
 * En spelare, ingen motståndare, ingen förlust. Svensk röst, inga lästa instruktioner.
 * Testkrok: window.__kb.state() / .kastaMot(u,d) / .auto()
 */
(function () {
  'use strict';

  var c = document.getElementById('c');
  var ctx = c.getContext('2d');
  var W = 0, H = 0, DPR = 1, L = {};
  window.__errs = [];
  window.addEventListener('error', function (e) { window.__errs.push(String(e.message)); });

  var K = {
    himmel1: '#bfe6f7', himmel2: '#e9f6e3',
    gras: '#8fd06e', grasM: '#7cc25e', grasD: '#66ab4d',
    plan1: '#a8de88', plan2: '#9ad579', krit: '#fdf9ec',
    tra: '#d9a45e', traK: '#b0803c', traL: '#f0c68f', traM: '#c9924c',
    guld: '#ffd24a', guldK: '#dda52a', hud: '#3f4348', rod: '#e2574f',
    vit: '#fffdf6'
  };

  /* ---------------- ljud ---------------- */
  var AC = null;
  function ac() {
    if (!AC) {
      try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; }
    }
    if (AC && AC.state === 'suspended') { try { AC.resume(); } catch (e) {} }
    return AC;
  }
  function ton(f1, f2, dur, typ, vol, fordroj) {
    var a = ac(); if (!a) return;
    var t0 = a.currentTime + (fordroj || 0);
    var o = a.createOscillator(), g = a.createGain();
    o.type = typ || 'sine';
    o.frequency.setValueAtTime(f1, t0);
    if (f2 && f2 !== f1) o.frequency.exponentialRampToValueAtTime(Math.max(30, f2), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.12, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(a.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  function brus(dur, vol) {
    var a = ac(); if (!a) return;
    var n = Math.floor(a.sampleRate * dur);
    var buf = a.createBuffer(1, n, a.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    var s = a.createBufferSource(); s.buffer = buf;
    var f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = 0.8;
    var g = a.createGain(); g.gain.value = vol || 0.09;
    s.connect(f); f.connect(g); g.connect(a.destination); s.start();
  }
  function ljudKast() { brus(0.20, 0.07); ton(420, 180, 0.18, 'sine', 0.05); }
  function ljudKlonk() { ton(210, 96, 0.13, 'triangle', 0.16); ton(104, 70, 0.20, 'square', 0.07); }
  function ljudKung() { ton(150, 62, 0.34, 'triangle', 0.20); ton(72, 44, 0.45, 'sine', 0.12); brus(0.18, 0.05); }
  function ljudPling(n) { ton(660 + 90 * (n || 0), 990 + 90 * (n || 0), 0.16, 'sine', 0.07); }
  function ljudStjarna() {
    [523, 659, 784, 1047].forEach(function (f, i) { ton(f, f, 0.22, 'triangle', 0.09, i * 0.11); });
  }
  function ljudFest() {
    [523, 587, 659, 784, 880, 1047, 784, 1047].forEach(function (f, i) {
      ton(f, f, 0.24, 'triangle', 0.085, i * 0.15);
    });
  }

  /* ---------------- röst ---------------- */
  var texten = '', textTid = 99;
  function say(t) {
    texten = t; textTid = 0;
    if (window.__rost && window.__rost(t)) return true;
    return false;
  }

  /* ---------------- formationer ---------------- */
  /* u = sidled (-1..1), d = djup (0 = barnets baslinje, 1 = bortersta linjen) */
  var FORM = [
    { namn: 'rad', k: [[-0.60, 0.62], [-0.30, 0.62], [0, 0.62], [0.30, 0.62], [0.60, 0.62]] },
    { namn: 'v', k: [[-0.58, 0.50], [-0.29, 0.66], [0, 0.80], [0.29, 0.66], [0.58, 0.50]] },
    { namn: 'klunga', k: [[-0.13, 0.56], [0.13, 0.56], [-0.20, 0.72], [0.20, 0.72], [0, 0.84]] }
  ];

  var G = {
    fas: 'intro', fasT: 0, tid: 0, runda: 0, stjarnor: 0,
    kubbar: [], kung: null, kast: null, drag: null,
    kvar: 5, kungLys: false, kungSagd: false, miss: 0, hjalp: 0,
    kastN: 0, kungVick: 0, skak: 0, partiklar: [], festT: 0, startT: 0, vilaT: 0
  };

  /* ---------------- layout ---------------- */
  function proj(u, d) {
    var persp = 1 - 0.42 * d;
    return {
      x: W * 0.5 + u * (W * 0.455) * persp,
      y: L.yNear - d * (L.yNear - L.yFar),
      s: persp
    };
  }

  function layout() {
    var land = W > H * 1.02;
    L.land = land;
    L.yFar = land ? H * 0.255 : H * 0.30;
    L.yNear = land ? H * 0.885 : H * 0.83;
    L.kott = { x: land ? W * 0.125 : W * 0.145, y: land ? H * 0.935 : H * 0.885 };
    L.ks = Math.min(W, H) * (land ? 0.185 : 0.145);
    L.hand = { x: L.kott.x + L.ks * 0.30, y: L.kott.y - L.ks * 0.42 };
    L.stjR = Math.max(11, Math.min(W, H) * 0.027);
    L.stjLen = Math.min(W, H) * 0.165;
    L.stjW = L.stjLen * 0.17;
    L.fs = Math.max(15, Math.min(W * 0.042, H * 0.042, 26));
    L.maxDist = Math.hypot(W, H) * 0.95;
    placera();
  }

  function placera() {
    var baseW = Math.min(W, H) * (W < H ? 0.100 : 0.078), baseH = baseW * 2.1;
    var us = W < H ? 1.26 : 1;
    for (var i = 0; i < G.kubbar.length; i++) {
      var k = G.kubbar[i], p = proj(k.u * us, k.d);
      k.x = p.x; k.y = p.y; k.w = baseW * p.s; k.h = baseH * p.s;
    }
    if (G.kung) {
      var p2 = proj(0, 0.925);
      G.kung.x = p2.x; G.kung.y = p2.y;
      G.kung.w = baseW * 1.38 * p2.s; G.kung.h = baseH * 1.62 * p2.s;
    }
  }

  /* ---------------- runda ---------------- */
  function nyRunda(n) {
    G.runda = n;
    var f = FORM[(n - 1) % FORM.length];
    G.kubbar = [];
    for (var i = 0; i < f.k.length; i++) {
      G.kubbar.push({ u: f.k[i][0], d: f.k[i][1], down: false, tilt: 0, dir: (i % 2 ? 1 : -1), x: 0, y: 0, w: 10, h: 10 });
    }
    G.kung = { u: 0, d: 0.925, down: false, tilt: 0, dir: 1, king: true, x: 0, y: 0, w: 10, h: 10 };
    G.kvar = 5; G.kungLys = false; G.kungSagd = false; G.miss = 0; G.hjalp = 0;
    G.kast = null; G.drag = null; G.partiklar = [];
    placera();
    G.fas = 'sikta'; G.fasT = 0;
  }

  function borja() {
    ac();
    G.stjarnor = 0; G.kastN = 0; G.festT = 0;
    nyRunda(1);
    G.fas = 'sikta'; G.fasT = 0; G.startT = G.tid;
    say('Hej! Nu spelar vi kubb!');
  }

  function omstart() {
    G.stjarnor = 0; G.kastN = 0;
    nyRunda(1);
    G.fas = 'sikta'; G.fasT = 0; G.startT = G.tid;
    say('Hej! Nu spelar vi kubb!');
  }

  /* ---------------- kastet ---------------- */
  var KD = 3.1;          /* friktion: distans = v0/KD */
  var KRAFT = 1.45;      /* svepets längd -> kastets längd */

  function kasta(ux, uy, len) {
    var dist = Math.min(len * KRAFT, L.maxDist);
    var v0 = dist * KD;
    G.kastFran = (G.fas === 'fest') ? 'fest' : 'sikta';
    G.kast = {
      x0: L.hand.x, y0: L.hand.y, dx: ux, dy: uy,
      dist: dist, v0: v0, t: 0, px: L.hand.x, py: L.hand.y,
      z: 0, spin: 0, stopp: 0, klar: false,
      arc: Math.min(dist * 0.20, Math.min(W, H) * 0.09)
    };
    G.fas = 'kast'; G.fasT = 0; G.kastN++;
    ljudKast();
    if (G.kastN === 1) say('Dra pinnen mot kubbarna och släpp!');
  }

  function valta(k) {
    if (k.down) return false;
    if (k.king && !G.kungLys && G.fas !== 'fest') {
      G.kungVick = 1; G.skak = 0.10;
      ljudKlonk();
      if (!G.kungSagd) { G.kungSagd = true; say('Inte kungen än! Först alla fem.'); }
      return false;
    }
    k.down = true;
    k.dir = (Math.random() < 0.5 ? -1 : 1);
    k.tilt = 0;
    G.skak = 0.16;
    if (k.king) {
      G.kungVick = 1;
      if (G.kungLys) {
        ljudKung(); ljudStjarna();
        G.fas = 'runda'; G.fasT = 0;
        G.stjarnor = Math.min(3, G.stjarnor + 1);
        sprak(G.kung.x, G.kung.y - G.kung.h * 0.7, 26, K.guld);
        say('Kungen föll! Vad du är duktig!');
      } else {
        ljudKung();
        if (G.fas !== 'fest' && !G.kungSagd) { G.kungSagd = true; say('Inte kungen än! Först alla fem.'); }
      }
    } else {
      G.kvar--;
      ljudKlonk(); ljudPling(G.kvar);
      if (G.kvar > 0) {
        say(G.kvar === 4 ? 'En kubb!' : G.kvar === 3 ? 'Två kubbar!' : G.kvar === 2 ? 'Tre kubbar!' : 'Fyra kubbar!');
      } else {
        G.kungLys = true;
        say('Alla fem! Nu kungen!');
      }
    }
    return true;
  }

  function krocka(s) {
    var i, k, d;
    for (i = 0; i < G.kubbar.length; i++) {
      k = G.kubbar[i];
      if (k.down) continue;
      d = Math.hypot(s.px - k.x, s.py - (k.y - k.h * 0.30));
      if (d < k.w * 0.95 + L.stjR * 0.6) {
        valta(k);
      }
    }
    if (G.kung && !G.kung.down) {
      k = G.kung;
      d = Math.hypot(s.px - k.x, s.py - (k.y - k.h * 0.30));
      if (d < k.w * 0.95 + L.stjR * 0.6) valta(k);
    }
  }

  function slutKast() {
    G.kast = null;
    if (G.fas === 'kast') {
      G.fas = G.kastFran === 'fest' ? 'fest' : 'sikta'; G.fasT = 0;
      if (G.miss >= 1 && G.hjalp < 3) G.hjalp = 1;
    }
  }

  /* ---------------- partiklar ---------------- */
  function sprak(x, y, n, f) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * 6.283, v = 60 + Math.random() * 210;
      G.partiklar.push({
        x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 90,
        liv: 1, f: f || K.guld, r: 2 + Math.random() * 4, rot: Math.random() * 6.3
      });
    }
  }
  function torka(dt) {
    for (var i = G.partiklar.length - 1; i >= 0; i--) {
      var p = G.partiklar[i];
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 520 * dt;
      p.vx *= 0.99; p.rot += dt * 6;
      p.liv -= dt * 0.75;
      if (p.liv <= 0) G.partiklar.splice(i, 1);
    }
  }

  /* ---------------- uppdatering ---------------- */
  function uppdatera(dt) {
    G.tid += dt; G.fasT += dt;
    if (textTid < 60) textTid += dt;
    if (G.skak > 0) G.skak = Math.max(0, G.skak - dt);
    if (G.kungVick > 0) G.kungVick = Math.max(0, G.kungVick - dt * 1.9);
    torka(dt);

    for (var i = 0; i < G.kubbar.length; i++) {
      if (G.kubbar[i].down && G.kubbar[i].tilt < 1) G.kubbar[i].tilt = Math.min(1, G.kubbar[i].tilt + dt * 4.2);
    }
    if (G.kung && G.kung.down && G.kung.tilt < 1) G.kung.tilt = Math.min(1, G.kung.tilt + dt * 3.0);

    if (G.fas === 'kast' && G.kast) {
      var s = G.kast;
      s.t += dt;
      var trav = (1 - Math.exp(-KD * s.t)) * s.dist;
      var fart = Math.exp(-KD * s.t) * s.v0;
      s.px = s.x0 + s.dx * trav;
      s.py = s.y0 + s.dy * trav;
      s.z = Math.sin(Math.PI * Math.min(1, trav / (s.dist * 0.52))) * s.arc;
      s.spin += dt * 21;
      krocka(s);
      if (fart < 78) { s.stopp += dt; if (s.stopp > 0.5) slutKast(); }
      else s.stopp = 0;
      if (trav > s.dist * 0.995) { s.stopp += dt; if (s.stopp > 0.5) slutKast(); }
    }

    if (G.fas === 'runda') {
      if (G.fasT > 2.5) {
        if (G.stjarnor >= 3) {
          G.fas = 'fest'; G.fasT = 0; G.festT = 0;
          nyRunda(4);
          G.fas = 'fest'; G.fasT = 0;
          ljudFest();
          say('Fest! Nu får du kasta hur mycket du vill.');
        } else {
          nyRunda(G.runda + 1);
          G.fasT = 0;
        }
      }
    }

    if (G.fas === 'fest') {
      G.festT += dt;
      if (G.kast === null) {
        var alla = true;
        for (var j = 0; j < G.kubbar.length; j++) if (!G.kubbar[j].down) alla = false;
        if (alla && G.kung && G.kung.down && G.fasT > 1.2) {
          for (var q = 0; q < G.kubbar.length; q++) { G.kubbar[q].down = false; G.kubbar[q].tilt = 0; }
          G.kung.down = false; G.kung.tilt = 0; G.kungVick = 0;
          G.kvar = 5; G.kungLys = false; G.kungSagd = false;
          sprak(W / 2, H * 0.5, 18, K.guld);
          ljudStjarna();
        }
      }
    }

    if (G.fas === 'sikta' && G.drag === null) {
      if (G.hjalp === 1 && G.tid - G.startT > 4.5 && !G.hintSagd) {
        G.hintSagd = true;
        say('Dra pinnen mot kubbarna och släpp!');
      }
    }
  }

  /* ---------------- ritning ---------------- */
  function rr(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
  function ell(x, y, rx, ry, f) { ctx.fillStyle = f; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 6.2832); ctx.fill(); }
  function star(x, y, r, f, kant) {
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var a = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? r * 0.46 : r;
      var px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = f; ctx.fill();
    if (kant) { ctx.lineWidth = Math.max(1.5, r * 0.16); ctx.strokeStyle = kant; ctx.stroke(); }
  }
  function txt(s, x, y, stor, f, just) {
    ctx.font = '800 ' + Math.round(stor) + 'px ui-rounded, "Trebuchet MS", system-ui, sans-serif';
    ctx.textAlign = just || 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = f;
    ctx.fillText(s, x, y);
    ctx.textAlign = 'start';
  }
  function kapell(s, x, y, stor, f) {
    ctx.font = '800 ' + Math.round(stor) + 'px ui-rounded, "Trebuchet MS", system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    var b = ctx.measureText(s).width + stor * 1.1;
    ctx.fillStyle = 'rgba(255,252,244,.95)';
    rr(x - b / 2, y - stor * 1.05, b, stor * 2.1, stor * 0.9); ctx.fill();
    ctx.fillStyle = f || K.hud;
    ctx.fillText(s, x, y);
    ctx.textAlign = 'start';
  }
  function vidareKnapp(cx, cy, tid, typ, tint, r) {
    var k = 1 + 0.035 * Math.sin(tid * 6.2), R = r * k;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.10)';
    ctx.beginPath(); ctx.ellipse(cx, cy + R * 0.14, R * 2.08, R * 2.0, 0, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(cx, cy, R * 2.2, 0, 6.3); ctx.fill();
    ctx.fillStyle = tint || '#63bda8';
    ctx.beginPath(); ctx.arc(cx, cy, R * 2.0, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#fff';
    if (typ === 'play') {
      ctx.beginPath();
      ctx.moveTo(cx - R * 0.28, cy - R * 0.40);
      ctx.lineTo(cx - R * 0.28, cy + R * 0.40);
      ctx.lineTo(cx + R * 0.50, cy);
      ctx.closePath(); ctx.fill();
    } else {
      ctx.strokeStyle = '#fff'; ctx.lineWidth = R * 0.2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(cx, cy, R * 0.66, -2.9, 2.0); ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(cx + R * 0.22, cy - R * 0.86);
      ctx.lineTo(cx + R * 1.0, cy - R * 0.6);
      ctx.lineTo(cx + R * 0.42, cy - R * 0.16);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    return { x: cx - R * 2.2, y: cy - R * 2.2, w: R * 4.4, h: R * 4.4 };
  }

  function moln(x, y, r, al) {
    ctx.save(); ctx.globalAlpha = 0.88 * al;
    ell(x, y, r * 1.5, r * 0.82, K.vit);
    ell(x - r * 0.9, y + r * 0.16, r * 0.78, r * 0.58, K.vit);
    ell(x + r * 0.95, y + r * 0.20, r * 0.7, r * 0.5, K.vit);
    ctx.restore();
  }

  function bakgrund() {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, K.himmel1); g.addColorStop(0.62, K.himmel2); g.addColorStop(1, K.gras);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    /* sol */
    var sx = W * (L.land ? 0.11 : 0.30), sy = H * (L.land ? 0.105 : 0.075), sr = Math.min(W, H) * 0.050;
    ctx.fillStyle = 'rgba(255,238,170,.32)';
    ctx.beginPath(); ctx.arc(sx, sy, sr * 2.0, 0, 6.3); ctx.fill();
    ell(sx, sy, sr, sr, '#ffe27a');
    ell(sx - sr * 0.14, sy - sr * 0.14, sr * 0.6, sr * 0.6, '#fff0a8');

    moln(W * 0.44, H * 0.075, Math.min(W, H) * 0.05, 1);
    moln(W * 0.62, H * 0.045, Math.min(W, H) * 0.034, 0.8);
    /* skogskant */
    var v = L.yFar - H * 0.075;
    ctx.fillStyle = '#6cab58';
    ctx.fillRect(0, v, W, H - v);
    ctx.fillStyle = '#5f9c52';
    for (var i = -1; i < 14; i++) {
      var bx = (i + 0.5) * W / 13, bh = Math.min(W, H) * (0.055 + ((i * 37) % 7) / 100);
      ctx.beginPath();
      ctx.moveTo(bx - bh * 0.55, v + 6);
      ctx.lineTo(bx, v - bh);
      ctx.lineTo(bx + bh * 0.55, v + 6);
      ctx.closePath(); ctx.fill();
    }

    /* planen */
    var a = proj(-1, 0), b = proj(1, 0), cc = proj(1, 1), dd = proj(-1, 1);
    ctx.beginPath();
    ctx.moveTo(dd.x, dd.y); ctx.lineTo(cc.x, cc.y); ctx.lineTo(b.x, b.y); ctx.lineTo(a.x, a.y);
    ctx.closePath();
    ctx.save(); ctx.clip();
    ctx.fillStyle = K.plan1; ctx.fillRect(0, 0, W, H);
    /* klippta ränder i djupet */
    for (var r = 0; r < 9; r++) {
      var d0 = r / 9, d1 = (r + 0.5) / 9;
      var p1 = proj(-1.2, d0), p2 = proj(1.2, d0), p3 = proj(1.2, d1), p4 = proj(-1.2, d1);
      ctx.fillStyle = K.plan2;
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y); ctx.lineTo(p4.x, p4.y);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();

    /* kritlinjer */
    ctx.strokeStyle = 'rgba(253,249,236,.85)';
    ctx.lineWidth = Math.max(2, Math.min(W, H) * 0.006);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.setLineDash([Math.max(6, W * 0.012), Math.max(8, W * 0.016)]);
    var m1 = proj(-1, 0.5), m2 = proj(1, 0.5);
    ctx.beginPath(); ctx.moveTo(m1.x, m1.y); ctx.lineTo(m2.x, m2.y); ctx.stroke();
    ctx.setLineDash([]);
  }
  function bh2() { return Math.min(W, H) * 0.03; }

  function kubbRita(k, tid) {
    var w = k.w, h = k.h;
    var tilt = k.tilt * 1.42 * k.dir;
    var vick = k.king && G.kungVick > 0 && !k.down ? Math.sin(tid * 26) * 0.16 * G.kungVick : 0;

    ctx.save();
    ctx.translate(k.x, k.y);

    /* skugga */
    ctx.fillStyle = 'rgba(58,84,42,.20)';
    ctx.beginPath(); ctx.ellipse(0, 0, w * 1.0, w * 0.34, 0, 0, 6.3); ctx.fill();

    ctx.rotate(tilt + vick);
    if (k.down) ctx.translate(0, w * 0.10);

    /* kropp */
    ctx.fillStyle = K.traK; rr(-w / 2, -h, w, h, w * 0.16); ctx.fill();
    ctx.fillStyle = K.tra; rr(-w / 2, -h, w * 0.70, h, w * 0.16); ctx.fill();
    /* årsringar */
    ctx.strokeStyle = 'rgba(150,105,52,.28)';
    ctx.lineWidth = Math.max(1, w * 0.05);
    ctx.beginPath();
    ctx.moveTo(-w * 0.10, -h * 0.78); ctx.lineTo(-w * 0.10, -h * 0.22);
    ctx.moveTo(w * 0.12, -h * 0.66); ctx.lineTo(w * 0.12, -h * 0.30);
    ctx.stroke();
    /* topp */
    ell(0, -h, w / 2, w * 0.17, K.traL);

    if (k.king) {
      /* krona */
      var cy2 = -h - w * 0.10, cw = w * 0.80, ch = h * 0.22;
      ctx.fillStyle = K.guldK;
      ctx.beginPath();
      ctx.moveTo(-cw / 2, cy2);
      ctx.lineTo(-cw / 2, cy2 - ch * 0.55);
      ctx.lineTo(-cw * 0.26, cy2 - ch * 0.15);
      ctx.lineTo(0, cy2 - ch);
      ctx.lineTo(cw * 0.26, cy2 - ch * 0.15);
      ctx.lineTo(cw / 2, cy2 - ch * 0.55);
      ctx.lineTo(cw / 2, cy2);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = K.guld;
      rr(-cw / 2, cy2 - ch * 0.16, cw, ch * 0.20, ch * 0.08); ctx.fill();
      /* glöd när kungen är öppen */
      if (G.kungLys && !k.down) {
        var gl = 0.35 + 0.25 * Math.sin(tid * 5);
        ctx.save();
        ctx.globalAlpha = gl;
        ctx.fillStyle = K.guld;
        ctx.beginPath(); ctx.ellipse(0, -h * 0.55, w * 1.5, h * 0.62, 0, 0, 6.3); ctx.fill();
        ctx.restore();
      }
      /* ögon */
      ctx.fillStyle = '#5a4630';
      ell(-w * 0.17, -h * 0.62, w * 0.055, w * 0.07, '#5a4630');
      ell(w * 0.17, -h * 0.62, w * 0.055, w * 0.07, '#5a4630');
      ctx.strokeStyle = '#5a4630'; ctx.lineWidth = Math.max(1.4, w * 0.045);
      ctx.beginPath(); ctx.arc(0, -h * 0.50, w * 0.14, 0.25, Math.PI - 0.25); ctx.stroke();
    }
    ctx.restore();
  }

  function pinne(x, y, len, vinkel, skala) {
    var w = len * 0.16 * (skala || 1), l = len * (skala || 1);
    ctx.save();
    ctx.translate(x, y); ctx.rotate(vinkel);
    ctx.fillStyle = K.traK; rr(-l / 2, -w / 2, l, w, w * 0.45); ctx.fill();
    ctx.fillStyle = K.traL; rr(-l / 2 + w * 0.1, -w / 2 + w * 0.10, l - w * 0.2, w * 0.36, w * 0.2); ctx.fill();
    ctx.fillStyle = '#8a6330';
    rr(-l / 2, -w / 2, w * 0.5, w, w * 0.4); ctx.fill();
    rr(l / 2 - w * 0.5, -w / 2, w * 0.5, w, w * 0.4); ctx.fill();
    ctx.restore();
  }

  function forhandsvisning() {
    var dr = G.drag;
    if (!dr) return;
    var dx = dr.x - dr.x0, dy = dr.y - dr.y0, len = Math.hypot(dx, dy);
    if (len < 8 || dy > -4) return;
    var dist = Math.min(len * KRAFT, L.maxDist);
    var ux = dx / len, uy = dy / len;
    ctx.save();
    for (var i = 1; i <= 16; i++) {
      var f = i / 16, trav = dist * f;
      ctx.globalAlpha = 0.85 * (1 - f * 0.45);
      ell(L.hand.x + ux * trav, L.hand.y + uy * trav, Math.max(2.4, L.stjR * 0.22), Math.max(2.4, L.stjR * 0.22), K.vit);
    }
    ctx.restore();
  }

  function hjalpLinje(tid) {
    if (!G.hjalp) return;
    var mal = null, i;
    if (G.kungLys) mal = G.kung;
    else {
      var bast = 1e9;
      for (i = 0; i < G.kubbar.length; i++) {
        if (G.kubbar[i].down) continue;
        var dd = Math.hypot(G.kubbar[i].x - L.hand.x, G.kubbar[i].y - L.hand.y);
        if (dd < bast) { bast = dd; mal = G.kubbar[i]; }
      }
    }
    if (!mal) return;
    ctx.save();
    ctx.setLineDash([Math.max(5, W * 0.012), Math.max(7, W * 0.015)]);
    ctx.lineWidth = Math.max(3, L.stjR * 0.28);
    ctx.strokeStyle = 'rgba(255,253,246,' + (0.45 + 0.2 * Math.sin(tid * 4)) + ')';
    ctx.beginPath(); ctx.moveTo(L.hand.x, L.hand.y); ctx.lineTo(mal.x, mal.y); ctx.stroke();
    ctx.restore();
  }

  function rita() {
    var tid = G.tid;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);

    var sk = G.skak > 0 ? G.skak * 9 : 0;
    ctx.save();
    if (sk) ctx.translate((Math.random() - 0.5) * sk, (Math.random() - 0.5) * sk);

    bakgrund();
    hjalpLinje(tid);

    /* pinnar och kubbar sorteras i djup så att bortersta ritas först */
    if (G.fas !== 'intro') {
      var sak = [];
      for (var i = 0; i < G.kubbar.length; i++) sak.push({ d: G.kubbar[i].d, k: G.kubbar[i] });
      if (G.kung) sak.push({ d: G.kung.d, k: G.kung });
      sak.sort(function (p, q) { return q.d - p.d; });
      for (var s = 0; s < sak.length; s++) kubbRita(sak[s].k, tid);
    }

    /* pinnen i handen eller i luften */
    if (G.kast) {
      var st = G.kast;
      var skala = 0.86;
      ctx.save();
      ctx.globalAlpha = 0.22;
      ell(st.px, st.py + st.z * 0.25, L.stjR * 0.5, L.stjR * 0.18, '#2f4a24');
      ctx.restore();
      pinne(st.px, st.py - st.z, L.stjLen, st.spin, skala);
    } else if (G.fas !== 'runda') {
      var vink = -0.62 + 0.06 * Math.sin(tid * 2.4);
      pinne(L.hand.x, L.hand.y, L.stjLen, vink, 1);
    }

    forhandsvisning();

    /* partiklar */
    for (var p = 0; p < G.partiklar.length; p++) {
      var pa = G.partiklar[p];
      ctx.save();
      ctx.globalAlpha = Math.max(0, pa.liv);
      ctx.translate(pa.x, pa.y); ctx.rotate(pa.rot);
      ctx.fillStyle = pa.f;
      ctx.fillRect(-pa.r / 2, -pa.r / 2, pa.r, pa.r * 1.6);
      ctx.restore();
    }

    /* Kotten */
    if (window.KOTTEN && KOTTEN.drawAtFeet) {
      var hopp = G.fas === 'fest' ? Math.abs(Math.sin(tid * 4.2)) * L.ks * 0.10 : 0;
      KOTTEN.drawAtFeet(ctx, L.kott.x, L.kott.y - hopp, L.ks);
    }

    /* stjärnor */
    var r = L.stjR;
    var px1 = W - r * 1.6, py1 = r * 2.0;
    ctx.save();
    ctx.globalAlpha = 0.96;
    ctx.fillStyle = '#fffdf6';
    rr(px1 + r * 1.6 - r * 7.4, py1 - r * 1.9, r * 7.4, r * 3.8, r * 1.2); ctx.fill();
    ctx.strokeStyle = 'rgba(96,84,62,.30)'; ctx.lineWidth = Math.max(1.5, r * 0.16);
    rr(px1 + r * 1.6 - r * 7.4, py1 - r * 1.9, r * 7.4, r * 3.8, r * 1.2); ctx.stroke();
    ctx.restore();
    for (var stj = 0; stj < 3; stj++) {
      var x = px1 - stj * r * 2.5, y = py1;
      if (stj < G.stjarnor) star(x, y, r, K.guld, K.guldK);
      else star(x, y, r, '#ded2ba', '#9a8a6c');
    }

    /* pratbubbla */
    if (textTid < 4.2 && texten) {
      var al = textTid < 3.4 ? 1 : 1 - (textTid - 3.4) / 0.8;
      ctx.save(); ctx.globalAlpha = Math.max(0, al);
      kapell(texten, W / 2, H * (L.land ? 0.075 : 0.085), L.fs);
      ctx.restore();
    }

    /* intro */
    if (G.fas === 'intro') {
      ctx.fillStyle = 'rgba(32,52,30,.28)';
      ctx.fillRect(0, 0, W, H);
      var bh3 = Math.min(H * 0.40, W * 0.46);
      var cy = H * 0.42 - bh3 * 0.05;
      ctx.save();
      ctx.fillStyle = 'rgba(255,252,244,.96)';
      var bw = Math.min(W * 0.80, H * 0.92);
      rr(W / 2 - bw / 2, cy - bh3 * 0.5, bw, bh3, Math.min(bw, bh3) * 0.12); ctx.fill();
      txt('KUBB', W / 2, cy - bh3 * 0.14, Math.min(W, H) * 0.125, '#6a4a26');
      txt('kasta pinnen', W / 2, cy + bh3 * 0.20, Math.min(W, H) * 0.048, '#8a6a44');
      ctx.restore();
      var br = Math.min(W, H) * 0.050;
      var kn = vidareKnapp(W / 2, cy + bh3 * 0.5 + br * 2.6, tid, 'play', '#63bda8', br);
      G.startRuta = kn;
    }

    /* fest */
    if (G.fas === 'fest') {
      var pul = 1 + 0.05 * Math.sin(tid * 3);
      kapell('FEST!', W / 2, H * 0.17, L.fs * 1.9 * pul, '#6a4a26');
      G.igenRuta = vidareKnapp(W * 0.86, H * 0.86, tid, 'igen', '#e8955f', Math.min(W, H) * 0.045);
    } else G.igenRuta = null;

    ctx.restore();
  }

  /* ---------------- inmatning ---------------- */
  function pos(e) {
    var r = c.getBoundingClientRect();
    return { x: (e.clientX - r.left), y: (e.clientY - r.top) };
  }
  function iRuta(p, r) { return r && p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h; }

  function ner(e) {
    var p = pos(e);
    ac();
    if (G.fas === 'intro') { if (iRuta(p, G.startRuta) || true) { borja(); } return; }
    if (G.fas === 'fest') {
      if (iRuta(p, G.igenRuta)) { omstart(); return; }
    }
    if ((G.fas !== 'sikta' && G.fas !== 'fest') || G.kast) return;
    G.drag = { x0: p.x, y0: p.y, x: p.x, y: p.y };
    G.hjalp = Math.max(G.hjalp, 0);
  }
  function flytt(e) {
    if (!G.drag) return;
    var p = pos(e);
    G.drag.x = p.x; G.drag.y = p.y;
    e.preventDefault();
  }
  function upp(e) {
    if (!G.drag) return;
    var dr = G.drag; G.drag = null;
    var dx = dr.x - dr.x0, dy = dr.y - dr.y0, len = Math.hypot(dx, dy);
    if (len < 20) { G.hjalp = 1; return; }
    if (dy > -6) { G.hjalp = 1; say('Dra pinnen mot kubbarna och släpp!'); return; }
    kasta(dx / len, dy / len, len);
  }

  c.addEventListener('pointerdown', ner, { passive: false });
  c.addEventListener('pointermove', flytt, { passive: false });
  window.addEventListener('pointerup', upp);
  window.addEventListener('pointercancel', function () { G.drag = null; });
  c.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  /* ---------------- testkrok ---------------- */
  window.__kb = {
    state: function () {
      return {
        fas: G.fas, runda: G.runda, stjarnor: G.stjarnor, kvar: G.kvar,
        kungLys: G.kungLys, kungNere: !!(G.kung && G.kung.down),
        kast: G.kastN, x: Math.round(W), y: Math.round(H), fel: window.__errs.slice(0, 4),
        st: G.kubbar.map(function (k) { return k.down ? 1 : 0; }).join('')
      };
    },
    kastaMot: function (u, d) {
      if (G.fas !== 'sikta' || G.kast) return false;
      var p = proj(u, d);
      var dx = p.x - L.hand.x, dy = p.y - L.hand.y, len = Math.hypot(dx, dy);
      kasta(dx / len, dy / len, len / KRAFT);
      return true;
    },
    auto: function () {
      if (G.fas === 'intro') { borja(); return 'start'; }
      if (G.fas === 'runda') return 'runda';
      if (G.fas === 'fest') return 'fest';
      if (G.fas !== 'sikta' || G.kast) return 'vantar';
      if (G.kungLys) { this.kastaMot(0, 0.925); return 'kung'; }
      for (var i = 0; i < G.kubbar.length; i++) {
        if (!G.kubbar[i].down) { this.kastaMot(G.kubbar[i].u, G.kubbar[i].d); return 'kubb' + i; }
      }
      return 'tomt';
    },
    placera: placera,
    dbg: function () {
      return {
        hand: { x: Math.round(L.hand.x), y: Math.round(L.hand.y) },
        yFar: Math.round(L.yFar), yNear: Math.round(L.yNear),
        kubbar: G.kubbar.map(function (k) { return { x: Math.round(k.x), y: Math.round(k.y), w: Math.round(k.w), h: Math.round(k.h) }; }),
        kung: G.kung ? { x: Math.round(G.kung.x), y: Math.round(G.kung.y), w: Math.round(G.kung.w), h: Math.round(G.kung.h) } : null,
        kast: G.kast ? { px: Math.round(G.kast.px), py: Math.round(G.kast.py), dist: Math.round(G.kast.dist), t: Math.round(G.kast.t * 100) / 100 } : null
      };
    }
  };

  /* ---------------- start ---------------- */
  function storlek() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    c.width = Math.round(W * DPR); c.height = Math.round(H * DPR);
    c.style.width = W + 'px'; c.style.height = H + 'px';
    layout();
  }
  window.addEventListener('resize', storlek);
  window.addEventListener('orientationchange', function () { setTimeout(storlek, 120); });
  storlek();
  nyRunda(1);
  G.fas = 'intro';

  var sist = performance.now();
  function varv(now) {
    var dt = Math.min(0.05, (now - sist) / 1000);
    sist = now;
    uppdatera(dt);
    rita();
    requestAnimationFrame(varv);
  }
  requestAnimationFrame(varv);
})();
