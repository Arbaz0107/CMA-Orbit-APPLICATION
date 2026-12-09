/* CMA Orbit 2.0 — style switch: Neo-Brutal (default) / Soft Orbit / Retro. Preference is per device. */
(function () {
  'use strict';
  var H = document.documentElement;
  function isNeo() { return H.classList.contains('neo'); }
  function isRt() { return H.classList.contains('rt'); }
  function set(v) {
    // v: true / 'neo' = Neo, false / 'orbit' = Soft, 'rt' = Retro
    var t = (v === true || v === 'neo') ? 'neo' : (v === 'rt' ? 'rt' : 'orbit');
    H.classList.toggle('neo', t === 'neo');
    H.classList.toggle('rt', t === 'rt');
    try { localStorage.setItem('o2.theme', t); } catch (e) {}
    try { var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', t === 'neo' ? '#FBF8F1' : t === 'rt' ? '#F3E6C8' : '#FFFAE3'); } catch (e) {}
    draw();
    try { if (typeof renderSubjectAnalyticsChart === 'function' && document.getElementById('subjectCompletionChart')) renderSubjectAnalyticsChart(); } catch (e) {}
  }
  function draw() {
    var tab = document.getElementById('tab-profile'); if (!tab) return;
    var c = document.getElementById('o2ThemeCard');
    if (!c) { c = document.createElement('div'); c.id = 'o2ThemeCard'; c.className = 'o2-themecard'; var b = tab.querySelector(':scope > .o2s-banner'); tab.insertBefore(c, b ? b.nextSibling : tab.firstChild); }
    var neo = isNeo(), rt = isRt();
    c.innerHTML = '<div><b>App style</b><small>Pick how CMA Orbit looks on this device</small></div><div class="seg"><button class="' + (neo ? 'on' : '') + '" onclick="o2SetStyle(true)">Neo</button><button class="' + (!neo && !rt ? 'on' : '') + '" onclick="o2SetStyle(false)">Soft</button><button class="' + (rt ? 'on' : '') + '" onclick="o2SetStyle(\'rt\')">Retro</button></div>';
  }
  window.o2SetStyle = set;
  var _sw = switchTab; switchTab = function () { var r = _sw.apply(this, arguments); setTimeout(draw, 40); return r; };
  document.addEventListener('DOMContentLoaded', function () { setTimeout(draw, 120); });
})();
