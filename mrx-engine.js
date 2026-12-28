/* MRx Agent — analysis engine (pure JS, no dependencies).
 * Implements:
 *   - CSV parsing (with header aliasing for the 22 MRx biomarkers)
 *   - z-score normalisation against healthy white-matter reference
 *   - reference-profile nearest-centroid tissue state classification
 *   - Tissue State Index (TSI): severity-weighted posterior, mapped to [0, 1]
 *   - pathophysiological process scoring (paper Fig. 3a / 4b signatures)
 *   - intratumour heterogeneity & MS lesion staging summaries
 *   - a small rule-based "agent" pipeline that narrates each step
 */
(function (global) {
  'use strict';
  const D = global.MRX || (typeof require !== 'undefined' ? require('./mrx-data.js') : null);
  const BIOMARKERS = D.BIOMARKERS, BIO_INDEX = D.BIO_INDEX, ALIASES = D.ALIASES, META_ALIASES = D.META_ALIASES;

  /* ---------- CSV ---------- */
  function splitCSVLine(line) {
    const out = []; let cur = '', inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQ) {
        if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
        else cur += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out.map(s => s.trim());
  }

  // Strip unit annotations like "NAA (mmol/L)" or "T1 [ms]" before normalising.
  function normHeader(h) {
    return h.replace(/[（(\[].*?[)）\]]/g, '').toLowerCase().replace(/[\s_\-%′’']/g, '');
  }
  const EXTRA_ALIASES = { 't2′': 'T2p', 't2’': 'T2p', "t2'": 'T2p', myoinositol: 'mIn', t2star: 'T2s' };

  function findColumn(headers, names) {
    const norm = headers.map(normHeader);
    for (const n of names) {
      const nn = normHeader(n);
      const idx = norm.indexOf(nn);
      if (idx >= 0) return idx;
    }
    return -1;
  }

  function parseCSV(text) {
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim().length);
    if (!lines.length) throw new Error('CSV 为空');
    const headers = splitCSVLine(lines[0]);
    const colMap = {}; // biomarker key -> column index
    const meta = {};
    headers.forEach((h, i) => {
      const norm = normHeader(h);
      const key = EXTRA_ALIASES[h.trim().toLowerCase()] || ALIASES[norm] || (BIO_INDEX[h] !== undefined ? h : null);
      if (key) { if (colMap[key] === undefined) colMap[key] = i; return; }
      for (const m of Object.keys(META_ALIASES)) {
        if (META_ALIASES[m].some(a => a.toLowerCase() === h.trim().toLowerCase() || a.toLowerCase() === norm)) {
          if (meta[m] === undefined) meta[m] = i;
        }
      }
    });
    const found = Object.keys(colMap);
    if (found.length < 2) {
      throw new Error('未识别到 MRx 生物标志物列。表头应包含 NAA, Cr, Cho, mIn, Gln, Glu, GABA, GSH, Tau, NAAG, Lac, OEF, DBV, T2′, T2*, QSM, AWF, EWF, MWF, T1, T2, PD 等列名。');
    }
    const rows = [];
    for (let r = 1; r < lines.length; r++) {
      const cells = splitCSVLine(lines[r]);
      const vals = {}; let n = 0;
      for (const k of found) {
        const v = parseFloat(cells[colMap[k]]);
        if (isFinite(v)) { vals[k] = v; n++; } else vals[k] = null;
      }
      if (!n) continue;
      rows.push({
        id: meta.id !== undefined ? (cells[meta.id] || 'ROI-' + r) : 'ROI-' + r,
        x: meta.x !== undefined ? parseFloat(cells[meta.x]) : null,
        y: meta.y !== undefined ? parseFloat(cells[meta.y]) : null,
        state: meta.state !== undefined ? (cells[meta.state] || null) : null,
        values: vals,
        rowIndex: rows.length
      });
    }
    if (!rows.length) throw new Error('CSV 中没有有效的数值行');
    return { headers, found, rows, columns: colMap, meta };
  }

  /* ---------- normalisation ---------- */
  function zScore(values) {
    const z = {}; let n = 0;
    for (const b of BIOMARKERS) {
      if (values[b.key] === null || values[b.key] === undefined) { z[b.key] = null; continue; }
      z[b.key] = (values[b.key] - b.ref) / b.sd; n++;
    }
    return { z, n };
  }

  /* ---------- state classification ---------- */
  // Distance in z-space using only biomarkers present in both row and profile.
  // Missing-profile biomarkers count as 0 deviation (healthy baseline).
  function distances(z, states) {
    const out = [];
    for (const st of states) {
      let d2 = 0, w = 0;
      for (const b of BIOMARKERS) {
        const zv = z[b.key];
        if (zv === null) continue;
        const pz = st.z[b.key] || 0;
        const weight = (b.group === '代谢物' && ['Lac', 'NAA', 'Cho'].includes(b.key)) ? 1.15 : 1;
        d2 += weight * (zv - pz) * (zv - pz);
        w += weight;
      }
      const dist = Math.sqrt(d2 / Math.max(w, 1));
      out.push({ id: st.id, dist });
    }
    return out;
  }

  function softmaxPosterior(ds, temperature) {
    const dmin = Math.min(...ds.map(x => x.dist));
    const exps = ds.map(x => Math.exp(-(x.dist - dmin) / (2 * temperature * temperature)));
    const sum = exps.reduce((a, b) => a + b, 0) || 1;
    return ds.map((x, i) => ({ id: x.id, dist: x.dist, prob: exps[i] / sum }));
  }

  function classifyRow(z, states) {
    // Sharp softmax so healthy tissue carries negligible lesion posterior mass.
    const T = 0.45;
    const post = softmaxPosterior(distances(z, states), T);
    let best = post[0];
    for (const p of post) if (p.prob > best.prob) best = p;
    const st = states.find(s => s.id === best.id);
    const posterior = {};
    post.forEach(p => { posterior[p.id] = p.prob; });
    // TSI: severity-weighted posterior (0..1). Healthy states carry severity 0.
    let tsi = 0;
    post.forEach(p => {
      const s = states.find(x => x.id === p.id);
      tsi += p.prob * (s ? s.severity : 0);
    });
    return { stateId: best.id, state: st, prob: best.prob, posterior, tsi: Math.max(0, Math.min(1, tsi)) };
  }

  /* ---------- process scoring ---------- */
  function processScores(z) {
    const out = [];
    for (const p of D.PROCESSES) {
      let num = 0, den = 0;
      for (const [key, sign, w] of p.terms) {
        const zv = z[key];
        if (zv === null || zv === undefined) continue;
        const contrib = sign * Math.max(-3, Math.min(3, zv)); // clamp extreme z
        num += contrib * w; den += w;
      }
      for (const b of BIOMARKERS) if (z[b.key] !== null) den += 0.15; // penalise sparsity
      const score = den > 0 ? num / den : 0;
      out.push({ id: p.id, name: p.name, score, norm: Math.max(0, Math.min(1, (score + 0.5) / 3)) });
    }
    out.sort((a, b) => b.score - a.score);
    return out;
  }

  /* ---------- aggregate profile analysis ---------- */
  function mean(valuesList) {
    const out = {};
    for (const b of BIOMARKERS) {
      let s = 0, n = 0;
      for (const v of valuesList) {
        const x = v[b.key];
        if (x !== null && x !== undefined && isFinite(x)) { s += x; n++; }
      }
      out[b.key] = n ? s / n : null;
    }
    return out;
  }

  function richness(rows) {
    let max = 0;
    for (const r of rows) {
      const n = BIOMARKERS.filter(b => r.values[b.key] !== null && r.values[b.key] !== undefined).length;
      if (n > max) max = n;
    }
    return { max, total: BIOMARKERS.length, pct: Math.round(100 * max / BIOMARKERS.length) };
  }

  function analyze(parsed, opts) {
    opts = opts || {};
    const disease = opts.mode === 'ms' ? 'ms' : 'tumor';
    const states = disease === 'ms' ? D.STATES_MS : D.STATES_TUMOR;
    const rows = parsed.rows.map(r => {
      const { z, n } = zScore(r.values);
      const c = classifyRow(z, states);
      return { ...r, z, nBio: n, ...c, processes: processScores(z) };
    });

    // Tissue composition
    const comp = {};
    rows.forEach(r => { comp[r.stateId] = (comp[r.stateId] || 0) + 1; });
    const composition = states.map(s => ({
      id: s.id, name: s.name, short: s.short, color: s.color, group: s.group, severity: s.severity,
      count: comp[s.id] || 0, pct: rows.length ? (comp[s.id] || 0) / rows.length : 0
    })).filter(c => c.count > 0 || c.group === 'normal');

    // Patient-level summary: mean z over lesion-classified rows (or all rows if none)
    const lesionRows = rows.filter(r => r.state.group === 'lesion');
    const pool = opts.pool === 'all' || !lesionRows.length ? rows : lesionRows;
    const meanVals = mean(pool.map(r => r.values));
    const meanZ = zScore(meanVals).z;
    const meanClass = classifyRow(meanZ, states);
    const meanProcesses = processScores(meanZ);

    // Intratumour heterogeneity: entropy of state posterior averaged across rows
    let ent = 0;
    rows.forEach(r => {
      let h = 0;
      for (const k in r.posterior) { const p = r.posterior[k]; if (p > 1e-9) h -= p * Math.log(p); }
      ent += h;
    });
    ent = rows.length ? ent / rows.length : 0;
    const maxEnt = Math.log(states.length);
    const heterogeneity = Math.max(0, Math.min(1, ent / maxEnt));

    // MS staging
    const msStages = {};
    rows.forEach(r => {
      if (r.stateId.startsWith('MS_')) {
        (msStages[r.stateId] = msStages[r.stateId] || []).push(r);
      }
    });
    const msSummary = Object.keys(msStages).map(k => {
      const list = msStages[k];
      const st = states.find(s => s.id === k);
      const mv = mean(list.map(r => r.values));
      return {
        id: k, name: st.name, n: list.length,
        meanLac: mv.Lac, meanMWF: mv.MWF, meanT2: mv.T2, meanmIn: mv.mIn, meanNAA: mv.NAA,
        minNAA: (() => { const n = list.map(r=>r.values.NAA).filter(isFinite); return n.length?Math.min(...n):null; })(),
        maxLac: (() => { const n = list.map(r=>r.values.Lac).filter(isFinite); return n.length?Math.max(...n):null; })()
      };
    });

    // Dominant lesion state by ROI count
    const lesionComp = states.filter(s => s.group === 'lesion')
      .map(s => ({ s, n: comp[s.id] || 0 })).filter(x => x.n > 0).sort((a, b) => b.n - a.n);
    const dominantLesion = lesionComp.length ? lesionComp[0].s : null;

    // Tumor summary stats
    const tsiValues = rows.map(r => r.tsi);
    const meanTSI = tsiValues.reduce((a, b) => a + b, 0) / tsiValues.length;

    return {
      disease, states, rows, composition, meanVals, meanZ, meanClass, meanProcesses,
      dominantLesion, lesionCount: lesionRows.length, total: rows.length,
      heterogeneity, msSummary,
      meanTSI,
      richness: richness(rows),
      processedAt: new Date().toISOString()
    };
  }

  /* ---------- agent pipeline (rule-based multi-agent narration) ---------- */
  const AGENTS = [
    { id: 'ingest', name: '数据摄取智能体', role: '解析 CSV、对齐 MRx 生物标志物字段' },
    { id: 'qc', name: '质控智能体', role: '标准化 z-score、检查缺失值与覆盖度' },
    { id: 'tissue', name: '组织状态智能体', role: '基于 22 项 biomarker 的组织状态分类与 TSI' },
    { id: 'patho', name: '病理过程智能体', role: '将 biomarker 偏差映射到病理生理过程' },
    { id: 'report', name: '报告智能体', role: '汇总发现、生成结构化报告与随访建议' }
  ];

  function buildAgentTrace(result) {
    const out = [];
    const miss = BIOMARKERS.filter(b => result.meanVals[b.key] === null).map(b => b.label);
    out.push({ agent: 'ingest', title: '导入与字段对齐', lines: [
      `共 ${result.total} 个 ROI，识别 ${result.richness.max}/${result.richness.total} 项 MRx 生物标志物（覆盖 ${result.richness.pct}%）。`,
      miss.length ? `缺失指标：${miss.join('、')}（分析时自动降权，不参与距离计算）。` : '全部 22 项生物标志物齐全。'
    ], status: 'done' });
    out.push({ agent: 'qc', title: '质控与标准化', lines: [
      `相对健康白质参考做 z-score 标准化；|z|>3 视为显著偏离。`,
      `显著异常指标（均值）：${significantLabels(result.meanZ).join('、') || '无'}。`
    ], status: 'done' });
    const compLine = result.composition.filter(c => c.count > 0)
      .sort((a, b) => b.count - a.count)
      .map(c => `${c.short || c.name} ${c.count} (${Math.round(c.pct * 100)}%)`).join('，');
    out.push({ agent: 'tissue', title: '组织状态分类', lines: [
      `ROI 组成：${compLine}。`,
      result.dominantLesion ? `病灶主导状态：${result.dominantLesion.name}（${result.lesionCount} 个病灶类 ROI）。` : '未检出病灶类 ROI。',
      `患者级平均谱最可能状态：${result.meanClass.state.name}（后验概率 ${(result.meanClass.prob * 100).toFixed(0)}%）。`,
      `组织状态指数 TSI = ${result.meanTSI.toFixed(2)}（0 健康 → 1 最重度）。`,
      `瘤内/病灶异质性指数 = ${result.heterogeneity.toFixed(2)}。`
    ], status: 'done' });
    const top = result.meanProcesses.filter(p => p.score > 0.35).slice(0, 5);
    out.push({ agent: 'patho', title: '病理过程归因', lines: [
      top.length ? `显著激活的病理过程：${top.map(p => `${p.name}（${p.score.toFixed(2)}）`).join('；')}。`
        : '未见显著病理过程激活。'
    ], status: 'done' });
    out.push({ agent: 'report', title: '报告生成', lines: [
      `已生成结构化报告与可下载 JSON，含逐 ROI 分类、TSI 与病理过程评分。`
    ], status: 'done' });
    return out;
  }

  function significantLabels(z) {
    return BIOMARKERS.filter(b => z[b.key] !== null && Math.abs(z[b.key]) >= 1.5)
      .sort((a, b) => Math.abs(z[b.key]) - Math.abs(z[a.key]))
      .map(b => `${b.label}(${z[b.key] > 0 ? '+' : ''}${z[b.key].toFixed(1)}σ)`);
  }

  const API = { parseCSV, zScore, classifyRow, processScores, analyze, buildAgentTrace, significantLabels, mean };
  global.MRXEngine = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
