(function () {
  'use strict';
  var C = window.PPCore;
  var cv = document.getElementById('game');
  var ctx = cv.getContext('2d');
  var TOTAL = 84;
  var LEVELS = new Array(TOTAL);
  var SAVE = 'prismpath.v2';

  var COL = {
    cyan: [63, 227, 255],
    mag: [255, 86, 209],
    gold: [255, 209, 102],
    lock: [168, 150, 255]
  };

  var S = {
    screen: 'title', li: 0, oris: [], moves: 0, solved: false,
    beam: 0, particles: [], shake: 0, muted: false, unlocked: 1,
    stars: {}, best: {}, tip: 0, lastAward: 0, newStars: 0,
    dev: false, finished: false, unlockedSaved: 1
  };

  var W = 0, H = 0, DPR = 1, board = { x: 0, y: 0, cell: 0, w: 0 }, bgGrad = null;
  var SHORT = false, SAFE = 0, LAY = null;
  var last = 0, litPrev = {};

  /* ---------------- storage ---------------- */
  var STORED = null;
  function load() {
    try {
      var d = JSON.parse(localStorage.getItem(SAVE) || '{}');
      STORED = d;
      if (d.unlocked) S.unlocked = Math.max(1, Math.min(TOTAL, d.unlocked));
      if (d.muted) S.muted = !!d.muted;
      if (d.stars) S.stars = d.stars;
      if (d.best) S.best = d.best;
      if (d.finished) S.finished = true;
    } catch (e) { }
  }
  function save() {
    try {
      if (S.dev) {
        // ?level= is a preview link: it may change what is on screen, never the save
        var d = STORED || {};
        d.muted = S.muted;
        localStorage.setItem(SAVE, JSON.stringify(d));
        return;
      }
      localStorage.setItem(SAVE, JSON.stringify({ unlocked: S.unlocked, muted: S.muted, stars: S.stars, best: S.best, finished: S.finished }));
    } catch (e) { }
  }
  function totalStars() {
    var n = 0;
    for (var k in S.stars) n += S.stars[k] || 0;
    return n;
  }
  function clearedCount() {
    var n = 0;
    for (var k in S.best) if (S.best[k]) n++;
    return n;
  }
  function points() { return totalStars() * 100; }

  /* ---------------- audio ---------------- */
  var actx = null;
  function ac() {
    if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { actx = null; } }
    if (actx && actx.state === 'suspended') { try { actx.resume(); } catch (e) { } }
    if (actx && actx.state === 'running' && !ambStarted) { try { ambient(); } catch (e) { } }
    return actx;
  }
  function tone(freq, dur, type, vol, delay) {
    var a = ac(); if (!a || S.muted) return;
    var t = a.currentTime + (delay || 0);
    var o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.06, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(a.destination);
    o.start(t); o.stop(t + dur + 0.03);
  }
  var ambGain = null, ambStarted = false;
  function ambient() {
    var a = ac(); if (!a || ambStarted) return;
    ambStarted = true;
    try {
      ambGain = a.createGain();
      ambGain.gain.value = S.muted ? 0 : 0.05;
      ambGain.connect(a.destination);
      var freqs = [110, 164.81, 220, 329.63];
      for (var i = 0; i < freqs.length; i++) {
        var o = a.createOscillator(), g = a.createGain();
        o.type = 'sine'; o.frequency.value = freqs[i];
        g.gain.value = i === 0 ? 0.5 : (i === 3 ? 0.08 : 0.22);
        o.connect(g); g.connect(ambGain); o.start();
      }
    } catch (e) { }
  }
  function chord(base, n) {
    var notes = [0, 4, 7, 12, 16];
    for (var i = 0; i < (n || 4); i++) tone(base * Math.pow(2, notes[i] / 12), 0.5, 'triangle', 0.05, i * 0.06);
  }

  /* ---------------- sdk adapter ---------------- */
  var GP = { ready: false, paused: false };
  var SDK = {
    ready: false,
    init: function () {
      try {
        if (window.CrazyGames && window.CrazyGames.SDK) {
          var p = window.CrazyGames.SDK.init();
          if (p && p.then) p.then(function () { SDK.ready = true; }, function () { });
          else SDK.ready = true;
        }
      } catch (e) { }
      try {
        if (window.GamePix) {
          window.GamePix.lifecycle.loading(100);
          Promise.resolve(window.GamePix.lifecycle.loaded()).then(function () { GP.ready = true; }, function () { });
          window.GamePix.events.on('pause', function () {
            GP.paused = true;
            if (ambGain) { try { ambGain.gain.value = 0; } catch (e) { } }
          });
          window.GamePix.events.on('resume', function () {
            GP.paused = false;
            if (ambGain) { try { ambGain.gain.value = S.muted ? 0 : 0.05; } catch (e) { } }
          });
        }
      } catch (e) { }
    },
    start: function () {
      try { if (SDK.ready) window.CrazyGames.SDK.game.gameplayStart(); } catch (e) { }
      try { if (GP.ready) window.GamePix.lifecycle.gameStart(); } catch (e) { }
    },
    stop: function () { try { if (SDK.ready) window.CrazyGames.SDK.game.gameplayStop(); } catch (e) { } },
    happy: function () { try { if (SDK.ready) window.CrazyGames.SDK.game.happytime(); } catch (e) { } },
    ad: function (cb) {
      if (window.GamePix && GP.ready) {
        var doneGP = false;
        var finGP = function () { if (!doneGP) { doneGP = true; cb(); } };
        try {
          Promise.resolve(window.GamePix.ads.interstitial()).then(finGP, finGP);
        } catch (e) { finGP(); }
        setTimeout(finGP, 12000);
        return;
      }
      if (!SDK.ready) { cb(); return; }
      var done = false;
      var finish = function () { if (!done) { done = true; cb(); } };
      try {
        window.CrazyGames.SDK.ad.requestAd('midgame', {
          adStarted: function () { }, adFinished: finish, adError: finish
        });
      } catch (e) { finish(); }
      setTimeout(finish, 8000);
    }
  };

  /* ---------------- layout ---------------- */
  var previewLv = null;
  function level() {
    if (previewLv) return previewLv;
    var i = S.li;
    if (!LEVELS[i]) LEVELS[i] = C.makeLevel(i) || C.fallback(i);
    return LEVELS[i];
  }

  /* A portal can serve the game in a fixed 640x360 frame. On a narrow phone that
     frame overflows sideways and only a centred slice of it is on screen, so every
     bit of HUD, the footer and the hint have to live in a centred safe column that
     is narrower than any phone that could be showing it. */
  function isShortFrame() { return H < 430 && W < 680; }

  function hintFontSize() { return SHORT ? 11 : (W < 420 ? 12 : 13); }

  function measureTipLines() {
    var txt = tipFor(level());
    if (!txt) return [];
    ctx.save();
    ctx.font = '600 ' + hintFontSize() + 'px ui-sans-serif,system-ui,sans-serif';
    var lines = wrapText(txt, Math.min(SAFE, 520) - 24);
    ctx.restore();
    return lines;
  }

  function inFrame() {
    try { return window.self !== window.top; } catch (e) { return true; }
  }

  function computeBoard() {
    var lv = level();
    SHORT = isShortFrame();
    // Inside a fixed frame the visible slice can be as narrow as a 320px phone,
    // so the safe column has to assume that; standalone it only has to fit itself.
    SAFE = SHORT ? Math.min(W, inFrame() ? 320 : 360) : W;
    var hudH = SHORT ? 40 : 58;
    var tipLines = measureTipLines();
    var hintLH = SHORT ? 13 : 15;
    var dotsH = SHORT ? 10 : 12;
    var textH = SHORT ? 14 : 16;
    var padB = SHORT ? 6 : 12;
    var bottom = H - padB;
    var hintTop = bottom - tipLines.length * hintLH;
    var dotsCenter = hintTop - 5 - dotsH / 2;
    var footerBaseline = dotsCenter - dotsH / 2 - 5;
    var bottomTop = footerBaseline - textH;
    LAY = {
      hudH: hudH, tipLines: tipLines, hintLH: hintLH,
      hintTop: hintTop, dotsCenter: dotsCenter, footerBaseline: footerBaseline
    };
    var areaTop = hudH;
    var areaH = Math.max(90, bottomTop - areaTop);
    var availW = SAFE - (SHORT ? 14 : 36);
    var cell = Math.floor(Math.min(availW, areaH) / (lv.size + 0.7));
    cell = Math.max(16, cell);
    var bw = cell * lv.size;
    board = { x: Math.round(W / 2 - bw / 2), y: Math.round(areaTop + (areaH - bw) / 2), cell: cell, w: bw };
    applyHudLayout();
  }

  function applyHudLayout() {
    var hd = document.getElementById('hud');
    if (!hd) return;
    hd.style.width = SAFE + 'px';
    hd.style.height = LAY.hudH + 'px';
    var cd = document.getElementById('card');
    if (cd) cd.style.maxWidth = (SAFE - 8) + 'px';
    if (document.body) document.body.classList.toggle('short', SHORT);
  }

  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.floor(W * DPR); cv.height = Math.floor(H * DPR);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    bgGrad = ctx.createLinearGradient(0, 0, W * 0.4, H);
    bgGrad.addColorStop(0, '#080d1d');
    bgGrad.addColorStop(0.55, '#0a1130');
    bgGrad.addColorStop(1, '#05070f');
    computeBoard();
  }

  /* ---------------- game flow ---------------- */
  function startLevel(i) {
    overlay.classList.remove('title');
    document.body.classList.remove('title-mode');
    S.li = Math.max(0, Math.min(TOTAL - 1, i));
    var lv = level();
    S.oris = lv.start.slice();
    S.moves = 0;
    S.solved = false;
    S.beam = S.instant ? 1 : 0;
    S.particles = [];
    S.shake = 0;
    S.tip = 0;
    litPrev = {};
    S.screen = 'play';
    hideOverlay();
    computeBoard();
    updateHud();
    SDK.start();
  }

  function updateHud() {
    document.getElementById('levelLabel').textContent = 'LEVEL ' + (S.li + 1);
    document.getElementById('moves').textContent = S.moves + (S.moves === 1 ? ' turn' : ' turns');
    var sb = document.getElementById('btnSound');
    sb.textContent = S.muted ? '\u266A' : '\u266B';
    sb.style.opacity = S.muted ? 0.45 : 1;
  }

  function rotateMirror(i) {
    if (S.solved) return;
    var prevOri = S.oris[i];
    S.oris[i] = S.oris[i] ? 0 : 1;
    S.anim = { i: i, a0: angOf(prevOri), a1: angOf(S.oris[i]), t0: performance.now(), dur: 150 };
    S.moves++;
    S.beam = S.instant ? 1 : 0;
    tone(440 + i * 60, 0.09, 'triangle', 0.05);
    updateHud();
    var lv = level();
    var r = C.trace(lv, S.oris);
    var lit = Object.keys(r.lit);
    for (var k = 0; k < lit.length; k++) {
      if (!litPrev[lit[k]]) {
        var p = lit[k].split(',');
        spawnSpark(p[0] | 0, p[1] | 0, COL.gold, 10);
        tone(660 + Math.random() * 120, 0.18, 'sine', 0.05, 0.02);
      }
    }
    litPrev = r.lit;
    if (lit.length === lv.targets.length) complete();
  }

  function complete() {
    S.solved = true;
    S.shake = 9;
    S.beam = 0;
    var stars = C.starsFor(level(), S.moves);
    S.newStars = stars;
    var prev = S.stars['L' + S.li] || 0;
    if (stars > prev) { S.stars['L' + S.li] = stars; S.lastAward = (stars - prev) * 100; }
    else S.lastAward = 0;
    var key = 'L' + S.li;
    if (!S.best[key] || S.moves < S.best[key]) S.best[key] = S.moves;
    var isFinal = S.li >= TOTAL - 1;
    if (!S.dev) {
      S.unlocked = Math.max(S.unlocked, Math.min(TOTAL, S.li + 2));
      if (isFinal) S.finished = true;
    }
    save();
    chord(392, stars >= 3 ? 5 : 4);
    var cx = board.x + board.w / 2, cy = board.y + board.w / 2;
    for (var i = 0; i < 90; i++) {
      var a = Math.random() * Math.PI * 2, sp = 1.4 + Math.random() * 5.2;
      S.particles.push({
        x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1.2,
        life: 900 + Math.random() * 700, max: 1600,
        c: ['#ffd166', '#3fe3ff', '#ff56d1', '#ffffff'][i % 4],
        r: 1.6 + Math.random() * 2.4, g: 0.06
      });
    }
    SDK.happy();
    SDK.stop();
    setTimeout(function () {
      var show = function () { if (isFinal) showEnding(); else showComplete(); };
      if (!isFinal && (S.li + 1) % 3 === 0) SDK.ad(show); else show();
    }, 820);
  }

  function spawnSpark(cx, cy, color, n) {
    var px = board.x + (cx + 0.5) * board.cell, py = board.y + (cy + 0.5) * board.cell;
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, sp = 0.7 + Math.random() * 2.6;
      S.particles.push({
        x: px, y: py, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 420 + Math.random() * 320, max: 740, c: 'rgb(' + color.join(',') + ')', r: 1 + Math.random() * 1.6, g: 0.02
      });
    }
  }

  /* ---------------- overlays ---------------- */
  var overlay = document.getElementById('overlay'), card = document.getElementById('card');
  function showOverlay(html) { card.innerHTML = html; overlay.classList.add('show'); }
  function hideOverlay() { overlay.classList.remove('show'); }

  function starRow(n, size) {
    var s = '';
    for (var i = 0; i < 3; i++) {
      s += '<span class="star' + (i < n ? ' on' : '') + (size === 'big' ? ' big' : '') + '">\u2605</span>';
    }
    return s;
  }

  function showTitle() {
    S.screen = 'title';
    overlay.classList.add('title');
    document.body.classList.add('title-mode');
    var started = S.unlocked > 1;
    var stars = totalStars();
    var done = !!S.finished;
    var html = '<div class="logo">PRISM<br>PATH</div>' +
      '<div class="sub">Turn the mirrors. Bend the light.<br>Light every target to clear the level.</div>' +
      '<div class="stats">' +
      '<div class="stat"><b>' + points().toLocaleString() + '</b><span>points</span></div>' +
      '<div class="stat"><b>' + stars + '/' + (TOTAL * 3) + '</b><span>stars</span></div>' +
      '<div class="stat"><b>' + clearedCount() + '/' + TOTAL + '</b><span>levels</span></div>' +
      '</div>' +
      '<div class="stack">' +
      '<button class="primary big" id="btnPlay">' + (done ? 'PLAY AGAIN' : (started ? 'CONTINUE \u00b7 LEVEL ' + S.unlocked : 'PLAY')) + '</button>' +
      '<button id="btnLevels">Level select</button>' +
      '</div>' +
      '<div class="small">' + (done ? 'All ' + TOTAL + ' levels cleared \u00b7 thanks for playing' : TOTAL + ' levels \u00b7 mirrors, prisms, locked mirrors') + '</div>';
    showOverlay(html);
    document.getElementById('btnPlay').onclick = function () { ac(); ambient(); startLevel(done ? 0 : (started ? S.unlocked - 1 : 0)); };
    document.getElementById('btnLevels').onclick = showLevels;
  }

  function showLevels() {
    S.screen = 'levels';
    overlay.classList.remove('title');
    var g = '<div class="title">Levels</div>' +
      '<div class="hintline">' + totalStars() + ' / ' + (TOTAL * 3) + ' stars \u00b7 ' + points().toLocaleString() + ' points</div>' +
      '<div class="grid levels">';
    for (var i = 0; i < TOTAL; i++) {
      var st = S.stars['L' + i] || 0;
      var locked = i >= S.unlocked;
      g += '<button class="lv' + (st === 3 ? ' done' : '') + (locked ? ' locked' : '') + '" data-i="' + i + '">' +
        '<span class="num">' + (i + 1) + '</span><span class="st">' + starRow(st) + '</span></button>';
    }
    g += '</div><div class="row" style="margin-top:10px"><button id="btnBack">Back</button></div>';
    showOverlay(g);
    Array.prototype.forEach.call(card.querySelectorAll('.lv'), function (b) {
      b.onclick = function () { ac(); startLevel(+b.getAttribute('data-i')); };
    });
    document.getElementById('btnBack').onclick = function () { showTitle(); };
  }

  function showEnding() {
    S.screen = 'ending';
    var html = '<div class="logo end">PRISM PATH</div>' +
      '<div class="title" style="margin-top:4px">Path complete</div>' +
      '<div class="sub">Every target lit, all ' + TOTAL + ' levels cleared.</div>' +
      '<div class="stats">' +
      '<div class="stat"><b>' + points().toLocaleString() + '</b><span>points</span></div>' +
      '<div class="stat"><b>' + totalStars() + '/' + (TOTAL * 3) + '</b><span>stars</span></div>' +
      '<div class="stat"><b>' + clearedCount() + '/' + TOTAL + '</b><span>levels</span></div>' +
      '</div>' +
      '<div class="small" style="margin-top:6px">Prism Path \u00b7 made by zozelmaystro<br>Thanks for playing.</div>' +
      '<div class="stack" style="margin-top:12px">' +
      '<button class="primary big" id="btnAgain">Play again</button>' +
      '<button id="btnEndLevels">Level select</button>' +
      '</div>';
    showOverlay(html);
    document.getElementById('btnAgain').onclick = function () { ac(); startLevel(0); };
    document.getElementById('btnEndLevels').onclick = showLevels;
  }

  function showComplete() {
    var isLast = S.li >= TOTAL - 1;
    var best = S.best['L' + S.li];
    var html = '<div class="title">Level ' + (S.li + 1) + ' cleared</div>' +
      '<div class="stars">' + starRow(S.newStars, 'big') + '</div>' +
      '<div class="hintline">' + S.moves + (S.moves === 1 ? ' turn' : ' turns') +
      (S.lastAward ? ' \u00b7 +' + S.lastAward + ' points' : ' \u00b7 no new points') +
      (best && best < S.moves ? '<br>best ' + best : '') + '</div>' +
      '<div class="stack">' +
      (isLast ? '<button class="primary big" id="btnNext">Back to levels</button>'
        : '<button class="primary big" id="btnNext">Next level</button>') +
      '<div class="row"><button id="btnReplay">Replay</button><button id="btnHome">Levels</button></div>' +
      '</div>';
    showOverlay(html);
    document.getElementById('btnNext').onclick = function () {
      if (isLast) { showLevels(); return; }
      var next = S.li + 1;
      if ((S.li + 1) % 5 === 0) SDK.ad(function () { startLevel(next); });
      else startLevel(next);
    };
    document.getElementById('btnReplay').onclick = function () { startLevel(S.li); };
    document.getElementById('btnHome').onclick = showLevels;
  }

  /* ---------------- input ---------------- */
  function pointerCell(ev) {
    var rect = cv.getBoundingClientRect();
    var x = (ev.clientX - rect.left), y = (ev.clientY - rect.top);
    if (x < board.x || y < board.y || x > board.x + board.w || y > board.y + board.w) return null;
    return { x: Math.floor((x - board.x) / board.cell), y: Math.floor((y - board.y) / board.cell) };
  }

  function onPointer(ev) {
    if (S.screen !== 'play') return;
    ev.preventDefault();
    ac();
    var c = pointerCell(ev);
    if (!c) return;
    var lv = level();
    for (var i = 0; i < lv.mirrors.length; i++) {
      if (lv.mirrors[i].x === c.x && lv.mirrors[i].y === c.y) { rotateMirror(i); return; }
    }
  }

  cv.addEventListener('pointerdown', onPointer, { passive: false });
  window.addEventListener('resize', function () { resize(); });
  document.getElementById('btnReset').onclick = function () { if (S.screen === 'play') startLevel(S.li); };
  document.getElementById('btnMenu').onclick = function () { if (S.screen === 'play') { SDK.stop(); showLevels(); } };
  document.getElementById('btnSound').onclick = function () {
    S.muted = !S.muted; save(); updateHud();
    if (ambGain) { try { ambGain.gain.value = S.muted ? 0 : 0.05; } catch (e) { } }
    if (!S.muted) tone(660, 0.1, 'sine', 0.05);
  };

  /* ---------------- drawing ---------------- */
  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
  function cellCenter(cx, cy) { return [board.x + (cx + 0.5) * board.cell, board.y + (cy + 0.5) * board.cell]; }

  var PALETTES = [
    { a: '#080d1d', blobs: [[0.2, 0.15, '#1b3fa0', 0.16], [0.85, 0.3, '#7a1fa0', 0.12], [0.5, 0.95, '#0e6a8a', 0.14]] },
    { a: '#0b0a1e', blobs: [[0.25, 0.2, '#5a2bb0', 0.17], [0.8, 0.35, '#a01f7a', 0.12], [0.5, 0.9, '#2b4ab0', 0.13]] },
    { a: '#04121a', blobs: [[0.2, 0.2, '#0f7a8a', 0.16], [0.85, 0.3, '#1f9a6a', 0.12], [0.5, 0.95, '#2b6ab0', 0.12]] },
    { a: '#160a12', blobs: [[0.2, 0.15, '#a02b5a', 0.15], [0.85, 0.35, '#c06a1f', 0.1], [0.5, 0.9, '#5a2bb0', 0.12]] },
    { a: '#0a0f0c', blobs: [[0.2, 0.2, '#1f8a5a', 0.14], [0.85, 0.3, '#8aa01f', 0.1], [0.5, 0.9, '#0f6a8a', 0.12]] }
  ];
  function paletteFor(i) { return PALETTES[Math.floor(i / 17) % PALETTES.length]; }
  function drawBackground(t) {
    var pal = paletteFor(S.screen === 'play' ? S.li : 0);
    ctx.fillStyle = pal.a;
    ctx.fillRect(0, 0, W, H);
    var blobs = pal.blobs;
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < blobs.length; i++) {
      var b = blobs[i], r = Math.max(W, H) * 0.55;
      var g = ctx.createRadialGradient(W * b[0], H * b[1], 0, W * b[0], H * b[1], r);
      g.addColorStop(0, b[2]);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = b[3] * (0.85 + 0.15 * Math.sin(t / 2600 + i));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    var vg = ctx.createRadialGradient(W * 0.5, H * 0.45, Math.min(W, H) * 0.22, W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.5)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  }

  function drawBoardFrame() {
    var pad = Math.round(board.cell * 0.34);
    rr(board.x - pad, board.y - pad, board.w + pad * 2, board.w + pad * 2, Math.round(board.cell * 0.36));
    ctx.fillStyle = 'rgba(9,15,34,0.72)';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = S.solved ? 'rgba(255,209,102,0.55)' : 'rgba(120,170,255,0.16)';
    ctx.stroke();
  }

  function drawCells() {
    var lv = level(), cell = board.cell, inset = Math.max(2, cell * 0.06);
    for (var y = 0; y < lv.size; y++) {
      for (var x = 0; x < lv.size; x++) {
        rr(board.x + x * cell + inset, board.y + y * cell + inset, cell - inset * 2, cell - inset * 2, Math.round(cell * 0.18));
        ctx.fillStyle = 'rgba(255,255,255,0.022)';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(120,170,255,0.075)';
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.028)';
        ctx.fillRect(board.x + x * cell + inset, board.y + y * cell + inset, cell - inset * 2, Math.max(1, cell * 0.07));
      }
    }
  }

  function drawWalls() {
    var lv = level(), cell = board.cell, inset = Math.max(2, cell * 0.07);
    for (var i = 0; i < lv.walls.length; i++) {
      var w = lv.walls[i];
      var px = board.x + w[0] * cell + inset, py = board.y + w[1] * cell + inset, s = cell - inset * 2;
      rr(px, py, s, s, Math.round(cell * 0.2));
      var g = ctx.createLinearGradient(px, py, px + s, py + s);
      g.addColorStop(0, '#202b52');
      g.addColorStop(1, '#111a36');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(130,175,255,0.22)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.save();
      ctx.beginPath(); rr(px, py, s, s, Math.round(cell * 0.2)); ctx.clip();
      ctx.strokeStyle = 'rgba(160,200,255,0.08)';
      ctx.lineWidth = Math.max(1, cell * 0.06);
      for (var k = -1; k < 3; k++) {
        ctx.beginPath();
        ctx.moveTo(px + s * k * 0.5, py + s);
        ctx.lineTo(px + s * (k * 0.5 + 1), py);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function angOf(o) { return o ? -Math.PI / 4 : Math.PI / 4; }
  function drawMirrorAt(x, y, angle, on, locked) {
    var cell = board.cell, c = cellCenter(x, y), half = cell * 0.3;
    var dx = Math.cos(angle) * half, dy = Math.sin(angle) * half;
    var x1 = c[0] - dx, y1 = c[1] - dy, x2 = c[0] + dx, y2 = c[1] + dy;
    var base = locked ? COL.lock : [150, 200, 255];
    ctx.save();
    ctx.lineCap = 'round';
    ctx.shadowColor = on ? 'rgba(120,240,255,0.95)' : 'rgba(90,170,255,0.45)';
    ctx.shadowBlur = on ? cell * 0.5 : cell * 0.22;
    ctx.strokeStyle = on ? 'rgba(225,250,255,0.95)' : 'rgba(' + base[0] + ',' + base[1] + ',' + base[2] + ',0.62)';
    ctx.lineWidth = Math.max(3, cell * 0.1);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = on ? '#ffffff' : 'rgba(235,245,255,0.9)';
    ctx.lineWidth = Math.max(1, cell * 0.028);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    if (locked) {
      ctx.fillStyle = 'rgba(168,150,255,0.9)';
      ctx.beginPath(); ctx.arc(c[0], c[1], cell * 0.055, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawMirrors(hitSet) {
    var lv = level();
    for (var i = 0; i < (lv.fixed || []).length; i++) {
      drawMirrorAt(lv.fixed[i].x, lv.fixed[i].y, angOf(lv.fixed[i].ori), false, true);
    }
    var now = performance.now();
    for (var j = 0; j < lv.mirrors.length; j++) {
      var a = angOf(S.oris[j]), an = S.anim;
      if (an && an.i === j) {
        var k = Math.min(1, (now - an.t0) / an.dur);
        var e = 1 - Math.pow(1 - k, 3);
        a = an.a0 + (an.a1 - an.a0) * e;
      }
      drawMirrorAt(lv.mirrors[j].x, lv.mirrors[j].y, a, hitSet[j], false);
    }
  }

  function drawPrisms(t) {
    var lv = level(), cell = board.cell;
    for (var i = 0; i < (lv.prisms || []).length; i++) {
      var c = cellCenter(lv.prisms[i][0], lv.prisms[i][1]);
      var r = cell * 0.27;
      var pulse = 0.8 + 0.2 * Math.sin(t / 360 + i);
      ctx.save();
      ctx.translate(c[0], c[1]);
      ctx.rotate(Math.PI / 4);
      ctx.shadowColor = 'rgba(200,120,255,0.85)';
      ctx.shadowBlur = cell * 0.4 * pulse;
      var g = ctx.createLinearGradient(-r, -r, r, r);
      g.addColorStop(0, 'rgba(150,235,255,0.95)');
      g.addColorStop(1, 'rgba(255,120,230,0.95)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.rect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44); ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = Math.max(1, cell * 0.02);
      ctx.beginPath();
      ctx.moveTo(c[0] - r * 0.5, c[1]); ctx.lineTo(c[0] + r * 0.5, c[1]);
      ctx.moveTo(c[0], c[1] - r * 0.5); ctx.lineTo(c[0], c[1] + r * 0.5);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawSource(t) {
    var lv = level(), cell = board.cell, c = cellCenter(lv.source.x, lv.source.y);
    var d = lv.source.dir;
    var ang = d === 0 ? 0 : d === 1 ? Math.PI / 2 : d === 2 ? Math.PI : -Math.PI / 2;
    var pulse = 0.72 + 0.28 * Math.sin(t / 420);
    ctx.save();
    ctx.translate(c[0], c[1]);
    ctx.rotate(ang);
    ctx.shadowColor = 'rgba(90,220,255,0.9)';
    ctx.shadowBlur = cell * 0.5 * pulse;
    ctx.fillStyle = 'rgba(180,245,255,0.95)';
    ctx.beginPath();
    var s = cell * 0.17;
    ctx.moveTo(s, 0); ctx.lineTo(-s * 0.75, -s * 0.85); ctx.lineTo(-s * 0.75, s * 0.85);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = 0.5 * pulse;
    ctx.strokeStyle = 'rgba(90,220,255,0.8)';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(c[0], c[1], cell * 0.33 * pulse, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  function drawTargets(litSet, t) {
    var lv = level(), cell = board.cell;
    for (var i = 0; i < lv.targets.length; i++) {
      var tg = lv.targets[i];
      var c = cellCenter(tg.x, tg.y);
      var lit = !!litSet[tg.x + ',' + tg.y];
      var col = tg.c === 1 ? COL.mag : COL.cyan;
      var rgb = 'rgb(' + col.join(',') + ')';
      var r = cell * 0.24;
      ctx.save();
      if (lit) {
        var pulse = 0.85 + 0.15 * Math.sin(t / 220 + i);
        var g = ctx.createRadialGradient(c[0], c[1], 0, c[0], c[1], r * 2.1);
        g.addColorStop(0, 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',0.5)');
        g.addColorStop(1, 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(c[0], c[1], r * 2.1, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + (0.9 * pulse).toFixed(2) + ')';
        ctx.lineWidth = Math.max(2, cell * 0.055);
        ctx.beginPath(); ctx.arc(c[0], c[1], r * pulse, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.beginPath(); ctx.arc(c[0], c[1], r * 0.42, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.strokeStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',0.55)';
        ctx.lineWidth = Math.max(2, cell * 0.045);
        ctx.beginPath(); ctx.arc(c[0], c[1], r, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',0.18)';
        ctx.beginPath(); ctx.arc(c[0], c[1], r * 0.34, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawBeam(paths, frac, solved) {
    if (!paths || !paths.length) return;
    for (var pi = 0; pi < paths.length; pi++) {
      var pts = paths[pi].pts, c = paths[pi].c || 0;
      if (!pts || pts.length < 2) continue;
      var px = [];
      for (var i = 0; i < pts.length; i++) px.push(cellCenter(pts[i][0], pts[i][1]));
      var total = 0, segs = [], j;
      for (j = 1; j < px.length; j++) {
        var dx = px[j][0] - px[j - 1][0], dy = px[j][1] - px[j - 1][1];
        var L = Math.sqrt(dx * dx + dy * dy);
        segs.push(L); total += L;
      }
      var want = total * frac, path = [px[0]], acc = 0;
      for (j = 0; j < segs.length; j++) {
        if (acc + segs[j] <= want) { path.push(px[j + 1]); acc += segs[j]; }
        else {
          var f = segs[j] > 0 ? (want - acc) / segs[j] : 0;
          path.push([px[j][0] + (px[j + 1][0] - px[j][0]) * f, px[j][1] + (px[j + 1][1] - px[j][1]) * f]);
          break;
        }
      }
      if (path.length < 2) continue;
      var col = solved ? COL.gold : (c === 1 ? COL.mag : COL.cyan);
      var passes = [
        { w: board.cell * 0.30, a: 0.10 },
        { w: board.cell * 0.14, a: 0.22 },
        { w: board.cell * 0.055, a: 0.85 }
      ];
      ctx.save();
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.globalCompositeOperation = 'lighter';
      for (var p = 0; p < passes.length; p++) {
        ctx.strokeStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + passes[p].a + ')';
        ctx.lineWidth = passes[p].w;
        ctx.beginPath();
        ctx.moveTo(path[0][0], path[0][1]);
        for (j = 1; j < path.length; j++) ctx.lineTo(path[j][0], path[j][1]);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineWidth = Math.max(1, board.cell * 0.018);
      ctx.beginPath();
      ctx.moveTo(path[0][0], path[0][1]);
      for (j = 1; j < path.length; j++) ctx.lineTo(path[j][0], path[j][1]);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawParticles() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = S.particles.length - 1; i >= 0; i--) {
      var p = S.particles[i];
      if (p.life <= 0) { S.particles.splice(i, 1); continue; }
      p.vy += p.g * 16 * 0.06;
      p.x += p.vx * 16 * 0.06;
      p.y += p.vy * 16 * 0.06;
      var a = Math.max(0, p.life / p.max);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.c;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (0.6 + a * 0.7), 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawFooter(litCount, total) {
    if (!LAY) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '700 ' + (SHORT ? 10 : 12) + 'px ui-sans-serif,system-ui,sans-serif';
    ctx.fillStyle = S.solved ? 'rgba(255,209,102,0.95)' : 'rgba(150,180,220,0.78)';
    ctx.fillText(litCount + ' / ' + total + ' TARGETS LIT', W / 2, LAY.footerBaseline);
    var gap = SHORT ? 12 : 14, startX = W / 2 - (total - 1) * gap / 2, r = SHORT ? 2.8 : 3.2;
    for (var i = 0; i < total; i++) {
      ctx.beginPath();
      ctx.arc(startX + i * gap, LAY.dotsCenter, r, 0, Math.PI * 2);
      ctx.fillStyle = i < litCount ? 'rgba(255,209,102,0.95)' : 'rgba(140,170,210,0.28)';
      ctx.fill();
    }
    ctx.restore();
  }

  function tipFor(lv) {
    if (lv.prisms && lv.prisms.length && lv.targets.some(function (t) { return t.c === 1; }))
      return 'Prisms split the beam. The magenta branch only lights magenta targets.';
    if (lv.prisms && lv.prisms.length) return 'Prisms split the beam in two. Light every target.';
    if (lv.fixed && lv.fixed.length) return 'Violet mirrors are locked in place. Work around them.';
    if (S.li === 0) return 'Tap the mirror to turn it';
    return null;
  }

  function drawTip() {
    if (S.screen !== 'play' || S.solved || S.moves > 1) return;
    if (!LAY || !LAY.tipLines.length) return;
    ctx.save();
    ctx.globalAlpha = 0.55 + 0.25 * Math.sin(performance.now() / 500);
    ctx.fillStyle = '#9db3d4';
    ctx.font = '600 ' + hintFontSize() + 'px ui-sans-serif,system-ui,sans-serif';
    ctx.textAlign = 'center';
    for (var i = 0; i < LAY.tipLines.length; i++) {
      ctx.fillText(LAY.tipLines[i], W / 2, LAY.hintTop + LAY.hintLH * (i + 1) - 3);
    }
    ctx.restore();
  }

  function wrapText(text, maxW) {
    var words = text.split(' '), out = [], cur = '';
    for (var i = 0; i < words.length; i++) {
      var next = cur ? cur + ' ' + words[i] : words[i];
      if (cur && ctx.measureText(next).width > maxW) { out.push(cur); cur = words[i]; }
      else cur = next;
    }
    if (cur) out.push(cur);
    return out;
  }

  function draw(t) {
    ctx.save();
    if (S.shake > 0.2) ctx.translate((Math.random() - 0.5) * S.shake, (Math.random() - 0.5) * S.shake);
    drawBackground(t);
    if (S.screen === 'title') { drawTitleDemo(t); ctx.restore(); return; }
    if (S.screen !== 'play') { ctx.restore(); return; }
    var lv = level();
    var r = C.trace(lv, S.oris);
    var hitSet = {};
    for (var i = 0; i < r.usedMirrors.length; i++) hitSet[r.usedMirrors[i]] = true;
    drawBoardFrame();
    drawCells();
    drawWalls();
    drawBeam(r.paths, S.beam, S.solved);
    drawPrisms(t);
    drawTargets(r.lit, t);
    drawMirrors(hitSet);
    drawSource(t);
    drawParticles();
    drawFooter(Object.keys(r.lit).length, lv.targets.length);
    drawTip();
    ctx.restore();
  }

  var titleDemo = { step: -1, oris: null };
  function drawTitleDemo(t) {
    var idx = 11;
    if (!LEVELS[idx]) LEVELS[idx] = C.makeLevel(idx) || C.fallback(idx);
    var lv = LEVELS[idx];
    if (!titleDemo.oris || titleDemo.oris.length !== lv.mirrors.length) titleDemo.oris = lv.start.slice();
    var step = Math.floor(t / 1600);
    if (step !== titleDemo.step) {
      titleDemo.step = step;
      var k = (step * 3) % lv.mirrors.length;
      titleDemo.oris[k] = titleDemo.oris[k] ? 0 : 1;
    }
    var savedLi = S.li, savedOris = S.oris, savedSolved = S.solved, savedBeam = S.beam;
    previewLv = lv; S.li = idx; S.oris = titleDemo.oris; S.solved = false; S.beam = 1;
    computeBoard();
    var r = C.trace(lv, titleDemo.oris);
    var hitSet = {};
    for (var i = 0; i < r.usedMirrors.length; i++) hitSet[r.usedMirrors[i]] = true;
    ctx.globalAlpha = 0.9;
    drawBoardFrame(); drawCells(); drawWalls();
    drawBeam(r.paths, 1, false);
    drawPrisms(t); drawTargets(r.lit, t); drawMirrors(hitSet); drawSource(t); drawParticles();
    ctx.globalAlpha = 1;
    previewLv = null; S.li = savedLi; S.oris = savedOris; S.solved = savedSolved; S.beam = savedBeam;
    computeBoard();
  }

  function update(dt) {
    if (S.beam < 1) S.beam = Math.min(1, S.beam + dt / 260);
    if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 0.02);
    for (var i = S.particles.length - 1; i >= 0; i--) S.particles[i].life -= dt;
  }

  function frame(now) {
    if (GP.paused) { last = now; requestAnimationFrame(frame); return; }
    var dt = Math.min(60, now - last || 16);
    last = now;
    update(dt);
    draw(now);
    requestAnimationFrame(frame);
  }

  /* ---------------- boot ---------------- */
  load();
  SDK.init();
  resize();
  updateHud();
  if (/[?&]fast=1/.test(location.search)) S.instant = true;
  var qm = /[?&]level=(\d+)/.exec(location.search);
  if (qm) {
    S.dev = true;
    S.unlockedSaved = S.unlocked;
    S.unlocked = TOTAL;
    startLevel(Math.max(0, Math.min(TOTAL - 1, (+qm[1]) - 1)));
  }
  else showTitle();
  requestAnimationFrame(function (t) { last = t; frame(t); });

  window.PP = { S: S, startLevel: startLevel, rotate: rotateMirror, LEVELS: LEVELS, showEnding: showEnding, showLevels: showLevels, showTitle: showTitle };
})();
