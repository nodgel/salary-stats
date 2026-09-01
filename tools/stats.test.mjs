import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Run from anywhere:  node tools/stats.test.mjs
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const ctx = { console };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'stats.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'data.js'), 'utf8')
  .replace('window.SALARY_DATA', 'var SALARY_DATA'), ctx);
const S = ctx.SalaryStats, D = ctx.SALARY_DATA;

const rec = (y,m,t) => D.records.find(r => r.y===y && r.m===m && r.t===t);
let fails = 0;
const check = (name, ok, got, want) => {
  if (!ok) { fails++; console.log(`FAIL ${name}: got ${got}, want ${want}`); }
  else console.log(`ok   ${name}  ${got ?? ''}`);
};
const near = (a,b,tol) => Math.abs(a-b) <= tol;

// ── regression anchor: the previous app displayed these for July 2026 Salary ──
const jul = rec(2026,'July','Salary').b;
const med = S.percentileValue(jul, D.ranges, 50);
const mn  = S.mean(jul);
const g   = S.gini(jul);
check('July 2026 median ≈ 2068 (prev app)', near(med, 2068, 1.5), med.toFixed(1), 2068);
check('July 2026 mean ≈ 3095 (prev app)',   near(mn, 3095, 1.5), mn.toFixed(1), 3095);
check('July 2026 gini ≈ 0.503 (prev app)',  near(g, 0.503, 0.002), g.toFixed(4), 0.503);

// ── mean identity ──
const t = S.totals(jul);
check('mean == income/people', near(mn, t.income/t.people, 1e-9), mn, t.income/t.people);

// ── percentile round-trip: percentileOf(percentileValue(p)) == p ──
let worst = 0, worstP = null;
for (const p of [1,5,10,25,40,50,60,75,80,90,95,99]) {
  const v = S.percentileValue(jul, D.ranges, p);
  const back = S.percentileOf(jul, D.ranges, v);
  const d = Math.abs(back - p);
  if (d > worst) { worst = d; worstP = p; }
}
check(`percentile round-trip within 0.01pp (worst at p${worstP})`, worst < 0.01, worst.toFixed(6), '<0.01');

// ── monotonicity across all records ──
let nonMono = [];
for (const r of D.records) {
  let prev = -Infinity;
  for (const p of [1,10,25,50,75,90,99]) {
    const v = S.percentileValue(r.b, D.ranges, p);
    if (v < prev - 1e-6) nonMono.push(`${r.y}|${r.m}|${r.t}@p${p}`);
    prev = v;
  }
}
check('percentiles monotonic in every record', nonMono.length===0, nonMono.slice(0,3).join(',') || 'all ok', 'none');

// ── gini and topShare in range everywhere ──
const bad = D.records.filter(r => { const gg=S.gini(r.b); return !(gg>=0 && gg<=1); });
check('gini within [0,1] everywhere', bad.length===0, bad.length, 0);
const ts = S.topShare(jul, 10);
check('top 10% income share plausible (30-60%)', ts>30 && ts<60, ts.toFixed(1)+'%', '30-60%');
check('topShare(100) == 100%', near(S.topShare(jul,100), 100, 0.01), S.topShare(jul,100).toFixed(3), 100);

// ── percentileOf edges ──
check('percentileOf(0) == 0', S.percentileOf(jul,D.ranges,0)===0, S.percentileOf(jul,D.ranges,0), 0);
check('percentileOf(huge) == 100', near(S.percentileOf(jul,D.ranges,1e9),100,0.01), S.percentileOf(jul,D.ranges,1e9).toFixed(2), 100);

// ── YoY sanity: median should have risen 2024 -> 2026 in July ──
const m24 = S.percentileValue(rec(2024,'July','Salary').b, D.ranges, 50);
const m25 = S.percentileValue(rec(2025,'July','Salary').b, D.ranges, 50);
console.log(`\nJuly median: 2024 ₾${m24.toFixed(0)} → 2025 ₾${m25.toFixed(0)} → 2026 ₾${med.toFixed(0)}`);
check('July median rising 2024<2025<2026', m24<m25 && m25<med, `${m24.toFixed(0)}<${m25.toFixed(0)}<${med.toFixed(0)}`, 'rising');

console.log(fails ? `\n${fails} FAILURE(S)` : '\nall checks passed');
process.exit(fails ? 1 : 0);
