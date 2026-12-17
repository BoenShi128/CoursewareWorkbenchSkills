# 课件工坊资源索引

路径以 Skill 根目录为准。日常制作先按 `SKILL.md` 选用途，再读当前阶段需要的文档。网页资源由构建器加载，维护页面时再查下面的源码表。

## 按任务查阅

| 当前任务 | 阅读顺序 |
| --- | --- |
| 只生成或预填需求问卷 | [生成需求问卷模板](runtime.md#生成需求问卷模板)。运行 `task.cjs request` 后交付问卷，收到填好的提示词再进入相应用途。 |
| 互动复习 | 先看[任务命令](runtime.md)，读取材料后按[课程数据约定](data-contract.md#2-课程内容)写 `work/review-interactive.json`。选了速成讲才读[速成讲规范](quick-lecture.md)。题源和授权按 `SKILL.md`。 |
| 重点速览或独立刷题 | 先看[任务命令](runtime.md)，再按[课程数据约定](data-contract.md#2-课程内容)写 `work/review-summary.json` 或 `work/quiz.json`。 |
| 实验指导 | 先看[任务命令](runtime.md)，再按[课程数据约定](data-contract.md#2-课程内容)写 `work/lab.json`。生成或续接 `lab-steps.md` 时查[实验带做](lab-guide.md)；制作实验报告时走报告分支。 |
| 实验报告 | 先看[实验数据与报告](report.md)，确定版式后按[任务命令](runtime.md)登记 ZIP 或其他材料。写报告用该指南的报告数据约定。 |
| 查看或修复进度 | 先看[任务命令](runtime.md)里的 `advance`、`repair` 及实时面板说明。排查浏览器自动更新时查[进度面板实现](web-runtime.md#进度面板)。 |

按当前阶段补读以下资料：

- 遇到 PDF 才读[逐页读取与双路复核](page-reading.md)。读材料和校对正文时查[内容、来源与中文校对](content.md)。
- 需要写图解、MathML 或实验代码框时读[图解和手册代码框](teaching-visuals.md)。排查具体字段类型或校验报错时查[JSON Schema](stage-1-contract.schema.json)及对应数据约定。
- 处理旧存档或维护存档功能时查[学习存档契约](data-contract.md#3-学习存档先验再预览最后替换)及[刷题存档](web-runtime.md#刷题存档)。
- 实际产物检查通过后按[统一交付格式](delivery.md)汇报。

## 脚本入口

| 脚本 | 何时使用 |
| --- | --- |
| `scripts/task.cjs` | 正常入口。`request` 生成问卷，`from-questionnaire` 转任务配置，`route` 确认用途，`init` 初始化，`advance` 推进或补材料，`repair` 重建查看文件。参数见[任务命令](runtime.md)。 |
| `scripts/extract.py` | 登记后运行。输出材料清单、摘录和适用的 PDF 证据。报告补材料的用法见[报告规范](report.md)。 |
| `scripts/build.cjs` | 正式任务由 `task.cjs` 按阶段调用。直接构建单页、发布状态或维护资源映射时查此文件。 |
| `scripts/lab-guide.cjs` | 正式实验任务自动生成 `lab-steps.md`。需要单独生成步骤单时见[实验带做](lab-guide.md)。 |
| `scripts/pdf_evidence.py` | 提取器调用的 PDF 图像和 OCR 证据模块。排查证据生成时才查看。 |
| `scripts/windows-ocr.ps1` | PDF 模块调用的 Windows OCR 脚本。排查识别语言时可按[PDF 指南](page-reading.md)执行 `-Probe`。 |

## 页面与报告资源

表内文件名相对于左列目录。维护时从目标文件开始，按构建关系向下查；`scripts/build.cjs` 的 `pages`、`render()` 和 `buildRequest()` 是实际加载顺序。模板里的 `BUILD` 注释标记插入位置。

| 目录 | 文件及职责 |
| --- | --- |
| `assets/request/` | `template.html` 含问卷布局、表单和提示词生成，`nav-items.html` 定义用途快捷入口。 |
| `assets/review/` | `interactive.template.html`、`interactive.css`、`interactive.js` 对应互动复习；`summary.template.html`、`summary.css`、`summary.js` 对应重点速览；`content.js` 渲染两页共用的公式等内容。 |
| `assets/lab/` | `template.html`、`lab.css` 对应实验指导布局；`lab.js` 管步骤、记录、附件和 ZIP；`nav-items.html` 定义顶部入口。报告问卷由构建器复用需求问卷模板。 |
| `assets/progress/` | `template.html`、`progress.css` 对应面板布局；`progress.js` 渲染状态和轮询；`run-links.js` 校验状态链接；`nav-items.html` 和 `channel-badge.html` 管顶部入口及同步状态位置。 |
| `assets/quiz/` | `template.html` 定义独立刷题布局，`quiz.js` 管题目组卷、作答和练习记录。 |
| `assets/report/` | Word 用 `cdu-course-report.docx`，LaTeX 用 `research-layout-sample.tex`。按已选版式取一个，制作方法见[报告规范](report.md)。 |

| `assets/shared/` 中的文件 | 何时检查 |
| --- | --- |
| `shell.html`、`common.js`、`schema-check.js` | 学习页／进度页外壳、运行时公用函数和结构校验。问卷有独立外壳。 |
| `base.css`、`layout.css` | 实验指导、重点速览、独立刷题和进度页共用的基础样式及布局。 |
| `workbench.css`、`workbench-brand.html`、`workbench-header.html`、`workbench-nav.html`、`workbench-nav.js` | 统一主题、品牌、顶栏及响应式导航。问卷直接从自己的模板组装顶栏。 |
| `study-header.html`、`study.js` | 重点速览和独立刷题的简版页头；`study.js` 供实验指导、互动复习和重点速览使用。 |
| `lesson-visual.js` | 实验指导和互动复习共用的教学图解渲染。 |
| `save.js`、`save-button.html`、`save-dialog.html` | 学习页的存档逻辑、入口和弹窗。具体页面是否显示入口由其模板和脚本控制。 |

资源路径发生变化时，同步检查构建器、此索引和维护用脚本。
