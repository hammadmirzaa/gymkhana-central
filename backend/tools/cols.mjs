// prints "json:Column" for entities: node tools/cols.mjs hotel.KotMain hotel.TableNo
import fs from 'node:fs';
const s = fs.readFileSync(new URL('../src/entities/descriptors.generated.ts', import.meta.url), 'utf8');
const i = s.indexOf('= {'); const body = s.slice(i + 2, s.lastIndexOf('}') + 1);
const E = JSON.parse(body);
for (const k of process.argv.slice(2)) { const d = E[k]; console.log(k, '->', d.table, 'key', d.key.join(','), '\n  ', d.props.map((p) => p.json + ':' + p.column).join(' ')); }
