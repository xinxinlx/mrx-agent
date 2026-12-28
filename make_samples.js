// Generate sample CSVs from the state library, with realistic noise.
// Usage: node make_samples.js
const fs = require('fs');
const path = require('path');
const D = require('./mrx-data.js');

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function makeRng(seed) {
  const r = mulberry32(seed);
  // Box-Muller
  return () => {
    let u = 0, v = 0;
    while (u === 0) u = r();
    while (v === 0) v = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
}

const headers = ['id', 'x', 'y', ...D.BIOMARKERS.map(b => b.key)];

function valueFor(key, state, rng, noise = 0.35) {
  const b = D.BIOMARKERS.find(x => x.key === key);
  const z = (state.z[key] || 0) + rng() * noise;
  let v = b.ref + z * b.sd;
  if (key === 'QSM') return Math.round(v * 10) / 10;
  if (key === 'NAA' || key === 'Cr' || key === 'Cho' || key === 'mIn' || key === 'Gln' || key === 'Glu' || key === 'GABA' || key === 'GSH' || key === 'Tau' || key === 'NAAG' || key === 'Lac') {
    v = Math.max(0.05, v);
  }
  if (key === 'MWF' || key === 'AWF' || key === 'EWF' || key === 'PD' || key === 'DBV' || key === 'OEF') v = Math.max(0.1, Math.min(100, v));
  return Math.round(v * 100) / 100;
}

function buildCase(filename, seed, spec) {
  // spec: [{ stateId, n, cx, cy, r }] — discs placed on a 60x60 grid
  const rng = makeRng(seed);
  const rows = [];
  let idx = 0;
  const states = spec.cells.map(c => ({ ...c, st: D.STATES_TUMOR.concat(D.STATES_MS).find(s => s.id === c.stateId) }))
    .sort((a, b) => a.r - b.r); // smallest disc wins where they overlap
  for (let gx = 0; gx < 60; gx += 2) {
    for (let gy = 0; gy < 60; gy += 2) {
      // pick state by nearest circle that contains point
      let chosen = null, best = Infinity;
      for (const c of states) {
        const d = Math.hypot(gx - c.cx, gy - c.cy);
        if (d <= c.r && d < best) { best = d; chosen = c; }
      }
      if (!chosen) continue;
      if (spec.maxRows && rows.length >= spec.maxRows) break;
      const rec = { id: `ROI-${String(++idx).padStart(4, '0')}`, x: gx + (rng() < .5 ? 0 : 1), y: gy + (rng() < .5 ? 0 : 1) };
      for (const b of D.BIOMARKERS) rec[b.key] = valueFor(b.key, chosen.st, rng, spec.noise || 0.35);
      rows.push(rec);
    }
  }
  const header = 'id,x,y,' + D.BIOMARKERS.map(b => b.key).join(',');
  const lines = [header, ...rows.map(r => Object.values(r).join(','))];
  fs.writeFileSync(path.join(__dirname, filename), lines.join('\n') + '\n');
  console.log(filename, rows.length, 'rows', rows.length ? `${rows[0].id}` : '');
}

// 1) GBM + edema + healthy WM
buildCase('samples/tumor_case.csv', 42, { noise: 0.35, cells: [
  { stateId: 'WM', n: 0, cx: 0, cy: 0, r: 200 }, // everything else falls here
  { stateId: 'OEDEMA', cx: 42, cy: 30, r: 12 },
  { stateId: 'GBM', cx: 42, cy: 30, r: 6 },
  { stateId: 'GM', cx: 8, cy: 50, r: 7 },
  { stateId: 'CSF', cx: 54, cy: 12, r: 4 }
]});

// 2) Oligodendroglioma grading case: OG-II and OG-III
buildCase('samples/tumor_grading.csv', 7, { noise: 0.35, cells: [
  { stateId: 'WM', cx: 0, cy: 0, r: 200 },
  { stateId: 'OG2', cx: 20, cy: 30, r: 8 },
  { stateId: 'OG3', cx: 42, cy: 30, r: 8 },
  { stateId: 'OEDEMA', cx: 31, cy: 30, r: 4 }
]});

// 3) MS case with active / chronic active / chronic lesion
buildCase('samples/ms_case.csv', 99, { noise: 0.3, cells: [
  { stateId: 'WM', cx: 0, cy: 0, r: 200 },
  { stateId: 'MS_ACTIVE', cx: 18, cy: 20, r: 7 },
  { stateId: 'MS_CHRONIC_ACTIVE', cx: 38, cy: 22, r: 6 },
  { stateId: 'MS_CHRONIC', cx: 28, cy: 42, r: 8 },
  { stateId: 'GM', cx: 50, cy: 48, r: 6 }
]});
