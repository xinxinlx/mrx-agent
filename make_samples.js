// Generate sample CSVs from the state library, with realistic noise.
// Each case is a synthetic axial brain slice (64x64 mm, 1 mm grid):
// cortical GM ribbon, white matter, ventricles (CSF) and lesion discs.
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
  return () => {
    let u = 0, v = 0;
    while (u === 0) u = r();
    while (v === 0) v = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
}

const ALL_STATES = D.STATES_TUMOR.concat(D.STATES_MS);
const stateById = id => ALL_STATES.find(s => s.id === id);

function valueFor(key, state, rng, noise) {
  const b = D.BIOMARKERS.find(x => x.key === key);
  const z = (state.z[key] || 0) + rng() * noise;
  let v = b.ref + z * b.sd;
  if (key === 'QSM') return Math.round(v * 10) / 10;
  if (['MWF', 'AWF', 'EWF', 'PD', 'DBV', 'OEF'].includes(key)) v = Math.max(0.1, Math.min(100, v));
  else if (key !== 'T1' && key !== 'T2' && key !== 'T2s' && key !== 'T2p') v = Math.max(0.02, v);
  return Math.round(v * 100) / 100;
}

const CX = 32, CY = 32, RX = 27, RY = 30;

function buildCase(filename, seed, spec) {
  const rng = makeRng(seed);
  const noise = spec.noise || 0.35;
  // lesion discs sorted largest-first so smaller cores override outer rings
  const discs = (spec.lesions || []).map(c => ({ ...c, st: stateById(c.stateId) })).sort((a, b) => b.r - a.r);
  const rows = [];
  let idx = 0;
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const rr = Math.hypot((x - CX) / RX, (y - CY) / RY);
      if (rr > 1) continue;
      // cortical GM ribbon + WM core
      let st = rr >= 0.82 ? stateById('GM') : stateById('WM');
      // ventricles: two ellipses left/right of midline
      const vent = (dx, dy) => Math.hypot((x - (CX + dx)) / 4.5, (y - (CY + dy)) / 9) <= 1;
      if (vent(-6, 0) || vent(6, 0)) st = stateById('CSF');
      // lesions override
      for (const c of discs) {
        if (Math.hypot(x - c.cx, y - c.cy) <= c.r) st = c.st;
      }
      // optional per-lesion dropout for texture (holes)
      if (spec.holes && st.group === 'lesion' && rng() < spec.holes) continue;
      const rec = { id: `ROI-${String(++idx).padStart(4, '0')}`, x, y };
      for (const b of D.BIOMARKERS) rec[b.key] = valueFor(b.key, st, rng, noise);
      rows.push(rec);
    }
  }
  const header = 'id,x,y,' + D.BIOMARKERS.map(b => b.key).join(',');
  const lines = [header, ...rows.map(r => Object.values(r).join(','))];
  fs.writeFileSync(path.join(__dirname, filename), lines.join('\n') + '\n');
  console.log(filename.padEnd(34), String(rows.length).padStart(5), 'rows');
}

// 1) GBM + peritumoral edema
buildCase('samples/tumor_case.csv', 42, { noise: 0.35, lesions: [
  { stateId: 'OEDEMA', cx: 42, cy: 32, r: 13 },
  { stateId: 'GBM', cx: 42, cy: 32, r: 7 }
]});

// 2) Oligodendroglioma grading: OG-II and OG-III
buildCase('samples/tumor_grading.csv', 7, { noise: 0.35, lesions: [
  { stateId: 'OG2', cx: 23, cy: 32, r: 8 },
  { stateId: 'OG3', cx: 42, cy: 32, r: 8 },
  { stateId: 'OEDEMA', cx: 32.5, cy: 32, r: 4 }
]});

// 3) Meningioma (dural-based) + reactive edema
buildCase('samples/meningioma_case.csv', 2026, { noise: 0.35, lesions: [
  { stateId: 'OEDEMA', cx: 50, cy: 32, r: 11 },
  { stateId: 'MENINGIOMA', cx: 54, cy: 32, r: 7 }
]});

// 4) MS with active / chronic active / chronic lesions
buildCase('samples/ms_case.csv', 99, { noise: 0.3, lesions: [
  { stateId: 'MS_ACTIVE', cx: 20, cy: 24, r: 5 },
  { stateId: 'MS_CHRONIC_ACTIVE', cx: 43, cy: 23, r: 6 },
  { stateId: 'MS_CHRONIC', cx: 30, cy: 44, r: 7 },
  { stateId: 'MS_CHRONIC', cx: 20, cy: 40, r: 4 },
  { stateId: 'MS_ACTIVE', cx: 44, cy: 41, r: 4 }
]});

// 5) Healthy control (WM + GM + CSF only)
buildCase('samples/healthy_control.csv', 1, { noise: 0.3, lesions: [] });
