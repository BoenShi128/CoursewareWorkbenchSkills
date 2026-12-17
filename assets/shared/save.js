const course=C;
const coursesQuestions=byId(C.questions), courseSteps=byId(C.experiments.flatMap(e=>e.steps)), courseChapters=byId(C.chapters);
const saveKey=`courseware/v1/${encodeURIComponent(C.courseId)}/${C.mode}`;
const maxSave=16*1024*1024;
let state=emptySave(), pendingSave=null, importTicket=0;
let onStateReplaced=()=>{};
function emptySave(){return {kind:'learning-save',schemaVersion:1,courseId:C.courseId,contentVersion:C.contentVersion,mode:C.mode,exportedAt:new Date().toISOString(),resume:{},completedSteps:[],attempts:[],favoriteQuestionIds:[]};}
function validateAnswer(q,a){if(!q||q.answerStatus!=='verified'||q.reviewStatus!=='checked'||!q.answer||!a)return false;if(q.type==='true-false')return typeof a.boolean==='boolean';
  return Array.isArray(a.optionIds)&&a.optionIds.length>0&&(q.type!=='single'||a.optionIds.length===1)&&new Set(a.optionIds).size===a.optionIds.length&&a.optionIds.every(id=>q.options.some(o=>o.id===id));}
function judge(q,a){return q.type==='true-false'?a.boolean===q.answer.boolean:a.optionIds.length===q.answer.optionIds.length&&a.optionIds.every(id=>q.answer.optionIds.includes(id));}
function normalizeSave(input){
  if(input?.kind!=='learning-save')throw Error('请粘贴从学习网页复制的存档文字，或选择旧 JSON 存档。');
  if(input.schemaVersion!==1)throw Error('这个学习存档的格式版本不受支持。');
  if(input.courseId!==C.courseId)throw Error('这份存档属于另一门课，未替换现有记录。');
  if(input.mode!==C.mode)throw Error('课程相同，但存档用途不同，未替换现有记录。');
  if(input.contentVersion>C.contentVersion)throw Error('存档来自更新的网页。请先打开该版本。');
  const err=schemaCheck(CONTRACT,CONTRACT.$defs.save,input);if(err)throw Error('存档内容不完整或格式有误，未替换现有记录。');
  const ids=new Set();const perAttempt=byId(input.attempts);
  for(const a of input.attempts){
    if(ids.has(a.id))throw Error('存档有重复的答题记录。');ids.add(a.id);
    const q=coursesQuestions.get(a.questionId);
    if(q?.revision===a.revision&&a.state!=='self-reviewed'&&(!validateAnswer(q,a.response)||judge(q,a.response)!==(a.state==='correct')))throw Error('存档中的作答和本版答案对不上。');
  }
  if(new Set(input.completedSteps.map(a=>a.stepId)).size!==input.completedSteps.length)throw Error('存档有重复的勾选记录。');
  if(C.mode==='quiz'){
    const claimed=new Set();
    for(const h of input.quizHistory||[]){
      if(ids.has(h.id)||new Set(h.items.map(x=>x.questionId)).size!==h.items.length)throw Error('存档的交卷历史有重复项。');ids.add(h.id);
      for(const row of h.items)if(row.attemptId){
        const a=perAttempt.get(row.attemptId);
        if(!a||a.questionId!==row.questionId||a.revision!==row.revision||a.submittedAt!==h.submittedAt||a.state==='self-reviewed'||claimed.has(a.id))throw Error('存档的交卷与作答记录对不上。');claimed.add(a.id);
      }
    }
    if(input.quizDraft){
      const d=input.quizDraft;
      if(d.index>=d.items.length||ids.has(d.id)||new Set(d.items.map(x=>x.questionId)).size!==d.items.length)throw Error('存档的练习草稿有重复项，或位置不在题目范围内。');
      for(const row of d.items){const q=coursesQuestions.get(row.questionId);if(q?.revision===row.revision&&row.response&&!validateAnswer(q,row.response))throw Error('草稿中的选项不在本版题目中。');}
    }
  }
  const next=structuredClone(input), notes=[];
  if(input.contentVersion<C.contentVersion) notes.push('内容已更新。旧记录保留，修订题的成绩和修订步骤的勾选不沿用。');
  if(next.quizDraft){
    const d=next.quizDraft, at=d.items[d.index]?.questionId;
    const items=d.items.flatMap(row=>{
      const q=coursesQuestions.get(row.questionId);
      if(!q||!validateAnswer(q,q.answer))return [];
      return row.revision===q.revision?[row]:[{questionId:q.id,revision:q.revision}];
    });
    if(items.length!==d.items.length||items.some((row,i)=>row.questionId!==d.items[i]?.questionId||row.revision!==d.items[i]?.revision)) notes.push('已更新练习草稿：修订题的旧选择已清除，移除或不可判的题已跳过。');
    if(items.length)next.quizDraft={...d,index:Math.max(0,items.findIndex(row=>row.questionId===at)),items}; else delete next.quizDraft;
  }
  const target=next.resume?.targetId;
  if(target&&!(courseSteps.has(target)||courseChapters.has(target)||coursesQuestions.has(target))){next.resume={};notes.push('上次的位置已移除，将从本页开头继续。');}
  if(next.reviewedChapterIds){
    if(new Set(next.reviewedChapterIds).size!==next.reviewedChapterIds.length)throw Error('存档有重复的复习章节。');
    if(input.contentVersion<C.contentVersion){delete next.reviewedChapterIds;notes.push('复习内容已更新，章节完成标记已清除，请按新版确认。');}
    else next.reviewedChapterIds=next.reviewedChapterIds.filter(id=>courseChapters.has(id));
  }
  next.contentVersion=C.contentVersion;
  return {next,notes};
}
function persist(){try{localStorage.setItem(saveKey,JSON.stringify(state));show($('storage-notice'),'');}catch{show($('storage-notice'),C.mode==='lab'?'浏览器没能保存实验进度。当前窗口仍可使用。':'浏览器没能保存。当前窗口仍可使用，关闭前请导出存档。');}}
function loadLocal(){try{const raw=localStorage.getItem(saveKey);if(raw){const {next,notes}=normalizeSave(JSON.parse(raw));state=next;if(notes.length)show($('storage-notice'),notes.join(' '));}}catch{show($('storage-notice'),C.mode==='lab'?'没能读取本地实验进度，将从本页开始。':'没能读取本地记录。从本页开始，也可以导入以前导出的存档。');}}
function download(data,suffix){const blob=new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}), url=URL.createObjectURL(blob);
  const link=el('a',{download:`${C.courseId}-${C.mode}-${suffix}.json`,href:url});document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);}
function announceSave(text){show($('save-message'),text);}
function initSave(){
  if($('course-title'))$('course-title').textContent=C.title;
  loadLocal();
  const dialog=$('save-dialog'), input=$('save-input'), output=$('save-text');
  const pack=()=>({...state,exportedAt:new Date().toISOString()});
  const clear=()=>{++importTicket;pendingSave=null;$('save-import').value='';$('save-confirmation').hidden=true;};
  const reset=()=>{clear();input.value='';output.value='';$('save-copy-area').hidden=true;$('save-paste-area').hidden=true;};
  $('save-open').onclick=()=>{reset();announceSave('');dialog.showModal();};$('save-close').onclick=()=>dialog.close();
  dialog.addEventListener('close',reset);
  $('save-copy').onclick=async()=>{
    clear();const ticket=importTicket;
    const raw=JSON.stringify(pack());
    if(new Blob([raw]).size>maxSave){announceSave('存档超过可恢复的大小，未复制。');return;}
    output.value=raw;$('save-copy-area').hidden=false;
    try{await navigator.clipboard.writeText(raw);if(ticket===importTicket&&dialog.open)announceSave('已复制。把文字发给自己，到另一台设备粘贴。');}
    catch{if(ticket!==importTicket||!dialog.open)return;output.focus();output.select();announceSave('没能自动复制。请选中文本，用键盘或长按菜单复制。');}
  };
  $('save-paste').onclick=()=>{clear();$('save-paste-area').hidden=false;input.focus();announceSave('');};
  input.oninput=()=>{clear();announceSave('');};
  function inspect(raw,ticket){
    if(ticket!==importTicket||!dialog.open)return;
    if(!raw.trim())throw Error('先粘贴存档文字，再检查。');
    if(new Blob([raw]).size>maxSave)throw Error('这份存档太大，未读取。');
    let parsed;try{parsed=JSON.parse(raw.replace(/^\uFEFF/,''));}catch{throw Error('存档文字不完整或格式不对，请从原设备重新复制。');}
    const result=normalizeSave(parsed);pendingSave=result.next;
    announceSave(`存档时间：${localDate(parsed.exportedAt)}。含 ${parsed.attempts.length} 条作答、${parsed.completedSteps.length} 个实验步骤、${parsed.reviewedChapterIds?.length||0} 个已复习章节、${parsed.favoriteQuestionIds.length} 道收藏${parsed.quizDraft?'，有未交卷的练习':''}。${result.notes.join(' ')} 确认会替换当前进度；如需保留，请先复制或下载当前存档。`);
    $('save-confirmation').hidden=false;
  }
  $('save-check').onclick=()=>{clear();try{inspect(input.value,importTicket);}catch(e){announceSave(e.message);}};
  $('save-export').onclick=()=>{download(pack(),'学习存档');announceSave('已请求下载。请在浏览器下载列表中查看。');};
  $('save-import').onchange=async e=>{
    const file=e.target.files[0];clear();const ticket=importTicket;if(!file)return;
    try{if(file.size>maxSave)throw Error('这份存档太大，未读取。');inspect(await file.text(),ticket);}
    catch(e){if(ticket===importTicket&&dialog.open)announceSave(e.message);}
  };
  $('save-cancel').onclick=()=>{clear();announceSave('已取消，现有记录没变。');};
  $('save-confirm').onclick=()=>{if(!pendingSave)return;state=pendingSave;reset();persist();onStateReplaced();announceSave('已恢复存档。');};
}
