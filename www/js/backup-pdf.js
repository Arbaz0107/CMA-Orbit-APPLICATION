/* Full backup: normal backup + every saved PDF and its annotations. Additive - the old backup buttons are untouched. */
(function () {
  'use strict';
  function keysOf(store) { return fileStoreRun('readonly', function (s) { return s.getAllKeys(); }, store).catch(function () { return []; }); }
  function b64(blob) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { var s = String(r.result); res(s.slice(s.indexOf(',') + 1)); };
      r.onerror = function () { rej(r.error); };
      r.readAsDataURL(blob);
    });
  }
  function fromB64(s, type) {
    var bin = atob(s), n = bin.length, u = new Uint8Array(n);
    for (var i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
    return new Blob([u], { type: type || 'application/pdf' });
  }
  async function buildPieces(onProg) {
    var obj = buildBackupObject(); obj.backupMeta.withFiles = true;
    var base = JSON.stringify(obj); base = base.slice(0, base.lastIndexOf('}'));
    var pieces = [base + ',"__pdfs":['];
    var ids = await keysOf('pdfs'), first = true;
    for (var i = 0; i < ids.length; i++) {
      var blob = null; try { blob = await fileGet(ids[i]); } catch (e) {}
      if (!blob || !blob.size) continue;
      var d = await b64(blob);
      pieces.push((first ? '' : ',') + '{"id":' + JSON.stringify(ids[i]) + ',"type":' + JSON.stringify(blob.type || 'application/pdf') + ',"b64":"' + d + '"}');
      first = false; if (onProg) onProg(i + 1, ids.length);
    }
    pieces.push('],"__annots":[');
    var aids = await keysOf('annots'); first = true;
    for (var j = 0; j < aids.length; j++) {
      var a = null; try { a = await annotGet(aids[j]); } catch (e) {}
      if (a == null) continue;
      pieces.push((first ? '' : ',') + '{"id":' + JSON.stringify(aids[j]) + ',"data":' + JSON.stringify(a) + '}'); first = false;
    }
    pieces.push(']}');
    return pieces;
  }
  window.exportFullBackup = async function () {
    showToast('Preparing full backup...');
    var fname = 'CMA_ORBIT_FULL_BACKUP_' + todayISO() + '.json', pieces;
    try { pieces = await buildPieces(function (i, n) { if (n > 2 && (i === n || i % 3 === 0)) showToast('Packing PDFs ' + i + '/' + n); }); }
    catch (e) { console.error(e); showToast('Could not build the full backup.'); return; }
    var cap = window.Capacitor, pl = cap && cap.Plugins;
    var native = !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
    if (native && pl && pl.Filesystem && pl.Share) {
      try {
        var w = null, buf = '', first = true;
        async function flush() {
          if (!buf) return;
          if (first) { w = await pl.Filesystem.writeFile({ path: fname, data: buf, directory: 'CACHE', encoding: 'utf8' }); first = false; }
          else await pl.Filesystem.appendFile({ path: fname, data: buf, directory: 'CACHE', encoding: 'utf8' });
          buf = '';
        }
        for (var i = 0; i < pieces.length; i++) { buf += pieces[i]; if (buf.length > 1500000) await flush(); }
        await flush();
        await pl.Share.share({ title: 'CMA ORBIT Full Backup', text: 'CMA ORBIT full backup with PDFs', url: w.uri, dialogTitle: 'Save your full backup (Drive / Files)' });
        showToast('Full backup ready - pick where to save it.'); return;
      } catch (e) {
        var m = String(e && (e.message || e)).toLowerCase();
        if (m.indexOf('cancel') > -1 || m.indexOf('dismiss') > -1) return;
        console.error(e); showToast('Full backup failed on this phone.'); return;
      }
    }
    try {
      var url = URL.createObjectURL(new Blob(pieces, { type: 'application/json' }));
      var a = document.createElement('a'); a.href = url; a.download = fname; document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000); showToast('Full backup downloaded.');
    } catch (e) { showToast('Could not save the full backup.'); }
  };

  /* restore: pull the heavy parts out BEFORE the app saves state, then write them to the PDF store */
  function wrap() {
    var orig = window.applyBackupObject; if (typeof orig !== 'function' || orig.__fb) return;
    window.applyBackupObject = function (obj) {
      var pdfs = obj && obj.__pdfs, ann = obj && obj.__annots;
      if (obj) { delete obj.__pdfs; delete obj.__annots; }
      var r = orig.apply(this, arguments);
      if ((pdfs && pdfs.length) || (ann && ann.length)) (async function () {
        var ok = 0;
        try {
          for (var i = 0; pdfs && i < pdfs.length; i++) { try { await filePut(pdfs[i].id, fromB64(pdfs[i].b64, pdfs[i].type)); ok++; } catch (e) { console.error(e); } }
          for (var j = 0; ann && j < ann.length; j++) { try { await annotPut(ann[j].id, ann[j].data); } catch (e) {} }
        } finally { showToast(ok + ' PDF' + (ok === 1 ? '' : 's') + ' restored.'); try { if (window.renderLibrary) renderLibrary(); } catch (e) {} }
      })();
      return r;
    };
    window.applyBackupObject.__fb = 1;
  }
  wrap();
})();
