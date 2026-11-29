/**
 * 简介翻译（英文 → 中文）
 * 使用 MyMemory 免费接口，带本地缓存，避免重复请求和配额浪费。
 * 无第三方依赖，Node 18+。
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const CACHE_PATH = resolve(ROOT, 'data/translation-cache.json');

const ENDPOINT = 'https://api.mymemory.translated.net/get';
const MAX_LEN = 480; // 接口单次长度限制较严，超出就截断翻译

let cache = null;
let dirty = false;

async function loadCache() {
  if (cache) return cache;
  try {
    cache = JSON.parse(await readFile(CACHE_PATH, 'utf8'));
    if (!cache || typeof cache !== 'object') cache = {};
  } catch {
    cache = {};
  }
  return cache;
}

export async function saveCache() {
  if (!dirty || !cache) return;
  await mkdir(dirname(CACHE_PATH), { recursive: true });
  await writeFile(CACHE_PATH, JSON.stringify(cache, null, 2) + '\n', 'utf8');
  dirty = false;
}

/** 判断文本里是否已经有足够的中文，有就不用翻 */
function alreadyChinese(text) {
  const cn = (String(text).match(/[\u4e00-\u9fff]/g) || []).length;
  return cn >= Math.max(4, String(text).length * 0.15);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * 翻译一段英文为中文。
 * 失败时返回 null，调用方保留原文，不阻塞整体流程。
 */
export async function translateToZh(text, { retries = 2 } = {}) {
  if (!text) return null;
  const src = String(text).replace(/\s+/g, ' ').trim();
  if (!src) return null;
  if (alreadyChinese(src)) return src;

  const c = await loadCache();
  if (c[src]) return c[src];

  const q = src.length > MAX_LEN ? src.slice(0, MAX_LEN) : src;
  const url = `${ENDPOINT}?q=${encodeURIComponent(q)}&langpair=en|zh-CN`;

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const out = json?.responseData?.translatedText;
      if (!out || typeof out !== 'string') throw new Error('返回内容为空');
      // 接口偶尔回一段英文原样，或回错误提示
      if (/^MYMEMORY WARNING|INVALID|QUERY LENGTH LIMIT/i.test(out)) throw new Error(out.slice(0, 60));
      if (!alreadyChinese(out)) throw new Error('返回的不是中文');

      const cleaned = out.replace(/\s+/g, ' ').trim();
      c[src] = cleaned;
      dirty = true;
      return cleaned;
    } catch (err) {
      if (attempt < retries) await sleep(1200 * attempt);
      else {
        console.warn(`  ! 翻译失败（保留英文）: ${err.message}`);
        return null;
      }
    }
  }
  return null;
}
