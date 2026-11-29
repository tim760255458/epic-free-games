#!/usr/bin/env node
/**
 * 构建脚本：把 data/games.json 内联成 assets/games.js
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

  if (checkOnly) {
    let current = '';
    try { current = await readFile(OUT_PATH, 'utf8'); } catch { /* 不存在 */ }
    if (current === banner) {
      console.log('✓ assets/games.js 已是最新');
      process.exit(0);
    }
    console.log('· assets/games.js 与 data/games.json 不同步（需要重新 build）');
    process.exit(2);
  }

  await writeFile(OUT_PATH, banner, 'utf8');

  const size = Buffer.byteLength(banner, 'utf8');
  console.log('✓ 已生成 assets/games.js');
  console.log(`  ${data.current?.length || 0} 个本周免费 · ${data.upcoming?.length || 0} 个下周预告 · ${(size / 1024).toFixed(1)} KB`);
  console.log(`  数据更新时间 ${data.updatedAtLocal || data.updatedAt || '未知'}`);
  if (problems.length) console.log(`  ⚠ 有 ${problems.length} 个数据问题（不影响生成）`);
}

main().catch((err) => {
  console.error('✗ build 失败:', err.message);
  process.exit(1);
});
