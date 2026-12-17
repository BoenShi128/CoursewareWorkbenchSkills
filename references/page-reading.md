# PDF：逐页读取与双路复核

1. 先登记用户授权范围内所有相关课件。逐份列出 PDF 总页数，逐页读取原文字层。不要抽几页、仅摘目录、或把文件登记数当已读覆盖。
2. 运行 `python -X utf8 scripts/extract.py <任务目录>`。有图片、矢量绘图、无文字层或明显乱码的页走双路：两页一组生成 `work/page-evidence/<id>/pXXXX-YYYY.png`，每页有文件名或材料 ID 与页码，同时用 Windows 内置 OCR 从较清晰的**单页图**识别，生成同名 `-ocr.json`。另有每页 `page-XXXX.png` 供查细节。OCR 不对缩小后的拼图跑。原文字层仍在 `work/extracted/<id>.json`。
3. 逐组把**拼图和对应 OCR JSON 一起交给能看图的 AI**，并核对原文字层；不能只读 OCR 或只看一两张样图。小字、公式、图表、版式和识别冲突回看单页或放大原页局部，不拿 OCR 当最终答案。`empty` 意味着没有识别到文字，须看原页确认图中到底有什么。若工具对拼图二次缩放后看不清，改看单页，不用更大的多页拼图硬塞。
4. 每份 PDF 的每一页写入 `work/page-review.json`，页码用字符串，按原页顺序；`text` 为已核文字层，`dual` 为已核拼图和 OCR，`dual-detail` 为另外看了原页或局部。如有冲突填 `conflict: true` 并写采信依据。`note` 写这一页实际核对的内容或结论，不准批量填「已读」冒充检查。未识别、缺页、缺 OCR 或没有图像工具时别通过读取阶段；先说明缺项并解决。最终交付摘要按文件列覆盖和例外，不把原始材料摘录或整套拼图当正式学习包交付。

```json
{"files":[{"id":"slides","pages":[{"loc":"1","method":"text","note":"核对本章标题与术语定义。"},{"loc":"2","method":"dual-detail","conflict":true,"note":"OCR 丢失下标；回看原页图，核对转轴标签与方向。"}]}]}
```

Windows OCR 使用 `Windows.Media.Ocr` 本地接口，不需要打开截图软件。可先在 Windows PowerShell 5.1 运行：`powershell.exe -NoProfile -NonInteractive -File scripts/windows-ocr.ps1 -Probe`。确认 `selected` 是所需语言；未安装语言、非 Windows 或策略阻止时，要明确说明并停在缺项，不自动联网、不自行安装语言、不假装双路通过。DOCX 仍按段落与表格定位；公式或图片单独回看原件。
