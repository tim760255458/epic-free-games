#!/usr/bin/env node
/**
 * 构建脚本：把 data/games.json 内联成 assets/games.js，并生成手机小组件用的 data/widget.json
 *
 * 为什么要内联？
 *   - 纯静态站点直接打开 file:// 也能看（fetch 会被 CORS 拦）
 *   - 少一次请求，GitHub Pages / Cloudflare Pages 上首屏更快
 *   - 不依赖任何构建工具，产物就是源码本身
 *
 * 用法:
 *   node scripts/build.mjs
 *   node scripts/build.mjs --check   # 只校验 json 合法性和内联文件是否过期
 */

import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

const JSON_PATH = resolve(ROOT, 'data/games.json');
const OUT_PATH = resolve(ROOT, 'assets/games.js');
const WIDGET_PATH = resolve(ROOT, 'data/widget.json');

// 小组件里点开后打开的站点地址；可用环境变量覆盖
const SITE_URL = (process.env.SITE_URL || 'https://tim760255458.github.io/epic-free-games/').replace(/\/?$/, '/');

// widget.json 的体积上限，超过就报警（小组件拉取越轻越好）
const WIDGET_MAX_BYTES = 2 * 1024;

const checkOnly = process.argv.includes('--check');

function validate(data) {
  const problems = [];
  if (!data || typeof data !== 'object') problems.push('顶层不是对象');
  if (!Array.isArray(data.current)) problems.push('current 不是数组');
  if (!Array.isArray(data.upcoming)) problems.push('upcoming 不是数组');
  const all = [...(data.current || []), ...(data.upcoming || [])];
  for (const g of all) {
    if (!g || typeof g.title !== 'string' || !g.title.trim()) problems.push('有条目缺 title');
    if (!g.cover) problems.push(`${g.title}: 缺封面图`);
    if (!g.storeUrl) problems.push(`${g.title}: 缺商店链接`);
    if (!g.endDate) problems.push(`${g.title}: 缺截止时间`);
  }
  return problems;
}

/** 剩余整天数（跟 remainText 口径一致：满 24 小时才算一天，已结束为 0） */
function remainDays(iso, now = Date.now()) {
  const left = Date.parse(iso) - now;
  if (Number.isNaN(left)) return null;
  if (left <= 0) return 0;
  return Math.floor(left / 86400000);
}

/** 剩余时长文案，跟 make-post.mjs 保持同一口径 */
function remainText(iso, now = Date.now()) {
  if (!iso) return '';
  const left = Date.parse(iso) - now;
  if (Number.isNaN(left) || left <= 0) return '已结束';
  const m = Math.floor(left / 60000);
  const days = Math.floor(m / 1440);
  const hours = Math.floor((m % 1440) / 60);
  if (days > 0) return `还剩 ${days} 天`;
  if (hours > 0) return `还剩 ${hours} 小时`;
  return `还剩 ${Math.max(1, m % 60)} 分钟`;
}

/**
 * 生成小组件专用的精简数据（只保留画界面要用的字段）。
 * 封面用竖版（coverTall），小组件里缩略图更合适。
 */
function buildWidgetData(data, now = Date.now()) {
  const pick = (g) => ({
    title: g.title,
    cover: g.coverTall || g.cover,
    storeUrl: g.storeUrl,
    originalPriceText: g.originalPriceText || '',
    endDateText: g.endDateText || '',
    endDate: g.endDate,
    remainDays: remainDays(g.endDate, now),
    remainText: remainText(g.endDate, now),
  });

  const widget = {
    updatedAt: data.updatedAt || '',
    updatedAtLocal: data.updatedAtLocal || '',
    siteUrl: SITE_URL,
    current: (data.current || []).map(pick),
    upcoming: (data.upcoming || []).map((g) => ({
      title: g.title,
      cover: g.coverTall || g.cover,
      startDateText: g.startDateText || '',
    })),
  };

  // 超过体积上限就逐步瘦身：先砍下周预告条数，再砍本周到 2 个
  let size = Buffer.byteLength(JSON.stringify(widget), 'utf8');
  while (size > WIDGET_MAX_BYTES && widget.upcoming.length > 1) {
    widget.upcoming.pop();
    size = Buffer.byteLength(JSON.stringify(widget), 'utf8');
  }
  while (size > WIDGET_MAX_BYTES && widget.current.length > 2) {
    widget.current.pop();
    size = Buffer.byteLength(JSON.stringify(widget), 'utf8');
  }
  return { widget, size };
}

async function main() {
  const raw = await readFile(JSON_PATH, 'utf8');
  let data;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    console.error('✗ data/games.json 不是合法 JSON:', err.message);
    process.exit(1);
  }

  const problems = validate(data);
  if (problems.length) {
    console.error('✗ 数据校验未通过:');
    for (const p of problems) console.error('  · ' + p);
    if (!checkOnly) process.exit(1);
  }

  const banner = [
    '/* 由 scripts/build.mjs 自动生成，请勿手改。 */',
    '/* 数据源: data/games.json — 更新时间 ' + (data.updatedAt || '未知') + ' */',
    'window.__EPIC_FREE_GAMES__ = ' + JSON.stringify(data, null, 2) + ';',
    '',
  ].join('\n');

  const { widget, size: widgetSize } = buildWidgetData(data);
  const widgetJson = JSON.stringify(widget) + '\n';

  if (checkOnly) {
    let current = '';
    try { current = await readFile(OUT_PATH, 'utf8'); } catch { /* 不存在 */ }
    let currentWidget = '';
    try { currentWidget = await readFile(WIDGET_PATH, 'utf8'); } catch { /* 不存在 */ }
    if (current === banner && currentWidget === widgetJson) {
      console.log('✓ assets/games.js 与 data/widget.json 已是最新');
      process.exit(0);
    }
    if (current !== banner) console.log('· assets/games.js 与 data/games.json 不同步');
    if (currentWidget !== widgetJson) console.log('· data/widget.json 与 data/games.json 不同步');
    console.log('  需要重新 build');
    process.exit(2);
  }

  await writeFile(OUT_PATH, banner, 'utf8');
  await writeFile(WIDGET_PATH, widgetJson, 'utf8');

  const size = Buffer.byteLength(banner, 'utf8');
  console.log('✓ 已生成 assets/games.js');
  console.log(`  ${data.current?.length || 0} 个本周免费 · ${data.upcoming?.length || 0} 个下周预告 · ${(size / 1024).toFixed(1)} KB`);
  console.log(`  数据更新时间 ${data.updatedAtLocal || data.updatedAt || '未知'}`);

  console.log('✓ 已生成 data/widget.json');
  console.log(`  小组件数据 ${widget.current.length} 个本周 · ${widget.upcoming.length} 个下周 · ${widgetSize} B（上限 ${WIDGET_MAX_BYTES} B）`);
  if (widgetSize > WIDGET_MAX_BYTES) {
    console.log(`  ⚠ data/widget.json 超过 ${WIDGET_MAX_BYTES} B 上限`);
  }
  if (problems.length) console.log(`  ⚠ 有 ${problems.length} 个数据问题（不影响生成）`);
}

main().catch((err) => {
  console.error('✗ build 失败:', err.message);
  process.exit(1);
});
