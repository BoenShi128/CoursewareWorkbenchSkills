initSave();
const nav=el('ul'), resume=el('div');$('course-nav').append(nav,resume);$('review-label').textContent=C.reviewDepth==='summary'?'重点速览':'期末复习';
const points=byId(C.knowledgePoints), formulas=byId(C.formulas), visualByOwner=byId(C.visuals||[],'ownerId');
const interactive=C.reviewDepth==='interactive', checkedChapters=C.chapters.filter(ch=>C.knowledgePoints.some(k=>k.chapterId===ch.id&&k.reviewStatus==='checked'));
const suggested=C.reviewTasks?.length?C.reviewTasks:checkedChapters.slice(0,3).map(ch=>({chapterId:ch.id,action:'复习：'+ch.title}));
const marks=new Map();
function chapterJump(title,id,cls='chapter-link'){return el('a',{class:cls,href:'#chapter-'+id},title);}
function setReviewHome(){
  if(!interactive)return;
  const done=new Set(state.reviewedChapterIds||[]), next=suggested.find(t=>!done.has(t.chapterId))||checkedChapters.filter(ch=>!done.has(ch.id)).map(ch=>({chapterId:ch.id,action:'复习：'+ch.title}))[0];
  for(const [id,b] of marks){b.textContent=done.has(id)?'取消完成标记':'标记本章已复习';b.setAttribute('aria-pressed',String(done.has(id)));}
  const resumeId=state.resume?.targetId;
  const sourceRows=C.sources.map(s=>s.title);
  const taskList=suggested.length?el('ul',{class:'home-tasks'},suggested.map(t=>el('li',{},el('span',{class:'task-state'},done.has(t.chapterId)?'已复习':'待复习'),chapterJump(t.action,t.chapterId)))):el('p',{},'还没有核对过的章节。可先到目录查看待核内容。');
  const hero=el('div',{class:'review-hero'},el('h2',{},'今天先做'),taskList,next?chapterJump('开始下一项：'+next.action,next.chapterId,'btn home-start'):el('a',{class:'btn home-start',href:'#review-index-title'},'查看章节目录'));
  const complete=checkedChapters.filter(ch=>done.has(ch.id)).length;
  const progress=el('section',{class:'plate pad home-progress'},el('div',{class:'row-split'},el('h2',{},'复习进度'),el('span',{},`${complete} / ${checkedChapters.length} 章`)),checkedChapters.length?el('progress',{value:complete,max:checkedChapters.length,'aria-label':'已复习章节'}):null,el('p',{},'在章节里标记已复习，才计入进度。'));
  const tools=el('aside',{class:'home-tools stack'},el('section',{class:'plate pad stack'},el('h2',{},'查资料'),el('a',{class:'chapter-link',href:'#review-index-title'},`章节目录（${C.chapters.length} 章）`),sourceRows.length?el('details',{},el('summary',{},'本页用了哪些资料'),list(sourceRows)):null,el('p',{class:'small'},'要点下方可查看对应页码。')),el('section',{class:'plate pad stack'},el('h2',{},'接着学'),courseChapters.has(resumeId)?chapterJump('回到上次位置',resumeId,'btn'):el('p',{class:'small'},'还没有标记学习位置。'),button('学习存档',()=>$('save-open').click())));
  const home=$('review-home');home.replaceChildren(el('div',{class:'stack home-main'},hero,progress),tools);home.hidden=false;
}
function syncResume(refresh=true){
  const target=state.resume?.targetId;
  resume.replaceChildren(courseChapters.has(target)?continueLink('chapter-'+target):'');
  for(const link of nav.querySelectorAll('a')){
    if(link.hash===(location.hash.startsWith('#chapter-')?location.hash:'#chapter-'+(target||C.chapters[0]?.id)))link.setAttribute('aria-current','location');
    else link.removeAttribute('aria-current');
  }
  if(refresh)setReviewHome();
}
for(const ch of C.chapters){const id='chapter-'+ch.id;const li=navLink(ch.title,id);li.querySelector('a').addEventListener('click',()=>{stopLessonVisuals();rememberSection(ch.id);syncResume();});nav.append(li);
  const items=C.knowledgePoints.filter(x=>x.chapterId===ch.id);
  const mark=interactive&&items.some(k=>k.reviewStatus==='checked')?button('标记本章已复习',()=>{
    const done=new Set(state.reviewedChapterIds||[]);if(done.has(ch.id))done.delete(ch.id);else done.add(ch.id);state.reviewedChapterIds=[...done];rememberSection(ch.id);syncResume();
  }):null;
  if(mark)marks.set(ch.id,mark);
  $('review-content').append(el('section',{id,class:'review-chapter plate'},el('div',{class:'section-heading'},el('h2',{},ch.title),el('div',{class:'actions'},button('标记学习位置',()=>{rememberSection(ch.id);syncResume();}),mark)),items.length?items.map(k=>el('article',{class:'review-entry'},el('h3',{},k.title),el('p',{class:'body-text'},k.body),k.reviewStatus!=='checked'?el('p',{class:'note warn'},'本条尚未核对，请对照材料。'):null,k.commonConfusion?el('p',{class:'note'},'易混淆：'+k.commonConfusion):null,k.formulaIds.map(v=>formulas.has(v)?formulaBlock(formulas.get(v),visualByOwner):null),C.reviewDepth==='interactive'?lessonVisual(visualByOwner.get(k.id))|| (visualByOwner.get(k.id)?.kind==='steps-svg'?el('details',{},el('summary',{},visualByOwner.get(k.id).title),list(visualByOwner.get(k.id).frames,true)):null):null,reviewSources(k.sourceRefs))):el('p',{class:'note'},'本章没有可展示的要点。')));
}
window.addEventListener('hashchange',()=>syncResume(false));onStateReplaced=syncResume;syncResume();
