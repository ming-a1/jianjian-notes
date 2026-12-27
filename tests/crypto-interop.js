/** 跨语言加密互通：Java 加密 → Web(WebCrypto) 解密；Web 加密 → Java 解密 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const DIR = process.argv[2] || '/tmp/jvmtests';
const WWW = path.join(__dirname, '../www');

global.window = global;
vm.runInThisContext(fs.readFileSync(path.join(WWW, 'js/backup.js'), 'utf8'), { filename: 'backup.js' });
const B = global.NX.backup;

let pass = 0, fail = 0;
const ok = (c, n, extra) => { c ? (pass++, console.log('  PASS ' + n)) : (fail++, console.log('  FAIL ' + n + (extra ? ' :: ' + extra : ''))); };

(async () => {
  console.log('== Java 加密 → Web 解密');
  const enc1 = new Uint8Array(fs.readFileSync(path.join(DIR, 'java2.enc')));
  const plain1 = fs.readFileSync(path.join(DIR, 'java2.plain'), 'utf8');
  ok(B.isEncrypted(enc1), 'Java 密文被 Web 识别为加密格式');
  const text1 = await B.decryptText(enc1, 'cross-lang-pass');
  ok(text1 === plain1, 'Web 成功解密 Java 密文', text1.slice(0, 60));

  console.log('== Java 加密（中文密码）→ Web 解密');
  const enc0 = new Uint8Array(fs.readFileSync(path.join(DIR, 'java.enc')));
  const plain0 = fs.readFileSync(path.join(DIR, 'java.plain'), 'utf8');
  const text0 = await B.decryptText(enc0, '测试密码-abc-123');
  ok(text0 === plain0, '中文密码跨语言可用');

  console.log('== Web 加密 → Java 解密');
  const msg = JSON.stringify({ msg: '来自 Node 的加密', list: [1, 2, 3], cn: '中文内容' });
  const enc2 = await B.encryptText(msg, 'cross-lang-pass');
  fs.writeFileSync(path.join(DIR, 'node.enc'), Buffer.from(enc2));
  ok(enc2.length > 40, '生成加密文件');

  let tampered = Buffer.from(enc2);
  tampered[tampered.length - 1] ^= 0xff;
  let bad = false;
  try { await B.decryptText(new Uint8Array(tampered), 'cross-lang-pass'); } catch (e) { bad = true; }
  ok(bad, '篡改内容无法解密');

  console.log(`通过 ${pass} 项，失败 ${fail} 项`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
