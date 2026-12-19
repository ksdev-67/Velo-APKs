/* Velo Dev Beta: the round infinity button and its panel (switch app, check / apply updates). Runs on every page of both apps.
   The words in __DOUBLE_UNDERSCORE__ are filled in by the app (VeloDev.installScripts). */
(function () {
  'use strict';
  if (window.__veloDevUI) return;
  window.__veloDevUI = true;
  var KEY = '__KEY__', LABEL = '__LABEL__', PKG = '__PKG__', SHOWN = '__SHOWN__', BASE = '__BASE__';
  var DEV = window.VeloDev, APP = window.VeloAndroid;
  var COLORS = { velomsg: '#3b82f6', velobs: '#a855f7' };

  function boot() {
    if (!document.documentElement || document.getElementById('velo-dev-root')) return;
    var host = document.createElement('div');
    host.id = 'velo-dev-root';
    host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:2147483000;';
    var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    root.innerHTML = '<style>' + CSS + '</style>' +
      '<button class="chip" id="chip" aria-label="Velo Dev Beta"><span class="inf">\u221e</span><i class="dot"></i></button>' +
      '<div class="back" id="back"></div>' +
      '<div class="sheet" id="sheet" role="dialog" aria-label="Velo Dev Beta">' +
      '  <div class="grab"></div>' +
      '  <div class="head"><div class="logo">\u221e</div><div class="ttl"><b>Velo Dev Beta</b><span>' + esc(PKG) + '</span></div><button class="x" id="x" aria-label="Close">\u2715</button></div>' +
      '  <div class="body" id="body"></div>' +
      '</div>';
    document.documentElement.appendChild(host);
    var $ = function (id) { return root.getElementById ? root.getElementById(id) : root.querySelector('#' + id); };
    var chip = $('chip'), back = $('back'), sheet = $('sheet'), body = $('body');
    chip.querySelector('.dot').style.background = COLORS[KEY] || '#3b82f6';

    // ---------------------------------------------------------------- the round button (tap = open, drag = move)
    var size = 42, pos = loadPos();
    place(pos.x, pos.y);
    var drag = null;
    chip.addEventListener('pointerdown', function (e) {
      drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: pos.x, oy: pos.y, moved: false };
      try { chip.setPointerCapture(e.pointerId); } catch (x) { }
    });
    chip.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 8) return;
      drag.moved = true;
      pos = { x: drag.ox + dx, y: drag.oy + dy };
      place(pos.x, pos.y);
      e.preventDefault();
    });
    function endDrag(e) {
      if (!drag || e.pointerId !== drag.id) return;
      var d = drag; drag = null;
      if (d.moved) {                                                       // snap to the nearest side and remember
        pos.x = pos.x + size / 2 < window.innerWidth / 2 ? 6 : window.innerWidth - size - 6;
        pos.y = Math.max(40, Math.min(window.innerHeight - size - 40, pos.y));
        place(pos.x, pos.y); savePos();
        draggedAt = Date.now();
      }
    }
    var draggedAt = 0, openedAt = 0;
    chip.addEventListener('click', function () { if (Date.now() - draggedAt > 400) open(); });   // a tap opens; the end of a drag does not
    chip.addEventListener('pointerup', endDrag);
    chip.addEventListener('pointercancel', endDrag);
    window.addEventListener('resize', function () { place(pos.x, pos.y); });
    function place(x, y) {
      x = Math.max(0, Math.min(window.innerWidth - size, x)); y = Math.max(0, Math.min(window.innerHeight - size, y));
      chip.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)'; pos.x = x; pos.y = y;
    }
    function loadPos() {
      try { var p = JSON.parse(localStorage.getItem('velo-dev:pos') || 'null'); if (p && isFinite(p.x) && isFinite(p.y)) return p; } catch (e) { }
      return { x: window.innerWidth - size - 6, y: Math.round(window.innerHeight * 0.42) };
    }
    function savePos() { try { localStorage.setItem('velo-dev:pos', JSON.stringify(pos)); } catch (e) { } }

    // ---------------------------------------------------------------- the panel
    var timer = 0, confirmKey = '', toastText = '', toastAt = 0;
    function open() { openedAt = Date.now(); sheet.classList.add('on'); back.classList.add('on'); render(); timer = setInterval(render, 1200); }
    function close() { sheet.classList.remove('on'); back.classList.remove('on'); clearInterval(timer); confirmKey = ''; }
    back.addEventListener('click', function () { if (Date.now() - openedAt > 350) close(); });
    $('x').addEventListener('click', close);

    function status() { try { return JSON.parse(APP.updateStatus() || '{}'); } catch (e) { return {}; } }
    function info() { try { return JSON.parse(DEV.info() || '{}'); } catch (e) { return {}; } }
    function toast(t) { toastText = t; toastAt = Date.now(); render(); }

    function render() {
      if (!sheet.classList.contains('on')) return;
      var s = APP && APP.updateStatus ? status() : {}, i = DEV && DEV.info ? info() : {};
      var now = Date.now(), other = KEY === 'velomsg' ? 'velobs' : 'velomsg';
      var h = '';
      // --- which app
      h += '<div class="sec"><div class="lab">Running now</div><div class="seg">' + segBtn('velomsg', 'Velo Messenger') + segBtn('velobs', 'Velo Business') + '</div>';
      if (confirmKey) {
        h += '<div class="ask"><div>Switch to <b>' + esc(confirmKey === 'velobs' ? 'Velo Business' : 'Velo Messenger') + '</b>? The app restarts. Each app keeps its own login, chats and update files.</div>' +
          '<div class="row"><button class="btn pri" data-a="doswitch">Switch</button><button class="btn" data-a="cancel">Cancel</button></div></div>';
      }
      h += '</div>';
      // --- updates
      var st = s.state || 'idle', line = '', tone = 'ok';
      if (st === 'saving') { line = 'Saving the update files\u2026' + (s.progress ? ' ' + Math.round(s.progress) + '%' : ''); tone = 'busy'; }
      else if (st === 'checking') { line = 'Looking at the Velo-Updates releases\u2026'; tone = 'busy'; }
      else if (st === 'applying') { line = 'Switching to ' + esc(s.applyVer || '') + ' in a few seconds\u2026'; tone = 'busy'; }
      else if (st === 'scheduled') { line = 'Version ' + esc(s.heldVer || '') + ' is saved and starts ' + (s.heldAt ? fmt(s.heldAt) : 'later') + '.'; tone = 'warn'; }
      else if (st === 'needsapk') { line = 'Version ' + esc(s.blockedVer || '') + ' needs an APK with files ' + esc(s.blockedNeeds || '') + ' or newer.'; tone = 'bad'; }
      else line = s.canNow ? 'A newer update is ready.' : 'No newer update.';
      h += '<div class="sec"><div class="lab">Updates \u00b7 ' + esc(LABEL) + '</div>' +
        '<div class="state ' + tone + '"><i></i><span>' + line + '</span></div>' +
        '<div class="kv"><span>Files in use</span><b>' + esc(s.version || i.web || BASE) + '</b></div>' +
        '<div class="kv"><span>Files inside the APK</span><b>' + esc(BASE) + '</b></div>' +
        '<div class="kv"><span>Last look</span><b>' + (s.last ? fmt(s.last) : 'not yet') + '</b></div>';
      var rels = (s.releases || []).slice().reverse();
      if (rels.length) {
        h += '<div class="rels">';
        rels.forEach(function (r) {
          var badge = r.live ? '<em class="b ok">Installed</em>' : (r.at && r.at > now) ? '<em class="b warn">Upcoming \u00b7 ' + fmt(r.at) + '</em>' : '<em class="b blue">Ready</em>';
          var notes = String(r.notes || '').replace(/\s+/g, ' ').trim();
          h += '<div class="rel"><div class="r1"><b>' + esc(r.v) + '</b>' + badge + '</div>' +
            '<div class="r2">' + (r.files ? r.files.length + ' file' + (r.files.length === 1 ? '' : 's') : '') + (r.needs ? ' \u00b7 needs ' + esc(r.needs) : '') + '</div>' +
            (notes ? '<div class="r3">' + esc(notes.length > 110 ? notes.slice(0, 107) + '\u2026' : notes) + '</div>' : '') + '</div>';
        });
        h += '</div>';
      } else h += '<div class="muted">No releases for this app were found yet. Tap "Check now".</div>';
      if (s.result) h += '<div class="muted">' + esc(s.result) + '</div>';
      h += '<div class="row"><button class="btn" data-a="check">Check now</button>' +
        '<button class="btn pri" data-a="apply"' + (s.canNow ? '' : ' disabled') + '>' + (s.canNow ? 'Update now \u2192 ' + esc(s.nowVer || '') : 'Update now') + '</button></div>' +
        '<div class="row"><button class="btn ghost" data-a="reset">Back to the APK\u2019s own files (' + esc(BASE) + ')</button></div>';
      if (toastText && now - toastAt < 6000) h += '<div class="toast">' + esc(toastText) + '</div>';
      h += '</div>';
      // --- facts
      h += '<div class="sec"><div class="lab">This build</div>' +
        '<div class="kv"><span>App version</span><b>' + esc(SHOWN) + '</b></div>' +
        '<div class="kv"><span>Saved data</span><b>' + (window.__veloNS ? 'separate (' + esc(window.__veloNS) + ')' : '<u>NOT separated</u>') + '</b></div>' +
        '<div class="kv"><span>Phone</span><b>' + esc(i.device || '') + (i.sdk ? ' \u00b7 Android API ' + i.sdk : '') + '</b></div></div>';
      body.innerHTML = h;
    }
    function segBtn(k, t) { return '<button class="s' + (KEY === k ? ' on' : '') + '" data-a="pick" data-k="' + k + '"><i style="background:' + COLORS[k] + '"></i>' + t + '</button>'; }

    body.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-a]') : null;
      if (!b || b.disabled) return;
      var a = b.getAttribute('data-a');
      if (a === 'pick') { var k = b.getAttribute('data-k'); if (k !== KEY) { confirmKey = k; render(); } }
      else if (a === 'cancel') { confirmKey = ''; render(); }
      else if (a === 'doswitch') { if (DEV && DEV.switchTo) DEV.switchTo(confirmKey); }
      else if (a === 'check') { var ok = false; try { ok = APP.updateCheckNow(); } catch (x) { } toast(ok ? 'Looking at GitHub\u2026' : 'Already looking, one moment.'); }
      else if (a === 'apply') { var m = ''; try { m = APP.updateApplyNow(); } catch (x) { m = String(x); } toast(m || 'Updating\u2026'); }
      else if (a === 'reset') {
        if (b.getAttribute('data-sure') === '1') { if (DEV && DEV.backToApkFiles) DEV.backToApkFiles(); }
        else { b.setAttribute('data-sure', '1'); b.textContent = 'Tap again: forget saved updates and restart'; b.classList.add('danger'); setTimeout(function () { try { b.setAttribute('data-sure', ''); } catch (x) { } }, 4000); }
      }
    });
  }

  function fmt(ms) { try { return new Date(+ms).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  var CSS = '' +
    ':host,*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}' +
    'button{font:inherit;color:inherit;border:0;background:none;padding:0;margin:0;cursor:pointer}' +
    '.chip{position:fixed;left:0;top:0;width:42px;height:42px;border-radius:50%;background:rgba(14,22,44,.74);border:1px solid rgba(255,255,255,.22);' +
    'box-shadow:0 6px 22px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.18);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);touch-action:none;display:flex;align-items:center;justify-content:center;opacity:.88;transition:opacity .2s}' +
    '.chip:active{opacity:1}.inf{font:700 25px/1 system-ui,sans-serif;color:#fff;margin-top:-2px}' +
    '.dot{position:absolute;right:3px;top:3px;width:10px;height:10px;border-radius:50%;border:2px solid #0e162c}' +
    '.back{position:fixed;inset:0;background:rgba(2,6,16,.55);opacity:0;pointer-events:none;transition:opacity .22s}.back.on{opacity:1;pointer-events:auto}' +
    '.sheet{position:fixed;left:0;right:0;bottom:0;max-height:86vh;display:flex;flex-direction:column;background:linear-gradient(180deg,rgba(19,29,56,.97),rgba(8,13,28,.99));' +
    'border:1px solid rgba(255,255,255,.14);border-bottom:0;border-radius:24px 24px 0 0;color:#e8eefc;font:14px/1.4 system-ui,-apple-system,Roboto,sans-serif;' +
    'transform:translateY(105%);transition:transform .28s cubic-bezier(.2,.8,.2,1);box-shadow:0 -12px 40px rgba(0,0,0,.55);padding-bottom:env(safe-area-inset-bottom)}.sheet.on{transform:none}' +
    '.grab{width:38px;height:4px;border-radius:3px;background:rgba(255,255,255,.25);margin:8px auto 2px}' +
    '.head{display:flex;align-items:center;gap:12px;padding:8px 16px 10px}.logo{width:40px;height:40px;border-radius:13px;background:linear-gradient(135deg,#2563eb,#7c3aed);display:flex;align-items:center;justify-content:center;font:700 26px/1 system-ui;color:#fff}' +
    '.ttl{flex:1;min-width:0;display:flex;flex-direction:column}.ttl b{font-size:16px}.ttl span{font-size:11.5px;color:#8da2c8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.x{width:34px;height:34px;border-radius:50%;background:rgba(255,255,255,.08);color:#c9d6f2;font-size:14px}' +
    '.body{overflow-y:auto;-webkit-overflow-scrolling:touch;padding:2px 16px 18px}' +
    '.sec{background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.08);border-radius:18px;padding:12px;margin-top:10px}' +
    '.lab{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#7f95bf;margin-bottom:8px;font-weight:600}' +
    '.seg{display:flex;gap:8px}.s{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;padding:11px 6px;border-radius:14px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);font-weight:600;font-size:13.5px}' +
    '.s i{width:9px;height:9px;border-radius:50%}.s.on{background:rgba(59,130,246,.2);border-color:rgba(96,165,250,.7);box-shadow:inset 0 0 0 1px rgba(96,165,250,.25)}' +
    '.ask{margin-top:10px;padding:10px;border-radius:14px;background:rgba(245,158,11,.1);border:1px solid rgba(245,158,11,.35);font-size:13px}' +
    '.row{display:flex;gap:8px;margin-top:10px}.btn{flex:1;padding:11px 10px;border-radius:13px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.12);font-weight:600;font-size:13.5px;text-align:center}' +
    '.btn.pri{background:linear-gradient(135deg,#2563eb,#4f46e5);border-color:transparent;color:#fff}.btn[disabled]{opacity:.4;pointer-events:none}' +
    '.btn.ghost{background:none;color:#9fb2d8;font-weight:500;font-size:12.5px}.btn.danger{background:rgba(239,68,68,.16);border-color:rgba(239,68,68,.5);color:#fecaca}' +
    '.state{display:flex;align-items:center;gap:9px;padding:9px 11px;border-radius:12px;background:rgba(255,255,255,.05);margin-bottom:8px;font-size:13px}.state i{width:9px;height:9px;border-radius:50%;flex:none;background:#22c55e}' +
    '.state.busy i{background:#60a5fa;animation:p 1s infinite}.state.warn i{background:#f59e0b}.state.bad i{background:#ef4444}@keyframes p{50%{opacity:.3}}' +
    '.kv{display:flex;justify-content:space-between;gap:12px;padding:5px 2px;font-size:13px;border-bottom:1px solid rgba(255,255,255,.05)}.kv:last-of-type{border-bottom:0}.kv span{color:#8da2c8}.kv b{font-weight:600;text-align:right}.kv u{color:#fca5a5}' +
    '.rels{margin-top:8px;display:flex;flex-direction:column;gap:6px}.rel{padding:9px 10px;border-radius:12px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.07)}' +
    '.r1{display:flex;align-items:center;justify-content:space-between;gap:8px}.r1 b{font-size:14px}.r2{font-size:11.5px;color:#8da2c8;margin-top:2px}.r3{font-size:12.5px;color:#b9c7e6;margin-top:4px}' +
    '.b{font-style:normal;font-size:11px;font-weight:700;padding:3px 8px;border-radius:99px}.b.ok{background:rgba(34,197,94,.18);color:#86efac}.b.warn{background:rgba(245,158,11,.18);color:#fcd34d}.b.blue{background:rgba(59,130,246,.2);color:#93c5fd}' +
    '.muted{font-size:12px;color:#8da2c8;margin-top:8px}.toast{margin-top:10px;padding:9px 11px;border-radius:12px;background:rgba(59,130,246,.16);border:1px solid rgba(96,165,250,.4);font-size:12.5px}';

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  setTimeout(boot, 1500);   // in case the page swapped its document root
})();
