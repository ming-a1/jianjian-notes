/* Git 仓库 / 网站链接 → 卡片（联网抓取信息，失败保留原链接） */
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
  const GIT_CACHE = 'nx-git-card:';
  const SITE_CACHE = 'nx-site-card:';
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

  function readCache(key) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const v = JSON.parse(raw);
      if (!v || typeof v !== 'object' || !v.meta) return null;
      if (Date.now() - Number(v.t || 0) > CACHE_TTL) return null;
      return v.meta;
    } catch (e) { return null; }
  }

  function writeCache(key, meta) {
    try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), meta: meta })); } catch (e) { }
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

  function timeoutFetch(url, asText) {
    const ctrl = window.AbortController ? new window.AbortController() : null;
    const timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, TIMEOUT);
    return fetch(url, {
      headers: { 'Accept': asText === 'json' ? 'application/json' : 'text/html' },
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      if (!r || !r.ok) throw new Error('HTTP ' + (r ? r.status : 'error'));
      return asText === 'json' ? r.json() : r.text();
    }).finally(function () { clearTimeout(timer); });
  }

  function fetchMeta(info) {
    const key = GIT_CACHE + info.host + ':' + info.owner + '/' + info.repo;
    const cached = readCache(key);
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
    return timeoutFetch(url, 'json').then(function (data) {
      const meta = pick(data || {});
      writeCache(key, meta);
      return meta;
    }).catch(function () { return null; });
  }

  function gitCard(info, meta) {
    const a = document.createElement('a');
    a.className = 'link-card git-card';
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

  /* ---------- 网站卡片 ---------- */
  function siteInfo(raw) {
    try {
      const u = new URL(raw);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      return { url: u.href, host: u.host.replace(/^www\./, '') };
    } catch (e) { return null; }
  }

  function cleanText(s) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  }

  function parseSiteMeta(html, host) {
    let title = '', desc = '';
    try {
      const doc = new window.DOMParser().parseFromString(html, 'text/html');
      const metas = doc.querySelectorAll('meta');
      for (let i = 0; i < metas.length; i++) {
        const m = metas[i];
        const key = (m.getAttribute('property') || m.getAttribute('name') || '').toLowerCase();
        const content = cleanText(m.getAttribute('content') || '');
        if (!content) continue;
        if (!title && (key === 'og:title' || key === 'twitter:title')) title = content;
        if (!desc && (key === 'og:description' || key === 'description' || key === 'twitter:description')) desc = content;
      }
      if (!title) {
        const t = doc.querySelector('title');
        if (t) title = cleanText(t.textContent || '');
      }
    } catch (e) { return null; }
    if (!title && !desc) return null;
    if (!title) title = host;
    return { title: title.slice(0, 160), description: desc.slice(0, 300), host: host };
  }

  function fetchSiteMeta(info) {
    const key = SITE_CACHE + info.url;
    const cached = readCache(key);
    if (cached) return Promise.resolve(cached);
    const enc = encodeURIComponent;
    const candidates = [
      './api/link?url=' + enc(info.url),
      info.url,
      'https://api.allorigins.win/raw?url=' + enc(info.url),
      'https://api.codetabs.com/v1/proxy?quest=' + enc(info.url)
    ];
    let idx = 0;
    function next() {
      if (idx >= candidates.length) return Promise.resolve(null);
      const target = candidates[idx++];
      return timeoutFetch(target, 'text').then(function (html) {
        const meta = parseSiteMeta(html, info.host);
        if (meta) {
          writeCache(key, meta);
          return meta;
        }
        return next();
      }).catch(function () { return next(); });
    }
    return next();
  }

  function siteCard(info, meta) {
    const a = document.createElement('a');
    a.className = 'link-card site-card';
    a.href = info.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.title = info.url;

    const badge = document.createElement('span');
    badge.className = 'lc-badge';
    const h = meta.host || info.host;
    badge.textContent = h && h[0] ? h[0].toUpperCase() : 'W';

    const body = document.createElement('span');
    body.className = 'lc-body';
    const name = document.createElement('span');
    name.className = 'lc-name';
    name.textContent = meta.title || h;
    const metaEl = document.createElement('span');
    metaEl.className = 'lc-meta';
    metaEl.textContent = h;
    body.appendChild(name);
    body.appendChild(metaEl);
    if (meta.description) {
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
    if (p.closest('.link-card') || (p.dataset && p.dataset.lcPending)) return Promise.resolve();
    const anchors = p.querySelectorAll('a');
    if (anchors.length !== 1) return Promise.resolve();
    const a = anchors[0];
    const nodes = Array.prototype.slice.call(p.childNodes);
    const extra = nodes.some(function (n) {
      return n !== a && !(n.nodeType === 3 && !n.textContent.trim());
    });
    if (extra) return Promise.resolve();
    const href = a.getAttribute('href') || a.textContent;
    const gi = parse(href);
    if (p.dataset) p.dataset.lcPending = '1';
    const done = function () { if (p.dataset) delete p.dataset.lcPending; };
    if (gi) {
      return fetchMeta(gi).then(function (meta) {
        done();
        if (!meta) return;
        if (!p.isConnected) return;
        p.replaceWith(gitCard(gi, meta));
      }).catch(done);
    }
    const si = siteInfo(href);
    if (!si) { done(); return Promise.resolve(); }
    return fetchSiteMeta(si).then(function (meta) {
      done();
      if (!meta) return;
      if (!p.isConnected) return;
      p.replaceWith(siteCard(si, meta));
    }).catch(done);
  }

  /* 只把「整段就是一个链接」的段落转成卡片；抓取失败时保持链接不变 */
  C.enhance = function (root) {
    if (!root) return Promise.resolve();
    const ps = Array.prototype.slice.call(root.querySelectorAll('p'));
    return Promise.all(ps.map(enhanceOne));
  };

  C.parse = parse;
  NX.linkCard = C;
})();
