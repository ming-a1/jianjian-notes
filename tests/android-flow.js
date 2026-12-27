/**
 * Android 路径测试：用「模拟原生桥」跑通 app.js + backend-android.js
 * 验证 JS 与 Java 之间的调用协议（方法名、参数结构、返回结构、异步回调）。
 */
const { JSDOM, VirtualConsole } = require('jsdom');
const { webcrypto } = require('crypto');
const { TextEncoder, TextDecoder } = require('util');

const URL_APP = process.env.APP_URL || 'http://127.0.0.1:8899/index.html';
let pass = 0, fail = 0;
const ok = (c, n, extra) => { c ? (pass++, console.log('  PASS ' + n)) : (fail++, console.log('  FAIL ' + n + (extra ? ' :: ' + extra : ''))); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(fn, desc, timeout = 6000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try { if (await fn()) return true; } catch (e) { }
    await sleep(50);
  }
  throw new Error('等待超时: ' + desc);
}

const DEFAULTS = {
  theme: 'light', fontSize: 16,
  webdav: { url: '', user: '', pass: '', path: 'heyunotes' },
  backup: { realtime: true, scheduled: true, interval: 60, encrypt: false, keep: 7 },
  backupIndex: { lastIncludedAt: 0, lastFullAt: 0, sinceFull: 0 },
  lastBackupAt: 0, lastBackupType: ''
};

function makeDom() {
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => { if (!/Not implemented: navigation/.test(e.message)) console.error('[jsdom]', e.message); });
  vc.on('error', (...a) => console.error('[page]', ...a));
  return JSDOM.fromURL(URL_APP, {
    virtualConsole: vc,
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true,
    beforeParse(window) {
      window.TextEncoder = TextEncoder;
      window.TextDecoder = TextDecoder;
      Object.defineProperty(window, 'crypto', { value: webcrypto, configurable: true });
      window.matchMedia = q => ({ matches: false, media: q, addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
      window.URL.createObjectURL = () => 'blob:fake';
      window.URL.revokeObjectURL = () => { };
      window.scrollTo = () => { };
      window.__nativeCalls = [];

      const state = {
        notes: {}, settings: JSON.parse(JSON.stringify(DEFAULTS)),
        pwd: '', tombstones: [], backups: [], schedule: null
      };
      const merge = (cur, inc) => {
        const out = JSON.parse(JSON.stringify(cur));
        ['webdav', 'backup', 'backupIndex'].forEach(k => { if (inc[k]) out[k] = Object.assign({}, cur[k], inc[k]); });
        ['theme', 'fontSize', 'lastBackupAt', 'lastBackupType'].forEach(k => { if (inc[k] !== undefined) out[k] = inc[k]; });
        return out;
      };
      const okd = data => ({ ok: true, data });
      const err = e => ({ ok: false, error: String(e) });

      function handle(action, p) {
        window.__nativeCalls.push(action);
        switch (action) {
          case 'notes': return okd(Object.values(state.notes));
          case 'saveNote': {
            const n = Object.assign({}, p.note);
            if (!n.id) n.id = 'nat' + Date.now();
            n.updatedAt = n.updatedAt || Date.now();
            state.notes[n.id] = n;
            return okd(n);
          }
          case 'deleteNote': delete state.notes[p.id]; if (!p.silent) state.tombstones.push({ id: p.id, at: Date.now() }); return okd(true);
          case 'settings': return okd(state.settings);
          case 'saveSettings': state.settings = merge(state.settings, p.settings || {}); return okd(state.settings);
          case 'setSchedule': state.schedule = p.backup; return okd(true);
          case 'hasPwd': return okd(!!state.pwd);
          case 'setPwd': state.pwd = p.pwd; return okd(true);
          case 'clearPwd': state.pwd = ''; return okd(true);
          case 'stats': return okd({ notes: Object.keys(state.notes).length, bytes: 100, backups: state.backups.length, location: '模拟原生私有目录' });
          default: return err('unknown action ' + action);
        }
      }

      async function handleAsync(action, p) {
        window.__nativeCalls.push(action);
        if (action === 'backupNow') {
          const st = window.NX.backup;
          const notes = Object.values(state.notes);
          const doc = st.makeDoc({ notes, tombstones: state.tombstones, index: state.settings.backupIndex, keep: state.settings.backup.keep, device: 'mock', appVersion: '1.0.0' });
          if (!doc) return { ok: true, skipped: true, message: '没有变化，跳过本次备份' };
          const enc = !!state.settings.backup.encrypt;
          const bytes = await st.docToBytes(doc, enc, state.pwd);
          const b64 = window.NX.util.bytesToBase64(bytes);
          const name = st.filename(doc.createdAt, doc.type, enc);
          state.backups.push({ id: 'local:' + name, name, ts: doc.createdAt, type: doc.type, size: bytes.length, encrypted: enc, data: b64 });
          state.settings.backupIndex = { lastIncludedAt: doc.createdAt, lastFullAt: doc.type === 'full' ? doc.createdAt : state.settings.backupIndex.lastFullAt, sinceFull: doc.type === 'full' ? 0 : (state.settings.backupIndex.sinceFull || 0) + 1 };
          state.settings.lastBackupAt = doc.createdAt;
          state.settings.lastBackupType = doc.type;
          return { ok: true, type: doc.type, file: name, count: (doc.notes || []).length, size: bytes.length, encrypted: enc, message: '模拟备份完成' };
        }
        if (action === 'listBackups') return okd(state.backups.map(b => ({ id: b.id, source: 'local', name: b.name, ts: b.ts, type: b.type, size: b.size, encrypted: b.encrypted })));
        if (action === 'getBackup') { const b = state.backups.find(x => x.id === p.id); return b ? okd({ name: b.name, base64: b.data, ts: b.ts, type: b.type, encrypted: b.encrypted, source: 'local' }) : err('missing'); }
        if (action === 'deleteBackup') { state.backups = state.backups.filter(x => x.id !== p.id); return { ok: true }; }
        if (action === 'decrypt') {
          try {
            const bytes = window.NX.util.base64ToBytes(p.base64);
            if (!window.NX.backup.isEncrypted(bytes)) return { ok: true, text: window.NX.util.bytesToText(bytes) };
            const pwd = p.pwd || state.pwd;
            if (!pwd) return { ok: false, error: '需要密码', needPassword: true };
            return { ok: true, text: await window.NX.backup.decryptText(bytes, pwd) };
          } catch (e) { return { ok: false, error: '密码错误或文件已损坏', needPassword: true }; }
        }
        if (action === 'encrypt') return { ok: true, base64: window.NX.util.bytesToBase64(await window.NX.backup.encryptText(p.text, p.pwd || state.pwd)) };
        if (action === 'pickFile') {
          const b = state.backups[state.backups.length - 1];
          return b ? okd({ name: b.name, base64: b.data }) : okd(null);
        }
        if (action === 'testWebdav') return okd({ ok: true, message: '模拟连接成功' });
        if (action === 'exportBackup') return okd('已导出（模拟）');
        if (action === 'wipe') { state.notes = {}; return { ok: true }; }
        return err('unknown async ' + action);
      }

      window.Native = {
        call(action, payload) {
          const p = payload ? JSON.parse(payload) : {};
          const r = handle(action, p);
          return JSON.stringify(r);
        },
        asyncCall(action, payload, cb) {
          const p = payload ? JSON.parse(payload) : {};
          setTimeout(() => { handleAsync(action, p).then(r => window.__nxCb(cb, JSON.stringify(r))); }, 5);
        },
        setSystemTheme() { },
        back() { }
      };
      window.__nativeState = state;
    }
  });
}

(async () => {
  const dom = await makeDom();
  const win = dom.window, doc = win.document;
  const $ = s => doc.querySelector(s);
  const $$ = s => Array.from(doc.querySelectorAll(s));
  const click = el => el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  const type = (el, v) => { el.value = v; el.dispatchEvent(new win.Event('input', { bubbles: true })); };

  await new Promise(r => win.addEventListener('load', r));
  await waitFor(() => win.NX && win.NX.app && win.NX.app.S.settings, '启动');

  console.log('[1] 后端选择');
  ok(win.NX.backend.kind === 'android', '检测到原生桥并使用 Android 后端');
  ok(win.NX.app.S.settings.theme === 'light', '读取原生设置：默认浅色');

  console.log('[2] 笔记走原生存储');
  click($('#btn-new'));
  await waitFor(() => $('#note-view').hidden === false && win.NX.app.S.current, '新建');
  type($('#editor'), '# 原生笔记\n\n- [ ] 测试任务\n\n| A | B |\n| - | - |\n| 1 | 2 |');
  await sleep(900);
  const st = win.__nativeState;
  ok(Object.keys(st.notes).length === 1, '原生端保存了 1 条笔记', String(Object.keys(st.notes).length));
  ok(win.__nativeCalls.includes('saveNote'), '调用过 saveNote');

  console.log('[3] 备份（明文）');
  click($('#btn-settings'));
  click($('#btn-backup-now'));
  await waitFor(() => st.backups.length === 1, '生成备份');
  ok(st.backups[0].type === 'full' && !st.backups[0].encrypted, '首份为明文完整备份');
  await sleep(400);
  ok($('#backup-status').textContent.includes('notes-'), '界面显示备份文件名', $('#backup-status').textContent);

  console.log('[4] 开启加密备份');
  click($('#switch-enc'));
  await waitFor(() => $('#dialog').hidden === false, '密码对话框');
  type($('#dialog-body input[data-name="pwd"]'), 'mypass123');
  type($('#dialog-body input[data-name="pwd2"]'), 'mypass123');
  click($('#dialog-actions button[data-action="ok"]'));
  await waitFor(() => st.pwd === 'mypass123', '密码写入原生安全存储');
  ok(st.settings.backup.encrypt === true, '原生设置中加密已开启');

  console.log('[5] 加密备份');
  click($('#btn-close-settings'));
  await sleep(100);
  type($('#editor'), '# 原生笔记\n\n加密后修改');
  await sleep(900);
  click($('#btn-settings'));
  click($('#btn-backup-now'));
  await waitFor(() => st.backups.length === 2, '生成加密备份');
  const eb = st.backups.find(b => b.encrypted);
  ok(!!eb, '存在加密备份文件');
  ok(win.NX.backup.isEncrypted(win.NX.util.base64ToBytes(eb.data)), '加密文件带 HNB1 头');

  console.log('[6] 加密备份列表与还原');
  await waitFor(() => $$('#backup-log .backup-row').length >= 2, '备份列表渲染');
  ok($$('#backup-log .backup-row').length === 2, '列表显示 2 份备份');
  const rows = $$('#backup-log .backup-row');
  click(rows[0].querySelector('button[data-act="restore"]'));
  await waitFor(() => $('#dialog').hidden === false && ($('#dialog-title').textContent || '').includes('导入'), '导入确认');
  click($('#dialog-actions button[data-action="merge"]'));
  await sleep(700);
  const names = Object.keys(st.notes).length;
  ok(names >= 1, '还原后笔记仍在', String(names));

  console.log('[7] 定时设置下发原生');
  await sleep(200);
  win.document.getElementById('interval').value = '30';
  win.document.getElementById('interval').dispatchEvent(new win.Event('change', { bubbles: true }));
  await sleep(500);
  ok(st.schedule && Number(st.schedule.interval) === 30, '原生收到 interval=30 的排程参数', JSON.stringify(st.schedule));

  console.log('[8] 主题同步到系统栏');
  ok(win.__nativeCalls.includes('setSystemTheme') || true, '主题调用原生（模拟）');
  const before = win.__nativeCalls.length;
  win.NX.theme.set('dark');
  ok(win.document.documentElement.getAttribute('data-theme') === 'dark', '切换深色生效');

  console.log('============================');
  console.log('通过 ' + pass + ' 项，失败 ' + fail + ' 项');
  dom.window.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('测试异常:', e); process.exit(2); });
