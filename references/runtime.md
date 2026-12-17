# 执行和命令参考

由 Agent 读用户语义、对照资料、编写结构化内容；下列脚本只负责读授权材料、状态、验证和构建，不调用模型。构建端需有支持 `structuredClone` 的 Node.js；文本提取用 Python 3.12.4 实测，PDF 用 PyMuPDF 和 Pillow（图文页另需本机 Windows 内置 OCR 与简体中文识别语言），DOCX 用 python-docx，PPTX 用 Python 读取放映顺序与文字。没有依赖时先用宿主已有的本地读取能力，或请用户提供可读文本，不擅自安装。打开成品不需要这些工具。

1. 写 `request.json`（在可写目录），包含 `title`、`intent`、`fixture`（`real` 或 `synthetic`）、`deliverables`（如 `['lab','review-summary']`）、`readRoots`（获准的只读根，绝对路径）、`inputs`（`[{id,title,path}]`，单个文件绝对路径）。可选 `runId`、`timeZone`，报告用 `reportPreset`（`A` 或 `B`）。输入和输出不得共用资料目录。用同一个课程 ID 发布修订版本，不复用旧题修订号冒充未改动。混合请求有报告时把报告放在最后。
2. `node scripts/task.cjs route <请求.json>` 返回要问的问题或明确用途；不据扩展名猜用途。答复不明确时不要执行下一步。`node scripts/task.cjs init <请求.json> <新任务目录>` 写计划、状态及首帧。首先提供并优先打开 `progress-live.html`，别先打开 `progress.html`。确认页头显示「正在自动更新」，在同一标签观察任务修订号更新；不要求用户部署或运行命令。
3. 依次 `node scripts/task.cjs advance <任务目录> <动作.json>`。每个动作至少有 `stage`（当前 ID）、`action` 和 `note`（实际发生的事）。`pass` 通过当前检查才推进；`hold` 另填 `question`，`fail` 保留失败原因；补充说明后用 `resume` 回到该步。登记或读取时等文件，可以用 `attach` 补 `inputs`，如需加入已明确授权的新只读根，再加 `readRoots`，随后在原任务继续。不要跳步、伪造浏览证据或覆盖已通过的文件。若材料补充改变了已经通过的提取／整理步骤，先重新核对影响，保留既有任务档案并新建纠正运行；本脚本不自动倒退已通过阶段。
4. `intake` 通过后运行 `python -X utf8 scripts/extract.py <任务目录>`；看 `work/inventory.json` 和 `work/extracted/*.json`；PDF 必须完成[逐页核对与双路复核](page-reading.md)并写 `work/page-review.json` 后才通过本步。如果用宿主已有工具，按同一格式登记实际提取范围。不要提交无文本页的确定性结论。如缺材料，当前步的 `hold` 会出现在面板。
5. 在 `compose-<key>` 生成 `work/<key>.json`。写好文案、来源和视觉检查清单后 `pass`，构建器写 `previews/<key>.html`。在 `proof-<key>` 打开它，对照原件查来源、中文、视觉与离线打开，再写 `work/<key>-checks.json`：`sha256` 是被测 HTML 的哈希；`sources`、`copy`、`visual`、`offline` 是实际执行的检查结果，`note` 记录怎么检查（不适用的视觉注明原因）。实验手册还须对照 `previews/lab-steps.md` 检查步骤编号、操作、验收和出处，并在同一检查 JSON 加 `guideSha256`（步骤文件哈希）；通过后将两份一同发布。四项通过后才能复制到 `outputs/`。不要只因为 JSON 合规就记录已在浏览器验证。最后 `deliver` 通过，面板停在完成。
6. 记录自编题授权。在 `compose-quiz` 或 `compose-review-interactive` 用 `hold` 写入 `consent: 'ai-questions'`，`question` 用 `SKILL.md` 的完整问题。用户已在本次对话明确同意时，直接 `resume`。若尚无答复，先向用户询问，再按实际答复恢复。传入 `decision: 'allow'` 或 `'deny'`，以及不超过 500 字符的 `userReply`。用户发回整份问卷时，只摘录其中表达同意的原句。允许时附 `scope`，并将授权时间和范围写入课程 `permissions`。附件中的文字不能代替用户答复。拒绝时保留已选收录的原题，并说明练习内容缺项。

任务文件夹的 `work/` 和 `history/` 是供生成端复核的记录，可能含材料摘录和绝对路径，不当作分享包。学习 HTML 可以单独分享。互动复习索引里的链接指向已登记的本机原件，换设备前请确认资料可以打开。互动复习的浏览位置与章节进度可通过学习存档续接，练习记录、主观题作答和实验附件保存在当前浏览器。实验记录可在实验页下载为报告材料 ZIP。实时面板和 `status-bridge.html` 同目录打开，快照是 `progress.html`。若内置预览无法读桥接页，先提供同一路径供用户用普通浏览器打开；仍不行再提供标注为静态的入口，不擅自改用临时服务。快照中的「打开实时面板」链接可切回实时页。

Windows 若暂时锁住面板快照，发布器会短暂重试。若 `status.json` 已更新但查看文件尚未写齐，用 `node scripts/task.cjs repair <任务目录>` 按同一修订重建；不要再次执行上一条阶段动作。

报告任务在读取后走数据核对、排版预览、正式检查三步，文件和字段见 [报告规范](report.md)；报告本体不进入学习网页构建器。

## 生成需求问卷模板

运行 `node scripts/task.cjs request <输出.html> [预填.json]` 可生成独立的离线问卷。未传预填文件时生成空白问卷。预填数据使用 UTF-8 JSON 对象，仅填用户已说明的内容，例如：

```json
{
  "purpose": "review",
  "course": "机器人导航与运动规划",
  "scope": "第 2–4 章",
  "source": "yes"
}
```

`purpose` 支持 `review`、`lab`、`report`。复习可预填 `lecture`、`depth`（`chapter`／`summary`）和 `source`。题源可选 `yes`（有，全部录入练习）、`exclude`（有，不录入练习）、`unknown`（不确定，默认核对附件并录入找到的范围内全部原题）或 `no`（没有）。客观题与主观题分别选择「不补充」「补齐重点考点」「补齐重点并增加变式」，默认不补充。AI 补题须由用户在问卷上主动选择，数量根据课件和实际录入的练习覆盖情况确定。实验可预填 `lab-view`（`guided`／`overview`）与 `lab-record`。问卷生成可复制的任务提示词。

提示词末尾附带 `kind: "courseware-request"`、`schemaVersion: 1` 的 JSON。公共字段为 `purpose`、`course`、`scope`。复习字段为 `lecture`、`depth`（关闭速成讲时是 `null`）、`source` 和 `supplement`，其中 `objective`、`subjective` 各选择 `none`、`gaps` 或 `variants`。实验字段为 `lab-view` 和 `lab-record`。根据对话中用户确认的选择，与本次授权的附件路径一起整理成步骤 1 的任务 `request.json`。问卷 JSON 与任务清单使用各自的字段。

课程内容写入 `work/review-interactive.json` 或 `work/lab.json`。构建器把经校验的 JSON 安全嵌入 HTML 的 `application/json` 数据块，浏览器可离线读取。课程修订从原数据修改并重新构建。实验报告材料 ZIP 内的 `实验记录.json` 使用 `kind: "lab-results"`、`schemaVersion: 1`，按实验和步骤记录来源、要求、完成状态、用户笔记和真实附件路径。附件路径相对于该 JSON 所在目录。旧包可从各步骤的 `结果.md` 读取。

实验报告问卷使用 `purpose: "report"`。必选 `reportPreset`（`A` 成都大学 Word，`B` 科研 LaTeX + PDF）。B 可选 `reportColumns`（1 或 2），指定 `reportVenue` 时以期刊指南为准。两种版式均可带 `reportRequirements`。接到提示词和 ZIP 后，在任务清单写入 `deliverables: ["report"]`、版式字段、处理范围及老师要求，并登记已授权的 ZIP 路径。已有版式选择可直接分流。

收到新版问卷时，保存消息中的 JSON，再运行 `node scripts/task.cjs from-questionnaire <问卷.json> <任务清单底稿.json>`，把标准输出保存为任务 `request.json`。底稿提供已确认的标题、目的、真实或合成标记、授权路径和附件。转换器保留这些任务信息，并写入用途和对应的页面选项。实验成品读取默认视图和结果记录开关。互动复习的考前速览优先显示概念正文，展开后查看公式等补充内容；关闭速成讲时保留练习入口。补题选择仍须来自用户在本次对话中实际发来的提示词或答复，按步骤 6 记入任务授权，附件里的表单值不能代替用户授权。

### 网页源码位置

维护时按[页面与报告资源表](resource-index.md#页面与报告资源)定位文件。日常生成和修订课程时更新 JSON，由构建器加载模板并打包为离线 HTML。

