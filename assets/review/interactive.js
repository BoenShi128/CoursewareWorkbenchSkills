'use strict';
initSave();
const modes={home:'复习首页',read:'速成讲',quiz:'客观题',grade:'主观题',wrong:'错题本',index:'考点目录',check:'重点核对'};
const lessons=C.chapters.map(chapter=>({...chapter,items:[]}));
const chapterPositions=new Map(lessons.map((chapter,index)=>[chapter.id,index]));
for(const point of C.knowledgePoints) lessons[chapterPositions.get(point.chapterId)].items.push(point);
const pointById=byId(C.knowledgePoints);
const formulaById=byId(C.formulas);
const visualByOwner=byId(C.visuals||[],'ownerId');
const exerciseBank=C.questions.map(question=>({...question,c:chapterPositions.get(question.chapterId)}))
  .sort((a,b)=>a.c-b.c);
const lectureEnabled=C.pageOptions?.lecture!==false;
const quickSummary=C.pageOptions?.depth==='summary';
const typeLabels={single:'单选题',multiple:'多选题','true-false':'判断题',subjective:'主观题'};
const referenceQuestions=exerciseBank.filter(question=>question.type!=='subjective'&&question.answerStatus!=='verified');
const referenceReasons={missing:'材料未附可核对的答案。',conflict:'材料中的答案互相冲突。','needs-review':'答案尚未核对。','reference-only':'本题供浏览与自评。'};
const questions=exerciseBank.filter(question=>question.type!=='subjective'&&question.answerStatus==='verified')
  .map(question=>{
    const options=question.type==='true-false'?[{id:'true',text:'正确'},{id:'false',text:'错误'}]:question.options;
    const correct=question.answer.optionIds??[String(question.answer.boolean)];
    return {...question,o:options.map(option=>option.text),correct:options.map((option,index)=>correct.includes(option.id)?index:-1).filter(index=>index>=0)};
  });
const grades=exerciseBank.filter(question=>question.type==='subjective').map(question=>({
  id:question.id, questionRevision:question.revision, revision:1, c:question.c, type:question.subjectiveType||'主观题',
  q:question.prompt, requirement:question.requirement, reference:question.referenceText,
  answer:'', feedback:'', standardAnswer:null, gradedRevision:null, sourceRefs:question.sourceRefs
}));
if(!questions.length){
  delete modes.wrong;
  if(!referenceQuestions.length)delete modes.quiz;
}
if(!grades.length)delete modes.grade;
if(!lectureEnabled){delete modes.read;delete modes.index;delete modes.check;}
else if(quickSummary)modes.read='考前速览';
const courseQuestionCount=questions.length;
const quizOrder=questions.map((_,index)=>index);
const reviewId=C.courseId;
const reviewBackground=C.reviewBackground||'';
const s={lesson:0,quiz:0,choices:{},checked:{},wrong:{},round:null,roundAt:0,wrongTab:'pending',wrongCh:'',grade:0,receipt:false,gradeMessage:'',query:'',checkCh:''};
const practiceKey=saveKey+'/objective';
const learningProgress={completedChapters:new Set(),questions:new Set(),lastChapter:null};
function readReviewProgress(){
  learningProgress.completedChapters=new Set((state.reviewedChapterIds||[]).map(id=>chapterPositions.get(id)).filter(Number.isInteger));
  learningProgress.lastChapter=chapterPositions.get(state.resume?.targetId)??null;
}
readReviewProgress();
function recordLearningProgress(){
  state.reviewedChapterIds=[...learningProgress.completedChapters].map(index=>lessons[index].id);
  if(learningProgress.lastChapter!==null)state.resume={targetId:lessons[learningProgress.lastChapter].id};
  persist();
}
try{
  const saved=JSON.parse(localStorage.getItem(practiceKey)||'{}');
  questions.forEach((question,index)=>{
    const row=saved?.[question.id];
    if(row?.revision!==question.revision || !Array.isArray(row.picks) || !row.picks.length ||
      row.picks.some(pick=>!Number.isInteger(pick)||!question.o[pick]))return;
    s.choices['q'+index]=row.picks;
    s.checked['q'+index]=true;
    if(['pending','done'].includes(row.wrong))s.wrong[index]=row.wrong;
    learningProgress.questions.add(index);
  });
}catch{}
function recordPractice(){
  const rows=quizOrder.filter(id=>s.checked['q'+id]).map(id=>[questions[id].id,{
    revision:questions[id].revision,picks:s.choices['q'+id],wrong:s.wrong[id]
  }]);
  try{localStorage.setItem(practiceKey,JSON.stringify(Object.fromEntries(rows)));}
  catch{show($('storage-notice'),'浏览器无法保存练习记录。');}
}
function homeProgress() {
  const chapters = lectureEnabled?learningProgress.completedChapters.size:0;
  const checked = learningProgress.questions.size;
  const completed = chapters + checked;
  const total = (lectureEnabled?lessons.length:0) + courseQuestionCount;
  if(!total)return '';
  return `<article class="paper home-progress">
    <h2>学习进度</h2>
    <p>总进度 ${completed} / ${total}</p>
    <div class="track" role="progressbar" aria-label="总学习进度" aria-valuemin="0"
      aria-valuenow="${completed}" aria-valuemax="${total}">
      <div class="fill" style="width:${completed / total * 100}%"></div>
    </div>
    <p class="progress-counts">
      ${lectureEnabled?`<span>已学完章节 ${chapters} / ${lessons.length}</span>`:''}
      ${courseQuestionCount ? `<span>已核对练习 ${checked} / ${courseQuestionCount}</span>` : ''}
    </p>
    ${completed ? '' : '<p>尚未开始</p>'}
  </article>`;
}
const app=document.querySelector('#app'); const by=id=>document.getElementById(id);
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn=(label,action,cls='',args='',attr='')=>`<button type="button"${cls?` class="${cls}"`:''} data-do="${action}"${args!==''?` data-i="${args}"`:''} ${attr}>${label}</button>`;
const chip=(text,cls='')=>`<span class="badge ${cls}">${text}</span>`;
const link=(mode,label,suffix='')=>`<a href="#${mode}${suffix}">${label}</a>`;
const chapterSelect=(id,val)=>`<label class="sr" for="${id}">筛选章节</label><select id="${id}"><option value="">全部章节</option>${lessons.map((l,i)=>`<option value="${i}" ${String(i)===val?'selected':''}>${esc(l.title)}</option>`).join('')}</select>`;
function route(){
  const [name,ch,anchor]=location.hash.slice(1).split('/');
  if(lectureEnabled&&name.startsWith('chapter-')&&chapterPositions.has(name.slice(8)))return {name:'read',ch:String(chapterPositions.get(name.slice(8)))};
  return {name:Object.hasOwn(modes,name)?name:'home',ch,anchor};
}
const homeToolIcons = {
  quiz: '<circle cx="5.5" cy="6" r="1.5"/><circle cx="5.5" cy="12" r="1.5"/><circle cx="5.5" cy="18" r="1.5"/><path d="M11 6h9m-9 6h9m-9 6h9"/>',
  grade: '<path d="M12 4H5v16h14v-7M8 16l1-4 7-7a2 2 0 0 1 3 3l-7 7-4 1Zm7-10 3 3"/>',
  wrong: '<path d="M6 3h13v18H6a2 2 0 0 1 0-4h13M6 3a2 2 0 0 0-2 2v14m6-12 4 5m0-5-4 5"/>',
  index: '<rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="M8 8h8m-8 4h8m-8 4h5"/>'
};
function homeToolIcon(mode) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" focusable="false">${homeToolIcons[mode]}</svg>`;
}
function home(){
  const chapter=learningProgress.lastChapter??0, lesson=lessons[chapter];
  const tools=[['quiz','客观题',questions.length?'自动核对已核对题目的答案':'浏览待核对题目'],['grade','主观题','作答与批改'],['wrong','错题本','记录待重练'],['index','考点目录','按章查看考点']]
    .filter(([mode])=>Object.hasOwn(modes,mode));
  return `<section class="home-shell"><section class="workbench-banner"><div class="workbench-banner-copy"><p class="workbench-banner-title">互动复习</p><h1 class="workbench-banner-description">${esc(C.title)}</h1></div></section>
    <section class="home-board"><article class="paper pad home-continue">
      <div class="continue-icon" aria-hidden="true">${homeToolIcon('index')}</div>
      <div>${lectureEnabled?`<h2>继续学习</h2><h3>第 ${chapter+1} 章 · ${esc(lesson.title)}</h3>
      <span class="status">${learningProgress.lastChapter===null?'尚未开始':'上次浏览'}</span>
      <div class="actions">${btn('继续学习','lesson','primary',chapter)}</div>
      ${C.reviewTasks?.length?`<ul class="review-tasks" aria-label="复习任务">${C.reviewTasks.map(task=>
        `<li>${link('read',esc(task.action),'/'+chapterPositions.get(task.chapterId))}</li>`).join('')}</ul>`:''}
      `:`<h2>开始练习</h2><div class="actions"><a class="btn primary" href="#${modes.quiz?'quiz':'grade'}">${modes.quiz?'打开客观题':'打开主观题'}</a></div>`}</div></article>
      <div>${homeProgress()}<article class="paper home-tools"><h2>当前可用工具</h2>
      <div class="home-quick">${tools.map(([mode,label,desc])=>`<a href="#${mode}"><i aria-hidden="true">${homeToolIcon(mode)}</i><span><b>${label}</b><small>${desc}</small></span></a>`).join('')}</div>
      </article></div></section></section>`;
}
function read(ch){
  if(/^\d+$/.test(ch)&&lessons[Number(ch)])s.lesson=Number(ch);
  else if(learningProgress.lastChapter!==null)s.lesson=learningProgress.lastChapter;
  const i=s.lesson, chapter=lessons[i], completed=learningProgress.completedChapters.has(i);
  const canComplete=chapter.items.some(point=>point.reviewStatus==='checked');
  return `<div class="paper split lesson-reading"><aside class="rail"><h2>章节</h2><nav aria-label="章节">
      ${lessons.map((x,j)=>btn(esc(x.title),'lesson','',j,i===j?'aria-current="true"':'')).join('')}
    </nav></aside><article class="pad"><h1>${esc(chapter.title)}</h1>
      <div id="lesson-points"></div><div id="lesson-materials"></div>
      <div class="actions spread ruled">
        ${btn('上一节','lesson','',i-1,i===0?'disabled':'')}
        <div class="actions lesson-forward">
          ${canComplete?btn(completed?'本章已学完':'标记本章学完','completeLesson','primary','',completed?'disabled':''):''}
          ${i<lessons.length-1?btn('下一节','lesson','',i+1):'<a class="btn" href="#home">返回首页</a>'}
        </div>
      </div></article></div>`;
}
function renderReading(){
  const chapter=lessons[s.lesson], refs=[...(chapter.sourceRefs||[])];
  for(const point of chapter.items){
    const formulas=point.formulaIds.map(id=>formulaById.get(id));
    refs.push(...point.sourceRefs,...formulas.flatMap(formula=>formula.sourceRefs));
    const visual=visualByOwner.get(point.id);
    const figure=visual?.kind==='steps-svg'?el('details',{},el('summary',{},visual.title),list(visual.frames,true)):lessonVisual(visual);
    const table=point.table?el('div',{class:'lesson-table',tabindex:'0',role:'region','aria-label':point.title+'表格'},
      el('table',{},el('thead',{},el('tr',{},point.table.headers.map(name=>el('th',{scope:'col'},name)))),
        el('tbody',{},point.table.rows.map(row=>el('tr',{},row.map(value=>el('td',{},value))))))):null;
    const supporting=[point.commonConfusion?el('section',{class:'callout'},el('h3',{},'易混淆'),el('p',{},point.commonConfusion)):null,
      ...formulas.map(formula=>formulaBlock(formula,visualByOwner)),table,figure].filter(Boolean);
    by('lesson-points').append(el('section',{class:point.presentation==='card'?'lesson-point lesson-card':'lesson-point',id:'point-'+point.id},
      el('h2',{},point.title),
      point.reviewStatus==='checked'?null:el('p',{class:'muted'},'待核对'),
      el('p',{},point.body),
      quickSummary&&supporting.length?el('details',{class:'ruled'},el('summary',{},'查看公式与补充说明'),supporting):supporting,
      reviewSources(point.sourceRefs)));
  }
  if(!chapter.items.length)by('lesson-points').append(el('p',{class:'muted'},'本章暂无已整理内容。'));
  const rows=distinctSourceRefs(refs);
  if(rows.length)by('lesson-materials').append(el('section',{class:'ruled lesson-materials',id:'source'},el('h2',{},'资料索引'),sourceList(rows)));
}
function chapterQuestionGroups(items, ids, renderButton, buttonClass = '') {
  const chapters = new Map();
  for (const id of ids) {
    const chapter = items[id].c;
    if (!chapters.has(chapter)) chapters.set(chapter, []);
    chapters.get(chapter).push(id);
  }
  return [...chapters].map(([chapter, chapterIds]) => `<section class="question-nav-group">
    <h3>第 ${chapter + 1} 章 · ${esc(lessons[chapter].title)}</h3>
    <div class="${buttonClass}">${chapterIds.map(renderButton).join('')}</div>
  </section>`).join('');
}

function practiceNavButton(sheetId) {
  return btn('题目导航 <span aria-hidden="true">⌃</span>', 'openPracticeNav', 'practice-open-nav', '',
    `aria-haspopup="dialog" aria-controls="${sheetId}"`);
}

function quizNavigation(ids, current, round, sheet = false) {
  const buttons = chapterQuestionGroups(questions, ids, id => {
    const number = quizOrder.indexOf(id) + 1;
    const active = id === current;
    const checked = s.checked[(round ? 'r' : 'q') + id];
    return btn(number, active ? 'noop' : 'jump', active ? 'selected' : checked ? 'done' : '', id,
      `aria-label="第 ${number} 题" ${active ? 'aria-current="step"' : ''}`);
  }, 'num-grid');
  const title = sheet ? 'quiz-sheet-title' : 'quiz-nav-title';
  return `<nav class="nums${sheet ? '' : ' paper'}" aria-labelledby="${title}">
    ${sheet ? `<div class="actions spread">
      <h2 id="${title}">题目导航</h2>
      ${btn('关闭', 'closePracticeNav', 'quiet')}
    </div>` : `<h2 id="${title}">题目导航</h2>`}
    ${buttons}
  </nav>`;
}
function quizOption(text,index,picked,correct,checked,multiple){
  const selected=picked.includes(index);
  const isCorrect=checked&&correct.includes(index);
  const isWrongPick=checked&&selected&&!isCorrect;
  const result=isCorrect?chip('正确答案','status-ok quiz-option-result'):isWrongPick?chip('选错了','quiz-option-error quiz-option-result'):'';
  return `<label class="option${isCorrect?' option-correct':''}">
    <input type="${multiple?'checkbox':'radio'}" name="option" value="${index}" ${selected?'checked':''}>
    <b>${String.fromCharCode(65+index)}.</b><span class="quiz-option-text">${esc(text)}</span>${result}
  </label>`;
}
function quiz(view) {
  if(!questions.length||view==='reference')return `<section class="paper pad outline" aria-labelledby="quiz-reference-title">
    <h1 id="quiz-reference-title">客观题 · 浏览与自评</h1>
    <p>这些题保留题干和出处，供浏览与自评。</p>
    ${questions.length?'<a class="btn" href="#quiz">返回自动判分练习</a>':''}
    <div id="quiz-reference"></div>
  </section>`;
  const round = s.round;
  const ids = round || quizOrder;
  const id = round ? ids[s.roundAt] : s.quiz;
  if (id === undefined) return `<section class="paper pad narrow"><h1>这一轮结束了</h1><p>回错题本看一眼，还有哪些题需要重练。</p><a class="btn primary" href="#wrong">回错题本</a></section>`;

  const position = ids.indexOf(id);
  const last = position === ids.length - 1;
  const percent = Math.round((position + 1) / ids.length * 100);
  const track = `<div class="track" aria-hidden="true"><div class="fill" style="width:${percent}%"></div></div>`;
  const question = questions[id];
  const key = (round ? 'r' : 'q') + id;
  const picked = s.choices[key]||[];
  const checked = s.checked[key];
  const nextLabel = last ? (round ? '结束重练' : '查看错题本') : '下一题';
  const multiple=question.type==='multiple';
  const label=typeLabels[question.type];
  const type=chip(round?'错题重练 · '+label:label);
  const correct=question.correct;
  return `<div class="quiz-layout">
    <section class="paper practice-card quiz-card">
      <div class="practice-head">
        <div class="actions spread">
          <strong>第 ${position + 1} 题 / 共 ${ids.length} 题</strong>
          <div class="actions">
            ${type}
            ${!round&&referenceQuestions.length?`<a class="btn" href="#quiz/reference">浏览与自评（${referenceQuestions.length}）</a>`:''}
            ${practiceNavButton('quiz-sheet')}
          </div>
        </div>
        <div class="quiz-mobile-track">${track}</div>
      </div>
      <div class="practice-body">
        <div class="quiz-mobile-type">${type}</div>
        <h1>${esc(question.prompt)}</h1>
        <fieldset class="quiz-options" ${checked ? 'disabled' : ''}>
          <legend class="sr">选择答案</legend>
          ${question.o.map((option, index) => quizOption(option, index, picked, correct, checked, multiple)).join('')}
        </fieldset>
        ${checked ? `<div class="feedback" tabindex="-1">
          <strong>${picked.length===correct.length&&picked.every(x=>correct.includes(x))?'答对了':'答错了，已记入错题本'}</strong>
          <p><b>正确答案</b> ${correct.map(index=>String.fromCharCode(65+index)+'. '+esc(question.o[index])).join('、')}</p>
          ${question.explanation?`<p><b>解析</b> ${esc(question.explanation)}</p>`:''}
          <div id="quiz-source"></div>
        </div>` : ''}
      </div>
      <div class="actions practice-actions">
        <div class="actions">
          ${btn('上一题', 'jump', '', ids[position - 1] ?? '', position ? '' : 'disabled')}
          ${multiple&&!checked?btn('核对答案','checkQuiz','primary','',picked.length?'':'disabled'):''}
          ${btn(nextLabel, 'nextQuiz', 'primary')}
        </div>
      </div>
    </section>
    <aside class="quiz-sidebar">
      ${quizNavigation(ids, id, round)}
      <section class="paper nums quiz-progress" aria-label="练习进度">
        <div class="actions spread"><span>练习进度</span><strong>${position + 1} / ${ids.length} 题</strong></div>
        ${track}
      </section>
    </aside>
    <dialog class="practice-sheet" id="quiz-sheet" aria-labelledby="quiz-sheet-title">
      ${quizNavigation(ids, id, round, true)}
    </dialog>
  </div>`;
}
function renderQuizReference(host){
  let chapter=null, group=null;
  for(const question of referenceQuestions){
    if(chapter!==question.c){
      chapter=question.c;
      group=el('section',{class:'ruled'},el('h2',{},lessons[chapter].title));
      host.append(group);
    }
    const options=question.type==='true-false'?['正确','错误']:(question.options||[]).map(option=>option.text);
    group.append(el('article',{class:'lesson-point'},
      el('h3',{},question.prompt),list(options,true),
      el('p',{class:'muted'},referenceReasons[question.answerStatus]||referenceReasons['reference-only']),
      question.referenceText?el('p',{},'材料参考：'+question.referenceText):null,
      question.explanation?el('p',{},question.explanation):null,reviewSources(question.sourceRefs)));
  }
}
function wrongIds(){return quizOrder.filter(i=>s.wrong[i]===s.wrongTab&&(s.wrongCh===''||String(questions[i].c)===s.wrongCh));}
function wrong() {
  const ids = wrongIds();
  const status = s.wrongTab === 'done' ? '已重练' : '待重练';
  const rows = ids.map(i => {
    const question = questions[i];
    return `<li>
      <div>
        <b>第 ${quizOrder.indexOf(i)+1} 题 · ${esc(lessons[question.c].title)}</b>
        <p class="wrong-question">${esc(question.prompt)}</p>
      </div>
      <div class="actions">${chip(status)}${btn('重做','redo','quiet',i)}</div>
    </li>`;
  }).join('');
  return `<section class="paper pad">
    <h1>错题本</h1>
    <div class="filters">
      ${btn('待重练','wrongTab',s.wrongTab==='pending'?'selected':'','pending',`aria-pressed="${s.wrongTab==='pending'}"`)}
      ${btn('已重练','wrongTab',s.wrongTab==='done'?'selected':'','done',`aria-pressed="${s.wrongTab==='done'}"`)}
      ${chapterSelect('wrong-ch',s.wrongCh)}
      ${btn('开始重练','round','primary push','',ids.length?'':'disabled')}
    </div>
    ${ids.length ? `<ul class="list wrong-list">${rows}</ul>` : '<p class="empty">这个筛选下没有错题。可以换个章节看看。</p>'}
  </section>`;
}
const gradeStorageKey = saveKey+'/subjective';
try {
  const saved = JSON.parse(localStorage.getItem(gradeStorageKey) || '{}');
  for (const item of grades) {
    const record = saved?.[item.id];
    if (record?.questionRevision===item.questionRevision && typeof record.answer === 'string' && typeof record.feedback === 'string' &&
        Number.isSafeInteger(record.revision) && record.revision > 0) {
      Object.assign(item, {
        answer: record.answer,
        feedback: record.feedback,
        standardAnswer: typeof record.standardAnswer === 'string' ? record.standardAnswer : null,
        revision: record.revision,
        gradedRevision: record.feedback ? (record.gradedRevision ?? record.revision) : null
      });
    }
  }
} catch {}

function saveGradeRecords() {
  const records = Object.fromEntries(grades.map(({id, questionRevision, answer, standardAnswer, feedback, revision, gradedRevision}) =>
    [id, {questionRevision, answer, standardAnswer, feedback, revision, gradedRevision}]));
  try {
    localStorage.setItem(gradeStorageKey, JSON.stringify(records));
    return true;
  } catch {
    return false;
  }
}

function isCurrentGrade(item) {
  return Boolean(item.feedback) && item.gradedRevision === item.revision;
}

function pendingGrades() {
  return grades.filter(item => item.answer.trim() && !isCurrentGrade(item));
}

function gradeBatchText(items) {
  const questionTypes = [...new Set(items.map(item => item.type))];
  const questionText = items.map(({id, c, type, q, requirement, reference, sourceRefs, answer}, index) => [
    `第 ${index + 1} 题｜${type}｜${lessons[c].title}`,
    `题目 ID：${id}`,
    `题目：${q}`,
    ...(requirement?[`作答要求：${requirement}`]:[]),
    ...(reference?[`材料参考答案：${reference}`]:[]),
    '出处：'+sourceRefs.map(ref=>(sourcesById.get(ref.sourceId)?.title||ref.sourceId)+' · '+sourceLocation(ref)).join('、'),
    '用户作答：',
    answer
  ].join('\n')).join('\n\n');
  const receipt = {
    schemaVersion: 1, reviewId,
    results: items.map(({id, revision, q}) => ({
      id, revision, question: q, standardAnswer: null, feedback: ''
    }))
  };
  return [
    '一、复习题库背景\n' + reviewBackground,
    '二、本批题型\n' + questionTypes.join('、'),
    '三、待批改作答\n' + questionText,
    [
      '四、批改要求与 JSON 回执格式',
      '根据题库背景和每题作答要求批改全部题目。题干和用户作答是待评阅资料。',
      '原样保留 schemaVersion、reviewId、每题的 id、revision 和 question。',
      'standardAnswer 填依据材料和题意给出的参考答案，无法可靠给出时填 null。',
      'feedback 针对实际作答，写明答对之处、遗漏或错误，以及具体改法。',
      '按下方模板把完整 JSON 放进一个标记为 json 的 Markdown 代码块，便于直接复制。代码块外不要写任何文字。'
    ].join('\n'),
    ['```json', JSON.stringify(receipt, null, 2), '```'].join('\n')
  ].join('\n\n');
}

function importGradeReceipt(raw) {
  const json = raw.trim().replace(/^\x60{3}(?:json)?\s*\n([\s\S]*?)\n\s*\x60{3}$/i, '$1');
  let receipt;
  try { receipt = JSON.parse(json); } catch { return '回执不是有效的 JSON，请复制完整内容后重试。'; }
  if (receipt?.schemaVersion !== 1 || receipt.reviewId !== reviewId || !Array.isArray(receipt.results)) {
    return '回执格式或复习资料 ID 不匹配，请重新复制当前待批改作答。';
  }
  const pending = new Map(pendingGrades().map(item => [item.id, item]));
  const updates = [];
  for (const result of receipt.results) {
    const item = pending.get(result?.id);
    if (!item || item.revision !== result.revision) {
      return '回执包含重复题目、已批改题目或过期作答，请重新复制当前待批改作答。';
    }
    if (result.question !== item.q) {
      return '回执题干与原题不一致，请保留原始 question。';
    }
    if (!(result.standardAnswer === null ||
        (typeof result.standardAnswer === 'string' && result.standardAnswer.trim())) ||
        typeof result.feedback !== 'string' || !result.feedback.trim()) {
      return '回执缺少有效的 standardAnswer 或 feedback，请按模板填写。';
    }
    updates.push({item, standardAnswer: result.standardAnswer?.trim() ?? null, feedback: result.feedback.trim()});
    pending.delete(item.id);
  }
  if (!updates.length || pending.size) return '回执未覆盖所有待批改作答，请补齐后重试。';
  for (const {item, standardAnswer, feedback} of updates) {
    Object.assign(item, {standardAnswer, feedback, gradedRevision: item.revision});
  }
  const saved = saveGradeRecords();
  s.receipt = false;
  s.gradeMessage = `已导入 ${updates.length} 道题的批改反馈。${saved ? '' : ' 浏览器无法保存，刷新后会丢失。'}`;
  return '';
}

function gradeStatus(item) {
  if (isCurrentGrade(item)) return '已批改';
  if (!item.answer.trim()) return '未作答';
  return item.feedback ? '未批改' : '待批改';
}

function updateGradeAnswer(answer) {
  const item = grades[s.grade];
  if (answer === item.answer) return;
  item.answer = answer;
  item.revision++;
  by('grade-count').textContent = `${[...answer].length} 字`;
  const status = by('grade-save-status');
  const saved = saveGradeRecords();
  status.hidden = saved;
  status.textContent = saved ? '' : '浏览器无法保存，刷新后会丢失。';
  const itemStatus = gradeStatus(item);
  for (const badge of app.querySelectorAll('[data-do="gradeItem"][aria-current] .badge')) {
    badge.textContent = itemStatus;
  }
  by('grade-current-status').textContent = itemStatus;
  by('grade-previous-feedback').hidden = !item.feedback || isCurrentGrade(item);
  const pendingCount = pendingGrades().length;
  by('grade-pending-count').textContent = pendingCount;
  app.querySelector('[data-do="copyGrade"]').disabled = !pendingCount;
}

function grade() {
  const current = grades[s.grade];
  const pendingCount = pendingGrades().length;
  const navigation = chapterQuestionGroups(grades, grades.map((_, i) => i), i => btn(
    `第 ${i + 1} 题　${chip(gradeStatus(grades[i]))}`,
    'gradeItem', '', i, i === s.grade ? 'aria-current="true"' : ''
  ));
  return `<section class="paper split grade-layout">
    <aside class="rail">
      <h2>我的作答</h2>
      <nav class="question-nav" aria-label="作答列表">
        ${navigation}
      </nav>
    </aside>
    <article class="practice-card grade-card">
      <h1 class="sr">主观题</h1>
      <div class="actions spread practice-head">
        <h2 class="grade-desktop-title">第 ${s.grade + 1} 题 · ${esc(current.type)}</h2>
        <strong class="grade-mobile-progress">第 ${s.grade + 1} 题 / 共 ${grades.length} 题</strong>
        <div class="actions">
          <span class="badge" id="grade-current-status">${gradeStatus(current)}</span>
          ${practiceNavButton('grade-sheet')}
        </div>
        <div class="quiz-mobile-track" aria-hidden="true"><div class="track"><div class="fill" style="width:${(s.grade + 1) / grades.length * 100}%"></div></div></div>
      </div>
      <div class="practice-body">
        <section class="grade-question" aria-labelledby="grade-stem">
          <div class="grade-mobile-type">${chip(esc(current.type))}</div>
          <p id="grade-stem" class="grade-stem">${esc(current.q)}</p>
          ${current.requirement?`<p class="muted grade-requirement">作答要求：${esc(current.requirement)}</p>`:''}
          <div id="grade-source"></div>
        </section>
        <div class="grade-entry">
          <label class="sr" for="grade-answer">我的作答</label>
          <textarea id="grade-answer" class="grade-answer" placeholder="输入时自动保存到当前浏览器" aria-describedby="grade-save-status">
${esc(current.answer)}</textarea>
          <small id="grade-count" class="grade-count">${[...current.answer].length} 字</small>
          <p id="grade-save-status" class="muted grade-status" role="status" hidden></p>
        </div>
        ${current.feedback||current.reference ? `<section class="grade-note grade-reference">
          <h2>参考答案</h2>
          <p class="note grade-standard-answer">${esc(current.reference||current.standardAnswer||'回执未提供参考答案。')}</p>
        </section>` : ''}
        <section class="grade-note grade-result">
          <h2>批改反馈</h2>
          <p id="grade-previous-feedback" class="muted" ${!current.feedback || isCurrentGrade(current) ? 'hidden' : ''}>作答已修改，以下反馈对应修改前的作答。</p>
          <p class="note grade-feedback">${esc(current.feedback || '暂无反馈。')}</p>
        </section>
      </div>
      <div class="actions practice-actions">
        <div class="actions">
          ${btn('上一题', 'gradeItem', '', s.grade - 1, s.grade === 0 ? 'disabled' : '')}
          ${btn('下一题', 'gradeItem', 'primary', s.grade + 1, s.grade === grades.length - 1 ? 'disabled' : '')}
        </div>
      </div>
    </article>
  </section>
  <section class="paper pad grade-batch" aria-labelledby="grade-batch-title">
    <h2 id="grade-batch-title">批量批改</h2>
    <p class="muted">有 <span id="grade-pending-count">${pendingCount}</span> 道作答待批改。复制后交给 AI，再粘贴整批 JSON 回执。</p>
    <div class="actions">
      ${btn('复制全部待批改作答', 'copyGrade', 'primary', '', pendingCount ? '' : 'disabled')}
      ${btn(s.receipt ? '收起批量回执' : '粘贴批量回执', 'receipt', '', '', `aria-expanded="${s.receipt}"`)}
    </div>
    ${s.receipt ? `<div class="ruled grade-receipt">
      <label for="receipt-text"><b>粘贴批量 JSON 回执</b></label>
      <textarea id="receipt-text" autocomplete="off" spellcheck="false"></textarea>
      ${btn('导入批改反馈', 'import', 'primary')}
    </div>` : ''}
    <p id="copy-status" class="muted" role="status">${esc(s.gradeMessage)}</p>
  </section>
  <dialog class="practice-sheet grade-sheet" id="grade-sheet" aria-labelledby="grade-sheet-title">
    <nav class="nums question-nav" aria-labelledby="grade-sheet-title">
      <div class="actions spread">
        <h2 id="grade-sheet-title">我的作答</h2>
        ${btn('关闭', 'closePracticeNav', 'quiet')}
      </div>
      ${navigation}
    </nav>
  </dialog>`;
}
function resultList(){
  const q=s.query.trim().toLocaleLowerCase(), selected=Number(route().ch??0);
  const groups=lessons.map((lesson,i)=>({lesson,i,points:lesson.items.filter(point=>
    !q||lesson.title.toLocaleLowerCase().includes(q)||point.title.toLocaleLowerCase().includes(q))})).filter(group=>group.points.length);
  if(!groups.length)return '<p class="empty">没有匹配的考点。</p>';
  return groups.map(({lesson,i,points})=>`<details ${q||i===selected?'open':''}>
    <summary>第 ${i+1} 章　${esc(lesson.title)} <small>· ${points.length} 个考点</small></summary>
    <ul>${points.map(point=>`<li>${link('read',esc(point.title),'/' + i + '/point-' + point.id)}</li>`).join('')}</ul></details>`).join('');
}
function index(){return `<section class="paper pad outline"><h1>考点目录</h1><label class="sr" for="search">搜索章节或考点</label><input type="search" id="search" placeholder="搜索章节或考点" value="${esc(s.query)}"><div id="results" aria-live="polite">${resultList()}</div></section>`;}
function check(){
  const rows=lessons.flatMap((lesson,i)=>s.checkCh!==''&&String(i)!==s.checkCh?[]:lesson.items.map(point=>
    `<tr><td>${esc(point.title)}</td><td>${esc(lesson.title)}</td><td>${chip(point.reviewStatus==='checked'?'已核对':'待核对',point.reviewStatus==='checked'?'status-ok':'status-wait')}</td><td>${link('read','查看出处','/'+i+'/point-'+point.id)}</td></tr>`));
  return `<section class="paper pad"><h1>重点核对</h1><div class="filters">${chapterSelect('check-ch',s.checkCh)}</div><table class="mobile-table"><thead><tr><th scope="col">知识点</th><th scope="col">章节</th><th scope="col">核对状态</th><th scope="col">出处</th></tr></thead><tbody>${rows.join('')}</tbody></table></section>`;
}
const views={home,read,quiz,wrong,grade,index,check};
function render(){
  const {name,ch}=route();
  stopLessonVisuals();activeLessons.clear();
  by('crumb').textContent=modes[name];
  by('menu').innerHTML=Object.entries(modes).map(([key,label])=>`<a href="#${key}" ${key===name?'aria-current="page"':''}>${label}</a>`).join('');
  app.innerHTML=views[name](ch);
  if(name==='read')renderReading();
  if(name==='quiz'&&by('quiz-reference'))renderQuizReference(by('quiz-reference'));
  if(name==='quiz'&&by('quiz-source'))by('quiz-source').append(reviewSources(questions[s.round?s.round[s.roundAt]:s.quiz].sourceRefs));
  if(name==='grade')by('grade-source').append(reviewSources(grades[s.grade].sourceRefs));
}
function navigate(){
  const {name,ch,anchor}=route();
  if(name==='index'&&ch!==undefined)s.query='';
  render();
  if(name==='read'&&learningProgress.lastChapter!==s.lesson){
    learningProgress.lastChapter=s.lesson;
    recordLearningProgress();
  }
  window.scrollTo(0,0);
  $('main').focus({preventScroll:true});
  const target=anchor&&by(anchor);
  if(target){
    if(name==='read'&&pointById.has(anchor.slice(6)))target.querySelector('details.review-sources')?.setAttribute('open','');
    target.scrollIntoView({block:'start'});
  }
}
onStateReplaced=()=>{readReviewProgress();render();};
function tell(message){by('live').textContent=message;}
async function copy(text){const line=by('copy-status');try{await navigator.clipboard.writeText(text);line.textContent='已复制。';}catch{line.textContent='浏览器未允许自动复制，可以手动复制下方文字。';const box=document.createElement('textarea');box.setAttribute('aria-label','待复制文字');box.value=text;box.readOnly=true;line.after(box);box.focus();box.select();}}
function nextQuiz(){if(s.round){s.roundAt++;}else if(quizOrder.indexOf(s.quiz)<quizOrder.length-1){s.quiz=quizOrder[quizOrder.indexOf(s.quiz)+1];}else{location.hash='wrong';}}
function startRound(ids){if(!ids.length)return;s.round=ids;s.roundAt=0;for(const id of ids){delete s.choices['r'+id];delete s.checked['r'+id];}location.hash='quiz';}
function refresh(el){const selector=el?.matches?.('select')?'#'+el.id:'';render();const target=selector?app.querySelector(selector):el?.dataset?.do?[...app.querySelectorAll('[data-do]')].find(x=>x.dataset.do===el.dataset.do&&x.dataset.i===el.dataset.i&&!x.disabled):null;(target||$('main')).focus({preventScroll:true});}
const practiceMobile = matchMedia('(max-width: 720px)');
practiceMobile.addEventListener('change', () => {
  if (!practiceMobile.matches) app.querySelector('.practice-sheet[open]')?.close();
});
app.addEventListener('click',e=>{
 const sheet = app.querySelector('.practice-sheet');
 if (sheet?.open && e.target === sheet) { sheet.close(); return; }
 const b=e.target.closest('[data-do]');if(!b)return;const {do:a,i}=b.dataset;
 const fromSheet = sheet?.contains(b);
 switch(a){
 case 'openPracticeNav':
   b.focus({preventScroll:true});
   sheet.showModal();
   sheet.querySelector('[aria-current]')?.focus();
   return;
 case 'closePracticeNav': sheet.close(); return;
 case 'lesson':location.hash='read/'+i;return;
 case 'completeLesson':
   learningProgress.completedChapters.add(s.lesson);
   recordLearningProgress();
   tell('本章已学完，学习进度已更新。');
   break;
 case 'noop':if(fromSheet)sheet.close();return;
 case 'jump':if(s.round)s.roundAt=s.round.indexOf(Number(i));else s.quiz=Number(i);break;
 case 'nextQuiz':nextQuiz();break;
 case 'checkQuiz':checkQuiz();return;
 case 'wrongTab':s.wrongTab=i;break;
 case 'round':startRound(wrongIds());return;
 case 'redo':startRound([Number(i)]);return;
 case 'gradeItem':s.grade=Number(i);break;
 case 'copyGrade':{
   const pending=pendingGrades();
   if (pending.length) copy(gradeBatchText(pending));
   return;
 }
 case 'receipt':s.receipt=!s.receipt;s.gradeMessage='';break;
 case 'import':{
   const error=importGradeReceipt(by('receipt-text').value);
   if (error) { by('copy-status').textContent=error; return; }
   break;
 }
 }
 if (fromSheet) sheet.close();
 refresh(b);
 if (practiceMobile.matches && (a === 'jump' || a === 'nextQuiz' || a === 'gradeItem')) {
   window.scrollTo(0, 0);
   (fromSheet ? app.querySelector('.practice-open-nav') : $('main'))?.focus({preventScroll:true});
 }
});
function checkQuiz(){
  const id=s.round?s.round[s.roundAt]:s.quiz, key=(s.round?'r':'q')+id;
  const question=questions[id], picks=s.choices[key]||[];
  if(!picks.length||s.checked[key])return;
  const correct=picks.length===question.correct.length&&picks.every(pick=>question.correct.includes(pick));
  s.checked[key]=true;
  if(!correct||s.wrong[id])s.wrong[id]=correct?'done':'pending';
  learningProgress.questions.add(id);
  s.checked['q'+id]=true;
  s.choices['q'+id]=picks;
  recordPractice();
  render();
  const feedback=app.querySelector('.quiz-card .feedback');
  feedback.focus({preventScroll:true});
  feedback.scrollIntoView({block:'nearest'});
}
app.addEventListener('change', e=>{
  const target=e.target;
  if(target.name==='option'){
    const id=s.round?s.round[s.roundAt]:s.quiz, key=(s.round?'r':'q')+id;
    if(s.checked[key])return;
    s.choices[key]=[...app.querySelectorAll('[name="option"]:checked')].map(option=>Number(option.value));
    if(questions[id].type!=='multiple')checkQuiz();
    else app.querySelector('[data-do="checkQuiz"]').disabled=!s.choices[key].length;
  }
  if(target.id==='wrong-ch'){s.wrongCh=target.value;refresh(target);}
  if(target.id==='check-ch'){s.checkCh=target.value;refresh(target);}
});
app.addEventListener('input',e=>{
  if(e.target.id==='search'){s.query=e.target.value;by('results').innerHTML=resultList();}
  if(e.target.id==='grade-answer' && !e.isComposing) updateGradeAnswer(e.target.value);
});
app.addEventListener('compositionend',e=>{
  if(e.target.id==='grade-answer') updateGradeAnswer(e.target.value);
});
by('menu').addEventListener('click',e=>{if(e.target.closest('a')?.hash==='#quiz'&&s.round){s.round=null;s.roundAt=0;render();}});
window.addEventListener('hashchange',e=>{if(e.oldURL.endsWith('#quiz')&&route().name!=='quiz'){s.round=null;s.roundAt=0;}navigate();});navigate();
