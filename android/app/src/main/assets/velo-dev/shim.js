/* Velo Dev Beta: gives each app (Messenger / Business) its own saved data.
   Both apps are served from the same web address, so without this they would share localStorage and IndexedDB
   (login, chats, cache). Everything the page saves gets the prefix "__NS__" (msg: or bs:). Runs before any page script. */
(function () {
  try {
    var NS = '__NS__';
    if (window.__veloNS) return;
    window.__veloNS = NS;

    // ---- localStorage -> a view that only sees this app's keys
    var real = window.localStorage;
    var mine = function () {
      var out = [];
      for (var i = 0; i < real.length; i++) { var k = real.key(i); if (k && k.indexOf(NS) === 0) out.push(k.slice(NS.length)); }
      return out;
    };
    var api = {
      getItem: function (k) { return real.getItem(NS + k); },
      setItem: function (k, v) { real.setItem(NS + k, String(v)); },
      removeItem: function (k) { real.removeItem(NS + k); },
      clear: function () { mine().forEach(function (k) { real.removeItem(NS + k); }); },
      key: function (i) { var a = mine(); return i >= 0 && i < a.length ? a[i] : null; }
    };
    var view = new Proxy(api, {
      get: function (t, p) {
        if (p === 'length') return mine().length;
        if (typeof p === 'string' && Object.prototype.hasOwnProperty.call(api, p)) return api[p];
        if (typeof p === 'string') { var v = real.getItem(NS + p); return v === null ? undefined : v; }
        return undefined;
      },
      set: function (t, p, v) { if (typeof p === 'string') real.setItem(NS + p, String(v)); return true; },
      deleteProperty: function (t, p) { if (typeof p === 'string') real.removeItem(NS + p); return true; },
      has: function (t, p) { return typeof p === 'string' && (Object.prototype.hasOwnProperty.call(api, p) || real.getItem(NS + p) !== null); },
      ownKeys: function () { return mine(); },
      getOwnPropertyDescriptor: function (t, p) {
        if (typeof p !== 'string' || Object.prototype.hasOwnProperty.call(api, p)) return undefined;
        var v = real.getItem(NS + p);
        return v === null ? undefined : { value: v, writable: true, enumerable: true, configurable: true };
      }
    });
    Object.defineProperty(window, 'localStorage', { configurable: true, get: function () { return view; } });

    // ---- IndexedDB (Firebase sign-in, the Firestore cache ...) -> database names get the prefix
    var F = window.IDBFactory && IDBFactory.prototype;
    if (F) {
      var open0 = F.open, del0 = F.deleteDatabase, list0 = F.databases;
      F.open = function (name) { var a = Array.prototype.slice.call(arguments); a[0] = NS + name; return open0.apply(this, a); };
      F.deleteDatabase = function (name) { var a = Array.prototype.slice.call(arguments); a[0] = NS + name; return del0.apply(this, a); };
      if (list0) F.databases = function () {
        return list0.call(this).then(function (l) {
          return l.filter(function (d) { return d.name && d.name.indexOf(NS) === 0; }).map(function (d) { return { name: d.name.slice(NS.length), version: d.version }; });
        });
      };
      window.__veloRealIDB = { open: open0, del: del0, list: list0 };
    }
    window.__veloRealLS = real;
  } catch (e) { try { console.error('velo-dev shim failed', e); } catch (x) { } }
})();
