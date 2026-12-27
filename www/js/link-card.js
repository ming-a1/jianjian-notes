/* Git 仓库链接 → 卡片（GitHub / GitLab / Gitee / Bitbucket / Codeberg） */
window.NX = window.NX || {};
(function () {
  const C = {};
  const HOSTS = 'github\\.com|gitlab\\.com|gitee\\.com|bitbucket\\.org|codeberg\\.org';
  const URL_RE = new RegExp('^(?:https?://|git://)?(?:www\\.)?(' + HOSTS + ')/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)(?:\\.git)?/?$', 'i');
  const SSH_RE = new RegExp('^git@(' + HOSTS + '):([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)(?:\\.git)?$', 'i');

  const LABELS = {
    'github.com': 'GitHub', 'gitlab.com': 'GitLab', 'gitee.com': 'Gitee',
    'bitbucket.org': 'Bitbucket', 'codeberg.org': 'Codeberg'
  };
  const BADGES = {
    'github.com': 'GH', 'gitlab.com': 'GL', 'gitee.com': 'GE',
    'bitbucket.org': 'BB', 'codeberg.org': 'CB'
  };

  function parse(raw) {
    let s = String(raw || '').trim();
    if (!s) return null;
    s = s.split('?')[0].split('#')[0];
    let m = s.match(SSH_RE);
    if (m) {
      const host = m[1].toLowerCase(), owner = m[2], repo = m[3];
      return { host: host, owner: owner, repo: repo, name: owner + '/' + repo, url: 'https://' + host + '/' + owner + '/' + repo };
    }
    m = s.match(URL_RE);
    if (m) {
      const host = m[1].toLowerCase(), owner = m[2], repo = m[3];
      return { host: host, owner: owner, repo: repo, name: owner + '/' + repo, url: 'https://' + host + '/' + owner + '/' + repo };
    }
    return null;
  }

  function card(info) {
    const a = document.createElement('a');
    a.className = 'link-card';
    a.href = info.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.title = info.url;

    const badge = document.createElement('span');
    badge.className = 'lc-badge';
    badge.textContent = BADGES[info.host] || 'GIT';

    const body = document.createElement('span');
    body.className = 'lc-body';
    const name = document.createElement('span');
    name.className = 'lc-name';
    name.textContent = info.name;
    const meta = document.createElement('span');
    meta.className = 'lc-meta';
    meta.textContent = (LABELS[info.host] || info.host) + ' · 点击打开仓库';
    body.appendChild(name);
    body.appendChild(meta);

    const arrow = document.createElement('span');
    arrow.className = 'lc-arrow';
    arrow.textContent = '↗';

    a.appendChild(badge);
    a.appendChild(body);
    a.appendChild(arrow);
    return a;
  }

  /* 只把「整段就是一个 Git 链接」的段落转成卡片，避免破坏正文里的链接 */
  C.enhance = function (root) {
    if (!root) return;
    const ps = Array.prototype.slice.call(root.querySelectorAll('p'));
    ps.forEach(function (p) {
      if (p.closest('.link-card')) return;
      const anchors = p.querySelectorAll('a');
      if (anchors.length !== 1) return;
      const a = anchors[0];
      const nodes = Array.prototype.slice.call(p.childNodes);
      const extra = nodes.some(function (n) {
        return n !== a && !(n.nodeType === 3 && !n.textContent.trim());
      });
      if (extra) return;
      const info = parse(a.getAttribute('href') || a.textContent);
      if (!info) return;
      p.replaceWith(card(info));
    });
  };

  C.parse = parse;
  NX.linkCard = C;
})();
