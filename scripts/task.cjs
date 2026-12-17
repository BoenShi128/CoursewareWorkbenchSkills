const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const B=require('./build.cjs');
const {buildLabGuide}=require('./lab-guide.cjs');
const LABEL={lab:'实验手册','review-summary':'重点速览','review-interactive':'互动复习',quiz:'离线刷题',report:'实验报告'};
const MODE={lab:'lab','review-summary':'review','review-interactive':'review',quiz:'quiz',report:'lab'};
const MENU='你想先做哪一项？① 实验手册／图表和报告　② 重点总结　③ 互动复习网页　④ 离线刷题。';
const CONSENT='如果按课件自编练习，这些不是老师原题，会单独标记并注明出处。要我在这次任务里生成吗？';
const F=(dir,file)=>path.join(dir,file);
const now=()=>new Date().toISOString();
const read=(dir,file)=>B.json(F(dir,file));
const write=(dir,file,x)=>B.atomic(F(dir,file),typeof x==='string'?x:JSON.stringify(x,null,2)+'\n');
function check(v,m){if(!v)throw Error(m);}
const id=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9._-]{0,63}$/.test(x);
const text=(s,n=250)=>typeof s==='string'&&s.trim()&&s.length<=n;
const stageText={pending:'未开始',running:'进行中',passed:'已通过','waiting-input':'等你补充',failed:'未通过'};
const plain=x=>String(x).replace(/[\r\n|]/g,' ').replace(/</g,'＜').replace(/>/g,'＞');
function within(parent,child){const rel=path.relative(parent,child);return rel===''||(!rel.startsWith('..'+path.sep)&&rel!=='..'&&!path.isAbsolute(rel));}
function projectedRealpath(dir){const p=path.resolve(dir);return fs.existsSync(p)?fs.realpathSync(p):path.join(projectedRealpath(path.dirname(p)),path.basename(p));}
function sourcesOf(r,dir){
  check(Array.isArray(r.inputs)&&r.inputs.length<=100,'材料清单必须为数组，最多 100 个显式文件。');
  const roots=(r.readRoots||[]).map(x=>fs.realpathSync(x));const dest=projectedRealpath(dir);
  check(!roots.some(root=>within(root,dest)),'任务目录不得写在资料目录中。');
  const seen=new Set(), files=new Set();
  for(const input of r.inputs){check(id(input.id)&&!seen.has(input.id)&&text(input.title,160)&&typeof input.path==='string'&&path.isAbsolute(input.path),'材料编号、名称或绝对路径无效。');seen.add(input.id);
    const p=fs.realpathSync(input.path);check(roots.length&&roots.some(root=>within(root,p))&&fs.statSync(p).isFile(),'只读范围外或不是文件：'+input.title);
    check(!within(path.dirname(p),dest),'任务目录不得写在资料目录中。');check(!files.has(p),'材料重复：'+input.title);files.add(p);input.path=p;
  }
  return r.inputs;
}
function route(r){
  check(Array.isArray(r.deliverables||[]),'用途必须为数组。');const list=r.deliverables||[];
  if(!list.length)return {action:'ask',question:MENU};
  check(new Set(list).size===list.length&&list.every(k=>Object.hasOwn(LABEL,k)),'用途无效或重复。');
  if(list.includes('report')&&!['A','B'].includes(r.reportPreset))return {action:'ask',question:'报告用哪一套？A 成都大学 Word 模板，或 B LaTeX 科研论文风格。'};
  check(!list.includes('report')||list.at(-1)==='report','组合任务请把报告列在最后，先完成可独立交付的网页。');
  return {action:'start',deliverables:list.map(k=>({key:k,mode:MODE[k],label:LABEL[k],format:k==='report'?(r.reportPreset==='A'?'docx':'tex+pdf'):'html'}))};
}
function questionnaireTask(form, context){
  check(form?.kind==='courseware-request'&&form.schemaVersion===1&&['review','lab','report'].includes(form.purpose),'问卷类型、版本或用途有误。');
  check(context&&typeof context==='object'&&!Array.isArray(context),'请提供含已授权资料路径的任务清单。');
  check(typeof form.course==='string'&&form.course.length<=160&&typeof form.scope==='string'&&form.scope.length<=300,'问卷的课程名或范围有误。');
  const task={...context,deliverables:[{review:'review-interactive',lab:'lab',report:'report'}[form.purpose]]};
  task.title=context.title||form.course.trim().slice(0,100);
  task.scope=form.scope.trim();
  if(form.purpose==='review'){
    check(typeof form.lecture==='boolean'&&(form.lecture?['chapter','summary'].includes(form.depth):form.depth===null),'问卷的速成讲选项有误。');
    check(['yes','exclude','unknown','no'].includes(form.source)&&['objective','subjective'].every(kind=>['none','gaps','variants'].includes(form.supplement?.[kind])),'问卷的题源或补题选项有误。');
    check(form.lecture||['yes','unknown'].includes(form.source)||Object.values(form.supplement).some(value=>value!=='none'),'请至少选择一种复习内容。');
    const {objective,subjective}=form.supplement;
    task.reviewOptions={lecture:form.lecture,depth:form.depth,source:form.source,supplement:{objective,subjective}};
  }else if(form.purpose==='lab'){
    check(['guided','overview'].includes(form['lab-view'])&&typeof form['lab-record']==='boolean','问卷的实验指导选项有误。');
    task.labOptions={view:form['lab-view'],record:form['lab-record']};
  }else{
    check(['A','B'].includes(form.reportPreset)&&typeof form.reportRequirements==='string'&&form.reportRequirements.length<=800,'报告版式或要求有误。');
    delete task.reportColumns;
    delete task.reportVenue;
    task.reportPreset=form.reportPreset;
    task.reportRequirements=form.reportRequirements.trim();
    if(form.reportPreset==='B'){
      if(form.reportVenue!==undefined){
        check(text(form.reportVenue,120),'期刊名称有误。');
        task.reportVenue=form.reportVenue.trim();
      }else{
        check([1,2].includes(form.reportColumns),'请选择科研报告单栏或双栏。');
        task.reportColumns=form.reportColumns;
      }
    }
  }
  return task;
}
function makeStages(run){const stages=[];
  function add(sid,title,goal,input,artifact,test){const dependsOn=stages.length?[stages.at(-1).id]:[];stages.push({id:sid,title,goal,dependsOn,required:true,status:'pending',input,artifact,test});}
  add('intake','登记材料','核对用途和授权读取范围。','任务清单','work/request.json','用途明确，未读未经授权的路径');
  add('extract','读取与定位','提取可读的页和段，记录不清楚的内容。','已登记原件','work/inventory.json','有文件和页／段覆盖记录，缺项未掩盖');
  for(const k of run.deliverables){if(k==='report'){
    add('report-data','核对实验记录','核对来源、单位、缺值与计算。','已登记资料','work/report-data.json，表格或图预览','记录带出处，不能用猜测值补空缺');
    add('report-layout','排版与预览','按所选预设制作独立报告，并实际渲染或编译。','经核对的报告底稿','previews/report.pdf','先看样张，不发布未核查成品');
    add('report-proof','检查正式报告','核对最终文档和预览，检查内容、格式和文件版本。','报告及渲染证据','work/report-checks.json，outputs/','检查与文件哈希一致后才发布'); continue;
  }
    add('compose-'+k,`整理${LABEL[k]}`,'对照原文整理内容，写入固定模板。','提取和出处清单',`work/${k}.json，previews/${k}.html${k==='lab'?'、lab-steps.md':''}`,'结构、来源与题源权限检查通过');
    add('proof-'+k,`检查${LABEL[k]}`,'复核出处、中文和离线打开。',`previews/${k}.html`, `work/${k}-checks.json，outputs/${k}.html${k==='lab'?'、lab-steps.md':''}`,'通过原文、文案、视觉与离线检查，并绑定被测文件');
  }
  add('deliver','汇总交付','列出检查通过的文件和仍需留意的地方。','已检查文件','outputs/，progress.html','没有没检查的成品');
  return stages;
}
function renderStage(dir,run,s){
  const specs=makeStages(run);
  const rows=s.stages.map((x,i)=>`| \`${x.id}\` ${x.title} | ${x.dependsOn.join('、')||'—'} | ${specs[i].input} | ${specs[i].artifact} | ${specs[i].test} | ${stageText[x.status]}：${plain(x.summary||x.goal)} |`);
  write(dir,'stage.md',`# 本次任务的阶段\n\n任务 \`${s.runId}\`，状态第 ${s.revision} 版。以下均为必做。\n\n| 阶段 | 前置 | 输入 | 产物 | 检查条件 | 实际状态 |\n|---|---|---|---|---|---|\n${rows.join('\n')}\n\n## 记录\n\n${s.events.map(e=>`- ${e.at} · ${plain(e.text)}`).join('\n')}\n`);
}
const OUTPUT_HINTS={
 'lab.html':['按步骤做实验、勾选和记录','双击，用浏览器打开'],
 'lab-steps.md':['实验步骤、验收点和 Agent 带做进度','可用 Markdown 阅读器打开；请 Agent 带做时提供此文件'],
 'review-summary.html':['考前看重点、公式和出处','双击，用浏览器打开'],
 'review-interactive.html':['按章复习和操作图解','双击，用浏览器打开'],
 'quiz.html':['做题、自评、查看错题和收藏','双击，用浏览器打开；进度可复制粘贴'],
 'report.docx':['可编辑的成都大学版式报告','用 Word 或兼容软件打开'],
 'report.pdf':['已编译的科研风格报告','用 PDF 阅读器打开'],
 'report-source.zip':['报告的 LaTeX 源码及依赖','先完整解压，再按包内说明编译']
};
function writeHandoff(dir,s){
  const folder=path.resolve(dir,'outputs');
  const rows=s.outputs.map(x=>{const name=path.basename(x.path),hint=OUTPUT_HINTS[name]||[x.summary||x.title,'按文件类型打开'];return `| [${name}](${x.path}) | ${plain(hint[0])} | ${plain(hint[1])} |`;});
  write(dir,'交付清单.md',['# 交付清单','','**状态：已交付**','','[打开成果文件夹](outputs/)','','```text',folder,'```','','| 文件 | 用途 | 怎么打开或使用 |','|---|---|---|',...rows,''].join('\n'));
}
function record(dir,run,s){if(s.status==='completed')writeHandoff(dir,s);B.publish(dir,s);renderStage(dir,run,s);write(dir,`history/r${String(s.revision).padStart(3,'0')}.json`,s);if(!fs.existsSync(F(dir,'history/progress-first.html')))write(dir,'history/progress-first.html',B.progress(s));}
function init(dir,r){const decision=route(r);if(decision.action==='ask')return decision;
  check(text(r.title,100)&&text(r.intent,500)&&['real','synthetic'].includes(r.fixture),'任务需有标题、目的，并区分真实材料和合成样例。');
  check(!fs.existsSync(dir)||fs.readdirSync(dir).length===0,'请用新的任务目录；续跑请调用 advance。');sourcesOf(r,dir);
  const runId=r.runId||crypto.randomUUID();check(id(runId),'任务编号无效。');r.runId=runId;r.pdfCoverageVersion=1;
  const stages=makeStages(r).map(({input,artifact,test,...x})=>x), stamp=now();stages[0].status='running';
  const s={kind:'run-status',schemaVersion:1,runId,revision:1,title:r.title,timeZone:r.timeZone||'Asia/Shanghai',createdAt:stamp,updatedAt:stamp,status:'running',currentStageId:stages[0].id,stages,events:[{id:'ev-1',stageId:'intake',at:stamp,text:'已写好任务计划和阶段表。接下来核对材料。'}],neededInput:[],previews:[],outputs:[],requestedModes:[...new Set(r.deliverables.map(k=>MODE[k]))]};
  write(dir,'work/request.json',r);
  write(dir,'plan.md',`# ${plain(r.title)}\n\n## 本次要做的事\n\n${plain(r.intent)}\n\n交付：${decision.deliverables.map(x=>`${x.label}（${x.format}）`).join('、')}。每个用途单独交文件。\n\n## 资料范围\n\n${r.inputs.length?r.inputs.map(x=>`- ${plain(x.title)}：只读；保留页或段的定位。`).join('\n'):'- 尚未提供资料。'}\n\n## 边界和验收\n\n- 不改写原件，不编实测数据、作者结论或标准答案。无本任务明确同意，不自编题。${r.reportPreset?'报告预设：'+r.reportPreset+'。':''}\n- 对照原文复核操作、公式和出处；中文校对只改表达。非必要图解用文字，关键图不清楚则在对应步骤停下。\n- Windows 浏览器先检查离线打开。面板不能实时读取时只交标清楚的快照，不启动临时服务。\n`);
  record(dir,r,s);return {action:'start',runId,live:F(dir,'progress-live.html')};
}
function inventory(dir,r){const inv=read(dir,'work/inventory.json');check(Array.isArray(inv.entries)&&inv.entries.length===r.inputs.length&&new Set(inv.entries.map(x=>x.id)).size===r.inputs.length&&r.inputs.every(a=>inv.entries.some(b=>b.id===a.id&&b.title===a.title&&['read','partial','unreadable'].includes(b.status)&&Array.isArray(b.locations)&&Array.isArray(b.empty))),'提取台账没有对应全部登记材料。');return inv;}
function verifyPdfCoverage(dir,r,inv){
  if(r.pdfCoverageVersion!==1)return;
  const pdf=r.inputs.filter(x=>path.extname(x.path).toLowerCase()==='.pdf');if(!pdf.length)return;
  check(fs.existsSync(F(dir,'work/page-review.json')),'请先写 work/page-review.json，逐页核对文字层或拼图与 OCR。');
  const report=read(dir,'work/page-review.json');
  check(Array.isArray(report.files)&&report.files.length===pdf.length&&new Set(report.files.map(x=>x.id)).size===pdf.length,'逐页复核清单没有覆盖所有已登记 PDF。');
  for(const src of pdf){
    const e=inv.entries.find(x=>x.id===src.id), file=report.files.find(x=>x.id===src.id);
    check(e.type==='pdf'&&e.total>0&&Array.isArray(e.pages)&&e.pages.length===e.total&&Array.isArray(file?.pages)&&file.pages.length===e.total,'逐页复核未覆盖：'+src.title);
    for(const [n,row] of e.pages.entries()){
      const reviewed=file.pages[n], loc=String(n+1), where=src.title+' 第 '+loc+' 页';
      check(row.loc===loc&&reviewed?.loc===loc&&text(reviewed.note,500),'缺少逐页复核说明：'+where);
      if(row.evidence==='text'){check(reviewed.method==='text','文字页没有核对文字层：'+where);continue;}
      const folder='page-evidence/'+src.id+'/';
      const localPart=(rel,ext)=>typeof rel==='string'&&rel.startsWith(folder)&&!rel.slice(folder.length).includes('/')&&new RegExp('^[a-z0-9.-]+[.]'+ext+'$').test(rel.slice(folder.length))&&fs.existsSync(F(dir,'work/'+rel));
      check(row.evidence==='dual'&&localPart(row.collage,'png')&&localPart(row.original,'png')&&localPart(row.ocr,'json'),'图文页缺拼图、原页或 OCR 结果：'+where);
      const pair=read(dir,'work/'+row.ocr), ocr=pair.pages?.find(x=>x.page===n+1&&x.id===src.id);
      check(pair.sourceId===src.id&&pair.collage===path.basename(row.collage)&&['read','empty'].includes(ocr?.status)&&ocr.status===row.ocrStatus,'图文页的 Windows OCR 未通过：'+where);
      check(['dual','dual-detail'].includes(reviewed.method),'图文页未对照拼图与 OCR：'+where);
      if(ocr.status==='empty'||reviewed.conflict===true)check(reviewed.method==='dual-detail','OCR 无文字或识别不一致，须查看单页或局部：'+where);
    }
  }
}
function permission(dir){const f=F(dir,'work/quiz-consent.json');return fs.existsSync(f)?B.json(f):null;}
function buildCourse(course,request){
  return B.build(course,new Map(request.inputs.map(input=>[input.id,input.path])),{
    lab:request.labOptions,review:request.reviewOptions
  });
}
function assertCourse(dir,r,k,c){
  check(c.mode===MODE[k]&&(k!=='review-summary'||c.reviewDepth==='summary')&&(k!=='review-interactive'||c.reviewDepth==='interactive'),'课程数据与本次用途不符。');
  const inv=inventory(dir,r);const entries=new Map(inv.entries.map(x=>[x.id,x]));
  for(const src of c.sources){const e=entries.get(src.sourceId);check(e&&e.status!=='unreadable'&&e.title===src.title,'出处不在已读材料中：'+src.sourceId);if(src.type==='pdf'&&src.pageCount)check(src.pageCount===e.total,'PDF 总页数与台账不符。');}
  for(const x of [...c.chapters,...c.formulas,...c.knowledgePoints,...c.questions,...c.experiments,...c.experiments.flatMap(y=>y.steps)])for(const ref of x.sourceRefs||[]){const e=entries.get(ref.sourceId);if(e?.type==='pdf'&&ref.kind==='pdf-page')check(e.locations.includes(String(ref.value))||(r.pdfCoverageVersion===1&&e.pages?.some(p=>p.loc===String(ref.value)&&p.evidence==='dual'&&['read','empty'].includes(p.ocrStatus))),'引用了未提取的 PDF 页：'+ref.sourceId+' '+ref.value);
    if(ref.kind==='slide')check(e?.type==='slides'&&e.locations.includes(String(ref.value)),'引用了未核对的 PPT 页：'+ref.sourceId+' '+ref.value);
    if(ref.kind==='pdf-page')check(e?.type==='pdf','PDF 页码引用须关联 PDF：'+ref.sourceId);
    if(e?.type==='docx'&&ref.kind==='paragraph'){const marks=String(ref.value).match(/P\d+/g)||[];check(marks.length&&marks.every(x=>e.locations.includes(x)),'引用了未提取的 DOCX 段：'+ref.value);} }
  if(c.questions.some(q=>q.origin==='ai-authored')||c.permissions?.length){
    const p=permission(dir);
    check(p?.decision==='allow'&&p.runId===r.runId,'没有本任务的用户同意，不发布 AI 自编题。');
    check(c.permissions?.some(x=>x.type==='ai-questions'&&x.confirmedAt===p.confirmedAt&&x.scope===p.scope),'题库的自编授权记录与本次答复不符。');
  }
  if(k==='quiz')check(c.questions.length,'没有可浏览的题，请登记缺项，不生成空白题库。');
  if(k==='review-interactive'&&r.reviewOptions){
    const options=r.reviewOptions;
    if(!options.lecture)check(c.questions.length,'关闭速成讲后，至少需要一道可供练习或浏览的题。');
    if(['exclude','no'].includes(options.source))check(!c.questions.some(q=>q.origin==='teacher-material'),'本次问卷未选择收录老师原题。');
    check(!c.questions.some(q=>q.origin==='ai-authored'&&options.supplement[q.type==='subjective'?'subjective':'objective']==='none'),'题库含本次问卷未选补充的题型。');
  }
}
const hash=(file)=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function advance(dir,p){
  const r=read(dir,'work/request.json'),s=read(dir,'status.json');
  check(s.status!=='completed'&&s.status!=='cancelled','任务已结束。');
  check(p.stage===s.currentStageId,'不是当前阶段，不能跳步。');const stage=s.stages.find(x=>x.id===p.stage), t=now();
  check(text(p.note,300),'请写实际结果或停止原因，不写空日志。');
  check(['pass','hold','resume','fail','preview','attach'].includes(p.action),'状态动作无效。');
  if(!['resume','attach'].includes(p.action))check(s.status==='running'&&stage.status==='running','先处理缺项，再恢复当前阶段。');
  const prefix=stage.id.split('-')[0], k=stage.id.slice(prefix.length+1);
  if(p.action==='hold'){
    check(text(p.question,700),'待补项目要有明确问题。');s.status='waiting-input';stage.status='waiting-input';s.neededInput=[{stageId:stage.id,message:p.question}];
    if(p.consent==='ai-questions'){check(['compose-quiz','compose-review-interactive'].includes(stage.id)&&p.question===CONSENT,'仅可在刷题或互动复习整理阶段征求自编题同意。');write(dir,'work/quiz-consent.json',{runId:r.runId,decision:'pending',askedAt:t});}
  }
  if(p.action==='attach'){
    check(s.status==='waiting-input'&&['intake','extract','report-data'].includes(stage.id),'只能在登记、读取或核对报告数据时补文件；请先标明缺项。');
    check(Array.isArray(p.inputs)&&p.inputs.length,'没有补充文件。');
    const additionalRoots=p.readRoots||[];check(Array.isArray(additionalRoots),'补充读取范围应为数组。');
    r.inputs.push(...p.inputs);r.readRoots=[...new Set([...(r.readRoots||[]),...additionalRoots])];sourcesOf(r,dir);
    write(dir,'work/request.json',r);const plan=fs.readFileSync(F(dir,'plan.md'),'utf8');
    write(dir,'plan.md',plan+`\n## 补充资料（${t}）\n\n${p.inputs.map(x=>'- '+plain(x.title)+'：只读。').join('\n')}\n`);
    s.status='running';stage.status='running';s.neededInput=[];
  }
  if(p.action==='resume'){
    check(['waiting-input','incomplete'].includes(s.status),'只有待补或失败步骤可恢复。');const pending=permission(dir);
    if(['compose-quiz','compose-review-interactive'].includes(stage.id)&&pending?.decision==='pending'){
      check(['allow','deny'].includes(p.decision)&&text(p.userReply,500),'没有用户明确答复，继续等待，不生成自编题。');
      check(p.decision==='deny'||text(p.scope,180),'同意时请记录范围。');
      write(dir,'work/quiz-consent.json',{...pending,decision:p.decision,confirmedAt:t,scope:p.scope||null,userReply:p.userReply});
    }
    s.status='running';stage.status='running';s.neededInput=[];
  }
  if(p.action==='fail'){stage.status='failed';s.status='incomplete';}
  if(p.action==='preview'){
    const isReport=stage.id.startsWith('report-');
    check((isReport||['compose','proof'].includes(prefix))&&text(p.title,100)&&text(p.summary,400),'请在制作或检查阶段发布带说明的小样。');
    const rel=isReport?p.path:`previews/${k}.html`;
    const kinds={csv:'table',svg:'chart',png:'image',pdf:'pdf'};
    const ext=typeof rel==='string'?rel.split('.').at(-1):'';
    if(isReport)check(/^previews\/[a-z0-9_-][a-z0-9_.-]{0,100}\.(csv|svg|png|pdf)$/.test(rel)&&Object.hasOwn(kinds,ext),'报告预览需为任务内的表格、图片或 PDF。');
    check(fs.existsSync(F(dir,rel))&&fs.statSync(F(dir,rel)).isFile()&&!fs.lstatSync(F(dir,rel)).isSymbolicLink(),'小样文件尚未建立或不是本地文件。');
    const draftId=isReport?'draft-'+ext:`draft-${k}`;
    s.previews=s.previews.filter(v=>v.id!==draftId);s.previews.push({id:draftId,stageId:stage.id,kind:isReport?kinds[ext]:'section',title:p.title,summary:p.summary,state:'draft',at:t,path:rel});
  }
  if(p.action==='pass'){
    if(stage.id==='extract'){const inv=inventory(dir,r);verifyPdfCoverage(dir,r,inv);check(inv.entries.some(x=>x.status!=='unreadable'&&(x.locations.length||x.pages?.some(p=>['read','empty'].includes(p.ocrStatus)))),'没有可读资料，请登记缺项，不能直接进入整理。');}
    if(stage.id==='report-data'){
      const d=read(dir,'work/report-data.json'), inv=inventory(dir,r);
      verifyPdfCoverage(dir,r,inv);
      check(text(d.note,2000)&&Array.isArray(d.columns)&&d.columns.length&&d.columns.length<=100&&new Set(d.columns.map(c=>c.key)).size===d.columns.length&&d.columns.every(c=>id(c.key)&&text(c.unit,40)), '记录的数值列必须有唯一编号和单位（无量纲也需明确）。');
      check(Array.isArray(d.rows)&&d.rows.length&&d.rows.every(row=>text(row.location,200)&&inv.entries.some(e=>e.id===row.sourceId&&e.status!=='unreadable')&&d.columns.every(c=>Number.isFinite(row.values?.[c.key]))), '关键数值缺失或没有已读出处；请补资料或另交可靠部分，不得填 0。');
    }
    if(stage.id==='report-layout'){
      const v=read(dir,'work/report-layout.json');
      const pdf=F(dir,'previews/report.pdf');
      check(v.preset===r.reportPreset&&text(v.tool,100)&&Number.isInteger(v.pages)&&v.pages>0&&v.previewSha256===hash(pdf)&&fs.readFileSync(pdf).subarray(0,5).toString()==='%PDF-', '未绑定实际渲染或编译的报告 PDF。');
      check(s.previews.some(x=>x.path==='previews/report.pdf'), '先在面板登记报告小样。');
      const primary=r.reportPreset==='A'?'report.docx':'report.pdf';
      check(v.sourceSha256===hash(F(dir,'work/'+primary))&&v.dataSha256===hash(F(dir,'work/report-data.json')), '渲染记录必须绑定待交文件和核对过的数据。');
      if(r.reportPreset==='B')check(v.layout===(r.reportVenue?'venue':r.reportColumns===1?'single':'double')&&(!r.reportVenue||(v.venue===r.reportVenue&&text(v.guide,500))), '科研版式须按本次请求；指定期刊时记录该刊指南。');
    }
    if(stage.id==='report-proof'){
      const layout=read(dir,'work/report-layout.json'),v=read(dir,'work/report-checks.json');
      const names=r.reportPreset==='A'?['report.docx']:['report.pdf','report-source.zip'];
      check(['sources','copy','visual','format'].every(k=>v[k]===true)&&text(v.note,2000)&&v.dataSha256===layout.dataSha256&&v.dataSha256===hash(F(dir,'work/report-data.json'))&&v.files?.[names[0]]===layout.sourceSha256&&v.previewSha256===layout.previewSha256&&v.previewSha256===hash(F(dir,'previews/report.pdf')), '检查记录缺失、数据已改动，或预览版本不符。');
      for(const name of names){const file=F(dir,'work/'+name);check(fs.existsSync(file)&&fs.statSync(file).isFile()&&!fs.lstatSync(file).isSymbolicLink()&&v.files?.[name]===hash(file), '正式文件缺失或版本与检查不一致：'+name);
        const bytes=fs.readFileSync(file); check(name.endsWith('.pdf')?bytes.subarray(0,5).toString()==='%PDF-'&&v.files[name]===layout.previewSha256:bytes.subarray(0,4).equals(Buffer.from([80,75,3,4])),'正式文件格式错误或 PDF 与已检版本不一致：'+name);}
      for(const name of names){const out='outputs/'+name; B.atomic(F(dir,out),fs.readFileSync(F(dir,'work/'+name)));s.outputs.push({id:'out-'+name,stageId:stage.id,title:name,checkedAt:t,path:out});}
    }
    if(prefix==='compose'){
      const c=B.validateCourse(read(dir,`work/${k}.json`));assertCourse(dir,r,k,c);const rel=`previews/${k}.html`;
      write(dir,rel,buildCourse(c,r));s.previews=s.previews.filter(v=>v.id!==`draft-${k}`);s.previews.push({id:`draft-${k}`,stageId:stage.id,kind:'section',title:`${LABEL[k]}小样`,summary:'已按固定模板生成，等待复核出处和离线打开。',state:'draft',at:t,path:rel});
      if(k==='lab'){
        const guide='previews/lab-steps.md';write(dir,guide,buildLabGuide(c));
        s.previews=s.previews.filter(x=>x.id!=='draft-lab-steps');s.previews.push({id:'draft-lab-steps',stageId:stage.id,kind:'section',title:'实验步骤与进度小样',summary:'与手册使用同一套模块和步骤编号。',state:'draft',at:t,path:guide});
      }
    }
    if(prefix==='proof'){
      const v=read(dir,`work/${k}-checks.json`), preview=F(dir,`previews/${k}.html`);
      const c=read(dir,`work/${k}.json`);assertCourse(dir,r,k,c);check(buildCourse(c,r)===fs.readFileSync(preview,'utf8'),'待验页面与核对后的课程数据不一致。');
      check(v.sha256===hash(preview)&&['sources','copy','visual','offline'].every(x=>v[x]===true)&&text(v.note,2000),'待验页面无完整检查记录或内容已变动。');
      let guide;
      if(k==='lab'){
        guide=F(dir,'previews/lab-steps.md');
        check(v.guideSha256===hash(guide)&&buildLabGuide(c)===fs.readFileSync(guide,'utf8'),'实验步骤与进度未核对，或与手册使用的数据不一致。');
        check(!fs.existsSync(F(dir,'outputs/lab-steps.md')),'已有实验步骤与进度，不覆盖。');
      }
      const out=`outputs/${k}.html`;write(dir,out,fs.readFileSync(preview,'utf8'));s.outputs.push({id:`out-${k}`,stageId:stage.id,title:LABEL[k],checkedAt:t,path:out});
      if(guide){const outGuide='outputs/lab-steps.md';write(dir,outGuide,fs.readFileSync(guide,'utf8'));s.outputs.push({id:'out-lab-steps',stageId:stage.id,title:'实验步骤与进度',checkedAt:t,path:outGuide});}
    }
    if(stage.id==='deliver')check(s.outputs.length===r.deliverables.length+Number(r.deliverables.includes('lab'))+(r.deliverables.includes('report')&&r.reportPreset==='B'?1:0)&&s.outputs.every(x=>fs.existsSync(F(dir,x.path))),'还有未通过检查的交付项。');
    stage.status='passed';const next=s.stages[s.stages.indexOf(stage)+1];
    if(next){check(next.dependsOn.every(x=>s.stages.find(r=>r.id===x).status==='passed'),'前置步骤未通过。');next.status='running';s.currentStageId=next.id;}
    else {s.currentStageId=null;s.status='completed';}
  }
  stage.summary=p.note;s.updatedAt=t;s.revision++;s.events.push({id:`ev-${s.revision}`,at:t,stageId:stage.id,text:p.note});record(dir,r,s);return s;
}
if(require.main===module){try{const [action,a,b]=process.argv.slice(2);if(action==='request'&&a){const file=path.resolve(a);B.atomic(file,B.buildRequest(b?B.json(b):{}));console.log(file);}else if(action==='from-questionnaire'&&a&&b)console.log(JSON.stringify(questionnaireTask(B.json(a),B.json(b)),null,2));else if(action==='route')console.log(JSON.stringify(route(B.json(a))));else if(action==='init')console.log(JSON.stringify(init(path.resolve(b),B.json(a))));else if(action==='repair'){const dir=path.resolve(a), r=read(dir,'work/request.json'),s=read(dir,'status.json');record(dir,r,s);console.log(`已按第 ${s.revision} 版重建查看文件。`);}else if(action==='advance'){const s=advance(path.resolve(a),B.json(b));console.log(`${s.status} ${s.currentStageId??'-'} r${s.revision}`);}else throw Error('用法：request <输出.html> [预填.json]；from-questionnaire <问卷.json> <任务清单.json>；route <请求.json>；init <请求.json> <任务目录>；advance <任务目录> <动作.json>；repair <任务目录>');}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={init,advance,route,questionnaireTask,hash,MENU,CONSENT};

