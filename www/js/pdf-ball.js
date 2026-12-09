/* PDF viewer: optional floating tool ball + "hide bottom bar".
   A thin layer over the viewer's own tool system (pdfSetTool, pdfUndo, the palette...) - nothing is replaced.
   Both options are off by default and live in the PDF menu (the three dots), under "Quick tools". */
(function () {
  'use strict';
  var K_BALL = 'orbitPdfBall', K_BAR = 'orbitPdfBarHidden', K_POS = 'orbitPdfBallPos', K_PEN = 'orbitPdfPenOnly', K_SZ = 'orbitPdfBallSize', K_FD = 'orbitPdfBallFade';
  var SIZES = [['Small', .8], ['Medium', 1], ['Large', 1.25]], FADES = [['Faint', .3], ['Normal', .55], ['Solid', 1]], szI = 1, fdI = 1;
  var HALF = 27;
  var TOOLS = [
    ['hand', 'ph-hand', 'Read'], ['hl', 'ph-highlighter', 'Highlight'], ['pen', 'ph-pencil-simple-line', 'Pen'],
    ['text', 'ph-text-t', 'Text'], ['erase', 'ph-eraser', 'Eraser'], ['undo', 'ph-arrow-u-up-left', 'Undo'], ['more', 'ph-dots-three', 'More']
  ];
  var ICONS = { hand: 'ph-hand', hl: 'ph-highlighter', pen: 'ph-pencil-simple-line', text: 'ph-text-t', note: 'ph-note', erase: 'ph-eraser' };
  var penOnly = false, quick, quickOn = false, lpT = 0, longFired = false, modal, ball, scrim, pal, bubbles = [], open = false, idleT = 0, ballOn = false, barHidden = false, pos = { side: 'r', y: 0.58 }, moved = false;

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function $(id) { return document.getElementById(id); }
  function W() { return window.innerWidth || 400; }
  function H() { return window.innerHeight || 800; }
  function sat() { return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sa-top')) || 0; }
  function sab() { return parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sa-bottom')) || 0; }

  function build() {
    modal = $('pdfViewerModal'); if (!modal || $('pdfBall')) return;
    scrim = document.createElement('div'); scrim.id = 'pdfBallScrim'; modal.appendChild(scrim);
    pal = document.createElement('div'); pal.id = 'pdfBallPal'; modal.appendChild(pal);
    TOOLS.forEach(function (t) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'pb-tool'; b.dataset.t = t[0]; b.setAttribute('aria-label', t[2]); b.title = t[2];
      b.innerHTML = '<i class="ph-bold ' + t[1] + '"></i>';
      b.addEventListener('click', function (e) { e.stopPropagation(); pick(t[0]); });
      modal.appendChild(b); bubbles.push(b);
    });
    ball = document.createElement('button'); ball.type = 'button'; ball.id = 'pdfBall'; ball.setAttribute('aria-label', 'Tool ball');
    ball.innerHTML = '<i class="ph-bold ph-hand"></i><span class="pb-dot" style="display:none"></span>';
    modal.appendChild(ball);
    quick = document.createElement('div'); quick.id = 'pdfBallQuick'; modal.appendChild(quick);
    scrim.addEventListener('click', function () { toggle(false); hideQuick(); });
    bindDrag();
    window.addEventListener('resize', function () { place(); });
  }

  /* ---- position ---- */
  function rail() {
    var bar = document.querySelector('#pdfViewerModal .pdf-bottom');
    if (barHidden || !bar || !bar.offsetHeight) return { w: 0, h: 0 };
    return bar.offsetHeight > bar.offsetWidth * 1.5 ? { w: bar.offsetWidth, h: 0 } : { w: 0, h: bar.offsetHeight };
  }
  function R() { return W() - rail().w; }
  function bounds() {
    var r = rail();
    return { minY: sat() + 66, maxY: Math.max(sat() + 120, H() - r.h - sab() - 62), maxX: R() - 54 };
  }
  function place(animate) {
    if (!ball) return; var b = bounds();
    var y = Math.min(b.maxY, Math.max(b.minY, pos.y * H()));
    if (animate) ball.classList.add('snap');
    ball.style.left = (pos.side === 'l' ? 6 : b.maxX - 6) + 'px'; ball.style.top = y + 'px';
    if (!open) placePal();
  }
  function center() { return { x: parseFloat(ball.style.left) + HALF, y: parseFloat(ball.style.top) + HALF }; }
  function fan() {
    /* find the biggest arc that fits on screen with bubbles that never overlap; prefer the side facing the middle of the screen */
    var c = center(), n = TOOLS.length, top = sat() + 76, bottom = H() - rail().h - sab() - 36, lo = 28, hi = R() - 28;
    var pref = Math.atan2(H() / 2 - c.y, R() / 2 - c.x) * 180 / Math.PI;
    var radii = [72, 80, 90, 100, 110, 122, 136, 150, 176, 200, 230], spans = [175, 160, 145, 130, 115, 100, 90, 80];   /* smallest arc that fits wins: keeps the fan close to the ball */
    var centres = [], A;
    for (A = -180; A < 180; A += 5) centres.push({ a: A, d: Math.abs((((A - pref) % 360) + 540) % 360 - 180) });
    centres.sort(function (x, y) { return x.d - y.d; });
    function gen(ctr, rad, span) {
      return TOOLS.map(function (_, i) { var t = (ctr - span / 2 + span * i / (n - 1)) * Math.PI / 180; return [c.x + rad * Math.cos(t), c.y + rad * Math.sin(t)]; });
    }
    function fits(pts) { return pts.every(function (p) { return p[0] > lo && p[0] < hi && p[1] > top && p[1] < bottom; }); }
    var best = null;
    for (var r = 0; r < radii.length && !best; r++) for (var s = 0; s < spans.length && !best; s++) {
      var rad = radii[r], span = spans[s];
      if (2 * rad * Math.sin(span / (n - 1) / 2 * Math.PI / 180) < 48) continue;   /* bubbles must not touch */
      for (var k = 0; k < centres.length; k++) { var pts = gen(centres[k].a, rad, span); if (fits(pts)) { best = pts; break; } }
    }
    if (!best) best = gen(pref, 80, 150).map(function (p) { return [Math.min(hi, Math.max(lo, p[0])), Math.min(bottom, Math.max(top, p[1]))]; });
    bubbles.forEach(function (e, i) { e.style.left = (best[i][0] - 23) + 'px'; e.style.top = (best[i][1] - 23) + 'px'; });
  }
  function toggle(o) {
    open = o; sync();
    scrim.classList.toggle('on', o);
    pal.classList.toggle('suspend', o);
    if (o) { fan(); bubbles.forEach(function (e, i) { setTimeout(function () { e.classList.add('show'); }, i * 28); }); ball.classList.remove('idle'); clearTimeout(idleT); }
    else { bubbles.forEach(function (e) { e.classList.remove('show'); }); wake(); placePal(); }
  }
  function wake() { if (!ball) return; ball.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(function () { if (!open) ball.classList.add('idle'); }, 2600); }

  /* ---- actions ---- */
  function pick(t) {
    if (t === 'undo') { if (window.pdfUndo) pdfUndo(); toggle(false); return; }
    if (t === 'more') { toggle(false); if (window.pdfToggleMenu) pdfToggleMenu(true); return; }
    if (pdfView.tool !== t) pdfSetTool(t);
    else if ((t === 'hl' || t === 'pen' || t === 'text') && !pdfView.paletteOpen) { pdfView.paletteOpen = true; pdfUpdateToolbar(); }
    toggle(false);
  }
  function sync() {
    if (!ball) return;
    var t = ((typeof pdfView!=='undefined'&&pdfView) && pdfView.tool) || 'hand', ic = ball.querySelector('i');
    ic.className = 'ph-bold ' + (open ? 'ph-x' : (ICONS[t] || 'ph-hand'));
    ball.querySelector('.pb-dot').style.display = (!open && t !== 'hand') ? 'block' : 'none';
    bubbles.forEach(function (b) { b.classList.toggle('cur', b.dataset.t === t); });
    placePal();
  }

  /* ---- palette lives in the bottom bar; while that bar is hidden it floats next to the ball ---- */
  function movePalette() {
    var tray = $('pdfColorTray'), pl = $('pdfPalette'), bottom = document.querySelector('#pdfViewerModal .pdf-bottom');
    if (!tray || !pl || !pal || !bottom) return;
    if (barHidden) { pal.appendChild(tray); pal.appendChild(pl); }
    else { var nav = bottom.querySelector('.pdf-navrow'); bottom.insertBefore(tray, nav); bottom.insertBefore(pl, nav); }
  }
  function placePal() {
    if (!pal || !ball) return;
    var pl = $('pdfPalette'), tr = $('pdfColorTray');
    var vis = barHidden && ballOn && ((pl && !pl.classList.contains('hidden')) || (tr && !tr.classList.contains('hidden')));
    pal.classList.toggle('show', !!vis);
    if (!vis) return;
    var c = center(), h = pal.offsetHeight || 120, below = c.y < H() / 2;
    var land = W() > H() * 1.2, pw = Math.min(380, W() - 16);
    if (land) {
      var onR = c.x > W() / 2; pw = Math.min(380, (onR ? c.x - HALF - 14 : W() - c.x - HALF - 14));
      pal.style.width = pw + 'px'; pal.style.left = (onR ? c.x - HALF - 8 - pw : c.x + HALF + 8) + 'px';
      h = pal.offsetHeight || h;
      pal.style.top = Math.max(sat() + 64, Math.min(H() - sab() - h - 10, c.y - h / 2)) + 'px'; return;
    }
    pal.style.width = ''; pal.style.left = '';
    pal.style.top = Math.max(sat() + 64, Math.min(H() - rail().h - sab() - h - 10, below ? c.y + HALF + 10 : c.y - HALF - 10 - h)) + 'px';
  }

  /* ---- long-press: undo / redo / last two colours ---- */
  function hideQuick() { if (!quick) return; quickOn = false; quick.classList.remove('show'); if (!open) scrim.classList.remove('on'); }
  function showQuick() {
    if (typeof pdfView === 'undefined') return;
    if (open) toggle(false);
    var rec = (pdfView.recent || []).slice(0, 2), items = [['undo', 'ph-arrow-u-up-left', 'Undo'], ['redo', 'ph-arrow-u-up-right', 'Redo']];
    quick.innerHTML = '';
    items.forEach(function (it) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'pq'; b.setAttribute('aria-label', it[2]); b.innerHTML = '<i class="ph-bold ' + it[1] + '"></i>';
      b.addEventListener('click', function (e) { e.stopPropagation(); if (it[0] === 'undo' && window.pdfUndo) pdfUndo(); if (it[0] === 'redo' && window.pdfRedo) pdfRedo(); hideQuick(); });
      quick.appendChild(b);
    });
    rec.forEach(function (c) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'pq pq-c'; b.style.background = c; b.setAttribute('aria-label', 'Colour ' + c);
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        if (pdfView.tool !== 'pen' && pdfView.tool !== 'hl' && pdfView.tool !== 'text') { pdfSetTool('pen'); pdfView.paletteOpen = false; }
        pdfSetColor(c); pdfUpdateToolbar(); hideQuick();
      });
      quick.appendChild(b);
    });
    var c = center(), n = quick.children.length, w = n * 40 + (n - 1) * 8, onR = c.x > R() / 2;
    quick.style.left = Math.max(6, onR ? c.x - HALF - 10 - w : c.x + HALF + 10) + 'px';
    quick.style.top = (c.y - 20) + 'px';
    quickOn = true; scrim.classList.add('on'); quick.classList.add('show');
    try { navigator.vibrate && navigator.vibrate(12); } catch (e) {}
  }

  /* ---- drag + snap to the nearest edge ---- */
  function bindDrag() {
    var sx, sy, ox, oy, down = false;
    ball.addEventListener('pointerdown', function (e) { down = true; moved = false; sx = e.clientX; sy = e.clientY; ox = parseFloat(ball.style.left); oy = parseFloat(ball.style.top); try { ball.setPointerCapture(e.pointerId); } catch (x) {} ball.classList.remove('snap'); wake(); e.stopPropagation(); longFired = false; hideQuick(); clearTimeout(lpT); lpT = setTimeout(function () { if (down && !moved && !open) { longFired = true; showQuick(); } }, 480); });
    ball.addEventListener('pointermove', function (e) {
      if (!down) return; var dx = e.clientX - sx, dy = e.clientY - sy;
      if (!moved && Math.hypot(dx, dy) < 6) return;
      if (!moved) { moved = true; clearTimeout(lpT); hideQuick(); if (open) toggle(false); ball.classList.add('drag'); pal.classList.remove('show'); }
      var b = bounds(); ball.style.left = Math.min(b.maxX, Math.max(0, ox + dx)) + 'px'; ball.style.top = Math.min(b.maxY, Math.max(b.minY, oy + dy)) + 'px';
    });
    function up() {
      if (!down) return; down = false; clearTimeout(lpT); ball.classList.remove('drag');
      if (moved) { var c = center(); pos.side = c.x < W() / 2 ? 'l' : 'r'; pos.y = parseFloat(ball.style.top) / H(); set(K_POS, JSON.stringify(pos)); place(true); wake(); }
      else if (!longFired) toggle(!open);
    }
    ball.addEventListener('pointerup', up); ball.addEventListener('pointercancel', function () { down = false; ball.classList.remove('drag'); });
  }

  /* ---- on / off ---- */
  function apply() {
    if (!modal) return;
    modal.classList.toggle('pdf-has-ball', ballOn);
    modal.classList.toggle('pdf-nobar', barHidden);
    movePalette(); place(); sync(); if (ballOn) wake();
    if (window.pdfUpdateToolbar) pdfUpdateToolbar();
    requestAnimationFrame(function () { requestAnimationFrame(function () { if (window.pdfCheckChromeHeight) pdfCheckChromeHeight(); place(); }); });
    refreshRows();
  }
  function setBall(v) { ballOn = !!v; set(K_BALL, ballOn ? '1' : '0'); if (!ballOn && barHidden) { barHidden = false; set(K_BAR, '0'); } if (!ballOn && open) toggle(false); apply(); }
  function setBar(v) { if (v && !ballOn) return; barHidden = !!v; set(K_BAR, barHidden ? '1' : '0'); apply(); }

  /* ---- menu rows ---- */
  function row(id, icon, title, sub) { return '<button class="pdf-menu-item" data-ball="' + id + '"><i class="ph-bold ' + icon + '"></i><span><b>' + title + '</b><small>' + sub + '</small></span><em class="pb-sw"></em></button>'; }
  function ensureRows() {
    var menu = $('pdfMenu'); if (!menu || menu.querySelector('[data-ball]')) return;
    var anchor = menu.querySelector('[data-ws="full"]');
    var html = '<div class="pdf-menu-lbl">Quick tools</div>' +
      row('ball', 'ph-circle-dashed', 'Tool ball', 'Floating ball with your tools') +
      row('bar', 'ph-rows', 'Hide bottom bar', 'More space to read - tools stay on the ball') +
      row('size', 'ph-resize', 'Ball size', 'Tap to change: small, medium, large') +
      row('fade', 'ph-circle-half', 'Ball when idle', 'How faint it gets when not in use') +
      row('pen', 'ph-pen-nib', 'Pen only drawing', 'Stylus draws, finger just scrolls') +
      '<button class="pdf-menu-item" data-ball="note"><i class="ph-bold ph-note"></i><span><b>Sticky note tool</b><small>Tap the page to drop a note</small></span></button>' +
      '<button class="pdf-menu-item" data-ball="redo"><i class="ph-bold ph-arrow-u-up-right"></i><span><b>Redo</b><small>Bring back what you undid</small></span></button>';
    if (anchor) anchor.insertAdjacentHTML('beforebegin', html); else menu.insertAdjacentHTML('beforeend', html);
    menu.addEventListener('click', function (e) {
      var b = e.target.closest('[data-ball]'); if (!b) return; var a = b.dataset.ball;
      if (a === 'ball') setBall(!ballOn);
      else if (a === 'bar') setBar(!barHidden);
      else if (a === 'size') { szI = (szI + 1) % SIZES.length; set(K_SZ, szI); applyLook(); }
      else if (a === 'fade') { fdI = (fdI + 1) % FADES.length; set(K_FD, fdI); applyLook(); }
      else if (a === 'pen') { penOnly = !penOnly; set(K_PEN, penOnly ? '1' : '0'); refreshRows(); }
      else if (a === 'note') { if (window.pdfToggleMenu) pdfToggleMenu(false); pdfSetTool('note'); }
      else if (a === 'redo') { if (window.pdfToggleMenu) pdfToggleMenu(false); if (window.pdfRedo) pdfRedo(); }
    });
    refreshRows();
  }
  function refreshRows() {
    var menu = $('pdfMenu'); if (!menu) return;
    var sz = menu.querySelector('[data-ball="size"] .pb-sw'), fd = menu.querySelector('[data-ball="fade"] .pb-sw');
    if (sz) { sz.textContent = SIZES[szI][0]; sz.classList.add('on'); } if (fd) { fd.textContent = FADES[fdI][0]; fd.classList.add('on'); }
    [['ball', ballOn], ['bar', barHidden], ['pen', penOnly]].forEach(function (r) { var b = menu.querySelector('[data-ball="' + r[0] + '"] .pb-sw'); if (b) { b.textContent = r[1] ? 'On' : 'Off'; b.classList.toggle('on', r[1]); } });
  }

  function sc0() { return $('pdfScroller'); }
  function applyLook() {
    if (!modal) return;
    modal.style.setProperty('--pb-sc', SIZES[szI][1]); modal.style.setProperty('--pb-idle', FADES[fdI][1]);
    refreshRows(); if (ball) { wake(); place(); }
  }
  function init() {
    build(); if (!modal) return;
    ballOn = get(K_BALL) === '1'; barHidden = get(K_BAR) === '1' && ballOn;
    try { var p = JSON.parse(get(K_POS)); if (p && (p.side === 'l' || p.side === 'r') && isFinite(p.y)) pos = p; } catch (e) {}
    /* keep the ball icon / palette in step with the viewer */
    var orig = window.pdfUpdateToolbar;
    if (typeof orig === 'function' && !orig.__pb) {
      window.pdfUpdateToolbar = function () { var r = orig.apply(this, arguments); try { sync(); } catch (e) {} return r; };
      window.pdfUpdateToolbar.__pb = true;
    }
    var om = window.pdfToggleMenu;
    if (typeof om === 'function' && !om.__pb) {
      window.pdfToggleMenu = function () { try { ensureRows(); refreshRows(); } catch (e) {} return om.apply(this, arguments); };
      window.pdfToggleMenu.__pb = true;
    }
    /* remember the last tool used in each PDF (ball users only) */
    var K_TOOLS = 'orbitPdfLastTool';
    function toolMap() { try { return JSON.parse(get(K_TOOLS) || '{}') || {}; } catch (e) { return {}; } }
    var ot = window.pdfSetTool;
    if (typeof ot === 'function' && !ot.__pb) {
      window.pdfSetTool = function (t) {
        var r = ot.apply(this, arguments);
        try { if (ballOn && (typeof pdfView!=='undefined'&&pdfView) && pdfView.resId != null) { var m = toolMap(), id = String(pdfView.resId); delete m[id]; m[id] = pdfView.tool; var ks = Object.keys(m); while (ks.length > 80) delete m[ks.shift()]; localStorage.setItem(K_TOOLS, JSON.stringify(m)); } } catch (e) {}
        return r;
      };
      window.pdfSetTool.__pb = true;
    }
    var oo = window.openPdfResource;
    if (typeof oo === 'function' && !oo.__pb) {
      window.openPdfResource = async function (id) {
        var r = await oo.apply(this, arguments);
        try {
          var t = toolMap()[String(id)];
          if (ballOn && t && t !== 'hand' && (typeof pdfView!=='undefined'&&pdfView) && pdfView.resId === id && pdfView.doc && pdfView.tool !== t) { ot.call(window, t); pdfView.paletteOpen = false; pdfUpdateToolbar(); }
        } catch (e) {}
        return r;
      };
      window.openPdfResource.__pb = true;
    }
    penOnly = get(K_PEN) === '1';
    var a1 = parseInt(get(K_SZ), 10), a2 = parseInt(get(K_FD), 10); if (a1 >= 0 && a1 < SIZES.length) szI = a1; if (a2 >= 0 && a2 < FADES.length) fdI = a2; applyLook();
    /* pen-only drawing: a finger never draws, it scrolls the page (stylus / mouse still draw) */
    if (sc0()) {
      var tp = {}, pan = null;
      var skip = function (e) { return penOnly && e.pointerType === 'touch' && typeof pdfView !== 'undefined' && (pdfView.tool === 'pen' || pdfView.tool === 'hl' || pdfView.tool === 'erase'); };
      var el = sc0();
      el.addEventListener('pointerdown', function (e) {
        if (e.pointerType === 'touch') tp[e.pointerId] = 1;
        if (!skip(e)) return; e.stopImmediatePropagation();
        pan = Object.keys(tp).length === 1 ? { id: e.pointerId, x: e.clientX, y: e.clientY, l: el.scrollLeft, t: el.scrollTop } : null;
      }, true);
      el.addEventListener('pointermove', function (e) {
        if (!skip(e)) return; e.stopImmediatePropagation();
        if (pan && pan.id === e.pointerId && Object.keys(tp).length === 1) { el.scrollLeft = pan.l - (e.clientX - pan.x); el.scrollTop = pan.t - (e.clientY - pan.y); }
      }, true);
      var end = function (e) { delete tp[e.pointerId]; if (pan && pan.id === e.pointerId) pan = null; if (skip(e)) e.stopImmediatePropagation(); };
      el.addEventListener('pointerup', end, true); el.addEventListener('pointercancel', end, true);
    }
    /* tools / ink: a tap on the page closes the floating colour strip (the bottom-bar one keeps its old behaviour) */
    var sc = $('pdfScroller');
    if (sc) sc.addEventListener('pointerdown', function () { if (barHidden && window.pdfClosePalette && !open) pdfClosePalette(); }, true);
    apply();
  }
  /* annotation tools: under the header in portrait, on the right rail in landscape (as before) */
  function homeTools() {
    var tools = document.querySelector('#pdfViewerModal .pdf-tools');
    var top = document.querySelector('#pdfViewerModal .pdf-top');
    var bar = document.querySelector('#pdfViewerModal .pdf-bottom');
    if (!tools || !top || !bar) return;
    var land = window.matchMedia && matchMedia('(orientation:landscape) and (max-height:560px)').matches;
    if (land) {
      if (tools.parentNode !== bar) bar.insertBefore(tools, bar.firstChild);
    } else if (tools.parentNode !== top) {
      var head = top.querySelector('.pdf-head');
      top.insertBefore(tools, head ? head.nextSibling : top.firstChild);
    }
  }
  window.addEventListener('resize', homeTools);
  homeTools();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
