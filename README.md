# BioQuant 0.6.0

BioQuant is an offline Windows application for immunofluorescence images, Western blots and qPCR data. The interface and [user guide](app/help.html) are in Chinese. Analysis runs locally without an account.

[Windows x64 免费下载](https://github.com/zbcns/BioQuant/releases/download/v0.6.0/BioQuant-0.6.0-Windows.exe) · [中文使用说明](#中文使用说明)

## Download for Windows x64

Download `BioQuant-0.6.0-Windows.exe` and `BioQuant-0.6.0-SHA256SUMS.txt` from the [0.6.0 release](https://github.com/zbcns/BioQuant/releases/tag/v0.6.0). The portable executable is unsigned. In PowerShell, run `Get-FileHash .\BioQuant-0.6.0-Windows.exe -Algorithm SHA256` and compare the result with the checksum file.

Save projects manually. Export important projects to JSON before upgrading, switching computers or clearing local application data.

## What's new in 0.6.0

This free offline release keeps the existing project format, analysis methods and GPL-3.0-only license. All included tools work without registration or activation.

- Find recent projects below the analysis tools. Open **本地项目 → 只读预览** to inspect a saved project without replacing work in progress. The preview is shortened. Use **导出完整 JSON** for a full backup.
- Opening the Windows app again brings the running window to the front. The desktop session blocks HTTP, HTTPS and WebSocket requests. Scripts and TIFF decoders load from local files.
- [Version 0.5.0](https://github.com/zbcns/BioQuant/releases/tag/v0.5.0) remains available. Keep a JSON backup of important work when upgrading.

## Analysis and project tools

- Save, search and restore projects locally. Reopen older merged-image projects when they contain a usable image.
- Review qPCR data by sample, import CFX96 text tables and export results as CSV or HTML. The long-table format groups technical replicates by sample ID and gene within each group.
- Reuse regions of interest across paired Western blot images and arrange labeled strips for PNG export.
- Export qPCR and Western blot tables as Prism Column XML (`.pzfx`). Tests cover XML structure and synthetic templates. Compatibility inside GraphPad Prism remains unverified.

## Run from source

On Windows x64, install Node.js 22.12 or newer with npm. From the repository root, run the following commands.

```sh
npm ci
npm start
```

For a browser preview, open [app/index.html](app/index.html) with the rest of the `app` directory intact. To build the portable Windows executable, run `npm run build`. Installing dependencies and building the app may require internet access. Image analysis runs locally.

## Measuring a line profile

1. In **荧光共定位**, open a merged image and check the detected colors. You can sample a reference color from the image.
2. Choose **分析线**, draw a line and extract the intensity profiles. Export the marked image and the unsmoothed values as a CSV file.
3. For measurements over a region, use **合并图定量** to draw regions of interest, set background corrections for RGB measurements and exclude annotations. Reuse the same sample ID for different fields from one biological sample.

**Interpretation.** Display colors in a merged image cannot reliably recover the original fluorescence channels or establish biological colocalization. Supported 16-bit TIFF inputs retain their RGB values for measurement. Annotated PNG exports use an 8-bit preview.

## Tests and contributions

With Microsoft Edge installed, run `npm test` for image decoding, region measurements, sample aggregation, qPCR calculations and exports. Run `npm run test:suite` for browser checks of project recovery, plotting and file exports. After `npm run build`, run `npm run test:release` to compare the packaged application code with the source and check the unpacked Windows app. Check changes against synthetic inputs with known expected values. Software tests alone cannot establish scientific validity for an experiment.

When reporting an issue, include the software version, steps to reproduce it, expected behavior and actual behavior. Use synthetic examples and keep identifiable samples, unpublished images and saved lab projects out of public issues and pull requests.

## License

Copyright © 2026 ZBCNS. BioQuant's original code is licensed under the [GNU General Public License, version 3 only](LICENSE) (GPL-3.0-only). The embedded image libraries retain their [third-party notices](app/THIRD_PARTY_NOTICES.txt).

## 中文使用说明

Windows x64 离线科研工作台。前往 [0.6.0 发布页](https://github.com/zbcns/BioQuant/releases/tag/v0.6.0) 下载便携版和 SHA-256 校验文件。程序未做代码签名。请手动保存项目，升级前先导出 JSON 备份。详见[使用说明](app/help.html)。

首次使用源码时，在项目根目录运行 `npm ci` 安装依赖，然后运行 `npm start`。浏览器可直接打开 `app/index.html`，需保留同目录脚本。

## 0.6.0 免费版更新

- 全部内置功能可离线使用，无需注册、登录或激活。沿用 0.5.0 的项目格式和分析方法。
- 最近项目移至分析工具下方。在「本地项目」点击「只读预览」，可先查看已保存的数据摘要，不会覆盖当前编辑内容。点「导出完整 JSON」可以备份全部项目内容。
- 再次启动桌面程序会回到已有窗口。脚本和 TIFF 解码器从本地加载，桌面程序阻止页面发出 HTTP、HTTPS 和 WebSocket 请求。
- [0.5.0 旧版](https://github.com/zbcns/BioQuant/releases/tag/v0.5.0) 仍可下载。升级前请手动保存项目并导出 JSON 备份。

## 功能概览

- 将相近功能归入 qPCR、WB、免疫荧光、图表与记录。工作台展示最近项目。无需账户。
- 使用 IndexedDB 保存各工具的独立项目。支持文件夹、搜索、重命名、移动、回收站、恢复、另存副本及 JSON 备份。不会自动保存。启动新项目或导入同类型项目前请先保存当前数据。
- 相对定量支持成对表、长表及旧矩阵，区分技术孔和生物学重复。输出逐样本 ΔCt、ΔΔCt、RQ、百分比、SD / SEM 和基于 ΔCt 的双侧 Welch 检验。比较未做多重校正。
- 绝对定量支持按孔稀释倍数、独立样本 ID、标准曲线、偏差表、范围标识、组均值、log10 及对照归一化。Studio 支持 96 / 384 孔位、CFX96 导出文本表、扩增曲线查看、模拟数据及 QC 汇总。不解析仪器专有二进制文件。
- WB 支持统一或跨图复制 ROI、同泳道内参归一化、分组统计、连续条带送往排版。排版页支持重排、标签、字号、图框、透明背景与多倍率 PNG。
- qPCR 支持 CSV、SVG、PNG、HTML 报告和 Prism 数据表。WB 相对表达量与分组结果支持 CSV、SVG 和 Prism。直接写出的 .pzfx 是 Column 数据表。已有 Prism 图形可通过「套用 Prism 模板」填入结构匹配的 .pzfx 副本。依据 [GraphPad 文件集成说明](https://www.graphpad.com/support/faq/prism-integrated-saves-prism-files-instruments/) 与 [pzfx 表结构](https://rdrr.io/cran/pzfx/src/R/write_pzfx.R) 设计。已做 XML 结构和模拟模板测试，未在 GraphPad Prism 内验证。
- 孔板日程用于规格、数量、备注与自定时间记录。此版不提供病毒用量、感染性滴度、空斑或培养配方计算。
- 原 ③ 对应荧光共定位，⑤ 对应 IF 合并图定量。IF 合并图的 v1 至 v4 项目可由原入口或全局入口打开，格式限制见下文。

## 第③页：自动识别合并图中的颜色

1. 进入“③ 免疫荧光共定位”，导入一张合并图。默认“自动识别可见颜色”，状态会显示文件名与识别结果。
2. 核对自动生成的颜色名称、色块和预览。最多列出 6 种主要可见颜色；灰白像素、很暗或面积很小的颜色可能不被列入，不能把自动名称当作抗体身份。
3. 选择“分析线”，在图上拖一条直线，再提取沿线分布。曲线和 CSV 对应识别到的显示颜色，显示平滑不改变测量数据。
4. 如需查看合并文件的 R / G / B 数值，切换为“RGB 分量”模式；该模式的相关系数只是所画线上的描述性结果。

### 四个颜色通道一起绘图

“多序列折线 / 强度对比图”默认开启“自动同步当前剖面的全部通道”。画分析线并提取沿线分布后，四、五或六个启用通道会一起进入图表，沿用通道名称和颜色。状态会显示总通道数、实际绘制的曲线数及采样点数。初始图表为空，只有点击“四通道示例”才加载演示数据。

每条曲线都有“绘图”开关，可单独隐藏，并可修改曲线名称和颜色；这些设置只影响绘图，不改变 IF 分析数据。图例使用各条曲线的通道名称，导出的 PNG 包含当前可见曲线及开启的图例。

也可粘贴自己的数据：第一列为 X，其余每列为一条 Y 曲线。手动编辑后自动同步会暂停，点击“解析并绘图”更新；若表格缺列、存在空单元格或无效数值，会提示位置并保留先前图表，不补零或静默丢列。要重新使用 IF 结果，点击“从当前剖面导入”恢复全部通道的自动同步。

### 导出参考样式与组别标题

默认采用白底、实线曲线和英文坐标，只画左侧与下方的黑色坐标轴及刻度，不画上 / 右边框和网格。横坐标初始为 `Distance_(pixels)`，按有效标尺标定后为 `Distance_(µm)`；纵坐标初始为 `Fluorescence Intensity`。坐标文字仍可自行编辑。

在“组别 / 图标题”填写 `BA`、`Control` 或其他组别，名称会显示在图顶；初始为空，留空时不显示标题。组别标题与通道图例分别设置，不会把各通道名称替换成组别。自定义组别在重新提取或更新结果后保留。图例默认放在图右侧，也可选择下方；各通道名称较长时会折行，导出保留当前设置。窄窗口会缩小预览，PNG 保持完整布局并以双倍像素导出。

### 修改横纵坐标内容、范围和位置

展开“坐标内容、范围与标题位置”，直接编辑横、纵坐标标题和单位，例如“距离（µm）”和“荧光强度（a.u.）”；清空内容可隐藏相应标题。自定义内容会保留，重新提取剖面或更新通道结果不会将其覆盖。修改单位文字不会换算数值，单位应与实际标尺校准一致。横纵轴最小值、最大值留空时自动取值；填写数值只改变图表的显示范围，不修改原始测量或 CSV 数值。

横标题“左右 %”从 0% 靠左到 100% 靠右，“向下间距”可设 20–100 像素；纵标题“上下 %”从 0% 靠下到 100% 靠上，“向左间距”可设 30–120 像素。PNG 会保存当前标题、位置及显示范围。“恢复默认坐标”会恢复默认标题、位置和自动范围。

### 保存带 ROI 分析线的图片

在第③页原图上画好分析线后，点击“保存带 ROI 线的原图”，即可导出原始尺寸的带标注 PNG，无需先提取剖面。图片包含青色 ROI 线、端点和标签，也会保留已画的标尺线与当前背景框。分析预览缩小时，导出仍使用导入图的原始宽高；未画有效 ROI 或清除分析线后，按钮不可用。

标注 PNG 使用 8 位显示颜色，不改变源图或测量数据。16 位 TIFF 的标注 PNG 同样使用显示用 8 位 RGB，不能作为原始 16 位强度文件。

### 红色和紫色只显示为一项时

点击“红色＋紫色校正”，重设红紫相关候选，建立红色、紫色两个手动参考候选，并保留其他颜色。然后在红色一行点击“图中取色”，在原图中点击一个有代表性的红色像素；再在紫色一行取紫色像素。核对颜色列表、每行的“匹配 N 像素”和预览，再绘制分析线。需要补充颜色时，用“增加颜色”逐项取色。

“匹配 0 像素”表示当前参考色和筛选条件没有匹配到像素，不表示已识别出第二路信号。仅把“洋红色”改名为“紫色”也不会拆分区域。取色应避开白色、灰色、黑色、标尺和混色边缘；图中已显示为同一色相的信号不能靠更改名称分开。

在手动校正后调整色相容差、最低饱和度或最低亮度，会保留当前参考色并重新分类。点击“重新识别颜色”、切换模式或导入新图，会重新生成列表，清除手动取色定义。CSV 记录自动 / 手动来源、参考颜色、匹配像素和取色位置 / RGB，便于复核。

自动颜色识别按显示色相进行互斥分类，不恢复原始荧光通道。在该模式下不输出 Pearson / Manders 或重叠热图，以免将分类规则造成的关系解释为生物学共定位。合并图中的黄色、洋红等也可能由混色产生，不能据此直接判定多个蛋白共表达。第⑤页的合并图面积 / 强度流程保持原有用途。

## 合并图分析

1. 进入第⑤页，点击“导入合并 IF 图”，选择 8 位 PNG、JPEG，或单页无符号 8 / 16 位 RGB / 灰度 TIFF。每张图作为一个视野；导入成功后会显示文件名、尺寸和图片。
2. 填写真实生物学样本 ID、组别及采集 / 导出条件。同一样本的不同视野使用相同 ID。
3. 选择分析模式：
   - **RGB 分量强度**：测量合并文件中的红 R、绿 G、蓝 B 数值，报告均值、扣背景均值、CTCF、阳性面积等。
   - **可见颜色区域**：按图中显示的颜色分类。默认五种颜色，可改颜色名称、目标颜色、色相容差、最低饱和度和最低亮度；报告每种颜色的面积、面积百分比及颜色内平均显示亮度。
4. 导入后默认 ROI 为整图。首次手绘 ROI 会替换默认整图范围，后续手绘再追加。只研究一块组织时，重新圈 ROI；规则区域用矩形拖动，不规则区域用多边形逐点点击，点回起点或按 Enter 闭合，Esc 取消。
5. RGB 模式需要扣背景时，添加邻近背景区，并为需要扣背景的 RGB 分量选择“背景选区均值”。颜色区域模式使用颜色 / 饱和度 / 亮度筛选，不套用 RGB 的背景扣除或 CTCF。
6. 用排除区去掉标尺、文字或伪影，检查预览与选区后测量。导出 CSV、样本 / 分组结果与方法参数，保存项目以继续分析。

详细说明见 [合并图使用指南](docs/if-merged-guide.md) 和 app 内“使用说明”。

支持的 16 位 TIFF 保留原始 RGB 数值，预览按文件满量程缩放到显示 RGB；颜色区域分析使用该显示图。高位深 PNG 不会静默转为 8 位；多页 / OME / BigTIFF 等不支持的文件会给出明确提示。灰度合并图会复制为三个相同 RGB 分量，并标明其来源。

## ROI、背景与两类结果

ROI 是参与统计的范围。统计组织阳性面积时，ROI 内的阳性和阴性部分都应保留，不能只圈最亮的部分。整图 ROI 会把图像空白也纳入面积分母，需要时沿组织边界重画 ROI。

背景区用于估计图像底色，不必与 ROI 一样大。RGB 模式按各分量分别计算背景均值；`扣背景均值 = ROI 原始均值 − 背景均值`，`CTCF = ROI 原始像素和 − 有效像素数 × 背景均值`。负值保留。仅画背景区并不代表已经启用扣背景，需核对背景模式。

可见颜色区域按 HSV 色相与目标色匹配：满足最低饱和度 / 亮度、且位于容差内的像素分配给最近的一个目标色。每个像素最多属于一种显示颜色；未匹配、低饱和或低亮度像素不属于任何颜色类别。颜色面积百分比的分母是 ROI 内排除区之外的全部有效像素。颜色内显示亮度使用 `V = max(R,G,B)`，未匹配时平均值留空。

四标五色 merge 可以统计五种可见颜色，但这些颜色类别不等于恢复五路原始标记。RGB 分量也来自合并文件，可能受调色、显示拉伸、饱和与 JPEG 压缩影响；结果应按导入图像的颜色 / 强度描述。软件不将可见颜色重叠解释为蛋白共表达或细胞类型。

## 项目与统计

v4 项目保存合并图、选区、颜色 / RGB 设置和分析结果。旧 v1 / v2 项目可从已保存 RGB 图像恢复；旧 v3 项目优先读取其合并参考图。只有独立灰度平面且没有保存合并图的旧项目，会明确提示缺少本流程所需的合并图，不将它伪装成原有 merge。

同一样本、同分析模式 / 对象及同分析条件的 ROI / 视野先等权平均，再以真实生物学样本为 n 计算组均值和样本 SD / SEM。n=1 不估计 SD / SEM。面积 / 像素和视野数不自动增加生物学 n。

这是开发预览版。计算与界面检查不能代替真实实验图、人工圈选及参考软件的方法学对照。使用一致的采集和图片导出设置，才有条件比较不同组的合并图结果。所有分析在本地进行。

## 开发与构建

- `npm test`：数值、图像读取与边界条件检查。
- `npm run test:suite` 在 Edge 中检查项目保存、恢复、分析和导出。构建后运行 `npm run test:release` 可核对应用代码并检查解包后的 Windows 程序。
- 界面检查入口以 `package.json` 中脚本为准；设置 `BIOQUANT_BROWSER=1` 可使用 Edge 无头模式。
- 原生界面检查的 `BIOQUANT_EXE` 应指向 `dist/win-unpacked/BioQuant.exe`；便携自解压启动器不传递 Playwright 注入参数。
- `npm run build`：构建 Windows x64 便携版，生成 `dist/BioQuant-0.6.0-Windows.exe`。首次构建时可能需要联网获取打包工具。

基础方法依据见 [IF 文献说明](docs/if-evidence.md)。多通道旧版的 [方法记录](docs/if-multiplex-evidence.md) 为历史文档，不是 0.4.1 合并图流程的操作说明。第三方 TIFF / 压缩库沿用原 HTML 内嵌版本与许可证声明。
