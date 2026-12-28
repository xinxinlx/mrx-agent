/* MRx Agent — biomarker reference library.
 * Values approximate healthy adult brain parenchyma and tissue-state signatures
 * described in Li et al., "Multiplexed magnetic resonance imaging",
 * Nature 653, 411–418 (14 May 2026), doi:10.1038/s41586-026-10475-x.
 * The supplementary model (Supplementary Method 9) is not in the main text;
 * state profiles below are schematic approximations for demonstration.
 */
(function (global) {
  'use strict';

  const BIOMARKERS = [
    // key, label, full name (zh), group, unit, ref (healthy WM), sd, axisMax
    { key: 'NAA',  label: 'NAA',  name: 'N-乙酰天冬氨酸',       group: '代谢物', unit: 'mmol/L', ref: 9.0,  sd: 1.2,  max: 14,  desc: '神经元密度与完整性' },
    { key: 'Cr',   label: 'Cr',   name: '肌酸',                 group: '代谢物', unit: 'mmol/L', ref: 5.2,  sd: 0.8,  max: 9,   desc: '能量代谢' },
    { key: 'Cho',  label: 'Cho',  name: '胆碱',                 group: '代谢物', unit: 'mmol/L', ref: 1.5,  sd: 0.4,  max: 4,   desc: '膜周转与细胞增殖' },
    { key: 'mIn',  label: 'mIn',  name: '肌醇',                 group: '代谢物', unit: 'mmol/L', ref: 4.2,  sd: 1.1,  max: 8,   desc: '胶质细胞标志 / 渗透压调节' },
    { key: 'Gln',  label: 'Gln',  name: '谷氨酰胺',             group: '代谢物', unit: 'mmol/L', ref: 2.5,  sd: 0.6,  max: 6,   desc: '谷氨酰胺代谢' },
    { key: 'Glu',  label: 'Glu',  name: '谷氨酸',               group: '代谢物', unit: 'mmol/L', ref: 6.0,  sd: 1.0,  max: 10,  desc: '兴奋性神经递质' },
    { key: 'GABA', label: 'GABA', name: 'γ-氨基丁酸',           group: '代谢物', unit: 'mmol/L', ref: 1.1,  sd: 0.3,  max: 3,   desc: '抑制性神经递质' },
    { key: 'GSH',  label: 'GSH',  name: '谷胱甘肽',             group: '代谢物', unit: 'mmol/L', ref: 1.4,  sd: 0.3,  max: 3,   desc: '氧化应激防御' },
    { key: 'Tau',  label: 'Tau',  name: '牛磺酸',               group: '代谢物', unit: 'mmol/L', ref: 1.2,  sd: 0.3,  max: 3,   desc: '渗透压调节' },
    { key: 'NAAG', label: 'NAAG', name: 'N-乙酰天冬氨酰谷氨酸', group: '代谢物', unit: 'mmol/L', ref: 1.3,  sd: 0.3,  max: 3,   desc: '神经元-胶质信号' },
    { key: 'Lac',  label: 'Lac',  name: '乳酸',                 group: '代谢物', unit: 'mmol/L', ref: 0.4,  sd: 0.3,  max: 4,   desc: '无氧糖酵解' },
    { key: 'OEF',  label: 'OEF',  name: '氧摄取分数',           group: '组织属性', unit: '%', ref: 35,  sd: 6,   max: 80,  desc: '氧代谢' },
    { key: 'DBV',  label: 'DBV',  name: '脱氧血容量',           group: '组织属性', unit: '%', ref: 3.5, sd: 1.2, max: 10,  desc: '静脉血容量 / 缺氧' },
    { key: 'T2p',  label: "T2′",  name: 'T2 prime',             group: '组织属性', unit: 'ms', ref: 65, sd: 12,  max: 120, desc: '可逆弛豫' },
    { key: 'T2s',  label: 'T2*',  name: 'T2 star',              group: '组织属性', unit: 'ms', ref: 35, sd: 8,   max: 100, desc: '磁敏感与铁 / 水肿' },
    { key: 'QSM',  label: 'QSM',  name: '定量磁化率',           group: '组织属性', unit: 'ppb', ref: -10, sd: 15, max: 80, desc: '铁 / 髓鞘磁化率' },
    { key: 'AWF',  label: 'AWF',  name: '轴突水分数',           group: '组织属性', unit: '%', ref: 52,  sd: 8,   max: 75,  desc: '轴突完整性' },
    { key: 'EWF',  label: 'EWF',  name: '细胞外水分数',         group: '组织属性', unit: '%', ref: 18,  sd: 4,   max: 50,  desc: '细胞外水肿' },
    { key: 'MWF',  label: 'MWF',  name: '髓鞘水分数',           group: '组织属性', unit: '%', ref: 14,  sd: 3,   max: 30,  desc: '髓鞘完整性' },
    { key: 'T2',   label: 'T2',   name: 'T2 弛豫时间',          group: '组织属性', unit: 'ms', ref: 75,  sd: 12,  max: 200, desc: '组织含水量' },
    { key: 'T1',   label: 'T1',   name: 'T1 弛豫时间',          group: '组织属性', unit: 'ms', ref: 850, sd: 120, max: 2000, desc: '轴突损伤 / 水肿 / 胶质增生' },
    { key: 'PD',   label: 'PD',   name: '质子密度',             group: '组织属性', unit: '%', ref: 85,  sd: 5,   max: 105, desc: '细胞结构完整性' }
  ];

  const BIO_INDEX = {};
  BIOMARKERS.forEach((b, i) => { BIO_INDEX[b.key] = i; });

  // Aliases accepted from CSV headers (case/spacing-insensitive lookup).
  const ALIASES = {
    naa: 'NAA', cr: 'Cr', cho: 'Cho', min: 'mIn', ins: 'mIn', mi: 'mIn', myoinositol: 'mIn',
    gln: 'Gln', glu: 'Glu', gaba: 'GABA', gsh: 'GSH', tau: 'Tau', naag: 'NAAG', lac: 'Lac',
    oef: 'OEF', dbv: 'DBV', t2p: 'T2p', t2prime: 'T2p', t2pr: 'T2p', t2pms: 'T2p',
    t2s: 'T2s', t2star: 'T2s', 't2*': 'T2s', t2star_ms: 'T2s',
    qsm: 'QSM', awf: 'AWF', ewf: 'EWF', mwf: 'MWF',
    t1: 'T1', t2: 'T2', pd: 'PD',
    t1ms: 'T1', t2ms: 'T2', pdpercent: 'PD'
  };

  // Candidate column names for ROI metadata.
  const META_ALIASES = {
    id: ['id', 'roi', 'name', 'label_id', 'sample', 'region', 'roi_name', '区域', '名称'],
    x: ['x', 'x_mm', 'xcoord', 'col'],
    y: ['y', 'y_mm', 'ycoord', 'row'],
    state: ['state', 'label', 'class', 'truth', 'tissue', 'ground_truth', '真实标签']
  };

  // State library: z-offsets (in SD units) relative to healthy white matter.
  // severity drives the Tissue State Index (TSI) scalar; 0 = healthy, 1 = most severe.
  const STATES_TUMOR = [
    { id: 'WM', name: '健康白质', short: 'WM', group: 'normal', severity: 0, color: '#4f8cff',
      z: {} },
    { id: 'GM', name: '健康灰质', short: 'GM', group: 'normal', severity: 0, color: '#2dd4bf',
      z: { NAA: -0.4, Cr: 0.4, Cho: 0.25, mIn: 0.9, Gln: 0.8, Glu: 1.5, GABA: 1.7, GSH: -0.3, Tau: 0.7, NAAG: -1.0,
           OEF: 0.8, DBV: 0.8, T2p: -0.8, T2s: -0.4, QSM: 2.3, AWF: -4.6, EWF: 0.5, MWF: -3.0, T2: 0.8, T1: 4.2, PD: -0.6 } },
    { id: 'CSF', name: '健康脑脊液', short: 'CSF', group: 'normal', severity: 0, color: '#8b9bb4',
      z: { NAA: -5, Cr: -5, Cho: -5, mIn: -5, Gln: -5, Glu: -5, GABA: -5, GSH: -5, Tau: -5, NAAG: -5, Lac: 3.3,
           OEF: 0, DBV: 0, T2p: 0, T2s: 5, QSM: 0, AWF: -5, EWF: 5, MWF: -5, T2: 5, T1: 5, PD: 3 } },
    { id: 'OEDEMA', name: '瘤周水肿', short: '水肿', group: 'lesion', severity: 0.42, color: '#f2b544',
      z: { NAA: -2.9, Cr: -1.25, Cho: -1.0, mIn: -0.7, Gln: -0.5, Glu: -0.8, GABA: -0.4, GSH: 0, Tau: -0.7, NAAG: -1.0, Lac: -0.5,
           OEF: -1.3, DBV: -0.3, T2p: 1.7, T2s: 3.1, QSM: 0, AWF: -1.9, EWF: 3.75, MWF: -1.7, T2: 5, T1: 2.9, PD: 2.0 } },
    { id: 'MENINGIOMA', name: '脑膜瘤', short: '脑膜瘤', group: 'lesion', severity: 0.55, color: '#c084fc',
      z: { NAA: -5, Cr: -1.9, Cho: 2.5, mIn: -1.4, Gln: 1.7, Glu: 1.5, GABA: -1.3, GSH: -0.7, Tau: 0, NAAG: -4, Lac: 1.0,
           OEF: -1.0, DBV: 0.8, T2p: -0.5, T2s: -1.0, QSM: 1.0, AWF: -3.75, EWF: 2.5, MWF: -2.7, T2: 2.5, T1: 3.3, PD: 1.0 } },
    { id: 'OG2', name: '少突胶质细胞瘤 II 级', short: 'OG-II', group: 'lesion', severity: 0.48, color: '#38bdf8',
      z: { NAA: -3.3, Cr: -1.25, Cho: 2.0, mIn: -0.45, Gln: 1.7, Glu: 0.8, GABA: -1.0, GSH: -0.3, Tau: 0.3, NAAG: -2.7, Lac: 2.3,
           OEF: -0.5, DBV: 0, T2p: -0.3, T2s: 0.5, QSM: 0, AWF: -2.25, EWF: 2.0, MWF: -2.0, T2: 3.3, T1: 1.7, PD: 0.4 } },
    { id: 'OG3', name: '少突胶质细胞瘤 III 级', short: 'OG-III', group: 'lesion', severity: 0.72, color: '#fb7185',
      z: { NAA: -4.2, Cr: -1.5, Cho: 4.25, mIn: -0.7, Gln: 2.5, Glu: 0.8, GABA: -1.0, GSH: -0.7, Tau: 0.5, NAAG: -3.3, Lac: 5.0,
           OEF: -1.0, DBV: 0.3, T2p: -0.5, T2s: 1.0, QSM: 0, AWF: -2.5, EWF: 2.5, MWF: -2.3, T2: 3.75, T1: 2.1, PD: 0.5 } },
    { id: 'GBM', name: '胶质母细胞瘤 IV 级', short: 'GBM', group: 'lesion', severity: 1.0, color: '#ef4444',
      z: { NAA: -4.6, Cr: -1.9, Cho: 6.0, mIn: -1.4, Gln: 3.0, Glu: 1.0, GABA: -2.0, GSH: -1.7, Tau: 1.7, NAAG: -3.7, Lac: 5.0,
           OEF: -1.7, DBV: 1.7, T2p: -0.8, T2s: 0.75, QSM: 1.3, AWF: -3.0, EWF: 2.25, MWF: -2.7, T2: 1.7, T1: 2.3, PD: 0.6 } }
  ];

  const STATES_MS = [
    { id: 'WM', name: '健康白质', short: 'WM', group: 'normal', severity: 0, color: '#4f8cff', z: {} },
    { id: 'GM', name: '健康灰质', short: 'GM', group: 'normal', severity: 0, color: '#2dd4bf',
      z: STATES_TUMOR[1].z },
    { id: 'CSF', name: '健康脑脊液', short: 'CSF', group: 'normal', severity: 0, color: '#8b9bb4',
      z: STATES_TUMOR[2].z },
    { id: 'MS_ACTIVE', name: '活动期 MS 病灶', short: '活动期', group: 'lesion', severity: 1.0, color: '#ef4444',
      z: { NAA: -2.1, Cr: -0.6, Cho: 1.0, mIn: 0.3, Gln: 0.3, Glu: 0.3, GABA: -0.7, GSH: -1.0, Tau: 0, NAAG: -2.0, Lac: 4.0,
           OEF: 0.5, DBV: 0.5, T2p: -0.5, T2s: 1.25, QSM: 0, AWF: -1.5, EWF: 2.5, MWF: -3.0, T2: 3.75, T1: 1.25, PD: 0.8 } },
    { id: 'MS_CHRONIC_ACTIVE', name: '慢性活动性 MS 病灶', short: '慢性活动', group: 'lesion', severity: 0.65, color: '#f97316',
      z: { NAA: -1.8, Cr: -0.5, Cho: 0.5, mIn: 0.7, Gln: 0.2, Glu: 0.2, GABA: -0.3, GSH: -0.7, Tau: 0, NAAG: -1.7, Lac: 2.0,
           OEF: 0.3, DBV: 0.3, T2p: -0.3, T2s: 0.8, QSM: 0, AWF: -1.25, EWF: 1.5, MWF: -2.0, T2: 2.1, T1: 1.5, PD: 0.6 } },
    { id: 'MS_CHRONIC', name: '慢性 MS 病灶', short: '慢性', group: 'lesion', severity: 0.4, color: '#a78bfa',
      z: { NAA: -1.7, Cr: -0.4, Cho: 0.25, mIn: 1.1, Gln: 0, Glu: 0, GABA: 0, GSH: -0.3, Tau: 0, NAAG: -1.7, Lac: 0.3,
           OEF: 0, DBV: 0, T2p: -0.2, T2s: 0.5, QSM: 0.3, AWF: -1.5, EWF: 1.0, MWF: -1.7, T2: 1.25, T1: 2.1, PD: -0.4 } }
  ];

  // Pathophysiological processes and their biomarker signatures (paper, Fig. 3–4).
  const PROCESSES = [
    { id: 'neuron_loss', name: '神经元丢失 / 轴突损伤', terms: [['NAA', -1, 0.7], ['NAAG', -1, 0.3], ['AWF', -1, 0.5], ['T1', 1, 0.2]] },
    { id: 'proliferation', name: '细胞增殖 / 膜周转', terms: [['Cho', 1, 1.0]] },
    { id: 'glycolysis', name: '无氧糖酵解（Warburg）', terms: [['Lac', 1, 1.0]] },
    { id: 'glutamine', name: '谷氨酰胺成瘾', terms: [['Gln', 1, 0.8], ['Glu', 1, 0.3]] },
    { id: 'oxstress', name: '氧化应激', terms: [['GSH', -1, 0.8], ['Lac', 1, 0.2]] },
    { id: 'gliosis', name: '胶质增生', terms: [['mIn', 1, 0.8], ['Cr', 1, 0.15]] },
    { id: 'glial_loss', name: '胶质细胞丢失', terms: [['mIn', -1, 0.8]] },
    { id: 'energy', name: '能量代谢受损', terms: [['Cr', -1, 0.8], ['NAA', -1, 0.2]] },
    { id: 'glu_gaba', name: 'Glu–GABA 环路失衡', terms: [['Glu', 0.5, 0.5], ['GABA', 0.5, 0.5], ['Gln', 0.5, 0.2]] },
    { id: 'osmo', name: '渗透压调节受损', terms: [['Tau', -1, 0.7], ['mIn', -1, 0.2]] },
    { id: 'structure', name: '细胞结构丢失', terms: [['PD', -1, 0.7], ['AWF', -1, 0.3]] },
    { id: 'edema', name: '水肿', terms: [['EWF', 1, 0.5], ['T2', 1, 0.5], ['T2s', 1, 0.4], ['T1', 1, 0.2]] },
    { id: 'hypoxia', name: '缺氧 / 血流动力学改变', terms: [['OEF', -1, 0.5], ['DBV', 1, 0.4], ['T2p', -1, 0.2]] },
    { id: 'demyelination', name: '脱髓鞘', terms: [['MWF', -1, 1.0], ['AWF', -1, 0.3]] }
  ];

  global.MRX = {
    BIOMARKERS, BIO_INDEX, ALIASES, META_ALIASES,
    STATES_TUMOR, STATES_MS, PROCESSES
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.MRX;
})(typeof window !== 'undefined' ? window : globalThis);
