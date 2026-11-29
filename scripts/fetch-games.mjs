#!/usr/bin/env node
/**
 * Epic 每周免费游戏抓取脚本
 * 无第三方依赖，Node 18+ (内置 fetch)。
 *
 * 用法:
 *   node scripts/fetch-games.mjs
 *   node scripts/fetch-games.mjs --out data/games.json --locale zh-CN --country CN
 *   node scripts/fetch-games.mjs --include-f2p   # 把原价 0 的免费网游也算进来
 *
 * 输出: data/games.json
 */

import { writeFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { translateToZh, saveCache } from './translate.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

const API = 'https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions';
const STORE = 'https://store.epicgames.com';

// ---------- 参数 ----------
function parseArgs(argv) {
  const opts = { out: 'data/games.json', locale: 'zh-CN', country: 'CN', includeF2p: false, retries: 3 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out') opts.out = argv[++i];
    else if (a === '--locale') opts.locale = argv[++i];
    else if (a === '--country') opts.country = argv[++i];
    else if (a === '--retries') opts.retries = Number(argv[++i]) || 3;
    else if (a === '--include-f2p') opts.includeF2p = true;
    else if (a === '--help' || a === '-h') {
      console.log(`Epic 免费游戏抓取\n\n  --out <path>       输出文件 (默认 data/games.json)\n  --locale <loc>     语言 (默认 zh-CN)\n  --country <cc>     国家 (默认 CN)\n  --include-f2p      包含原价为 0 的永久免费游戏\n  --retries <n>      请求重试次数 (默认 3)`);
      process.exit(0);
    }
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
const outPath = resolve(ROOT, opts.out);

// ---------- 工具 ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 从 API 响应里安全取出 promotions 里的第一个 offer 组 */
function firstOfferGroup(groups) {
  if (!Array.isArray(groups) || groups.length === 0) return null;
  const inner = groups[0]?.promotionalOffers;
  if (!Array.isArray(inner) || inner.length === 0) return null;
  return inner[0] || null;
}

/** 折扣百分比，取不到返回 null */
function discountPct(offer) {
  const v = offer?.discountSetting?.discountPercentage;
  return typeof v === 'number' ? v : null;
}

/** 0 折 = 免费 */
function isFreeOffer(offer) {
  return offer !== null && discountPct(offer) === 0;
}

/** 商店链接 slug：productSlug 现在基本是 null，真实 slug 在 catalogNs/offerMappings 里 */
function resolveSlug(el) {
  const candidates = [
    el.productSlug,
    ...(el.catalogNs?.mappings || []).map((m) => m?.pageSlug),
    ...(el.offerMappings || []).map((m) => m?.pageSlug),
    el.urlSlug,
  ];
  return candidates.find((s) => typeof s === 'string' && s.length > 0 && !/^[0-9a-f]{32}$/.test(s)) || null;
}

/** 封面：优先宽图，其次竖图/缩略图 */
function pickImages(el) {
  const imgs = Array.isArray(el.keyImages) ? el.keyImages : [];
  const byType = (t) => imgs.find((i) => i?.type === t)?.url || null;
  const wide = byType('OfferImageWide') || byType('Thumbnail') || byType('featuredMedia');
  const tall = byType('OfferImageTall') || byType('Thumbnail') || wide;
  const thumb = byType('Thumbnail') || tall;
  return { wide, tall, thumb };
}

const OFFER_TYPE_LABEL = {
  BASE_GAME: '游戏本体',
  ADD_ON: '扩展包',
  BUNDLE: '合集',
  EDITION: '版本',
  DLC: '扩展包',
  PACK: '礼包',
};

/** 截断简介，避免超长文本破坏卡片 */
function trimText(s, max = 160) {
  if (!s) return '';
  const t = String(s).replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t;
}

/** 把 ISO 时间格式化成北京时间的人话，方便无 JS 时也能显示 */
const dateFmtShort = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
});
const dateFmtFull = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
});

function dateTexts(iso) {
  if (!iso) return { short: null, full: null };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { short: null, full: null };
  // zh-CN 输出形如 "12/4 00:00"，统一成 "12月4日 00:00"
  const short = dateFmtShort.format(d).replace(/^(\d+)\/(\d+)/, '$1月$2日');
  return { short, full: dateFmtFull.format(d).replace(/\//g, '月') + '' };
}

function fmtPrice(cents, currencyInfo) {
  if (typeof cents !== 'number') return null;
  const decimals = currencyInfo?.decimals ?? 2;
  const value = cents / Math.pow(10, decimals);
  return value;
}

/** 把一个 element 整理成站点需要的结构；非免费/非预告返回 null */
function normalize(el) {
  const promos = el.promotions || {};
  const currentOffer = firstOfferGroup(promos.promotionalOffers);
  const upcomingOffer = firstOfferGroup(promos.upcomingPromotionalOffers);

  const currentFree = isFreeOffer(currentOffer);
  const upcomingFree = isFreeOffer(upcomingOffer);
  if (!currentFree && !upcomingFree) return null;

  const total = el.price?.totalPrice || {};
  const originalCents = typeof total.originalPrice === 'number' ? total.originalPrice : null;
  const slug = resolveSlug(el);
  const imgs = pickImages(el);

  // 原价为 0 的通常是永久免费网游，不是"限时领取"，默认排除
  if (currentFree && !opts.includeF2p && (originalCents === null || originalCents <= 0)) {
    return { skipped: true, title: el.title, reason: '原价为 0（永久免费/免费网游）' };
  }

  const base = {
    id: el.id,
    title: el.title,
    description: trimText(el.description),
    descriptionFull: String(el.description || '').replace(/\s+/g, ' ').trim(),
    seller: el.seller?.name || null,
    offerType: el.offerType || null,
    offerTypeLabel: OFFER_TYPE_LABEL[el.offerType] || '游戏',
    slug,
    storeUrl: slug ? `${STORE}/${opts.locale}/p/${slug}` : null,
    originalPrice: originalCents,
    originalPriceText: total.fmtPrice?.originalPrice || (originalCents !== null ? `¥${(originalCents / 100).toFixed(2)}` : null),
    currency: total.currencyCode || 'CNY',
    cover: imgs.wide,
    coverTall: imgs.tall,
    coverThumb: imgs.thumb,
  };

  const offer = currentFree ? currentOffer : upcomingOffer;
  const startDate = offer.startDate || null;
  const endDate = offer.endDate || null;
  const sText = dateTexts(startDate);
  const eText = dateTexts(endDate);

  return {
    ...base,
    startDate,
    endDate,
    startDateText: sText.short,
    endDateText: eText.short,
    endDateFull: eText.full,
  };
}

// ---------- 抓取 ----------
async function fetchRaw() {
  const url = `${API}?locale=${encodeURIComponent(opts.locale)}&country=${encodeURIComponent(opts.country)}&allowCountries=${encodeURIComponent(opts.country)}`;
  let lastErr;
  for (let attempt = 1; attempt <= opts.retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36',
          Accept: 'application/json, text/plain, */*',
          'Accept-Language': `${opts.locale},zh;q=0.9,en;q=0.8`,
        },
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
      const json = await res.json();
      const elements = json?.data?.Catalog?.searchStore?.elements;
      if (!Array.isArray(elements)) throw new Error('响应结构异常：找不到 searchStore.elements');
      return elements;
    } catch (err) {
      lastErr = err;
      console.warn(`  ! 第 ${attempt}/${opts.retries} 次请求失败: ${err.message}`);
      if (attempt < opts.retries) await sleep(1500 * attempt);
    }
  }
  throw lastErr;
}

function sortByEndDate(a, b) {
  const ta = a.endDate ? Date.parse(a.endDate) : Infinity;
  const tb = b.endDate ? Date.parse(b.endDate) : Infinity;
  return ta - tb;
}

async function main() {
  console.log(`→ 抓取 Epic 免费游戏 (locale=${opts.locale}, country=${opts.country})`);
  const elements = await fetchRaw();
  console.log(`  拿到 ${elements.length} 个条目`);

  const current = [];
  const upcoming = [];
  const skipped = [];

  for (const el of elements) {
    let item;
    try {
      item = normalize(el);
    } catch (err) {
      console.warn(`  ! 跳过 ${el?.title}: ${err.message}`);
      continue;
    }
    if (!item) continue;
    if (item.skipped) { skipped.push(item); continue; }

    const promos = el.promotions || {};
    const currentFree = isFreeOffer(firstOfferGroup(promos.promotionalOffers));
    (currentFree ? current : upcoming).push(item);
  }

  current.sort(sortByEndDate);
  upcoming.sort((a, b) => {
    const ta = a.startDate ? Date.parse(a.startDate) : Infinity;
    const tb = b.startDate ? Date.parse(b.startDate) : Infinity;
    return ta - tb;
  });

  for (const s of skipped) console.log(`  · 已排除 ${s.title} — ${s.reason}`);

  // 简介翻成中文：面向中文用户，英文简介读起来很别扭。
  // 翻译失败就保留英文，不影响站点生成。
  const all = [...current, ...upcoming];
  if (all.length) console.log(`→ 翻译 ${all.length} 条简介`);
  for (const g of all) {
    const zh = await translateToZh(g.descriptionFull || g.description);
    if (zh) {
      g.description = trimText(zh);
      g.descriptionZh = trimText(zh);
      g.translated = true;
    } else {
      g.descriptionZh = null;
      g.translated = false;
    }
  }
  await saveCache();

  // 拿不到数据时不要覆盖旧文件，避免把线上站点刷成空
  if (current.length === 0 && upcoming.length === 0) {
    console.error('✗ 没有解析出任何免费游戏，保留原有数据文件不动。');
    try {
      const old = JSON.parse(await readFile(outPath, 'utf8'));
      console.error(`  现有文件更新时间: ${old.updatedAt || '未知'}`);
    } catch { /* 没有旧文件也无所谓 */ }
    process.exit(1);
  }

  const now = new Date();
  const payload = {
    updatedAt: now.toISOString(),
    updatedAtLocal: new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Asia/Shanghai',
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(now).replace(' ', ' '),
    timezone: 'Asia/Shanghai',
    source: API,
    storeLocale: opts.locale,
    country: opts.country,
    current,
    upcoming,
  };

  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');

  console.log(`\n✓ 已写入 ${outPath}`);
  console.log(`  本周免费 ${current.length} 个: ${current.map((g) => g.title).join(' / ') || '（无）'}`);
  console.log(`  下周预告 ${upcoming.length} 个: ${upcoming.map((g) => g.title).join(' / ') || '（无）'}`);
  console.log(`  更新时间 ${payload.updatedAtLocal} (Asia/Shanghai)`);
}

main().catch((err) => {
  console.error('✗ 抓取失败:', err.message);
  process.exit(1);
});
