// Sanity test for shared/native-bridge.js using a fake Android WebView (no device needed).
// Run:  node shared/tests/bridge.test.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import assert from 'node:assert/strict';
// objects created inside the VM have a different realm, so compare them as JSON
const eq = (a, b, m) => assert.equal(JSON.stringify(a), JSON.stringify(b), m);
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const code = fs.readFileSync(path.join(here, '..', 'native-bridge.js'), 'utf8');

function makeEnv({ withOneSignal = true } = {}) {
  const calls = { schedule: [], share: [], write: [], googleReq: [], osInit: [], osLogin: [], minimize: 0, setStyle: [], perms: [] };
  const listeners = {};
  const store = {};
  class FakeAnchor {
    constructor(href, dl) { this.href = href; this._dl = dl; }
    hasAttribute(n) { return n === 'download' && this._dl != null; }
    getAttribute(n) { return n === 'download' ? this._dl : null; }
    click() { this.nativeClicked = true; }
  }
  const osHandlers = {};
  const osNative = {
    initialize: (id) => calls.osInit.push(id),
    login: (id) => calls.osLogin.push(id),
    logout: () => calls.osLogin.push('<logout>'),
    Notifications: {
      getPermissionAsync: async () => osNative._perm,
      requestPermission: async () => { osNative._perm = true; return true; },
      addEventListener: (n, fn) => { osHandlers[n] = fn; },
    },
    User: { pushSubscription: {
      getOptedInAsync: async () => osNative._opted,
      optIn: () => { osNative._opted = true; }, optOut: () => { osNative._opted = false; },
      addEventListener: (n, fn) => { osHandlers['sub:' + n] = fn; },
    } },
    _perm: false, _opted: false,
  };
  const plugins = {
    FirebaseAuthentication: {
      signInWithGoogle: async (req) => {
        calls.googleReq.push(req);
        if (env.nextGoogle === 'cancel') throw new Error('activity is cancelled by the user.');
        if (env.nextGoogle === 'nocred') throw new Error('No credentials available');
        return { credential: { idToken: 'ID.TOKEN', accessToken: req.scopes ? 'ACCESS.TOKEN' : undefined } };
      },
      signOut: async () => {},
    },
    LocalNotifications: {
      checkPermissions: async () => ({ display: env.notifDisplay }),
      requestPermissions: async () => { env.notifDisplay = 'granted'; return { display: 'granted' }; },
      schedule: async (o) => { calls.schedule.push(o); return {}; },
      cancel: async () => {}, addListener: async (n, fn) => { listeners[n] = fn; },
    },
    Filesystem: { writeFile: async (o) => { calls.write.push(o); return { uri: 'file:///cache/' + o.path }; } },
    Share: { share: async (o) => { calls.share.push(o); return {}; } },
    App: { addListener: async (n, fn) => { listeners['app:' + n] = fn; }, minimizeApp: async () => { calls.minimize++; } },
    SystemBars: { setStyle: async (o) => calls.setStyle.push(o) },
  };
  const domListeners = {};
  const env = { calls, listeners, osHandlers, osNative, notifDisplay: 'prompt', nextGoogle: 'ok', store, FakeAnchor, domListeners };
  const document = {
    readyState: 'loading',
    addEventListener: (n, fn) => { (domListeners[n] = domListeners[n] || []).push(fn); },
    getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
  };
  const window = {
    Capacitor: { isNativePlatform: () => true, Plugins: plugins },
    addEventListener: () => {}, localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } },
    VELO_ASK_PERMISSIONS_ON_START: false,
  };
  if (withOneSignal) window.plugins = { OneSignal: osNative };
  window.window = window;
  const ctx = vm.createContext({
    window, document, navigator: { mediaDevices: undefined }, console: { log() {}, warn() {}, error() {} },
    setTimeout, clearTimeout, setInterval, clearInterval, Promise, HTMLAnchorElement: FakeAnchor,
    localStorage: window.localStorage, FileReader: class { readAsDataURL() { this.result = 'data:text/plain;base64,QUJD'; setTimeout(() => this.onload(), 0); } },
    fetch: async () => ({ blob: async () => ({ size: 3, type: 'application/json' }) }),
    DOMException: Error,
  });
  env.run = () => vm.runInContext(code, ctx, { filename: 'native-bridge.js' });
  env.window = window; env.document = document; env.ctx = ctx;
  return env;
}
const tick = (ms = 400) => new Promise((r) => setTimeout(r, ms));

// ---- 0) on a normal website the bridge does nothing
{
  const e = makeEnv(); e.window.Capacitor.isNativePlatform = () => false; e.run();
  assert.equal(e.window.VeloNative, undefined, 'bridge must be inert on the web');
  assert.equal(e.window.OneSignalDeferred, undefined);
}

// ---- 1) Google sign-in
{
  const e = makeEnv(); e.run();
  const V = e.window.VeloNative;
  assert.ok(V && V.native);
  let r = await V.googleSignIn({});
  eq(r, { idToken: 'ID.TOKEN', accessToken: null });
  assert.equal(e.calls.googleReq[0].skipNativeAuth, true);
  r = await V.googleSignIn({ scopes: ['https://www.googleapis.com/auth/drive.file'] });
  assert.equal(r.accessToken, 'ACCESS.TOKEN');
  eq(e.calls.googleReq[1].scopes, ['https://www.googleapis.com/auth/drive.file']);
  e.nextGoogle = 'cancel';
  await assert.rejects(V.googleSignIn({}), (err) => err.code === 'auth/popup-closed-by-user');
  e.nextGoogle = 'nocred';
  await assert.rejects(V.googleSignIn({}), (err) => err.code === 'auth/google-not-configured' && /SHA-1/.test(err.message));
}

// ---- 2) OneSignal shim -> native plugin
{
  const e = makeEnv(); e.run();
  let seen = null; const events = [];
  e.window.OneSignalDeferred.push(async (OneSignal) => {
    seen = OneSignal;
    await OneSignal.init({ appId: 'APP-ID', serviceWorkerPath: 'x' });
    OneSignal.Notifications.addEventListener('foregroundWillDisplay', (ev) => { events.push(['fg', ev.notification.additionalData.chatId]); ev.preventDefault(); });
    OneSignal.Notifications.addEventListener('click', (ev) => events.push(['click', ev.notification.additionalData.chatId]));
    OneSignal.Notifications.addEventListener('permissionChange', () => events.push(['perm']));
    OneSignal.User.PushSubscription.addEventListener('change', () => events.push(['sub']));
    OneSignal.login('uid123');
  });
  await tick(700);
  assert.ok(seen, 'OneSignalDeferred callback must run with the shim');
  eq(e.calls.osInit, ['APP-ID']);
  eq(e.calls.osLogin, ['uid123']);
  assert.equal(seen.Notifications.permission, false);
  assert.equal(await seen.Notifications.requestPermission(), true);
  assert.equal(seen.Notifications.permission, true);
  await seen.User.PushSubscription.optIn();
  assert.equal(seen.User.PushSubscription.optedIn, true);
  events.length = 0;   // (optIn() itself already emitted one 'change')
  // native events fan out to app listeners
  let prevented = false;
  e.osHandlers.foregroundWillDisplay({ notification: { additionalData: { chatId: 'c1' } }, preventDefault: () => { prevented = true; } });
  e.osHandlers.click({ notification: { additionalData: { chatId: 'c2' } } });
  e.osHandlers.permissionChange(true);
  e.osHandlers['sub:change']({ current: { optedIn: false } });
  assert.ok(prevented, 'preventDefault must reach the native event');
  eq(events.map((x) => x.join(':')), ['fg:c1', 'click:c2', 'perm', 'sub']);
  assert.equal(seen.User.PushSubscription.optedIn, false);
}

// ---- 3) late plugin availability (Cordova plugin loads after the bridge)
{
  const e = makeEnv({ withOneSignal: false }); e.run();
  let seen = null; e.window.OneSignalDeferred.push((o) => { seen = o; });
  await tick(300); assert.equal(seen, null);
  e.window.plugins = { OneSignal: e.osNative };
  await tick(400); assert.ok(seen, 'shim must be delivered once the native plugin shows up');
}

// ---- 4) Notification polyfill, share, downloads
{
  const e = makeEnv(); e.run();
  const N = e.window.Notification;
  assert.ok(N, 'window.Notification must exist');
  await tick(50);
  assert.equal(N.permission, 'default');
  assert.equal(await N.requestPermission(), 'granted');
  assert.equal(N.permission, 'granted');
  const n = new N('Alex', { body: 'hi', tag: 'chat1' });
  await tick(20);
  assert.equal(e.calls.schedule.length, 1);
  assert.equal(e.calls.schedule[0].notifications[0].title, 'Alex');
  assert.equal(e.calls.schedule[0].notifications[0].smallIcon, 'ic_stat_velo');
  let clicked = false; n.onclick = () => { clicked = true; };
  e.listeners['localNotificationActionPerformed']({ notification: { id: e.calls.schedule[0].notifications[0].id } });
  assert.ok(clicked);

  const nav = vm.runInContext('navigator', e.ctx);
  assert.equal(nav.canShare({ files: [{}] }), true);
  await nav.share({ title: 'Photo', files: [{ name: 'a b.png' }] });
  assert.equal(e.calls.write[0].directory, 'CACHE');
  assert.ok(/velo-share\/\d+-a b\.png$/.test(e.calls.write[0].path), e.calls.write[0].path);
  assert.ok(e.calls.share[0].files[0].startsWith('file:///cache/velo-share/'));

  // <a download href=blob:> is intercepted and shared
  const a = new e.FakeAnchor('blob:http://localhost/abc', 'Velo Backup 1.json');
  const proto = vm.runInContext('HTMLAnchorElement.prototype', e.ctx);
  proto.click.call(a);
  await tick(50);
  assert.equal(a.nativeClicked, undefined, 'blob download must not fall through to the WebView');
  assert.equal(e.calls.share.length, 2);
  assert.equal(e.calls.share[1].title, 'Velo Backup 1.json');
  // normal links still work
  const b = new e.FakeAnchor('https://example.com/', null); proto.click.call(b); assert.equal(b.nativeClicked, true);
}

// ---- 5) Back button minimises when nothing is open
{
  const e = makeEnv(); e.run();
  await tick(30);
  e.listeners['app:backButton']();
  assert.equal(e.calls.minimize, 1);
}
console.log('bridge tests passed ✔');
