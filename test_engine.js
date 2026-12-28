// Quick engine tests: node test_engine.js
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const D = require('./mrx-data.js');
const E = require('./mrx-engine.js');

// 1) z-score
const z = E.zScore({ NAA: 9.0 }).z;
assert.strictEqual(z.NAA, 0);

// 2) parse sample and classify; summarize state distribution
for (const f of ['tumor_case.csv', 'tumor_grading.csv', 'ms_case.csv']) {
  const text = fs.readFileSync(path.join(__dirname, 'samples', f), 'utf8');
  const parsed = E.parseCSV(text);
  console.log(f, 'rows', parsed.rows.length, 'cols', parsed.found.length, 'found', parsed.found.join(','));
  const mode = f.startsWith('ms') ? 'ms' : 'tumor';
  const r = E.analyze(parsed, { mode });
  console.log('  composition:', r.composition.filter(c => c.count).map(c => `${c.id}:${c.count}`).join(' '));
  console.log('  meanState:', r.meanClass.stateId, r.meanClass.prob.toFixed(2), 'TSI', r.meanTSI.toFixed(2), 'het', r.heterogeneity.toFixed(2));
  console.log('  top processes:', r.meanProcesses.slice(0, 4).map(p => `${p.id}:${p.score.toFixed(2)}`).join(' '));
}

// 3) header aliasing
const p2 = E.parseCSV('id,NAA (mmol/L),T2*,T2′,MyoInositol,T1\nA,9,35,65,4.2,850\n');
assert.strictEqual(p2.found.length, 5);
assert.deepStrictEqual(p2.rows[0].values, { NAA: 9, T2s: 35, T2p: 65, mIn: 4.2, T1: 850 });
console.log('alias test ok');

// 4) error cases
assert.throws(() => E.parseCSV(''), /CSV 为空/);
assert.throws(() => E.parseCSV('a,b,c\n1,2,3'), /未识别/);
console.log('error tests ok');

// 5) classification accuracy: noisy samples from each state profile
let seed = 12345;
const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const gauss = () => Math.sqrt(-2 * Math.log(rand() || 1e-9)) * Math.cos(2 * Math.PI * rand());
for (const [label, states] of [['tumor', D.STATES_TUMOR], ['ms', D.STATES_MS]]) {
  let ok = 0, tot = 0; const per = {};
  for (const st of states) {
    per[st.id] = 0;
    for (let i = 0; i < 200; i++) {
      const vals = {};
      for (const b of D.BIOMARKERS) vals[b.key] = b.ref + ((st.z[b.key] || 0) + gauss() * 0.35) * b.sd;
      const z = E.zScore(vals).z;
      const c = E.classifyRow(z, states);
      tot++;
      if (c.stateId === st.id) { ok++; per[st.id]++; }
    }
  }
  console.log(label, 'accuracy', (ok / tot * 100).toFixed(1) + '%', JSON.stringify(per));
  assert.ok(ok / tot > 0.8, label + ' accuracy too low: ' + ok / tot);
}
console.log('accuracy tests ok');
