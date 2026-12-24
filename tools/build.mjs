/**
 * 把 data/raw/questions.json 加工成站点用的分章题库。
 *
 * 用法：node tools/build.mjs
 *
 * 输出：
 *   data/<章节key>.json   精简后的题目数组
 *   data/manifest.json    章节清单 + 统计
 *   data/all.json         全部题目（专题页按 id 取题用）
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');

const CHAPTERS = [
  { key: 'k1-1', subject: 1, title: '驾照与车辆管理' },
  { key: 'k1-2', subject: 1, title: '道路通行与交通信号' },
  { key: 'k1-3', subject: 1, title: '违法行为与处罚' },
  { key: 'k1-4', subject: 1, title: '事故处理' },
  { key: 'k1-8', subject: 1, title: '安全行车与急救' },
  { key: 'k1-9', subject: 1, title: '上海地方题' },
  { key: 'k4-1', subject: 4, title: '安全行车' },
  { key: 'k4-2', subject: 4, title: '文明礼让' },
  { key: 'k4-3', subject: 4, title: '交通信号与场景' },
  { key: 'k4-4', subject: 4, title: '恶劣天气与复杂道路' },
  { key: 'k4-5', subject: 4, title: '紧急避险' },
  { key: 'k4-6', subject: 4, title: '次生事故与伤员急救' },
  { key: 'k4-7', subject: 4, title: '典型事故分析' },
];

function trim(raw, key) {
  const options = [raw.an1, raw.an2, raw.an3, raw.an4]
    .map((s) => (s || '').trim())
    .filter(Boolean);
  return {
    id: Number(raw.id),
    t: Number(raw.type),
    q: (raw.question || '').trim(),
    o: options,
    a: String(raw.answertrue || ''),
    e: (raw.explain || '').trim(),
    k: (raw.skillInfo || '').trim(),
    i: raw.localimg || raw.imageurl || '',
    c: key,
  };
}

async function main() {
  const src = await fs.readFile(path.join(ROOT, 'chapters.js'), 'utf8');
  const chaptersMap = JSON.parse(src.match(/const chapters\s*=\s*(\{[\s\S]*?\});\s*$/m)[1]);
  const raw = JSON.parse(await fs.readFile(path.join(DATA, 'raw', 'questions.json'), 'utf8'));

  const all = [];
  const manifest = [];
  const missing = [];
  const problems = [];

  for (const meta of CHAPTERS) {
    const ids = chaptersMap[meta.key] || [];
    const list = [];
    for (const id of ids) {
      const r = raw[id];
      if (!r) {
        missing.push(`${meta.key}:${id}`);
        continue;
      }
      const item = trim(r, meta.key);
      if (!item.q) problems.push(`${id} 空题干`);
      if (!/^[1-4]{1,4}$/.test(item.a)) problems.push(`${id} 答案异常 ${item.a}`);
      if (Number(item.a.slice(-1)) > item.o.length) problems.push(`${id} 答案越界 ${item.a}`);
      list.push(item);
    }
    all.push(...list);
    manifest.push({ ...meta, count: list.length, file: `data/${meta.key}.json` });
    await fs.writeFile(path.join(DATA, `${meta.key}.json`), JSON.stringify(list));
  }

  const ids = new Set(all.map((q) => q.id));
  if (ids.size !== all.length) problems.push('存在重复题目 id');

  const stats = {
    total: all.length,
    k1: manifest.filter((m) => m.subject === 1).reduce((s, m) => s + m.count, 0),
    k4: manifest.filter((m) => m.subject === 4).reduce((s, m) => s + m.count, 0),
    judge: all.filter((q) => q.t === 1).length,
    single: all.filter((q) => q.t === 2).length,
    multi: all.filter((q) => q.t === 3).length,
    withImage: all.filter((q) => q.i).length,
    withExplain: all.filter((q) => q.e).length,
    withSkill: all.filter((q) => q.k).length,
  };

  await fs.writeFile(
    path.join(DATA, 'manifest.json'),
    JSON.stringify({ generated: new Date().toISOString().slice(0, 10), stats, chapters: manifest }, null, 1),
  );
  await fs.writeFile(path.join(DATA, 'all.json'), JSON.stringify(all));

  console.log(`题库 ${stats.total} 题（科一 ${stats.k1} / 科四 ${stats.k4}）`);
  console.log(
    `判断 ${stats.judge} · 单选 ${stats.single} · 多选 ${stats.multi} · 带图 ${stats.withImage} · 解析 ${stats.withExplain} · 技巧 ${stats.withSkill}`,
  );
  if (missing.length) console.log(`缺失 ${missing.length} 题：${missing.slice(0, 20).join(', ')}`);
  if (problems.length) console.log(`异常 ${problems.length} 条：\n${problems.slice(0, 20).join('\n')}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
