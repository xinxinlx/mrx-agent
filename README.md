# MRx Agent · 多模态 MRI 智能体

基于 Li et al., **"Multiplexed magnetic resonance imaging"**, *Nature* 653, 411–418 (2026)
(doi:10.1038/s41586-026-10475-x) 构建的纯前端网页应用：导入 MRx 定量数据（CSV/TSV），
自动完成 22 项生物标志物的组织状态分类、组织状态指数（TSI）计算、病理生理过程归因，并生成可下载的结构化报告。

所有计算都在浏览器本地完成，数据不会上传到任何服务器。

## 功能

- **数据导入**：拖拽或选择 CSV/TSV；表头自动识别别名（如 `NAA (mmol/L)`、`T2′`、`T2*`、`MyoInositol`），支持 `id, x, y, state` 元数据列
- **22 项 MRx 生物标志物**
  - 代谢物（11）：NAA、Cr、Cho、mIn、Gln、Glu、GABA、GSH、Tau、NAAG、Lac
  - 组织属性（11）：OEF、DBV、T2′、T2*、QSM、AWF、EWF、MWF、T1、T2、PD
- **多智能体分析流水线**（可视化逐步执行）：数据摄取 → 质控 → 组织状态 → 病理过程 → 报告
- **两种疾病模式**：脑肿瘤（WM/GM/CSF/水肿/脑膜瘤/OG-II/OG-III/GBM）与多发性硬化（WM/GM/CSF/活动期/慢性活动性/慢性病灶）
- **组织状态指数 TSI**：严重度加权后验，0=健康，1=最重度
- **病理过程归因**：神经元丢失、细胞增殖、无氧糖酵解、氧化应激、胶质增生、水肿、缺氧、脱髓鞘等 14 项
- **可视化**
  - 多模态影像查看器：脑形切片图，可切换 22 项生物标志物 / TSI / 组织状态分割，悬停查看 ROI 详情，支持自动轮播
  - 生物标志物雷达图（22 轴 z-score）
  - 组织状态 × 生物标志物特征热图（参考谱）
  - 组织状态组成、病理过程评分条、空间分布散点图
- **报告导出**：JSON（全部逐 ROI 结果）、Markdown、打印/PDF

## 本地运行

```bash
python3 -m http.server 8000   # 或任意静态服务器
# 打开 http://localhost:8000
```

## 在线访问

已部署到 GitHub Pages：**https://xinxinlx.github.io/mrx-agent/**

仓库：https://github.com/xinxinlx/mrx-agent

部署方式为 main 分支根目录直接发布（纯静态，无构建步骤）。更新代码后执行 `git push` 即可自动重新发布。

## 部署到自己的 GitHub Pages

1. 在 GitHub 新建仓库（如 `mrx-agent`），把本目录推送到 `main` 分支：

   ```bash
   git init -b main && git add -A && git commit -m "MRx Agent: multiplexed MRI analysis web app"
   git remote add origin https://github.com/<你的用户名>/mrx-agent.git
   git push -u origin main
   ```

2. 仓库 **Settings → Pages → Source** 选择 **Deploy from a branch**，分支选 `main`、目录 `/`，保存。
3. 约 1 分钟后访问 `https://<你的用户名>.github.io/mrx-agent/`。

## 数据格式

CSV，首行为表头，每行一个 ROI/体素：

```csv
id,x,y,NAA,Cr,Cho,mIn,Gln,Glu,GABA,GSH,Tau,NAAG,Lac,OEF,DBV,T2p,T2s,QSM,AWF,EWF,MWF,T2,T1,PD
ROI-1,42,30,4.1,3.9,3.8,3.6,4.2,5.1,0.7,0.7,1.6,0.5,2.6,28,4.9,55,39,2.1,42,28,10,120,1050,86
```

- 只需包含部分列即可分析，缺失指标自动降权
- 示例数据在 `samples/`，由 `node make_samples.js` 生成（合成轴位脑切片，64×64 mm、1 mm 网格、约 2500 个 ROI）：
  - `tumor_case.csv`：GBM + 瘤周水肿
  - `tumor_grading.csv`：少突胶质细胞瘤分级（OG-II / OG-III）
  - `meningioma_case.csv`：脑膜瘤 + 反应性水肿
  - `ms_case.csv`：MS 活动期 / 慢性活动性 / 慢性病灶
  - `healthy_control.csv`：健康对照（WM/GM/CSF）

## 测试

```bash
node test_engine.js
```

## 免责声明

参考值、组织状态谱与 TSI 权重是依据论文正文（含 Fig. 3–4 与 Extended Data Fig. 3）整理的近似实现，
论文的 Supplementary Method 9 分类器细节未公开，因此结果仅用于科研演示，不能替代临床诊断。
