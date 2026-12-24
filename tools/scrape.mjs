/**
 * 抓取驾校一点通摩托车题库到本地。
 *
 * 用法：
 *   node tools/scrape.mjs            # 增量抓取全部题目
 *   node tools/scrape.mjs --retry    # 只重试之前失败的题目
 *
 * 数据源：m.jxedt.com/mnksnew/g.asp?id=<id>
 * 该接口一次返回题干、选项、答案、解析、技巧、章节，无需二次请求。
 *
 * 输出：
 *   data/raw/questions.json   { id: 原始题目对象 }
 *   images/<id>.<ext>         题目配图
 */
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAW_DIR = path.join(ROOT, 'data', 'raw');
const IMG_DIR = path.join(ROOT, 'images');
const Q_FILE = path.join(RAW_DIR, 'questions.json');

const BASE = 'https://m.jxedt.com';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const HEADERS = { 'User-Agent': UA, Referer: `${BASE}/mnks/ekm1/sxlx/` };

const CONCURRENCY = 1;
const GAP_MS = 400;
const RETRY_ONLY = process.argv.includes('--retry');

/**
 * 接口偶尔把真实换行/制表符直接写进 JSON 字符串，JSON.parse 会报
 * "Bad control character"。这里在字符串内部把它们转义掉，结构空白保持不变。
 */
function sanitizeJson(text) {
  let out = '';
  let inStr = false;
  let esc = false;
  for (const ch of text) {
    if (inStr) {
      if (esc) {
        out += ch;
        esc = false;
        continue;
      }
      if (ch === '\\') {
        out += ch;
        esc = true;
        continue;
      }
      if (ch === '"') {
        inStr = false;
        out += ch;
        continue;
      }
      const code = ch.codePointAt(0);
      if (ch === '\n') {
        out += '\\n';
      } else if (ch === '\r') {
        out += '\\r';
      } else if (ch === '\t') {
        out += '\\t';
      } else if (code < 0x20) {
        out += '\\u' + code.toString(16).padStart(4, '0');
      } else {
        out += ch;
      }
      continue;
    }
    if (ch === '"') inStr = true;
    out += ch;
  }
  return out;
}

/** 从 chapters.js / order.js 里解析出所有题目 id。 */
async function readIds() {
  const src = await fs.readFile(path.join(ROOT, 'chapters.js'), 'utf8');
  const m = src.match(/const chapters\s*=\s*(\{[\s\S]*?\});\s*$/m);
  if (!m) throw new Error('chapters.js 解析失败');
  const chapters = JSON.parse(m[1]);
  const set = new Set();
  for (const ids of Object.values(chapters)) for (const id of ids) set.add(id);
  return { chapters, ids: [...set].sort((a, b) => a - b) };
}

async function readJson(file, fallback) {
  if (!existsSync(file)) return fallback;
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * 抓单题。遇到验证码页（访问过于频繁）时退避重试，最长等 3 分钟。
 */
async function fetchQuestion(id) {
  let delay = 30_000;
  for (let attempt = 0; attempt < 7; attempt++) {
    try {
      const res = await fetch(`${BASE}/mnksnew/g.asp?id=${id}`, {
        headers: HEADERS,
        signal: AbortSignal.timeout(20000),
      });
      const text = await res.text();
      // 注意：题目正文里也可能出现“验证码”三个字，只能用验证码页的特征来判断
      if (text.trimStart().startsWith('<') || text.includes('访问过于频繁') || text.includes('请输入验证码')) {
        throw new Error('RATE_LIMITED');
      }
      const data = JSON.parse(sanitizeJson(text));
      if (!data || !data.question) throw new Error('空题目');
      return data;
    } catch (err) {
      if (err.message === 'RATE_LIMITED' && attempt < 6) {
        console.warn(`[limit] ${id} 触发限流，等待 ${Math.round(delay / 1000)}s`);
        await sleep(delay);
        delay = Math.min(delay * 1.6, 180_000);
        continue;
      }
      if (attempt >= 2) throw err;
      await sleep(1500);
    }
  }
  throw new Error('重试次数用尽');
}

async function downloadImage(id, raw) {
  let url = (raw.imageurl || raw.sohuimg || raw.sinaimg || '').trim();
  if (!url) return '';
  if (url.startsWith('//')) url = 'https:' + url;
  if (!/^https?:/.test(url)) url = 'https://img.58cdn.com.cn/jxedt/site' + url;
  const extMatch = url.match(/\.(jpe?g|png|gif|webp)(?:$|\?)/i);
  const ext = extMatch ? extMatch[1].toLowerCase().replace('jpeg', 'jpg') : 'jpg';
  const file = path.join(IMG_DIR, `${id}.${ext}`);
  if (existsSync(file)) return `images/${id}.${ext}`;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Referer: BASE }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    await fs.writeFile(file, Buffer.from(await res.arrayBuffer()));
    return `images/${id}.${ext}`;
  } catch (err) {
    console.warn(`[img] ${id} ${url} -> ${err.message}`);
    return url; // 图片下载失败时退回外链
  }
}

async function main() {
  await fs.mkdir(RAW_DIR, { recursive: true });
  await fs.mkdir(IMG_DIR, { recursive: true });

  const { chapters, ids } = await readIds();
  const questions = await readJson(Q_FILE, {});

  const missing = ids.filter((id) => RETRY_ONLY || !(id in questions));
  console.log(`题目总数 ${ids.length}，本地已有 ${Object.keys(questions).length}，待抓 ${missing.length}`);
  if (!missing.length) return;

  let done = 0;
  const failed = [];
  const t0 = Date.now();
  let cursor = 0;
  const worker = async () => {
    while (cursor < missing.length) {
      const id = missing[cursor++];
      try {
        const raw = await fetchQuestion(id);
        const img = await downloadImage(id, raw);
        questions[id] = { ...raw, localimg: img };
        done++;
        if (done % 25 === 0) {
          await fs.writeFile(Q_FILE, JSON.stringify(questions));
          const rate = done / ((Date.now() - t0) / 1000);
          console.log(`  ${done}/${missing.length}  ${rate.toFixed(1)} 题/秒`);
        }
      } catch (err) {
        failed.push(id);
        console.warn(`[q] ${id} -> ${err.message}`);
      }
      await sleep(GAP_MS + Math.random() * 40);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  await fs.writeFile(Q_FILE, JSON.stringify(questions));

  console.log(`完成：题目 ${Object.keys(questions).length}，失败 ${failed.length}`);
  if (failed.length) {
    await fs.writeFile(path.join(RAW_DIR, 'failed.json'), JSON.stringify(failed));
    console.log('失败 id 已写入 data/raw/failed.json');
  }
  console.log(`章节分布：${Object.entries(chapters).map(([k, v]) => `${k}=${v.length}`).join(' ')}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
