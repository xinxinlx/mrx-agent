/* MRx Agent — UI controller */
(function () {
  'use strict';
  const { BIOMARKERS } = MRX;
  const E = MRXEngine;
  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));

  let mode = 'tumor';
  let current = null; // { parsed, result, trace }
  let fileLabel = '';

  /* ---------- toast ---------- */
  let toastTimer;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  /* ---------- mode switch ---------- */
  $$('#modeSeg button').forEach(btn => btn.addEventListener('click', () => {
    $$('#modeSeg button').forEach(b => b.classList.toggle('active', b === btn));
    mode = btn.dataset.mode;
    if (current) analyzeAndRender(current.text, current.name, true);
  }));

  /* ---------- file input ---------- */
  $('#browseBtn').addEventListener('click', () => $('#fileInput').click());
  $('#fileInput').addEventListener('change', e => {
    const f = e.target.files[0]; if (f) handleFile(f);
    e.target.value = '';
  });
  const dz = $('#dropzone');
  dz.addEventListener('click', e => { if (e.target.closest('button')) return; $('#fileInput').click(); });
  dz.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#fileInput').click(); } });
  ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('drag'); }));
  dz.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f) handleFile(f); });

  $$('.chip').forEach(c => c.addEventListener('click', async e => {
    e.stopPropagation();
    try {
      const r = await fetch(c.dataset.sample);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const want = /ms/i.test(c.dataset.sample) ? 'ms' : 'tumor';
      if (want !== mode) {
        mode = want;
        $$('#modeSeg button').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
        toast(want === 'ms' ? '已切换到 MS 模式' : '已切换到脑肿瘤模式');
      }
      analyzeAndRender(await r.text(), c.textContent.trim(), false);
    } catch (err) { toast('加载示例失败：' + err.message); }
  }));

  function handleFile(f) {
    if (f.size > 20 * 1024 * 1024) { toast('文件超过 20MB，请先抽样'); return; }
    const reader = new FileReader();
    reader.onload = () => analyzeAndRender(String(reader.result), f.name, false);
    reader.onerror = () => toast('读取文件失败');
    reader.readAsText(f, 'utf-8');
  }

  /* ---------- run pipeline ---------- */
  async function analyzeAndRender(text, name, silent) {
    let parsed, result;
    try {
      parsed = E.parseCSV(text);
      result = E.analyze(parsed, { mode });
    } catch (err) {
      toast('解析失败：' + err.message);
      console.error(err);
      return;
    }
    current = { text, name, parsed, result };
    fileLabel = name;
    $('#pipelinePanel').hidden = false;
    $('#results').hidden = false;
    const trace = E.buildAgentTrace(result);
    renderAgentsAnimated(trace);
    if (mode === 'ms') toast('已切换到 MS 模式'); else if (silent) toast('已切换到脑肿瘤模式');
    renderResults(parsed, result, trace);
    $('#pipelinePanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const AGENT_META = {
    ingest: '数据摄取智能体', qc: '质控智能体', tissue: '组织状态智能体', patho: '病理过程智能体', report: '报告智能体'
  };
  const AGENT_ROLE = {
    ingest: '解析 CSV、对齐 22 项 MRx 生物标志物字段',
    qc: 'z-score 标准化、缺失值与异常偏离检查',
    tissue: '组织状态分类与组织状态指数 TSI',
    patho: 'biomarker 偏差 → 病理生理过程归因',
    report: '汇总发现、生成结构化报告'
  };

  function renderAgentsAnimated(trace) {
    const box = $('#agents'); box.innerHTML = '';
    const cards = trace.map(t => {
      const el = document.createElement('div');
      el.className = 'agent';
      el.innerHTML = `<div class="agent-head"><span class="agent-state"></span>${AGENT_META[t.agent] || t.agent}</div>
        <div class="agent-role">${AGENT_ROLE[t.agent] || ''}</div>
        <div class="agent-lines"></div>`;
      box.appendChild(el);
      return { el, t };
    });
    let i = 0;
    const step = () => {
      if (i >= cards.length) return;
      const { el, t } = cards[i];
      el.classList.add('running');
      setTimeout(() => {
        el.classList.remove('running'); el.classList.add('done');
        const lines = el.querySelector('.agent-lines');
        t.lines.forEach((ln, j) => setTimeout(() => {
          const d = document.createElement('div'); d.textContent = ln; lines.appendChild(d);
        }, j * 180));
        i++;
        setTimeout(step, 420);
      }, 520);
    };
    step();
  }

  /* ---------- rendering ---------- */
  function renderResults(parsed, result, trace) {
    renderSummary(result);
    renderViewer(result);
    renderHeatmap(result);
    renderRadar(result);
    renderComposition(result);
    renderProcesses(result);
    renderScatter(result);
    renderMs(result);
    renderBioTable(result);
    renderRoiTable(result);
    const report = buildReport(parsed, result, trace);
    $('#reportText').textContent = report;
    current.report = report;
  }

  function renderSummary(r) {
    const nz = BIOMARKERS.filter(b => r.meanZ[b.key] !== null && Math.abs(r.meanZ[b.key]) >= 1.5).length;
    const dom = r.dominantLesion;
    const cards = [
      { k: r.disease === 'ms' ? '病灶主导分期' : '病灶主导状态', v: dom ? `<span class="state-pill"><i style="background:${dom.color}"></i>${dom.name}</span>` : '未检出病灶类 ROI', s: dom ? `按病灶 ROI 计数最多 · 平均谱最匹配：${r.meanClass.state.name}（${(r.meanClass.prob * 100).toFixed(0)}%）` : '所有 ROI 均被归为正常组织' },
      { k: '组织状态指数 TSI', v: r.meanTSI.toFixed(2), s: '0 健康 → 1 最重度（严重度加权后验）', bar: r.meanTSI },
      { k: '显著偏离指标', v: `${nz}<small> / ${r.richness.max}</small>`, s: `|z| ≥ 1.5σ 的生物标志物数量`, bar: r.richness.max ? nz / r.richness.max : 0 },
      { k: '病灶内异质性', v: r.heterogeneity.toFixed(2), s: r.disease === 'ms' ? 'MS 病灶分期组成多样性' : '瘤内组织状态多样性（归一化熵）', bar: r.heterogeneity },
      { k: '数据覆盖度', v: `${r.richness.pct}%`, s: `${r.richness.max}/${r.richness.total} 项 MRx 生物标志物 · 数据源：${fileLabel}` }
    ];
    $('#summaryGrid').innerHTML = cards.map(c => `
      <div class="kpi"><div class="k">${c.k}</div><div class="v">${c.v}</div><div class="s">${c.s}</div>
      ${c.bar !== undefined ? `<div class="bar"><i style="width:${Math.round(c.bar * 100)}%"></i></div>` : ''}</div>`).join('');
  }

  /* ---------- radar ---------- */
  function renderRadar(r) {
    const N = BIOMARKERS.length, R = 145, cx = 230, cy = 215, MAXZ = 3;
    const ang = i => -Math.PI / 2 + i * 2 * Math.PI / N;
    const pt = (i, v) => [cx + Math.cos(ang(i)) * R * v, cy + Math.sin(ang(i)) * R * v];
    const clamp = z => Math.max(-1, Math.min(1, (z || 0) / MAXZ));
    const rad = z => 0.5 + 0.5 * clamp(z);

    let s = `<svg viewBox="0 0 460 430" width="460" height="430" role="img" aria-label="生物标志物雷达图">`;
    // rings
    [0.25, 0.5, 0.75, 1].forEach(f => {
      const ring = Array.from({ length: N }, (_, i) => { const [x, y] = pt(i, f); return `${x.toFixed(1)},${y.toFixed(1)}`; }).join(' ');
      s += `<polygon points="${ring}" fill="none" stroke="#2a3550" stroke-width="1" opacity="${f === 0.5 ? 1 : .6}"/>`;
    });
    // spokes + labels
    BIOMARKERS.forEach((b, i) => {
      const [x1, y1] = pt(i, 0.5), [x2, y2] = pt(i, 1);
      s += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#2a3550" stroke-width="1"/>`;
      const [lx, ly] = pt(i, 1.17);
      const anchor = Math.abs(lx - cx) < 12 ? 'middle' : lx > cx ? 'start' : 'end';
      const z = r.meanZ[b.key];
      const col = z === null ? '#66758f' : z >= 1.5 ? '#fb7185' : z <= -1.5 ? '#38bdf8' : '#c7d3e6';
      s += `<text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" fill="${col}" font-size="11" text-anchor="${anchor}" font-weight="${Math.abs(z) >= 1.5 ? 600 : 400}">${b.label}</text>`;
    });
    // healthy reference ring at 0.5 radius (z=0)
    // profile polygon
    const pts = BIOMARKERS.map((b, i) => { const [x, y] = pt(i, rad(r.meanZ[b.key])); return `${x.toFixed(1)},${y.toFixed(1)}`; }).join(' ');
    s += `<polygon points="${pts}" fill="rgba(79,140,255,.22)" stroke="#4f8cff" stroke-width="2"/>`;
    BIOMARKERS.forEach((b, i) => {
      const z = r.meanZ[b.key]; if (z === null) return;
      const [x, y] = pt(i, rad(z));
      const col = z >= 1.5 ? '#fb7185' : z <= -1.5 ? '#38bdf8' : '#4f8cff';
      s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${Math.abs(z) >= 1.5 ? 4 : 3}" fill="${col}"/>`;
    });
    s += `</svg>`;
    $('#radarWrap').innerHTML = s;
    $('#radarLegend').innerHTML = `
      <span><i style="background:#4f8cff"></i>患者均值谱</span>
      <span><i style="background:#fb7185"></i>升高 ≥1.5σ</span>
      <span><i style="background:#38bdf8"></i>降低 ≤1.5σ</span>
      <span><i style="background:#2a3550"></i>灰色环 = 健康参考（z=0）</span>`;
  }

  /* ---------- composition ---------- */
  function renderComposition(r) {
    const items = r.composition.filter(c => c.count > 0).sort((a, b) => b.count - a.count);
    const total = r.total || 1;
    $('#compBar').innerHTML = items.map(c => `<i style="width:${(c.count / total * 100).toFixed(2)}%;background:${c.color}" title="${c.name} ${c.count}"></i>`).join('');
    $('#compList').innerHTML = items.map(c => `
      <div class="comp-row"><span class="sw" style="background:${c.color}"></span><span class="nm">${c.name}</span>
      <span class="ct">${c.count} 个 ROI · ${(c.pct * 100).toFixed(1)}%</span></div>`).join('');
  }

  /* ---------- processes ---------- */
  function renderProcesses(r) {
    $('#processList').innerHTML = r.meanProcesses.map(p => `
      <div class="proc"><span>${p.name}</span>
      <div class="pb"><i style="width:${Math.max(0, Math.min(100, p.norm * 100)).toFixed(0)}%"></i></div>
      <span class="pv">${p.score.toFixed(2)}</span></div>`).join('');
  }

  /* ---------- scatter ---------- */
  function renderScatter(r) {
    const hasXY = r.rows.some(x => x.x !== null && x.y !== null && isFinite(x.x) && isFinite(x.y));
    if (!hasXY) {
      $('#scatterWrap').innerHTML = `<div class="hint">数据集未提供 x/y 坐标列；改为展示 ROI 按 TSI 的分布。</div>` + tsiStrip(r);
      $('#scatterHint').textContent = '提供 x,y 列可绘制组织状态空间图。';
      return;
    }
    const W = 420, H = 360, pad = 30;
    const xs = r.rows.map(d => d.x), ys = r.rows.map(d => d.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const sx = x => pad + (x - x0) / Math.max(1e-9, x1 - x0) * (W - 2 * pad);
    const sy = y => H - pad - (y - y0) / Math.max(1e-9, y1 - y0) * (H - 2 * pad);
    const rad = Math.max(1.5, Math.min(4.5, 260 / Math.sqrt(r.rows.length)));
    let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="空间分布图">`;
    s += `<rect x="0" y="0" width="${W}" height="${H}" fill="#0a0f1d" rx="10"/>`;
    r.rows.forEach(d => {
      s += `<circle cx="${sx(d.x).toFixed(1)}" cy="${sy(d.y).toFixed(1)}" r="${rad}" fill="${d.state.color}" fill-opacity=".82" stroke="#0a0f1d" stroke-width=".5"><title>${d.id} · ${d.state.name} · TSI ${d.tsi.toFixed(2)}</title></circle>`;
    });
    s += `</svg>`;
    $('#scatterWrap').innerHTML = s;
    const statesShown = Array.from(new Set(r.rows.map(d => d.stateId))).map(id => r.states.find(s => s.id === id));
    $('#scatterHint').innerHTML = statesShown.map(st => `<span class="pill"><i style="background:${st.color}"></i>${st.short || st.name}</span>`).join(' ');
  }

  function tsiStrip(r) {
    const sorted = [...r.rows].sort((a, b) => b.tsi - a.tsi);
    const W = 420, H = 320, pad = 24;
    const colW = Math.max(2, (W - 2 * pad) / sorted.length);
    let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`;
    s += `<rect x="0" y="0" width="${W}" height="${H}" fill="#0a0f1d" rx="10"/>`;
    const baseY = H - pad;
    sorted.forEach((d, i) => {
      const h = (baseY - pad) * d.tsi;
      s += `<rect x="${(pad + i * colW).toFixed(1)}" y="${(baseY - h).toFixed(1)}" width="${Math.max(1, colW - 1).toFixed(1)}" height="${h.toFixed(1)}" fill="${d.state.color}" rx="1"><title>${d.id} TSI ${d.tsi.toFixed(2)}</title></rect>`;
    });
    s += `<text x="${pad}" y="${H - 6}" fill="#8b9bb4" font-size="10">每个 ROI 的 TSI（降序）</text></svg>`;
    return s;
  }

  /* ---------- MS table ---------- */
  function renderMs(r) {
    const p = $('#msPanel');
    if (r.disease !== 'ms') { p.hidden = true; return; }
    p.hidden = false;
    if (!r.msSummary.length) {
      $('#msTable').innerHTML = '<div class="hint">未检测到 MS 病灶类 ROI。</div>'; return;
    }
    const fmt = v => v === null || v === undefined || !isFinite(v) ? '—' : v.toFixed(2);
    $('#msTable').innerHTML = `<div class="table-scroll"><table>
      <thead><tr><th>病灶分期</th><th>ROI 数</th><th>Lac (mmol/L)</th><th>最大 Lac</th><th>MWF (%)</th><th>T2 (ms)</th><th>mIn</th><th>NAA</th></tr></thead>
      <tbody>${r.msSummary.map(m => `<tr><td>${m.name}</td><td>${m.n}</td><td>${fmt(m.meanLac)}</td><td>${fmt(m.maxLac)}</td><td>${fmt(m.meanMWF)}</td><td>${fmt(m.meanT2)}</td><td>${fmt(m.meanmIn)}</td><td>${fmt(m.meanNAA)}</td></tr>`).join('')}</tbody>
    </table></div>
    <p class="hint">论文依据：活动期病灶 Lac 显著升高（+210%）且 MWF/T2 改变提示脱髓鞘；慢性病灶 mIn/NAA 升高提示胶质增生。活动期→慢性活动→慢性按 Lac 递减、mIn/NAA 递增排序。</p>`;
  }

  /* ---------- tables ---------- */
  function zCell(z) {
    if (z === null || z === undefined) return '<td>—</td>';
    const cls = z >= 1.5 ? 'zpos' : z <= -1.5 ? 'zneg' : '';
    return `<td class="${cls}">${z > 0 ? '+' : ''}${z.toFixed(1)}</td>`;
  }
  function renderBioTable(r) {
    const rows = BIOMARKERS.map(b => {
      const v = r.meanVals[b.key];
      const z = r.meanZ[b.key];
      const sig = z !== null && Math.abs(z) >= 1.5 ? (z > 0 ? '↑' : '↓') : '';
      return `<tr><td>${b.label} <small>${b.name}</small></td><td>${b.group}</td><td>${b.unit}</td>
        <td>${b.ref}</td><td>${v === null ? '—' : v.toFixed(2)}</td>${zCell(z)}<td>${sig} ${b.desc}</td></tr>`;
    }).join('');
    $('#bioTable').innerHTML = `<thead><tr><th>标志物</th><th>类别</th><th>单位</th><th>参考值</th><th>患者均值</th><th>z-score</th><th>意义 / 偏离</th></tr></thead><tbody>${rows}</tbody>`;
  }

  function renderRoiTable(r) {
    const rows = r.rows.slice(0, 500).map(d => `
      <tr><td>${d.id}</td><td>${d.x !== null ? d.x.toFixed(0) : '—'}</td><td>${d.y !== null ? d.y.toFixed(0) : '—'}</td>
      <td><span class="pill"><i style="background:${d.state.color}"></i>${d.state.name}</span></td>
      <td>${(d.prob * 100).toFixed(0)}%</td><td>${d.tsi.toFixed(2)}</td>
      <td>${d.processes.slice(0, 3).map(p => p.name).join(' / ')}</td></tr>`).join('');
    const more = r.rows.length > 500 ? `<p class="hint">仅显示前 500 行，共 ${r.rows.length} 行；完整结果见下载的 JSON。</p>` : '';
    $('#roiTable').innerHTML = `<thead><tr><th>ROI</th><th>x</th><th>y</th><th>组织状态</th><th>概率</th><th>TSI</th><th>主要病理过程</th></tr></thead><tbody>${rows}</tbody>` + `</table>` + more;
  }

  /* ---------- colormaps ---------- */
  const CMAP_PLASMA = ['#0d0887', '#46039f', '#7201a8', '#9c179e', '#bd3786', '#d8576b', '#ed7953', '#fb9f3a', '#fdca26', '#f0f921'];
  const CMAP_VIRIDIS = ['#440154', '#482878', '#3e4989', '#31688e', '#26828e', '#1f9e89', '#35b779', '#6ece58', '#b5de2b', '#fde725'];
  function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function sampleCmap(stops, t) {
    t = Math.max(0, Math.min(1, t));
    const x = t * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x)), f = x - i;
    const a = hexToRgb(stops[i]), b = hexToRgb(stops[i + 1]);
    return `rgb(${Math.round(a[0] + (b[0] - a[0]) * f)},${Math.round(a[1] + (b[1] - a[1]) * f)},${Math.round(a[2] + (b[2] - a[2]) * f)})`;
  }
  function divColor(z) {
    const t = Math.max(-1, Math.min(1, z / 3));
    return t >= 0 ? sampleCmap(['#1b2438', '#7f1d1d', '#ef4444'], t) : sampleCmap(['#1b2438', '#0c4a6e', '#38bdf8'], -t);
  }

  /* ---------- multimodal image viewer ---------- */
  const viewer = { result: null, metric: 'state', grid: null, playing: false, timer: null };
  const VIEWER_METRICS = () => ['state', 'tsi', ...BIOMARKERS.map(b => b.key)];

  function buildGrid(rows) {
    const xs = Array.from(new Set(rows.map(d => d.x).filter(v => v !== null && isFinite(v)))).sort((a, b) => a - b);
    const ys = Array.from(new Set(rows.map(d => d.y).filter(v => v !== null && isFinite(v)))).sort((a, b) => a - b);
    if (xs.length < 2 || ys.length < 2 || xs.length > 512 || ys.length > 512) return null;
    const xi = new Map(xs.map((v, i) => [v, i])), yi = new Map(ys.map((v, i) => [v, i]));
    const cells = new Map();
    rows.forEach(d => {
      if (d.x === null || d.y === null || !isFinite(d.x) || !isFinite(d.y)) return;
      cells.set(xi.get(d.x) + ',' + yi.get(d.y), d);
    });
    return { nx: xs.length, ny: ys.length, cells, off: null };
  }

  function renderViewer(r) {
    const hasXY = r.rows.some(d => d.x !== null && d.y !== null && isFinite(d.x) && isFinite(d.y));
    const panel = $('#viewerPanel');
    if (!hasXY) { panel.hidden = true; return; }
    panel.hidden = false;
    const grid = buildGrid(r.rows);
    if (!grid) { panel.hidden = true; return; }
    grid.off = document.createElement('canvas'); grid.off.width = grid.nx; grid.off.height = grid.ny;
    const cvEl = $('#viewerCanvas'); cvEl.width = grid.nx * 8; cvEl.height = grid.ny * 8;
    viewer.result = r; viewer.grid = grid;
    if (!VIEWER_METRICS().includes(viewer.metric)) viewer.metric = 'state';
    const sel = $('#viewerMetric');
    sel.innerHTML = [
      `<option value="state">组织状态分割</option>`,
      `<option value="tsi">组织状态指数 TSI</option>`,
      ...BIOMARKERS.map(b => `<option value="${b.key}">${b.label} · ${b.name} (${b.unit})</option>`)
    ].join('');
    sel.value = viewer.metric;
    sel.onchange = () => { viewer.metric = sel.value; drawViewer(); };
    const playBtn = $('#viewerPlay');
    playBtn.onclick = togglePlay;
    if (viewer.playing) { clearInterval(viewer.timer); viewer.timer = setInterval(nextMetric, 900); }
    drawViewer();
  }

  function togglePlay() {
    const btn = $('#viewerPlay');
    viewer.playing = !viewer.playing;
    btn.classList.toggle('on', viewer.playing);
    btn.textContent = viewer.playing ? '⏸ 停止轮播' : '▶ 自动轮播';
    document.querySelector('.scanline').classList.toggle('active', viewer.playing);
    if (viewer.playing) viewer.timer = setInterval(nextMetric, 900);
    else clearInterval(viewer.timer);
  }
  function nextMetric() {
    const list = VIEWER_METRICS();
    viewer.metric = list[(list.indexOf(viewer.metric) + 1) % list.length];
    $('#viewerMetric').value = viewer.metric;
    drawViewer();
  }

  function drawViewer() {
    const r = viewer.result, g = viewer.grid; if (!r || !g) return;
    const m = viewer.metric;
    const octx = g.off.getContext('2d');
    octx.clearRect(0, 0, g.nx, g.ny);
    const bio = m !== 'state' && m !== 'tsi' ? BIOMARKERS.find(b => b.key === m) : null;
    g.cells.forEach((d, k) => {
      const [ix, iy] = k.split(',').map(Number);
      let col;
      if (m === 'state') col = d.state.color;
      else if (m === 'tsi') col = sampleCmap(CMAP_VIRIDIS, d.tsi);
      else {
        const v = d.values[m]; if (v === null || v === undefined) return;
        const z = (v - bio.ref) / bio.sd;
        col = sampleCmap(CMAP_PLASMA, (z + 3) / 6);
      }
      octx.fillStyle = col; octx.fillRect(ix, iy, 1, 1);
    });
    const cv = $('#viewerCanvas'), ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.imageSmoothingEnabled = m !== 'state';
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(g.off, 0, 0, g.nx, g.ny, 0, 0, cv.width, cv.height);

    $('#viewerSub').textContent = `· ${g.nx}×${g.ny} 网格 · 悬停查看 ROI 详情`;
    const lg = $('#viewerLegend');
    if (m === 'state') {
      const counts = {};
      r.rows.forEach(d => { if (d.x !== null) counts[d.stateId] = (counts[d.stateId] || 0) + 1; });
      const items = r.states.filter(s => counts[s.id]).sort((a, b) => counts[b.id] - counts[a.id]);
      lg.innerHTML = `<div class="viewer-title">组织状态分割<small>按每个 ROI 的 22 项标志物分类结果着色</small></div>
        <div class="state-grid">${items.map(s => `<div class="state-item"><i style="background:${s.color}"></i>${s.name}<b>${counts[s.id]}</b></div>`).join('')}</div>`;
    } else if (m === 'tsi') {
      lg.innerHTML = `<div class="viewer-title">组织状态指数 TSI<small>严重度加权后验，0 = 健康 → 1 = 最重度</small></div>
        <div class="colorbar" style="background:linear-gradient(90deg,${CMAP_VIRIDIS.join(',')})"></div>
        <div class="colorbar-labels"><span>0.00</span><span>0.50</span><span>1.00</span></div>
        <div class="viewer-stats">
          <div class="vstat"><div class="k">均值</div><div class="v">${r.meanTSI.toFixed(2)}</div></div>
          <div class="vstat"><div class="k">最大</div><div class="v">${Math.max(...r.rows.map(d => d.tsi)).toFixed(2)}</div></div>
          <div class="vstat"><div class="k">TSI ≥ 0.4 占比</div><div class="v">${(100 * r.rows.filter(d => d.tsi >= 0.4).length / r.rows.length).toFixed(0)}%</div></div>
        </div>`;
    } else {
      const vals = r.rows.map(d => d.values[m]).filter(v => v !== null && v !== undefined && isFinite(v));
      const mn = Math.min(...vals), mx = Math.max(...vals), avg = r.meanVals[m];
      lg.innerHTML = `<div class="viewer-title">${bio.label} · ${bio.name}<small>${bio.desc} · 单位 ${bio.unit}</small></div>
        <div class="colorbar" style="background:linear-gradient(90deg,${CMAP_PLASMA.join(',')})"></div>
        <div class="colorbar-labels"><span>${(bio.ref - 3 * bio.sd).toFixed(1)}</span><span>参考 ${bio.ref}</span><span>${(bio.ref + 3 * bio.sd).toFixed(1)}</span></div>
        <div class="viewer-stats">
          <div class="vstat"><div class="k">均值</div><div class="v">${avg === null ? '—' : avg.toFixed(1)}</div></div>
          <div class="vstat"><div class="k">范围</div><div class="v">${mn.toFixed(1)}–${mx.toFixed(1)}</div></div>
          <div class="vstat"><div class="k">均值 z-score</div><div class="v">${r.meanZ[m] > 0 ? '+' : ''}${r.meanZ[m].toFixed(1)}σ</div></div>
        </div>`;
    }
  }

  // hover tooltip on the canvas
  (function wireViewerHover() {
    const cv = $('#viewerCanvas'), tip = $('#viewerTip');
    cv.addEventListener('mousemove', e => {
      const r = viewer.result, g = viewer.grid; if (!r || !g) return;
      const rect = cv.getBoundingClientRect();
      const ix = Math.floor((e.clientX - rect.left) / rect.width * g.nx);
      const iy = Math.floor((e.clientY - rect.top) / rect.height * g.ny);
      const d = g.cells.get(ix + ',' + iy);
      if (!d) { tip.hidden = true; return; }
      const m = viewer.metric;
      let line2;
      if (m === 'state') line2 = `组织状态：${d.state.name}（${(d.prob * 100).toFixed(0)}%）`;
      else if (m === 'tsi') line2 = `TSI：${d.tsi.toFixed(2)}`;
      else { const b = BIOMARKERS.find(x => x.key === m); const v = d.values[m]; const z = d.z[m]; line2 = `${b.label}：${v === null ? '—' : v.toFixed(2)} ${b.unit}（z ${z === null ? '—' : (z > 0 ? '+' : '') + z.toFixed(1)}）`; }
      tip.innerHTML = `${d.id} · (${d.x}, ${d.y}) mm<br>${line2}`;
      tip.style.left = (e.clientX - rect.left + cv.offsetLeft) / cv.offsetWidth * 100 + '%';
      tip.style.top = (e.clientY - rect.top + cv.offsetTop) / cv.offsetHeight * 100 + '%';
      tip.hidden = false;
    });
    cv.addEventListener('mouseleave', () => { tip.hidden = true; });
  })();

  /* ---------- state × biomarker heatmap ---------- */
  function renderHeatmap(r) {
    const cols = BIOMARKERS, rows = r.states;
    const counts = {};
    r.rows.forEach(d => { counts[d.stateId] = (counts[d.stateId] || 0) + 1; });
    const labelW = 190, cellW = 33, cellH = 26, top = 96, padR = 16;
    const W = labelW + cols.length * cellW + padR;
    const H = top + rows.length * cellH + 14;
    let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="组织状态特征热图">`;
    cols.forEach((b, j) => {
      const x = labelW + j * cellW + cellW - 6;
      s += `<text class="hm-col" transform="translate(${x},${top - 8}) rotate(-55)" text-anchor="start">${b.label}</text>`;
    });
    rows.forEach((st, i) => {
      const y = top + i * cellH;
      s += `<rect x="0" y="${y}" width="12" height="12" rx="3" fill="${st.color}" transform="translate(0,${(cellH - 12) / 2})"/>`;
      s += `<text class="hm-label" x="20" y="${y + cellH / 2 + 4}">${st.name}${counts[st.id] ? ` <tspan fill="#8b9bb4">(n=${counts[st.id]})</tspan>` : ''}</text>`;
      cols.forEach((b, j) => {
        const z = st.z[b.key] || 0;
        const x = labelW + j * cellW;
        s += `<rect class="hm-cell" x="${x}" y="${y}" width="${cellW - 2}" height="${cellH - 2}" fill="${divColor(z)}"><title>${st.name} · ${b.label}: ${z > 0 ? '+' : ''}${z.toFixed(1)}σ</title></rect>`;
      });
    });
    // legend
    const lx = W - 150, ly = 16;
    s += `<text class="hm-label" x="${lx - 8}" y="${ly + 11}" text-anchor="end">z-score</text>`;
    s += `<rect x="${lx}" y="${ly}" width="120" height="14" rx="4" fill="url(#hmgrad)"/>`;
    s += `<defs><linearGradient id="hmgrad"><stop offset="0" stop-color="#38bdf8"/><stop offset="0.5" stop-color="#1b2438"/><stop offset="1" stop-color="#ef4444"/></linearGradient></defs>`;
    s += `<text class="hm-col" x="${lx}" y="${ly + 30}">−3σ</text><text class="hm-col" x="${lx + 60}" y="${ly + 30}" text-anchor="middle">0</text><text class="hm-col" x="${lx + 120}" y="${ly + 30}" text-anchor="end">+3σ</text>`;
    s += `</svg>`;
    $('#heatmapWrap').innerHTML = s;
  }

  /* ---------- report ---------- */
  function buildReport(parsed, r, trace) {
    const L = [];
    const when = new Date(r.processedAt).toLocaleString('zh-CN');
    L.push('══════════════════════════════════════════════════════');
    L.push('  MRx Agent · 多模态 MRI 智能体分析报告');
    L.push('  依据：Li et al., Multiplexed MRI, Nature 653, 411–418 (2026)');
    L.push('══════════════════════════════════════════════════════');
    L.push(`生成时间：${when}`);
    L.push(`数据源：${fileLabel}　分析模式：${r.disease === 'ms' ? '多发性硬化（MS）' : '脑肿瘤'}`);
    L.push(`样本：${r.total} 个 ROI，覆盖 ${r.richness.max}/${r.richness.total} 项 MRx 生物标志物（${r.richness.pct}%）`);
    L.push('');
    L.push('【一、核心结论】');
    L.push(`• 病灶主导状态（按病灶 ROI 计数）：${r.dominantLesion ? r.dominantLesion.name : '未检出病灶类 ROI'}`);
    L.push(`• 患者级平均谱最可能组织状态：${r.meanClass.state.name}（后验概率 ${(r.meanClass.prob * 100).toFixed(0)}%）`);
    L.push(`• 组织状态指数 TSI：${r.meanTSI.toFixed(2)}（0 = 健康，1 = 最重度）`);
    L.push(`• 病灶类 ROI：${r.lesionCount}/${r.total}；组织状态异质性指数：${r.heterogeneity.toFixed(2)}`);
    if (r.disease === 'ms' && r.msSummary.length) {
      L.push('• MS 病灶分期构成：' + r.msSummary.map(m => `${m.name} ${m.n} 个`).join('，'));
    }
    L.push('');
    L.push('【二、组织状态组成】');
    r.composition.filter(c => c.count > 0).sort((a, b) => b.count - a.count)
      .forEach(c => L.push(`  · ${c.name}：${c.count} 个 ROI（${(c.pct * 100).toFixed(1)}%）`));
    L.push('');
    L.push('【三、显著偏离的生物标志物（|z| ≥ 1.5）】');
    const sig = BIOMARKERS.filter(b => r.meanZ[b.key] !== null && Math.abs(r.meanZ[b.key]) >= 1.5)
      .sort((a, b) => Math.abs(r.meanZ[b.key]) - Math.abs(r.meanZ[a.key]));
    if (sig.length) sig.forEach(b => {
      const z = r.meanZ[b.key];
      L.push(`  · ${b.label}（${b.name}）：${r.meanVals[b.key].toFixed(2)} ${b.unit}，参考 ${b.ref}，z = ${z > 0 ? '+' : ''}${z.toFixed(1)}（${z > 0 ? '升高' : '降低'}）— ${b.desc}`);
    }); else L.push('  无显著偏离指标。');
    L.push('');
    L.push('【四、病理生理过程归因（评分 0–1，越高越显著）】');
    r.meanProcesses.forEach(p => L.push(`  · ${p.name}：${p.score.toFixed(2)}${p.score > 0.35 ? '  ← 激活' : ''}`));
    L.push('');
    L.push('【五、智能体流水线】');
    trace.forEach(t => {
      L.push(`  ▸ ${AGENT_META[t.agent] || t.agent}`);
      t.lines.forEach(ln => L.push(`      ${ln}`));
    });
    L.push('');
    L.push('【六、解读与建议】');
    if (r.disease === 'ms') {
      L.push('  · 活动期病灶以 Lac 升高、MWF 降低、T2 延长为特征，提示急性炎症伴脱髓鞘；');
      L.push('  · 慢性病灶以 mIn/NAA 升高、Lac 回落为特征，提示胶质增生与轴突功能恢复；');
      L.push('  · 建议结合 4 个月随访 MRx 比较 TSI 变化，评估病灶演变轨迹。');
    } else {
      const top = r.meanProcesses.filter(p => p.score > 0.35).slice(0, 4).map(p => p.name).join('、') || '无明显激活过程';
      L.push(`  · 主要激活过程：${top}；`);
      L.push('  · 肿瘤分级提示：Cho 与 Lac 显著升高常提示更高级别（III 级较 II 级 Cho ↑58.8%、Lac ↑84.3%）；');
      L.push('  · 瘤内异质性与 TSI 可辅助放疗靶区勾画（GBM 与水肿区分）。');
    }
    L.push('  · 本报告为算法示意性输出，不构成临床诊断，需由影像/神经科医师复核。');
    return L.join('\n');
  }

  /* ---------- export ---------- */
  function download(name, text, type) {
    const blob = new Blob([text], { type: type || 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  $('#downloadJson').addEventListener('click', () => {
    if (!current) return;
    const r = current.result;
    const payload = {
      generatedBy: 'MRx Agent', at: r.processedAt, source: fileLabel, mode: r.disease,
      biomarkerDefinitions: BIOMARKERS,
      summary: {
        tissueState: r.meanClass.state.name, posterior: r.meanClass.prob, tsi: r.meanTSI,
        dominantLesion: r.dominantLesion ? r.dominantLesion.name : null,
        lesionCount: r.lesionCount, total: r.total, heterogeneity: r.heterogeneity,
        coverage: r.richness, composition: r.composition,
        meanValues: r.meanVals, meanZ: r.meanZ, processes: r.meanProcesses, msSummary: r.msSummary
      },
      rois: r.rows.map(d => ({
        id: d.id, x: d.x, y: d.y, state: d.stateId, probability: +d.prob.toFixed(4),
        tsi: +d.tsi.toFixed(4), posterior: d.posterior, values: d.values, z: d.z,
        processes: d.processes.map(p => ({ id: p.id, name: p.name, score: +p.score.toFixed(3) }))
      }))
    };
    download(`mrx-report-${Date.now()}.json`, JSON.stringify(payload, null, 2), 'application/json');
    toast('已下载分析 JSON');
  });
  $('#downloadMd').addEventListener('click', () => {
    if (!current) return;
    const md = '# MRx Agent 分析报告\n\n```\n' + current.report + '\n```\n';
    download(`mrx-report-${Date.now()}.md`, md, 'text/markdown');
    toast('已下载报告 Markdown');
  });
  $('#printBtn').addEventListener('click', () => window.print());
  $('#copyMd').addEventListener('click', async () => {
    if (!current) return;
    try { await navigator.clipboard.writeText(current.report); toast('报告已复制到剪贴板'); }
    catch (e) { toast('复制失败，请手动选择文本'); }
  });
})();
