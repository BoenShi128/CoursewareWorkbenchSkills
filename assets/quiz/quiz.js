initSave();
const gradeable=q=>validateAnswer(q,q?.answer);
const labels={sequence:'顺序刷题',random:'随机刷题',wrong:'错题重练',saved:'收藏重练',memorize:'背题／浏览','saved-browse':'我的收藏',review:'交卷回顾'};
const types={single:'单选题',multiple:'多选题','true-false':'判断题',subjective:'主观题'};
const ungraded={missing:'材料未附可核对的答案。',conflict:'材料中的答案互相冲突。','needs-review':'答案还没有核对。','reference-only':'这道题只供自评。'};
const page=q=>coursesQuestions.get(q);
let active=null;
function currentAttempts(){return state.attempts.filter(a=>a.revision===page(a.questionId)?.revision&&a.state!=='self-reviewed'&&gradeable(page(a.questionId)));}
function wrongIds(){const last=new Map();for(const a of currentAttempts()){if(!last.has(a.questionId)||Date.parse(a.submittedAt)>=Date.parse(last.get(a.questionId).submittedAt))last.set(a.questionId,a);}return new Set([...last].filter(([,a])=>a.state==='incorrect').map(([id])=>id));}
function percent(n,d){return d?`${Math.round(n*100/d)}%`:'—';}
function stats(){const a=currentAttempts(),wrong=wrongIds(),total=C.questions.filter(gradeable).length,unique=new Set(a.map(x=>x.questionId)).size;
  const revised=new Set(state.attempts.filter(x=>gradeable(page(x.questionId))&&x.revision!==page(x.questionId)?.revision).map(x=>x.questionId));for(const x of a)revised.delete(x.questionId);
  $('quiz-stats').replaceChildren(el('span',{},`覆盖率 ${percent(unique,total)}（已作答 ${unique} / ${total} 道可判题）`),el('span',{},`正确率 ${percent(a.filter(x=>x.state==='correct').length,a.length)}（答对 ${a.filter(x=>x.state==='correct').length} / ${a.length} 次有效作答）`),el('span',{},`待重练错题 ${wrong.size} 道 · 改版需重练 ${revised.size} 道 · 收藏 ${state.favoriteQuestionIds.filter(id=>page(id)).length} 道`));}
function setView(id){for(const x of ['quiz-home','question-view','history-view'])$(x).hidden=x!==id;}
function byChapter(){const c=$('chapter').value;return C.questions.filter(q=>!c||q.chapterId===c);}
function refreshHome(){const pool=byChapter(),n=pool.filter(gradeable).length;
  $('bank-count').textContent=`${pool.length} 道题，其中 ${n} 道可判分`;for(const b of document.querySelectorAll('[data-start]'))if(['sequence','random'].includes(b.dataset.start))b.disabled=n===0;
  const count=$('draw-count');count.max=String(Math.min(n,1000));count.disabled=!n;if(Number(count.value)>Number(count.max)&&n)count.value=count.max;
  $('resume-box').hidden=!state.quizDraft; if(state.quizDraft){const d=state.quizDraft;$('resume-info').textContent=`未交卷：${labels[d.mode]} · 第 ${d.index+1}/${d.items.length} 题`;}
  stats();}
function home(message=''){active=null;setView('quiz-home');show($('quiz-message'),message);refreshHome();}
function dialog(title,text,confirm,back,done){const d=$('quiz-dialog');$('quiz-dialog-title').textContent=title;$('quiz-dialog-text').textContent=text;$('quiz-dialog-ok').textContent=confirm;$('quiz-dialog-back').textContent=back;
  $('quiz-dialog-back').onclick=()=>d.close();$('quiz-dialog-ok').onclick=()=>{d.close();done();};d.showModal();}
function start(mode){const pool=byChapter();const wrong=wrongIds();let candidates=pool.filter(gradeable);
  if(mode==='wrong'){
    const current=new Set(currentAttempts().map(a=>a.questionId));const revised=new Set(state.attempts.filter(a=>page(a.questionId)?.revision!==a.revision&&!current.has(a.questionId)).map(a=>a.questionId));
    candidates=candidates.filter(q=>wrong.has(q.id)||revised.has(q.id));
  }
  if(mode==='saved'){
    candidates=pool.filter(q=>state.favoriteQuestionIds.includes(q.id));if(!candidates.length){home('本章还没有收藏的题。');return;}
    active={mode:'saved-browse',index:0,items:candidates.map(q=>({questionId:q.id,revision:q.revision}))};renderQuestion(true);return;
  }
  if(mode==='memorize'){
    if(!pool.length){home('本章没有可浏览的题。');return;}
    active={mode,index:0,items:pool.map(q=>({questionId:q.id,revision:q.revision}))};renderQuestion(true);return;
  }
  if(!candidates.length){home(mode==='wrong'?'本章没有待重练的题。':'本章没有可判分的题，可以先浏览。');return;}
  if(mode==='random'){
    const n=$('draw-count').valueAsNumber;const max=Math.min(candidates.length,1000);
    if(!Number.isInteger(n)||n<1||n>max){home(`随机题量请输入 1 到 ${max} 之间的整数。`);$('draw-count').focus();return;}
    for(let i=0;i<n;i++){const j=i+Math.floor(Math.random()*(candidates.length-i));[candidates[i],candidates[j]]=[candidates[j],candidates[i]];}candidates=candidates.slice(0,n);
  }
  const go=()=>{state.quizDraft={id:uid(),mode,index:0,items:candidates.map(q=>({questionId:q.id,revision:q.revision}))};active=state.quizDraft;persist();renderQuestion(true);};
  if(state.quizDraft)dialog('有一组未交卷的练习','开始新练习会替换旧草稿，已交卷的历史不变。','开始新练习','保留草稿',go);else go();
}
function answerText(q,r){if(!r)return '未作答';if(typeof r.boolean==='boolean')return r.boolean?'对':'错';return (r.optionIds||[]).map(id=>q.options?.find(o=>o.id===id)?.text??'旧版选项').join('；');}
function attemptFor(row){return state.attempts.find(a=>a.id===row.attemptId);}
function resultText(row){const a=attemptFor(row);return a?.state==='correct'?'答对':a?.state==='incorrect'?'答错':'未作答';}
function goTo(index){const keepSheet=Boolean($('answer-sheet')?.parentElement.open);active.index=index;if(active===state.quizDraft)persist();renderQuestion(true);if(keepSheet&&$('answer-sheet'))$('answer-sheet').parentElement.open=true;}
function finish(){const draft=state.quizDraft;if(!draft||active!==draft)return;
  const missing=draft.items.filter(r=>!r.response).length;
  dialog('确认交卷',missing?`还有 ${missing} 道题没答。可以返回检查，也可以现在交卷。`:'题目已答完。交卷后可以查看结果和解析。','确认交卷','返回检查',()=>{
    if(state.quizDraft!==draft)return;const at=new Date().toISOString();
    const history={id:draft.id,mode:draft.mode,submittedAt:at,items:draft.items.map(({questionId,revision,response})=>{
      const row={questionId,revision};if(response){const q=page(questionId);const event={id:uid(),questionId,revision,submittedAt:at,state:judge(q,response)?'correct':'incorrect',response};state.attempts.push(event);row.attemptId=event.id;}return row;
    })};state.quizHistory??=[];state.quizHistory.push(history);delete state.quizDraft;persist();openHistory(history);});}
function openHistory(h){active={mode:'review',index:0,items:h.items,history:h};renderQuestion(true);}
function showHistory(){active=null;setView('history-view');const host=$('history-view');host.replaceChildren(el('h2',{tabindex:'-1'},'答题历史'));
  const history=[...(state.quizHistory||[])].reverse();
  if(!history.length&&!state.attempts.length)host.append(el('p',{class:'note'},'还没有交卷记录。做完一组题后可以来这里回看。'));
  for(const h of history){const attempts=h.items.map(attemptFor).filter(Boolean),correct=attempts.filter(a=>a.state==='correct').length,missing=h.items.length-attempts.length;
    host.append(el('article',{class:'history-item'},el('h3',{},labels[h.mode]),el('p',{},`${localDate(h.submittedAt)} · 答对 ${correct} / ${attempts.length} · 未答 ${missing}`),button('查看作答',()=>openHistory(h))));}
  const grouped=new Set(history.flatMap(x=>x.items.map(r=>r.attemptId)));
  const legacy=state.attempts.filter(a=>!grouped.has(a.id)).reverse();if(legacy.length){host.append(el('h3',{},'未分组的旧记录'));for(const a of legacy){host.append(el('article',{class:'history-item'},el('p',{},`${page(a.questionId)?.prompt||'原题已移除'} · ${localDate(a.submittedAt)} · ${a.state==='self-reviewed'?'已自评':resultText({attemptId:a.id})}`),button('查看记录',()=>openHistory({items:[{questionId:a.questionId,revision:a.revision,attemptId:a.id}]}))));}}
  host.querySelector('h2').focus({preventScroll:true});}
function renderQuestion(focus=false){
  if(!active?.items.length){home();return;}setView('question-view');stats();const host=$('question-view'), row=active.items[active.index], q=page(row.questionId);const playing=active===state.quizDraft, reviewing=active.mode==='review';
  const old=reviewing&&q?.revision!==row.revision, a=reviewing?attemptFor(row):null;
  const h=el('h2',{tabindex:'-1',id:'current-question'},old?'旧版题目':q?.prompt??'原题已移除');
  const tag=el('span',{class:'tag'},`${labels[active.mode]} · 第 ${active.index+1}/${active.items.length} 题`);
  host.replaceChildren(tag,h);
  if(!q||old){host.append(el('p',{class:'note warn'},'这道题已修订或移除。只保留当时的作答结果，不用新版答案解释旧记录。'),el('p',{},resultText(row)));}
  else {
    const favorite=state.favoriteQuestionIds.includes(q.id);
    const star=button(favorite?'取消收藏':'收藏本题',()=>{if(state.favoriteQuestionIds.includes(q.id))state.favoriteQuestionIds=state.favoriteQuestionIds.filter(id=>id!==q.id);else state.favoriteQuestionIds.push(q.id);persist();const fav=state.favoriteQuestionIds.includes(q.id);star.textContent=fav?'取消收藏':'收藏本题';star.setAttribute('aria-pressed',String(fav));stats();},'btn',{'aria-pressed':String(favorite),id:'favorite'});
    host.append(el('div',{class:'row-split'},el('span',{class:'muted'},types[q.type]+(q.origin==='ai-authored'?' · AI 自编练习':q.origin==='synthetic-test'?' · 合成样题':'')),star));
    const choices=q.type==='true-false'?[{id:'true',text:'对'},{id:'false',text:'错'}]:q.options||[];
    const r=playing?row.response:a?.response;
    if(choices.length){const group=el('fieldset',{class:'options'},el('legend',{class:'sr'},playing?'请选择答案':'题目选项'));choices.forEach((o,i)=>{
      const checked=q.type==='true-false'?String(r?.boolean)===o.id:r?.optionIds?.includes(o.id);
      const input=el('input',{type:q.type==='multiple'?'checkbox':'radio',name:'quiz-answer',value:o.id});input.checked=!!checked;
      if(playing)input.onchange=()=>{const ids=[...group.querySelectorAll('input:checked')].map(x=>x.value);if(!ids.length)delete row.response;else row.response=q.type==='true-false'?{boolean:ids[0]==='true'}:{optionIds:ids};persist();syncSheet();};
      group.append(playing?el('label',{class:'option'},input,`${String.fromCharCode(65+i)}. ${o.text}`):el('div',{class:'option'},`${String.fromCharCode(65+i)}. ${o.text}${checked?'（你的选择）':''}`));});host.append(group);}
    if(!playing){
      if(reviewing)host.append(el('p',{class:'note'},resultText(row)));
      host.append(el('section',{class:'note stack'},el('h3',{},gradeable(q)?'答案与解析':'参考与说明'),gradeable(q)?el('p',{},'参考答案：'+answerText(q,q.answer)):el('p',{},ungraded[q.answerStatus]||'这道题不参与自动评分。'),el('p',{},q.explanation||q.referenceText||'材料未附解析。'),sources(q.sourceRefs)));
      if(active.mode==='saved-browse')host.append(button('重练本章已收藏的可判题',()=>{const candidates=active.items.filter(x=>state.favoriteQuestionIds.includes(x.questionId)&&gradeable(page(x.questionId)));if(!candidates.length){home('本章没有可判分的收藏题。');return;}const make=()=>{state.quizDraft={id:uid(),mode:'saved',index:0,items:structuredClone(candidates)};active=state.quizDraft;persist();renderQuestion(true);};if(state.quizDraft)dialog('有一组未交卷的练习','重练收藏会替换旧草稿，已交卷的历史不变。','开始重练','保留草稿',make);else make();}));
    }
  }
  const step=(label,offset)=>button(label,()=>goTo(active.index+offset),'btn',{disabled:active.index+offset<0||active.index+offset>=active.items.length?'':null});
  const sheet=el('div',{class:'answer-grid',id:'answer-sheet'});if(playing){host.append(el('details',{},el('summary',{},'答题卡'),sheet));syncSheet();}
  host.append(el('div',{class:'actions'},step('上一题',-1),step('下一题',1),playing?button('交卷',finish,'btn primary',{id:'finish-quiz'}):null,button(reviewing?'返回历史':'返回练习设置',reviewing?showHistory:()=>home())));
  if(focus)h.focus({preventScroll:true});
}
function syncSheet(){const sheet=$('answer-sheet');if(!sheet)return;const lastFocus=document.activeElement?.dataset?.index;
  sheet.replaceChildren(...active.items.map((r,i)=>button(`${i+1} ${i===active.index?'当前 · ':''}${r.response?'已答':'未答'}`,()=>goTo(i),'btn',{'aria-current':i===active.index?'true':null,'data-index':i})));if(lastFocus!==undefined)sheet.querySelector(`[data-index="${Number(lastFocus)}"]`)?.focus();}
$('chapter').append(el('option',{value:''},'全部章节'),...C.chapters.map(ch=>el('option',{value:ch.id},ch.title)));
$('chapter').onchange=()=>{show($('quiz-message'),'');refreshHome();};$('go-home').onclick=()=>home();$('go-history').onclick=showHistory;
$('quiz-resume').onclick=()=>{if(state.quizDraft){active=state.quizDraft;renderQuestion(true);}};
for(const b of document.querySelectorAll('[data-start]'))b.onclick=()=>start(b.dataset.start);
onStateReplaced=()=>home();home();

