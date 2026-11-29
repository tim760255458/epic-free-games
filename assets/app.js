/* 本周 Epic 免费游戏 — 前端渲染
 * 数据来源：assets/games.js 内联的 window.__EPIC_FREE_GAMES__（build 时生成）
 * 若内联数据不存在（本地直接改 json 调试），回退到 fetch('data/games.json')。
 */
(function () {
  'use strict';

  var REFRESH_MS = 1000;

  // ---------- 取数据 ----------
  function loadData() {
    if (window.__EPIC_FREE_GAMES__) return Promise.resolve(window.__EPIC_FREE_GAMES__);
    return fetch('data/games.json', { cache: 'no-cache' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .catch(function (err) {
        console.warn('读取数据失败：', err);
        return null;
      });
  }

  // ---------- 时间工具 ----------
  function parseTime(iso) {
    if (!iso) return null;
    var t = Date.parse(iso);
    return isNaN(t) ? null : t;
  }

  /** 北京时间格式化：12月4日 00:00 */
  function fmtCN(iso) {
    var t = parseTime(iso);
    if (t === null) return '';
    var d = new Date(t + 8 * 3600 * 1000);
    var mm = d.getUTCMonth() + 1;
    var dd = d.getUTCDate();
    var hh = String(d.getUTCHours()).padStart(2, '0');
    var mi = String(d.getUTCMinutes()).padStart(2, '0');
    return mm + '月' + dd + '日 ' + hh + ':' + mi;
  }

  /** 只取日期部分：12月4日 */
  function fmtDay(iso) {
    var t = parseTime(iso);
    if (t === null) return '';
    var d = new Date(t + 8 * 3600 * 1000);
    return (d.getUTCMonth() + 1) + '月' + d.getUTCDate() + '日';
  }

  /** 剩余时间：2天5小时 / 5小时12分 / 12分 / 已结束 */
  function humanRemain(ms) {
    if (ms <= 0) return '已结束';
    var m = Math.floor(ms / 60000);
    var days = Math.floor(m / 1440);
    var hours = Math.floor((m % 1440) / 60);
    var mins = m % 60;
    if (days > 0) return days + '天' + (hours > 0 ? hours + '小时' : '');
    if (hours > 0) return hours + '小时' + (mins > 0 ? mins + '分' : '');
    if (mins > 0) return mins + '分';
    return '不到1分';
  }

  // ---------- DOM 工具 ----------
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function fillImage(img, urls, fallbackText) {
    var list = urls.filter(Boolean);
    var media = img.parentElement;

    // 取标题第一个有意义的字：去掉《》「」""''等装饰符号
    function initial(text) {
      var t = String(text || '').replace(/[《》「」『』“”"'\(\)（）\[\]【】\s·:：]/g, '');
      return t ? t.charAt(0).toUpperCase() : '?';
    }

    function showFallback() {
      img.style.visibility = 'hidden';
      if (!media || media.querySelector('.media-fallback')) return;
      // 没有封面时不要把整块 16:9 留成空洞，压成一条窄横幅
      media.classList.add('has-fallback');
      media.appendChild(el('span', 'media-fallback', initial(fallbackText)));
    }

    if (!list.length) { showFallback(); return; }
    var i = 0;
    img.src = list[0];
    img.addEventListener('error', function () {
      i += 1;
      if (i < list.length) img.src = list[i];
      else showFallback();
    });
    img.addEventListener('load', function () {
      img.style.visibility = '';
      var fb = media && media.querySelector('.media-fallback');
      if (fb) fb.remove();
      if (media) media.classList.remove('has-fallback');
    });
  }

  // ---------- 倒计时 ----------
  var timers = [];

  function registerCountdown(node, endIso) {
    var end = parseTime(endIso);
    var valueEl = node.querySelector('.cd-value');
    var labelEl = node.querySelector('.cd-label');
    if (!valueEl) return;
    if (end === null) { node.hidden = true; return; }

    function tick() {
      var left = end - Date.now();
      if (left <= 0) {
        node.classList.add('is-expired');
        node.classList.remove('is-urgent');
        if (labelEl) labelEl.textContent = '已结束';
        valueEl.textContent = '等待下周更新';
        return false;
      }
      // 24 小时内变橙色提醒
      node.classList.toggle('is-urgent', left < 24 * 3600 * 1000);
      if (labelEl) labelEl.textContent = '剩余';
      valueEl.textContent = humanRemain(left);
      return true;
    }

    if (tick()) timers.push(tick);
  }

  function startTimers() {
    if (!timers.length) return;
    setInterval(function () {
      timers = timers.filter(function (fn) { return fn(); });
    }, REFRESH_MS);
  }

  // ---------- 分享 ----------
  /** 站点地址：正式域名用 canonical，本地/局域网调试则用当前地址 */
  function siteUrl() {
    var host = location.hostname;
    var isLocal = host === 'localhost' || host === '127.0.0.1' || host === '' ||
      /^192\.168\./.test(host) || /^10\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host);
    if (isLocal || location.protocol === 'file:') {
      return location.protocol === 'file:' ? '' : location.origin + location.pathname;
    }
    var link = document.querySelector('link[rel="canonical"]');
    if (link && link.href) return link.href;
    return location.origin + location.pathname;
  }

  /** 生成一条适合贴到群里的分享文案 */
  function shareText(game) {
    var lines = [];
    lines.push('【Epic 限时免费】' + (game.title || ''));
    var meta = [];
    if (game.originalPriceText) meta.push('原价 ' + game.originalPriceText);
    if (game.endDateText) meta.push(game.endDateText + ' 截止');
    if (meta.length) lines.push(meta.join(' · '));
    if (game.descriptionZh || game.description) lines.push((game.descriptionZh || game.description));
    if (game.storeUrl) lines.push('领取：' + game.storeUrl);
    lines.push('更多免费游戏：' + siteUrl());
    return lines.join('\n');
  }

  /** 复制到剪贴板，兼容不支持 clipboard API 的环境 */
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      ok ? resolve() : reject(new Error('复制失败'));
    });
  }

  function bindShare(button, game) {
    var label = button.querySelector('.btn-share-label');
    var original = label ? label.textContent : '';
    var timer = null;

    function flash(text, ok) {
      if (label) label.textContent = text;
      button.classList.toggle('is-done', !!ok);
      clearTimeout(timer);
      timer = setTimeout(function () {
        if (label) label.textContent = original;
        button.classList.remove('is-done');
      }, 1800);
    }

    button.addEventListener('click', function () {
      var text = shareText(game);
      copyText(text)
        .then(function () { flash('已复制', true); })
        .catch(function () {
          // 复制失败就退化成系统分享
          if (navigator.share) {
            navigator.share({ title: game.title || 'Epic 免费游戏', text: text }).catch(function () {
              flash('复制失败', false);
            });
          } else {
            flash('复制失败', false);
          }
        });
    });
  }

  // ---------- 渲染大卡片 ----------
  function renderCard(tpl, game) {
    var node = tpl.content.firstElementChild.cloneNode(true);
    var media = node.querySelector('.card-media');
    var img = node.querySelector('.card-img');
    var btn = node.querySelector('.btn');

    var url = game.storeUrl || 'https://store.epicgames.com/zh-CN/free-games';
    media.href = url;
    btn.href = url;
    btn.setAttribute('aria-label', '去 Epic 领取 ' + game.title);

    fillImage(img, [game.cover, game.coverTall, game.coverThumb], game.title);
    img.alt = game.title + ' 封面';

    var typeBadge = node.querySelector('.badge-type');
    if (typeBadge) typeBadge.textContent = game.offerTypeLabel && game.offerTypeLabel !== '游戏本体' ? game.offerTypeLabel : '';

    node.querySelector('.card-title').textContent = game.title || '未知游戏';

    var sub = [game.seller, game.currency === 'CNY' ? null : game.currency].filter(Boolean).join(' · ');
    var subEl = node.querySelector('.card-sub');
    if (sub) subEl.textContent = sub; else subEl.hidden = true;

    var descEl = node.querySelector('.card-desc');
    var desc = game.descriptionZh || game.description;
    if (desc) descEl.textContent = desc; else descEl.hidden = true;

    var shareBtn = node.querySelector('.btn-share');
    if (shareBtn) bindShare(shareBtn, game);

    node.querySelector('.price-old').textContent = game.originalPriceText || '';

    var windowEl = node.querySelector('.card-window');
    var start = fmtCN(game.startDate);
    var end = fmtCN(game.endDate);
    windowEl.textContent = start && end ? start + ' — ' + end + '（北京时间）' : end ? '截止 ' + end : '';

    var cd = node.querySelector('[data-countdown]');
    registerCountdown(cd, game.endDate);

    return node;
  }

  // ---------- 渲染预告 ----------
  function renderMini(tpl, game) {
    var node = tpl.content.firstElementChild.cloneNode(true);
    var media = node.querySelector('.mini-media');
    var img = node.querySelector('.mini-img');
    var url = game.storeUrl || 'https://store.epicgames.com/zh-CN/free-games';
    media.href = url;

    fillImage(img, [game.coverTall, game.cover, game.coverThumb], game.title);
    img.alt = game.title + ' 封面';

    node.querySelector('.mini-title').textContent = game.title || '未知游戏';

    var meta = [game.originalPriceText, game.seller].filter(Boolean).join(' · ');
    var metaEl = node.querySelector('.mini-meta');
    if (meta) metaEl.textContent = meta; else metaEl.hidden = true;

    var startDay = fmtDay(game.startDate);
    var endDay = fmtDay(game.endDate);
    var dateEl = node.querySelector('.mini-date');
    if (startDay && endDay) dateEl.textContent = startDay + ' — ' + endDay + ' 可领';
    else if (startDay) dateEl.textContent = startDay + ' 起';
    else if (endDay) dateEl.textContent = '至 ' + endDay;
    else dateEl.hidden = true;

    return node;
  }

  // ---------- 主流程 ----------
  function render(data) {
    var app = document.getElementById('app');
    var currentSection = document.getElementById('current-section');
    var upcomingSection = document.getElementById('upcoming-section');
    var emptySection = document.getElementById('empty-section');
    var currentCards = document.getElementById('current-cards');
    var upcomingCards = document.getElementById('upcoming-cards');

    if (!data) {
      emptySection.hidden = false;
      emptySection.querySelector('.empty-title').textContent = '数据没加载出来';
      emptySection.querySelector('.empty-sub').textContent = '稍后刷新试试，或者检查 data/games.json 是否存在。';
      return;
    }

    // 更新时间
    var updatedEl = document.getElementById('updated-at');
    if (data.updatedAtLocal) {
      updatedEl.textContent = data.updatedAtLocal;
      updatedEl.title = data.updatedAt || '';
    } else if (data.updatedAt) {
      updatedEl.textContent = fmtCN(data.updatedAt);
    } else {
      updatedEl.textContent = '未知';
    }

    var now = Date.now();

    // 过期的条目不再展示：数据可能因为抓取失败而滞留旧值，
    // 但页面上「现在可领」不该出现已经结束的游戏。
    var current = (Array.isArray(data.current) ? data.current : []).filter(function (g) {
      var t = parseTime(g.endDate);
      return t === null || t > now;
    });
    var upcoming = (Array.isArray(data.upcoming) ? data.upcoming : []).filter(function (g) {
      var t = parseTime(g.startDate);
      return t === null || t > now;
    });

    if (current.length) {
      var cardTpl = document.getElementById('tpl-card');
      current.forEach(function (g) {
        currentCards.appendChild(renderCard(cardTpl, g));
      });
      currentSection.hidden = false;

      var badge = document.getElementById('week-badge');
      var count = document.getElementById('week-count');
      badge.hidden = false;
      count.textContent = current.length + ' 款可领';
    }

    if (upcoming.length) {
      var miniTpl = document.getElementById('tpl-mini');
      upcoming.forEach(function (g) {
        upcomingCards.appendChild(renderMini(miniTpl, g));
      });
      upcomingSection.hidden = false;
    }

    if (!current.length && !upcoming.length) {
      emptySection.hidden = false;
      var hasStale = (data.current || []).length > 0;
      if (hasStale) {
        emptySection.querySelector('.empty-title').textContent = '本周的免费已经结束了';
        emptySection.querySelector('.empty-sub').textContent = '等下一次更新，通常在周四晚上。';
      }
    }

    startTimers();

    // 页面长时间挂着时，跨过截止时间后刷新一次，让状态更新
    var soonest = current
      .map(function (g) { return parseTime(g.endDate); })
      .filter(function (t) { return t && t > now; })
      .sort(function (a, b) { return a - b; })[0];
    if (soonest) {
      var wait = soonest - now + 3000;
      if (wait < 6 * 3600 * 1000) {
        setTimeout(function () { window.location.reload(); }, wait);
      }
    }
  }

  function boot() {
    loadData().then(render).catch(function (err) {
      console.error(err);
      render(null);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
