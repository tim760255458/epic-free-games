#!/usr/bin/env node
/**
 * 推送文案生成器：读 data/games.json，输出适合发 QQ 群的纯文本 + 卡片结构。
 *
 * 用法:
 *   node scripts/make-post.mjs                      # 打印纯文本文案
 *   node scripts/make-post.mjs --json               # 输出结构化卡片（给机器人用）
 *   node scripts/make-post.mjs --site https://xxx   # 指定站点链接
 *   node scripts/make-post.mjs --out post.txt       # 写入文件
 *   node scripts/make-post.mjs --json --out card.json
 *
 * 机器人接入示例见 README。
 */

import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

function parseArgs(argv) {
  const o = { json: false, site: 'https://example.github.io/epic-free-games/', out: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') o.json = true;
    else if (a === '--site') o.site = argv[++i];
    else if (a === '--out') o.out = argv[++i];
    else if (a === '--help' || a === '-h') {
      console.log('推送文案生成\n\n  --json           输出 JSON 卡片\n  --site <url>     站点地址\n  --out <path>     写入文件\n  --print-json     (同 --json)');
      process.exit(0);
    }
  }
  return o;
}

const opts = parseArgs(process.argv.slice(2));

/** 北京时间：12月4日 */
function fmtDay(iso) {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const d = new Date(t + 8 * 3600e3);
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日`;
}

/** 北京时间：12月4日 00:00 */
function fmtDayTime(iso) {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const d = new Date(t + 8 * 3600e3);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mi = String(d.getUTCMinutes()).padStart(2, '0');
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日 ${hh}:${mi}`;
}

/** 剩余时长，用于文案里制造一点紧迫感 */
function remainText(iso) {
  if (!iso) return '';
  const left = Date.parse(iso) - Date.now();
  if (Number.isNaN(left) || left <= 0) return '已结束';
  const m = Math.floor(left / 60000);
  const days = Math.floor(m / 1440);
  const hours = Math.floor((m % 1440) / 60);
  if (days > 0) return `还剩 ${days} 天${hours > 0 ? hours + ' 小时' : ''}`;
  if (hours > 0) return `还剩 ${hours} 小时`;
  return `还剩 ${Math.max(1, m % 60)} 分钟`;
}

function priceText(g) {
  if (g.originalPriceText) return g.originalPriceText;
  if (typeof g.originalPrice === 'number' && g.originalPrice > 0) {
    return `¥${(g.originalPrice / 100).toFixed(2)}`;
  }
  return '';
}

/** 简介：优先用中文，没翻译过就退回原文。按整句截断，避免半句话 */
function descText(g, max = 80) {
  const d = g.descriptionZh || g.description || '';
  const t = String(d).replace(/\s+/g, ' ').trim();
  if (!t) return '';
  if (t.length <= max) return t;

  // 在 max 范围内找最后一个句末标点，找不到再硬截
  const head = t.slice(0, max);
  const cut = Math.max(
    head.lastIndexOf('。'),
    head.lastIndexOf('！'),
    head.lastIndexOf('？'),
    head.lastIndexOf('；')
  );
  if (cut >= max * 0.5) return head.slice(0, cut + 1);
  return head.trimEnd() + '…';
}

/** 纯文本版：直接粘到 QQ 群 */
function buildText(data) {
  const site = opts.site.replace(/\/+$/, '') + '/';
  const current = data.current || [];
  const upcoming = data.upcoming || [];
  const lines = [];

  lines.push('🎮 Epic 本周免费游戏');
  lines.push('');

  if (current.length) {
    current.forEach((g, i) => {
      if (i > 0) lines.push('');
      const p = priceText(g);
      lines.push(`《${g.title}》${p ? ` 原价 ${p}` : ''}`);
      const d = descText(g);
      if (d) lines.push(d);
      if (g.endDate) lines.push(`⏰ ${fmtDayTime(g.endDate)} 截止（${remainText(g.endDate)}）`);
      if (g.storeUrl) lines.push(`👉 ${g.storeUrl}`);
    });
  } else {
    lines.push('这周没有免费游戏，休息一周~');
  }

  if (upcoming.length) {
    lines.push('');
    lines.push('——— 下周预告 ———');
    upcoming.forEach((g) => {
      const p = priceText(g);
      const when = g.startDate ? `${fmtDay(g.startDate)} 开始` : '即将开始';
      lines.push(`· 《${g.title}》${p ? `（原价 ${p}）` : ''} ${when}`);
    });
  }

  lines.push('');
  lines.push('领了永久入库，别忘了点一下。');
  lines.push(`全部汇总：${site}`);

  return lines.join('\n');
}

/** 卡片版：给机器人拼富文本/图文消息 */
function buildCard(data) {
  const site = opts.site.replace(/\/+$/, '') + '/';
  const current = data.current || [];
  const upcoming = data.upcoming || [];

  return {
    type: 'epic-free-games',
    title: 'Epic 本周免费游戏',
    siteUrl: site,
    updatedAt: data.updatedAt || null,
    updatedAtLocal: data.updatedAtLocal || null,
    summary: current.length
      ? `本周可领 ${current.length} 款：${current.map((g) => g.title).join('、')}`
      : '本周暂无免费游戏',
    text: buildText(data),
    current: current.map((g) => ({
      title: g.title,
      description: descText(g, 200) || null,
      originalPrice: g.originalPriceText || priceText(g) || null,
      cover: g.coverTall || g.cover || null,
      storeUrl: g.storeUrl || null,
      endDate: g.endDate || null,
      endDateText: g.endDateText || fmtDayTime(g.endDate),
      endDay: fmtDay(g.endDate),
      remain: remainText(g.endDate),
    })),
    upcoming: upcoming.map((g) => ({
      title: g.title,
      originalPrice: g.originalPriceText || priceText(g) || null,
      cover: g.coverTall || g.cover || null,
      storeUrl: g.storeUrl || null,
      startDate: g.startDate || null,
      startDateText: g.startDateText || fmtDayTime(g.startDate),
      startDay: fmtDay(g.startDate),
    })),
  };
}

async function main() {
  const data = JSON.parse(await readFile(resolve(ROOT, 'data/games.json'), 'utf8'));
  const out = opts.json ? JSON.stringify(buildCard(data), null, 2) : buildText(data);

  if (opts.out) {
    await writeFile(resolve(ROOT, opts.out), out + '\n', 'utf8');
    console.error(`✓ 已写入 ${opts.out}`);
  } else {
    console.log(out);
  }
}

main().catch((err) => {
  console.error('✗ 生成文案失败:', err.message);
  process.exit(1);
});
