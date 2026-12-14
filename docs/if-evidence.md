# IF 定量增强：文献依据与方法边界

检索日期：2026-11-30。范围：用于 BioQuant 方法选择的有限文献核查，不是系统综述。Parallel CLI 在当前环境不可用，本次通过内置 Web 搜索、出版社页面、PubMed 和可访问全文核对。下列“软件建议”是将文献原则落实为产品行为的判断，不等于原论文已验证 BioQuant。

## 证据与软件决策

| 来源 | 经核对的依据 | 对 BioQuant 的建议 |
|---|---|---|
| Waters JC. *Accuracy and precision in quantitative fluorescence microscopy*. J Cell Biol. 2009;185:1135–1148. [DOI:10.1083/jcb.200903097](https://doi.org/10.1083/jcb.200903097)；[出版社全文 PDF](https://rupress.org/jcb/article-pdf/185/7/1135/1906084/jcb_200903097.pdf) | 定量应保留信号与像素强度的线性关系；饱和会破坏定量；背景按对象像素数校正，邻近背景适合处理空间不均匀性。 | 强度基于原始数据；显示调整独立；原位深读取；报告饱和；背景扣除记录来源。 |
| Jost APT, Waters JC. *Designing a rigorous microscopy experiment: Validating methods and avoiding bias*. J Cell Biol. 2019;218:1452–1466. [DOI:10.1083/jcb.201812109](https://doi.org/10.1083/jcb.201812109)；[出版社全文](https://rupress.org/jcb/article/218/5/1452/120908/Designing-a-rigorous-microscopy-experiment) | 采集、分析与剔除规则需预先确定；使用已知样本/阳性阴性对照验证；自动分割仍须目视 QC。 | 参数锁定与记录；支持盲法；核掩膜、排除区和阈值预览；不把自动结果称为已验证。 |
| ImageJ 官方 *User Guide, Analyze → Set Measurements*. [官方说明](https://wsr.imagej.net/ij/docs/guide/146-30.html) | RawIntDen 为像素和；IntDen 为 Area × Mean；阈值 area fraction 是被选像素占 ROI 的比例。 | 导出指标含来源、单位、上下界；阈值内测量与全 ROI 测量分开。仅名称一致不构成与 ImageJ 等价验证。 |
| Manders EMM, Verbeek FJ, Aten JA. *Measurement of co-localization of objects in dual-colour confocal images*. J Microsc. 1993;169:375–382. [DOI:10.1111/j.1365-2818.1993.tb03313.x](https://doi.org/10.1111/j.1365-2818.1993.tb03313.x) | 原始方法给出两个方向的重叠系数，并研究背景、串色和噪声的影响。 | 分别报告 M1/M2；记录两个通道的阈值，不把面积重叠叫作强度 Manders。此次核对出版社摘要与书目信息，未声称完成全文细节审计。 |
| Dunn KW, Kamocka MM, McDonald JH. *A practical guide to evaluating colocalization in biological microscopy*. Am J Physiol Cell Physiol. 2011;300:C723–C742. [DOI:10.1152/ajpcell.00462.2010](https://doi.org/10.1152/ajpcell.00462.2010)；[作者机构全文 PDF](https://static.medicine.iupui.edu/obrien/digital%20pubs/Dunn%20-%20colocalization%20paper%202011.pdf) | PCC、M1/M2 回答不同问题；阈值影响 Manders；空间自相关使像素独立检验及单像素打乱失真；共定位不证明分子相互作用。 | 展示散点图/ROI/阈值；移除按固定 r 值自动判“强共定位”的通用结论；停用像素级 p 值与单像素置换 p 值。 |
| Costes SV, Daelemans D, Cho EH, Dobbin Z, Pavlakis G, Lockett S. *Automatic and quantitative measurement of protein-protein colocalization in live cells*. Biophys J. 2004;86:3993–4003. [DOI:10.1529/biophysj.103.038422](https://doi.org/10.1529/biophysj.103.038422)；[PubMed](https://pubmed.ncbi.nlm.nih.gov/15189895/) | 方法通过两个通道的相关结构确定自动阈值。此次核对 PubMed 摘要与书目信息；适用限制参照 Dunn 2011。 | “Costes 自动阈值”与“随机化显著性检验”分开命名。只有真正实现并验证相应算法才能使用该名称；Otsu 或打乱单像素不能冒称 Costes。 |
| McDonald JH, Dunn KW. *Statistical tests for measures of colocalization in biological microscopy*. J Microsc. 2013;252:295–302. [DOI:10.1111/jmi.12093](https://doi.org/10.1111/jmi.12093)；[出版社页面](https://onlinelibrary.wiley.com/doi/10.1111/jmi.12093) | 用多幅图像的系数评估变异；空间自相关破坏常规随机化；Manders 的随机期望与另一通道阳性占据率有关。 | 单图系数作为描述量；统计以独立实验单位汇总后的重复为基础；M1 高不能脱离对方阳性面积直接下结论。此次核对出版社摘要及公开索引文本。 |
| Lazic SE, Clarke-Williams CJ, Munafò MR. *What exactly is ‘N’ in cell culture and animal experiments?* PLoS Biol. 2018;16:e2005282. [DOI:10.1371/journal.pbio.2005282](https://doi.org/10.1371/journal.pbio.2005282)；[出版社全文](https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.2005282) | 实验单位与观察单位不同；细胞、切片、视野通常不自动增加独立重复数。 | 保留真实样本/实验单位 ID，同一样本多个视野先汇总；分组 n 不直接使用 ROI、细胞或像素数。真实 n 仍由实验设计决定。 |

## 计算契约

以下契约将上述方法原则转为明确的软件定义；符号 N 为排除区之外的有效 ROI 像素数，I 是选定原始通道值，b 为选定背景的每像素均值。

- 全 ROI 原始均值：`mean = sum(I) / N`。全 ROI 扣背景均值：`correctedMean = mean − b`。
- 背景校正总荧光：`CTCF = sum(I) − N × b`。这与 Waters 的背景校正式相符。CTCF 不把每个负像素截零；保留负结果以避免人为制造正信号。截零是另一项明确标注的派生处理。
- 正像素集合 P 应写清强度来源、阈值边界和背景模式，例如 `minThr <= I − b <= maxThr`。若使用截零或取整，必须记录并在预览与测量中一致。不能把阈值内平均强度称作全 ROI 的平均荧光。
- 阈值范围指标：`thresholdPercent = 100 × |P| / N`，`thresholdArea = |P| × pixelWidth × pixelHeight`；未标定时使用 px²。阈值集合为空时面积/像素和为 0，均值、最小值和最大值为 NA。另一个独立指标 `positivePercent` 使用集合 `Q = {I − b > 核阳性/背景扣除阈值}`，`positivePercent = 100 × |Q| / N`；`positiveArea` 是 Q 的物理面积（未标定时留空）。两套阈值分别导出，不能混用。
- 饱和比例应根据原始通道和实际检测器有效上限计算。只有文件位深信息时，可报告“达到文件最大值”的比例，不能保证检测器未提前饱和；12-bit 信号存于 16-bit 文件时需人工/元数据确认有效范围。
- Pearson r 使用选定像素对的协方差除以标准差乘积；任一通道方差为 0 时为 NA。它描述线性相关，不是阳性细胞百分比。
- 一种明确的阈值 Manders 定义：背景校正非负信号 `A_i=max(0,I_Ai−b_A)`、`B_i=max(0,I_Bi−b_B)`，`tM1 = sum(A_i × 1[A_i>T_A and B_i>T_B]) / sum(A_i × 1[A_i>T_A])`，tM2 交换 A/B。这是本软件可选择并应记录的阈值化约定；它与不筛选本通道分母的其他实现不同，需注明后再进行软件间比较。分母为 0 时为 NA。
- 分组汇总保留“每个实验单位的均值 → 组均值与 SD”两层结果。所有参数一致只是必要条件，无法补救不可比较的曝光、增益、染色批次或非线性处理。

## 结合当前代码的优先级

1. **首要：消除误导性结果。** 旧 `index.html` 线剖面共定位使用普通 Pearson t 检验、单像素打乱及固定 r 阈值判定，应改为描述性输出，且明确为沿线结果。第⑤页 CTCF 及按样本汇总原则可保留。
2. **首要：数据保真与测量语义。** 保留原位深；若暂不能支持，应明确拒绝，不能经 8-bit 显示转换后继续报告原始定量。区分“原始通道 / 扣背景来源”；帮助文本、预览和 CSV 统一。当前 `help.html` 将阈值指标一概叫“原始”需修订。
3. **本轮可落实：局部背景、QC 与可追溯输出。** 显示有效像素数、背景样本数、背景均值/SD、饱和、空掩膜、重叠 ROI 和参数混用提示；记录通道、标定、阈值、背景和方法版本。局部背景仍需人工确认没有真实目标信号。
4. **后续扩展：高级对象分析。** 核/胞质分区、粘连核拆分、点状斑点、原位多通道及 Z-stack 分析应使用专门数据与人工标注验证；不可仅靠增加一个菜单就称为科研验证完成。

## 检索与验证限制

BioQuant 0.2.0 已落实多背景区、二维 ROI 共定位、阈值语义统一、质量提示、条件分层和方法参数导出；旧版沿线 p 值与自动强弱判定已移除。原位 16 位 / OME / Z-stack 和高级细胞分割未在本版实现。软件内使用说明给出实际采用的公式和限制。

验证包含 22 项数值/边界测试，以及 Edge 和打包后的 Windows Electron 界面流程。使用已知 4×2 合成图验证两个独立背景（A=5、B=10）、Pearson r=√0.5、tM1=35/60、tM2=40/70、双阳面积 25%；同时检查导出、v1→v2 迁移、项目重载、分组 n 和无效输入拒测。打包文件与源码进行内容核对。便携 exe 已观察到成功解包并显示 BioQuant 窗口，且从该 exe 提取的 app.asar 与通过完整界面流程测试的 win-unpacked 构建哈希一致。便携启动器不能传递 Playwright 注入参数，直接驱动该启动器的尝试超时；完整自动化流程是在 win-unpacked/BioQuant.exe 上通过的。这些检查不等于真实样本的方法学验证。

本次未进行穷尽性检索，也未对所有论文进行逐段全文审读或独立的撤稿/勘误数据库检索。核对到的出版社/索引页面未显示撤稿标签。方法契约需通过合成图、边界条件及真实图像人工/参考软件对照验证；文献依据不能替代 BioQuant 自身验证。

检索工作使用了本地 research-lookup 技能中的证据溯源规则。软件流程来源（不是 IF 算法有效性证据）：Kassis T, Agarwal V, He Y, Patel D, Brueckner AM. *Scientific Agent Skills: A Library of Procedural Knowledge for Research Agents*. 2026. [arXiv:2609.00065](https://arxiv.org/abs/2609.00065)。已核对 arXiv 当前记录，未作为同行评议方法学文献使用。
