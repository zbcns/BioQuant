# 四标五色 IF：文献依据、数据要求与计算定义

核查日期：2026-11-30。范围：支持 BioQuant 0.3.0 多通道方法选择的有限核查，不是系统综述。延续 [原 IF 方法文献说明](if-evidence.md) 的证据溯源规则；Parallel CLI 在当前环境不可用，本轮使用内置 Web 检索和出版社 / PubMed 页面。文献原则与本软件的实现选择分别列出，不能据此称 BioQuant 已获得实验或临床验证。

## 多色分析应保留哪些数据

四个标记加一个核染色应保存为五个独立采集通道。BioQuant 将每路灰度像素和显示颜色分开存储，逐通道记录名称、源文件、位深、满量程、背景、阳性阈值及显示范围。颜色是显示属性，调色、显示拉伸或隐藏通道不改变测量数值。8 位通道的文件满量程为 255，16 位为 65535；12 位数据存入 16 位文件时，文件最大值仍不代表真实检测器饱和上限，应按实际采集设置解释。

彩色 merge 只作参考预览。以下是信号模型推论，而非某篇文献直接验证的 BioQuant 功能：若五路原始强度被混合为一个 RGB 像素，通常只有三个观测量而有五个未知量；伪彩、截顶、非线性显示和压缩还会进一步丢失信息。因此一般无法从一张 RGB merge 唯一恢复五路原始信号，任意把红、绿、蓝成分命名为五个标记不能解决这一问题。

真正的光谱解混需要保留足够的原始光谱观测及相应单染参考 / 光谱响应信息。独立灰度文件可能已经是仪器完成解混后的输出，也可能仍有串色；文件数达到五张并不证明信号已分离。BioQuant 本版接收独立通道做定量，不执行光谱解混，也不从 merge 猜测标记信号。

## 本轮核对的多标记方法来源

| 来源与核查范围 | 支持的方法原则 | 对 BioQuant 的实施选择 |
|---|---|---|
| Taube JM, Sunshine JC, Angelo M, et al. *Society for Immunotherapy of Cancer: updates and best practices for multiplex immunohistochemistry (IHC) and immunofluorescence (IF) image analysis and data sharing*. J Immunother Cancer. 2025;13:e008875. [DOI](https://doi.org/10.1136/jitc-2024-008875)；[官方全文 PDF](https://jitc.bmj.com/content/jitc/13/1/e008875.full.pdf)。核对全文中的光谱分离、分割、配准和算法验证部分。 | 像素分析与细胞分割回答不同问题；核、胞质和膜的定量依赖正确分区；多轮图像须核对配准，算法输出需验证。 | 将像素同时阳性与逐核标记组合分开导出；只报告核掩膜内均值，不自动作全细胞类型判定；记录通道来源和参数。 |
| Laberiano-Fernández C, Hernández-Ruiz S, Rojas F, Parra ER. *Best Practices for Technical Reproducibility Assessment of Multiplex Immunofluorescence*. Front Mol Biosci. 2021;8:660202. [DOI](https://doi.org/10.3389/fmolb.2021.660202)；[官方全文](https://www.frontiersin.org/journals/molecular-biosciences/articles/10.3389/fmolb.2021.660202/full)。核对控制样本、串色与光谱库部分。 | 多色方案应与单染及阳性 / 阴性对照核对；串色、自发荧光和荧光体的单染参考影响信号分离。 | 每通道独立设置背景与阈值，导出采集记录；不把背景扣除或颜色拆分冒称光谱解混。 |
| Taube JM, Akturk G, Angelo M, et al. *The Society for Immunotherapy of Cancer statement on best practices for multiplex immunohistochemistry (IHC) and immunofluorescence (IF) staining and validation*. J Immunother Cancer. 2020;8:e000155. [DOI](https://doi.org/10.1136/jitc-2019-000155)；[PubMed](https://pubmed.ncbi.nlm.nih.gov/32414858/)。本轮核对书目、摘要与出版社索引信息，未声称全文逐段审读；存在 [corr1 更正](https://doi.org/10.1136/jitc-2019-000155corr1)，引用时应随原文核对。 | 多标记染色和标记特异性需要验证，不能仅由图像分析软件保证。 | 默认通道名称 / 阈值只作操作示例；正式实验需填写真实标记和依据。 |
| Lin JR, Izar B, Wang S, et al. *Highly multiplexed immunofluorescence imaging of human tissues and tumors using t-CyCIF and conventional optical microscopes*. eLife. 2018;7:e31657. [DOI](https://doi.org/10.7554/eLife.31657)；[作者实验室数据页](https://www.cycif.org/data/lin-elife-2018/)。核对正式摘要、书目和作者数据说明；全文站点存在访问挑战，未声称完成全文审读。 | 高维组织成像将同一样本多路测量组织为多通道数据。 | 第⑤页以独立通道数据结构处理五色与更多通道，显示 merge 不作为定量来源。软件不是 t-CyCIF 的完整采集 / 配准流程。 |

背景校正、线性范围和饱和继续依据 [Waters 2009](https://doi.org/10.1083/jcb.200903097) 及 [Jost & Waters 2019](https://doi.org/10.1083/jcb.201812109)；Pearson / Manders 的含义和空间自相关限制依据 [Dunn et al. 2011](https://doi.org/10.1152/ajpcell.00462.2010)。实验单位与样本 n 依据 [Lazic et al. 2018](https://doi.org/10.1371/journal.pbio.2005282)。这些来源的核查记录见原 IF 文献说明。

## 本版计算契约

所有计算使用独立平面的导入强度，坐标为共同像素网格；ROI 内排除粉色区域后的像素数记为 N。图像尺寸相同不等于已经配准，软件不执行自动配准或重采样。多个背景区按有效像素合并去重，分别在每个通道求背景均值 b 和样本 SD。

- 全 ROI 原始均值为 `ΣI / N`；扣背景均值为 `ΣI / N − b`；`CTCF = ΣI − N×b`，保留负值。
- 阈值范围使用用户选定的原始或扣背景来源，包含 MinThr / MaxThr 两端。全 ROI 强度和与阈值内强度和分别导出；显示范围不作为测量阈值。阈值采用通道原位深数值，16 位数据不先除以 257 压成 8 位。
- 逐通道阳性像素使用严格 `I−b > T`。多通道像素组合是所选每一路同时满足自身阈值的 AND，分母为全部有效 ROI 像素；它不等于多阳性细胞百分比。
- 每一通道对的 Pearson 使用全有效 ROI 未截零的扣背景强度。任一通道恒定时为 NA。五个通道共有 `5×4/2 = 10` 个无序通道对，通道编号 4 / 5 与前三路使用相同算法。
- `tM1 = Σ[A_i×1(A_i>T_A 且 B_i>T_B)] / Σ[A_i×1(A_i>T_A)]`，tM2 交换 A/B。A/B 表示非负扣背景信号，阈值严格 `>`，零分母为 NA。不同软件可能采用不同分母约定，跨软件比较需核对定义。
- 核对象由所选核通道的阈值、8 邻域连通域、像素面积范围及边界规则检测。每个核在同一核掩膜内分别计算各标记的原始 / 扣背景均值；核内均值严格大于该标记阈值才记阳性。
- 四个标记的核内二进制状态形成 `2^4 = 16` 个互斥组合，包括全阴性；组合顺序随所选标记列表导出。`A+ B− C+ D−` 不是“至少 A、C 阳性”的同义词。软件报告核内标记组合，不自动等同于全细胞共表达或某种细胞类型。
- 统计先对同一样本、同通道 / 组合及同分析条件的 ROI / 视野等权平均，再算生物学样本的均值、SD、SEM。n=1 不估算 SD / SEM。图像、核和像素数不自动增加生物学 n。

## 四标五色的实际输入和解释边界

应将同一视野的五个独立灰度文件导入同一个视野，而不是当成五个生物学样本。给每个通道填写真实的标记 / 染料名称，并指定哪一路用于核检测。为同一样本的不同视野保留相同的真实样本 ID。不同标记的原始强度不宜直接比较为蛋白表达量高低，因为抗体、染料、曝光、检测效率和动态范围不同。

核内测量对膜或胞质标记可能漏掉主要信号。若研究问题是这些标记的全细胞阳性率，应使用经过验证的全细胞 / 膜 / 胞质分割和参考标注；本版的连通域核检测不能替代该步骤。相邻细胞、厚切片重叠和未拆分的粘连核也可能造成组合阳性假象。

v3 项目保存独立通道、显示与测量设置、背景、选区及结果，可读取旧 v1 / v2。旧 RGB 数据最多保留其原有 RGB 信息，迁移不会创造缺失的第五通道；历史结果保留方法版本，正式五色分析应重新导入原始独立通道并测量。

本轮不实现从 RGB merge 还原五通道、光谱解混、自动配准、复杂粘连细胞拆分或临床细胞类型分类。多页 / OME-TIFF、CZI、ND2、LIF、Z 堆栈仍需先在原采集软件中导出相应独立平面。

## 验证与检索限制

软件应以超过三通道的合成图验证第 4 / 5 通道参与计算、原位深数值、独立阈值、全部通道对、组合掩膜、逐核互斥组合以及导出 / 项目恢复。数值和交互测试通过仍不能替代用真实四标五色实验图、人工标注和参考软件做方法学验证。文献核查没有穷尽所有撤稿 / 勘误数据库；2020 SITC 的可见更正已列出，其他所读页面未见撤稿标识。

检索流程采用 research-lookup 的溯源规则，流程出处（非 IF 有效性证据）记录在 [原 IF 文献说明](if-evidence.md) 中。

## v0.4.0 新增方法依据与实现边界

| 来源 | 方法原则 | BioQuant 0.4.0 实现与限制 |
|---|---|---|
| Bankhead et al., *Scientific Reports* 2017 (`10.1038/s41598-017-17204-5`, QuPath) | 核优先分割后按指定距离向外扩展，将核外区域近似为胞质环并分区室（核 / 胞质 / 全细胞）提取均值。 | 支持 0–200 px 欧氏距离核周扩展（最近核分配，不跨越其他核），逐标记可选核 / 胞质环 / 全细胞区室。属于几何近似，不等同于真实膜分割。 |
| Stirling et al., *BMC Bioinformatics* 2021 (`10.1186/s12859-021-04344-9`, CellProfiler 4) | 缺乏清晰膜染色时，以核为一级对象经距离扩展构造二级细胞对象与胞质环。 | 逐核导出同时保留 `nucleusMean`、`cytoplasmMean`、`cellMean` 及判定所用的 `compartment`。 |
| Malpica et al., *Cytometry* 1997 (`10.1002/(SICI)1097-0320(19970801)28:4<289::AID-CYTO3>3.0.CO;2-7`); Felzenszwalb & Huttenlocher, *Theory of Computing* 2012 (`10.4086/toc.2012.v008a019`) | 在精确欧氏距离变换的局部极大值上构造标记分水岭，用于拆分粘连核并控制最小种子间距。 | 可选开启粘连核拆分，种子最小间距可调（1–500 px），并在画布上以黄线标注拆分边界供人工复核。 |
| Welch (1947, 1951); Holm (1979); Lazic et al. (2018) | 以独立生物学样本均值为统计单位，避免以像素或细胞核作为伪重复；不等方差下使用 Welch t / Welch ANOVA 及 Holm 多重校正。 | 仅在同一通道且同一分析条件（Condition ID 一致）下执行组间检验，每组 n < 2 时不输出伪 p 值。 |

