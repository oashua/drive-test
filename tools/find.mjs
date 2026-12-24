/**
 * 题库检索小工具：node tools/find.mjs "<正则>"
 * 例：node tools/find.mjs "能见度"
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const all = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'all.json'), 'utf8'));
const pattern = new RegExp(process.argv[2] || '.', 'i');
const verbose = process.argv.includes('-v');
const hits = all.filter((q) => pattern.test(q.q) || pattern.test(q.e));

console.log(`命中 ${hits.length} 题`);
for (const q of hits) {
  const ans = q.a
    .split('')
    .map((n) => 'ABCD'[Number(n) - 1])
    .join('');
  console.log(`${q.id} | ${q.q.replace(/\s+/g, ' ')} => ${ans}`);
  if (verbose) {
    q.o.forEach((o, i) => console.log(`     ${'ABCD'[i]} ${o}`));
    console.log(`     解析: ${q.e}`);
  }
}
