/* Git 仓库链接 → 卡片（联网抓取仓库信息，失败时保留原链接） */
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
  const CACHE_PREFIX = 'nx-git-card:';
  const CACHE_TTL = 24 * 60 * 60 * 1000;
  const TIMEOUT = 6000;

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

  function cacheKey(info) {
    return CACHE_PREFIX + info.host + ':' + info.owner + '/' + info.repo;
  }

  function readCache(info) {
    try {
      const raw = localStorage.getItem(cacheKey(info));
      if (!raw) return null;
      const v = JSON.parse(raw);
      if (!v || typeof v !== 'object' || !v.meta) return null;
      if (Date.now() - Number(v.t || 0) > CACHE_TTL) return null;
      return v.meta;
    } catch (e) { return null; }
  }

  function writeCache(info, meta) {
    try {
      localStorage.setItem(cacheKey(info), JSON.stringify({ t: Date.now(), meta: meta }));
    } catch (e) { }
  }

  function fmtStars(n) {
    n = Number(n) || 0;
    if (n < 1000) return String(n);
    if (n < 1000000) return (Math.round(n / 100) / 10) + 'k';
    return (Math.round(n / 100000) / 10) + 'm';
  }

  function metaText(info, meta) {
    const parts = [LABELS[info.host] || info.host];
    if (meta && meta.stars > 0) parts.push('★ ' + fmtStars(meta.stars));
    if (meta && meta.language) parts.push(meta.language);
    return parts.join(' · ');
  }

  function fetchMeta(info) {
    const cached = readCache(info);
    if (cached) return Promise.resolve(cached);
    let url, pick;
    const enc = encodeURIComponent;
    if (info.host === 'github.com') {
      url = 'https://api.github.com/repos/' + enc(info.owner) + '/' + enc(info.repo);
      pick = d => ({ description: d.description || '', stars: Number(d.stargazers_count) || 0, language: d.language || '' });
    } else if (info.host === 'gitlab.com') {
      url = 'https://gitlab.com/api/v4/projects/' + enc(info.owner + '/' + info.repo);
      pick = d => ({ description: d.description || '', stars: Number(d.star_count) || 0, language: d.language || '' });
    } else if (info.host === 'gitee.com') {
      url = 'https://gitee.com/api/v5/repos/' + enc(info.owner) + '/' + enc(info.repo);
      pick = d => ({ description: d.description || '', stars: Number(d.stargazers_count) || 0, language: d.language || '' });
    } else if (info.host === 'bitbucket.org') {
      url = 'https://api.bitbucket.org/2.0/repositories/' + enc(info.owner) + '/' + enc(info.repo);
      pick = d => ({ description: d.description || '', stars: 0, language: d.language || '' });
    } else {
      url = 'https://codeberg.org/api/v1/repos/' + enc(info.owner) + '/' + enc(info.repo);
      pick = d => ({ description: d.description || '', stars: Number(d.stars_count) || 0, language: d.language || '' });
    }
    const ctrl = window.AbortController ? new window.AbortController() : null;
    const timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, TIMEOUT);
    return fetch(url, {
      headers: { 'Accept': 'application/json' },
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      if (!r || !r.ok) throw new Error('HTTP ' + (r ? r.status : 'error'));
      return r.json();
    }).then(function (data) {
      const meta = pick(data || {});
      writeCache(info, meta);
      return meta;
    }).catch(function () {
      return null;
    }).finally(function () { clearTimeout(timer); });
  }

  function card(info, meta) {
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
    const metaEl = document.createElement('span');
    metaEl.className = 'lc-meta';
    metaEl.textContent = metaText(info, meta);
    body.appendChild(name);
    body.appendChild(metaEl);
    if (meta && meta.description) {
      const desc = document.createElement('span');
      desc.className = 'lc-desc';
      desc.textContent = meta.description;
      body.appendChild(desc);
    }

    const arrow = document.createElement('span');
    arrow.className = 'lc-arrow';
    arrow.textContent = '↗';

    a.appendChild(badge);
    a.appendChild(body);
    a.appendChild(arrow);
    return a;
  }

  function enhanceOne(p) {
    if (p.closest('.link-card') || p.dataset && p.dataset.lcPending) return Promise.resolve();
    const anchors = p.querySelectorAll('a');
    if (anchors.length !== 1) return Promise.resolve();
    const a = anchors[0];
    const nodes = Array.prototype.slice.call(p.childNodes);
    const extra = nodes.some(function (n) {
      return n !== a && !(n.nodeType === 3 && !n.textContent.trim());
    });
    if (extra) return Promise.resolve();
    const info = parse(a.getAttribute('href') || a.textContent);
    if (!info) return Promise.resolve();
    if (p.dataset) p.dataset.lcPending = '1';
    return fetchMeta(info).then(function (meta) {
      if (p.dataset) delete p.dataset.lcPending;
      if (!meta) return; /* 抓取失败：保留原链接 */
      if (!p.isConnected) return;
      p.replaceWith(card(info, meta));
    }).catch(function () {
      if (p.dataset) delete p.dataset.lcPending;
    });
  }

  /* 只把「整段就是一个 Git 链接」的段落转成卡片；抓取失败时保持链接不变 */
  C.enhance = function (root) {
    if (!root) return Promise.resolve();
    const ps = Array.prototype.slice.call(root.querySelectorAll('p'));
    return Promise.all(ps.map(enhanceOne));
  };

  C.parse = parse;
  NX.linkCard = C;
})();
