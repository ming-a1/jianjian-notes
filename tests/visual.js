/** 真实浏览器（headless shell + 本地依赖库）界面检查 + 截图 */
const { chromium } = require('playwright-core');
const path = require('path');
const fs = require('fs');

const BIN = path.join(__dirname, 'browsers/chromium_headless_shell-1194/chrome-linux/headless_shell');
const LIBS = path.join(__dirname, '../tools/libs');
const OUT = path.join(__dirname, '../dist/screenshots');
const URL_APP = process.env.APP_URL || 'http://127.0.0.1:8899/index.html';

const env = Object.assign({}, process.env, {
  HOME: '/tmp/pwhome',
  XDG_CACHE_HOME: '/tmp/fcache',
  LD_LIBRARY_PATH: [LIBS + '/usr/lib/x86_64-linux-gnu', LIBS + '/lib/x86_64-linux-gnu', LIBS + '/usr/lib', process.env.LD_LIBRARY_PATH || ''].join(':')
});

const NOTE_MD = `# 周末计划

想把「简笺」当成随身笔记本：**Markdown** 写起来顺手，切换成阅读视图也很干净。

## 今天要做

- [x] 整理上周的会议记录
- [ ] 给备份加上 WebDAV
- [ ] 试试加密备份
- 随手记：\`Cmd + S\` 立即保存

## 代码片段

\`\`\`js
function backup(notes) {
  return notes.filter(n => n.updatedAt > last);
}
\`\`\`

## 数据对比

| 项目 | 本地 | WebDAV |
| --- | --- | --- |
| 加密 | 支持 | 支持 |
| 增量 | 支持 | 支持 |

> 备份这件事，最好的时机是现在。

附注说明[^1]

[^1]: 完整保留 7 份，超出自动清理。
`;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({
    executablePath: BIN,
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
    env
  });
  const errors = [];

  const ctx = await browser.newContext({ viewport: { width: 1280, height: 840 }, deviceScaleFactor: 2, locale: 'zh-CN' });
  const page = await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));

  await page.goto(URL_APP, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.NX && window.NX.app && window.NX.app.S.settings);
  await page.screenshot({ path: path.join(OUT, '01-empty-light.png') });

  // 写入示例笔记
  await page.evaluate(async (md) => {
    const now = Date.now();
    const notes = [
      { id: 'demo-1', title: '周末计划', content: md, createdAt: now - 86400000, updatedAt: now, pinned: true, renderMode: false },
      { id: 'demo-2', title: '读书笔记 · 《深度工作》', content: '## 核心观点\n\n专注力是稀缺资源。\n\n- 固定时段\n- 关闭通知', createdAt: now - 172800000, updatedAt: now - 3600000, pinned: false, renderMode: true },
      { id: 'demo-3', title: '买菜清单', content: '- 牛奶\n- 鸡蛋\n- 咖啡豆', createdAt: now - 259200000, updatedAt: now - 7200000, pinned: false, renderMode: false }
    ];
    for (const n of notes) await window.NX.backend.saveNote(n);
    await window.NX.app.refresh();
    const first = window.NX.app.S.notes.find(n => n.id === 'demo-1');
    document.querySelector(`.note-item[data-id="${first.id}"]`).click();
    return true;
  }, NOTE_MD);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, '02-editor-light.png') });

  // 预览渲染
  await page.click('#mode-seg button[data-mode="read"]');
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, '03-preview-light.png') });

  // 深色主题
  await page.click('#btn-theme');
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(OUT, '04-preview-dark.png') });

  // 设置
  await page.click('#btn-settings');
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT, '05-settings-tabs-appearance.png') });

  await page.click('#settings-tabs .tab[data-tab="backup"]');
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(OUT, '05b-settings-tabs-backup.png') });

  // 加密弹窗
  await page.click('#switch-enc');
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(OUT, '06-encrypt-dialog.png') });
  await page.click('#dialog-actions button[data-action="cancel"]');
  await page.click('#btn-close-settings');
  await page.click('#btn-theme'); // 回到浅色
  await page.waitForTimeout(300);

  // 移动端
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'zh-CN' });
  const m = await mctx.newPage();
  m.on('pageerror', e => errors.push('MOBILE PAGEERROR ' + e.message));
  await m.goto(URL_APP, { waitUntil: 'networkidle' });
  await m.waitForFunction(() => window.NX && window.NX.app && window.NX.app.S.settings);
  await m.evaluate(async () => {
    const now = Date.now();
    await window.NX.backend.saveNote({ id: 'demo-m', title: '随手记', content: '# 随身记录\n\n- 灵感\n- 待办\n\n| 时间 | 事项 |\n| --- | --- |\n| 周一 | 复盘 |', createdAt: now, updatedAt: now, pinned: false, renderMode: true });
    await window.NX.backend.saveNote({ id: 'demo-m2', title: '会议纪要', content: '## 结论\n\n1. 先做备份\n2. 再打磨界面', createdAt: now - 60000, updatedAt: now - 60000, pinned: false, renderMode: false });
    await window.NX.backend.saveNote({ id: 'demo-m3', title: '读书清单', content: '- 《深度工作》\n- 《卡片笔记写作法》', createdAt: now - 120000, updatedAt: now - 120000, pinned: false, renderMode: false });
    await window.NX.app.refresh();
  });
  await m.waitForTimeout(400);
  await m.screenshot({ path: path.join(OUT, '07-mobile-list.png') });

  await m.click('.note-item');
  await m.waitForTimeout(500);
  await m.screenshot({ path: path.join(OUT, '08-mobile-preview.png') });

  await m.click('#btn-back');
  await m.waitForTimeout(300);
  await m.click('#btn-settings');
  await m.waitForTimeout(500);
  await m.screenshot({ path: path.join(OUT, '09-mobile-settings.png') });

  // 布局检查
  const metrics = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
    theme: document.documentElement.getAttribute('data-theme'),
    notes: window.NX.app.S.notes.length
  }));
  const mMetrics = await m.evaluate(() => ({ scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth }));

  console.log('desktop metrics', JSON.stringify(metrics));
  console.log('mobile metrics', JSON.stringify(mMetrics));
  console.log('console errors:', errors.length ? errors.join(' | ') : 'none');

  await browser.close();
  if (metrics.scrollW > metrics.clientW) { console.error('桌面端出现横向滚动'); process.exit(1); }
  if (mMetrics.scrollW > mMetrics.clientW) { console.error('移动端出现横向滚动'); process.exit(1); }
  if (errors.length) process.exit(1);
  console.log('OK 截图输出到', OUT);
})().catch(e => { console.error('视觉检查失败:', e); process.exit(2); });
