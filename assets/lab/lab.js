$('course-title').textContent=C.title;
loadLocal();
const checkboxMap=new Map(), codeByStep=byId(C.codeBlocks||[],'ownerId');
function codePanel(entry){
  if(!entry)return null;
  const status=el('div',{class:'code-status small',role:'status'});
  const pre=el('pre',{tabindex:'0'},el('code',{},entry.code));
  const copy=button('复制',async()=>{
    try {await navigator.clipboard.writeText(entry.code);status.textContent='已复制。';}
    catch {const sel=getSelection(),range=document.createRange();range.selectNodeContents(pre.firstElementChild);sel.removeAllRanges();sel.addRange(range);status.textContent='已选中代码。请按 Ctrl+C，或长按复制。';}
  });
  return el('div',{class:'code-panel'},el('div',{class:'code-tools'},el('b',{},entry.label),copy),pre,status);
}
const labSteps=[];
const resultPanels=new Map();
const resultFiles=new Map();
let resultWrites=Promise.resolve();
const recordsEnabled=C.pageOptions?.record!==false;

function openResultDatabase(){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(saveKey+'/results',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('attachments',{keyPath:'id'});
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(new Error('附件存储暂时不可用'));
  });
}

async function attachmentTransaction(mode,write){
  const database=await resultDatabase;
  return new Promise((resolve,reject)=>{
    const transaction=database.transaction('attachments',mode);
    const value=write(transaction.objectStore('attachments'));
    transaction.oncomplete=()=>resolve(value?.result);
    transaction.onabort=()=>reject(transaction.error||new Error('附件存储操作中止'));
  });
}

function renderResultFiles(stepId){
  const {files}=resultPanels.get(stepId);
  const rows=[...resultFiles.values()].filter(item=>item.stepId===stepId);
  files.replaceChildren(...rows.map(item=>el('li',{},el('span',{},item.name),
    button('移除',()=>queueResultChange(stepId,async()=>{
      await attachmentTransaction('readwrite',store=>store.delete(item.id));
      resultFiles.delete(item.id);
    }), 'btn', {'aria-label':'移除 '+item.name}))));
}

function queueResultChange(stepId,change){
  const panel=resultPanels.get(stepId);
  show(panel.status,'正在保存附件…');
  resultWrites=resultWrites.then(async()=>{
    try{
      await change();
      renderResultFiles(stepId);
      show(panel.status,'附件已更新。');
    }catch{
      show(panel.status,'附件保存失败，请重试。');
    }
  });
}

function makeResultPanel(stepId){
  const noteKey=saveKey+'/result-note/'+stepId;
  const note=el('textarea',{id:stepId+'-note',placeholder:'记录实际现象、测量值或异常'});
  const noteStatus=el('p',{class:'small',role:'status',hidden:''});
  try{note.value=localStorage.getItem(noteKey)||'';}catch{}
  note.oninput=()=>{
    try{
      localStorage.setItem(noteKey,note.value);
      show(noteStatus,'');
    }catch{
      show(noteStatus,'笔记暂时无法自动保存，仍可下载当前结果。');
    }
  };
  const input=el('input',{type:'file',id:stepId+'-attachment',multiple:'',hidden:''});
  const picker=button('添加截图、数据或日志',()=>input.click(),'btn',{disabled:''});
  const status=el('p',{class:'small',role:'status',hidden:''});
  input.onchange=()=>{
    const added=[...input.files].map(file=>({id:uid(),stepId,name:file.name,file}));
    input.value='';
    if(!added.length)return;
    queueResultChange(stepId,async()=>{
      await attachmentTransaction('readwrite',store=>{
        for(const item of added) store.put(item);
      });
      for(const item of added) resultFiles.set(item.id,item);
    });
  };
  const files=el('ul',{class:'lab-files'});
  resultPanels.set(stepId,{note,picker,files,status});
  return el('section',{class:'lab-results stack'},
    el('div',{class:'lab-results-header'},el('h4',{},'实验结果'),el('small',{},'笔记和附件自动保存到当前浏览器')),
    el('div',{class:'lab-result-field'},el('label',{for:note.id},'结果笔记'),note,noteStatus),
    el('div',{class:'lab-result-field lab-attachments'},picker,input,files,status));
}

function zipName(name){
  return String(name).replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').replace(/[. ]+$/,'').slice(0,120)||'附件';
}

const crcTable=Uint32Array.from({length:256},(_,byte)=>{
  let value=byte;
  for(let bit=0;bit<8;bit++)value=(value>>>1)^((value&1)?0xedb88320:0);
  return value;
});
async function blobCRC(blob){
  let value=0xffffffff;
  const reader=blob.stream().getReader();
  while(true){
    const {done,value:chunk}=await reader.read();
    if(done)break;
    for(const byte of chunk)value=crcTable[(value^byte)&255]^(value>>>8);
  }
  return (value^0xffffffff)>>>0;
}

async function makeZip(entries){
  const encoder=new TextEncoder();
  const localParts=[],centralParts=[];
  let offset=0,centralSize=0;
  if(entries.length>=65535)throw new Error('附件数量超过 ZIP 上限');
  for(const [path,blob] of entries){
    const name=encoder.encode(path);
    if(blob.size>=0xffffffff||offset+30+name.length+blob.size>=0xffffffff)throw new Error('材料体积超过 ZIP 上限');
    const crc=await blobCRC(blob);
    const local=new DataView(new ArrayBuffer(30));
    local.setUint32(0,0x04034b50,true);
    local.setUint16(4,20,true);
    local.setUint16(6,0x800,true);
    local.setUint16(12,33,true);
    local.setUint32(14,crc,true);
    local.setUint32(18,blob.size,true);
    local.setUint32(22,blob.size,true);
    local.setUint16(26,name.length,true);
    localParts.push(local.buffer,name,blob);
    const central=new DataView(new ArrayBuffer(46));
    central.setUint32(0,0x02014b50,true);
    central.setUint16(4,20,true);
    new Uint8Array(central.buffer,6,22).set(new Uint8Array(local.buffer,4,22));
    central.setUint16(28,name.length,true);
    central.setUint32(42,offset,true);
    centralParts.push(central.buffer,name);
    centralSize+=46+name.length;
    offset+=30+name.length+blob.size;
  }
  if(offset+centralSize+22>=0xffffffff)throw new Error('材料体积超过 ZIP 上限');
  const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);
  end.setUint16(8,entries.length,true);
  end.setUint16(10,entries.length,true);
  end.setUint32(12,centralSize,true);
  end.setUint32(16,offset,true);
  return new Blob([...localParts,...centralParts,end.buffer],{type:'application/zip'});
}

async function downloadLabResults(){
  const status=$('lab-download-status');
  const download=$('lab-download');
  download.disabled=true;
  show(status,'正在打包报告材料…');
  try{
    await resultWrites;
    const attachments=[...resultFiles.values()];
    const refs=byId(C.sources,'sourceId');
    const entries=[],summary=[],experiments=[];
    const root='实验报告材料/';
    for(const [experimentIndex,experiment] of C.experiments.entries()){
      const results={id:experiment.id,title:experiment.title,steps:[]};
      experiments.push(results);
      for(const [stepIndex,step] of experiment.steps.entries()){
        const folder=root+`${experimentIndex+1}-${zipName(experiment.title)}/${stepIndex+1}-${zipName(step.title)}/`;
        const files=attachments.filter(item=>item.stepId===step.id);
        const recorded=state.completedSteps.find(item=>item.stepId===step.id&&item.revision===step.revision);
        const note=resultPanels.get(step.id).note.value.trim();
        const names=files.map((item,i)=>`${i+1}-${zipName(item.name)}`);
        files.forEach((item,i)=>entries.push([folder+'附件/'+names[i],item.file]));
        results.steps.push({
          id:step.id,revision:step.revision,title:step.title,
          action:step.action,observe:step.observe,record:step.record,
          sourceRefs:step.sourceRefs.map(ref=>({...ref,title:refs.get(ref.sourceId)?.title||ref.sourceId})),
          completed:Boolean(recorded),note,
          attachments:files.map((file,i)=>({name:file.name,path:folder.slice(root.length)+'附件/'+names[i]}))
        });
        const text=[
          `# ${step.title}`,`实验：${experiment.title}`,`状态：${recorded?'已完成':'未完成'}`,
          `操作要求：${step.action}`,`完成标准与观察点：${step.observe}`,`记录要求：${step.record}`,
          '## 指导书来源',...step.sourceRefs.map(ref=>`- ${refs.get(ref.sourceId)?.title||ref.sourceId} · ${ref.value}`),
          '## 用户结果笔记',note||'未填写。','## 用户附件',...names.map(name=>'- 附件/'+name)
        ];
        entries.push([folder+'结果.md',new Blob([text.join('\n\n')],{type:'text/markdown;charset=utf-8'})]);
        summary.push(`- ${experiment.title} / ${step.title}：${recorded?'已完成':'未完成'}，${note?'有结果笔记':'无结果笔记'}，${files.length} 个附件`);
      }
    }
    const readme=[
      '# 实验报告材料',C.title,
      '「实验记录.json」按实验和步骤记录完成状态、笔记和附件路径。各步骤的「结果.md」可直接阅读。请依据用户笔记和原始附件撰写报告，缺失的观测或数据请标明，指导书中的示例与实测结果应分别描述。',
      '在实验指导页下载并打开「报告需求页」，选择版式，复制提示词并连同本 ZIP 一起发给课件工坊。',
      '## 材料清单',...summary
    ];
    entries.unshift([root+'说明.md',new Blob([readme.join('\n\n')],{type:'text/markdown;charset=utf-8'})]);
    const reportData={
      kind:'lab-results',schemaVersion:1,courseId:C.courseId,contentVersion:C.contentVersion,
      title:C.title,exportedAt:new Date().toISOString(),experiments
    };
    entries.push([root+'实验记录.json',new Blob([JSON.stringify(reportData,null,2)+'\n'],{type:'application/json'})]);
    const zip=await makeZip(entries);
    const url=URL.createObjectURL(zip);
    const link=el('a',{href:url,download:'实验报告材料.zip'});
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    show(status,'已发起 ZIP 下载。接下来下载并打开报告需求页，选好版式后把提示词和 ZIP 一起发送。');
  }catch(error){
    show(status,'打包失败：'+error.message);
  }finally{
    download.disabled=false;
  }
}

const resultDatabase=recordsEnabled?openResultDatabase():null;
const initialResultLoad=recordsEnabled?attachmentTransaction('readonly',store=>store.getAll()).then(items=>{
  for(const item of items)resultFiles.set(item.id,item);
  for(const [id,panel] of resultPanels){
    renderResultFiles(id);
    panel.picker.disabled=false;
  }
}).catch(()=>{
  for(const panel of resultPanels.values())show(panel.status,'浏览器无法保存在本地添加的附件。');
}):null;
$('lab-export').hidden=!recordsEnabled;
$('lab-download').onclick=async()=>{
  const button=$('lab-download');
  button.disabled=true;
  await initialResultLoad;
  await downloadLabResults();
};
$('lab-report-request').onclick=()=>{
  const url=URL.createObjectURL(new Blob([REPORT_REQUEST_HTML],{type:'text/html;charset=utf-8'}));
  const link=el('a',{href:url,download:'生成需求-实验报告.html'});
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
  show($('lab-download-status'),'请在浏览器的下载列表中打开「生成需求-实验报告.html」。');
};

let labMode=C.pageOptions?.view==='guided'?'guided':'browse';
try{
  const savedView=localStorage.getItem(saveKey+'/view');
  if(savedView==='guided'||savedView==='browse')labMode=savedView;
}catch{}
const nav=el('ul',{class:'lab-nav'});
$('course-nav').append(nav);
function updateLab(){
  let total=0;
  let nextStep=null;
  for(const [id,box] of checkboxMap){
    const old=state.completedSteps.find(step=>step.stepId===id);
    box.checked=old?.revision===courseSteps.get(id).revision;
    if(box.checked) total++;
    else nextStep ??= id;
    show(box.closest('label').nextElementSibling,old&&!box.checked?'此步骤已更新，请按新版说明重新确认。':'');
  }
  for(const marker of document.querySelectorAll('[data-step-index]')){
    const complete=checkboxMap.get(marker.dataset.stepIndex).checked;
    marker.parentElement.dataset.complete=String(complete);
    marker.textContent=complete?'✓':marker.dataset.number;
    marker.nextElementSibling.hidden=!complete;
  }
  $('lab-total').textContent=`${total} / ${checkboxMap.size}`;
  $('lab-progress').max=checkboxMap.size||1;
  $('lab-progress').value=total;
  const next=$('lab-next');
  next.hidden=!nextStep||$('lab-page-tools').parentElement!==$('lab-page-head');
  next.textContent='继续实验';
  if(nextStep) next.href='#'+nextStep;
  else next.removeAttribute('href');
}
function poseFigure(){const svg=svgNode('svg',{viewBox:'0 0 280 133',role:'img','aria-label':'合成坐标图：点位于坐标轴右上方，箭头表示朝向',class:'diagram'});svg.append(svgNode('path',{d:'M 250,110 H 32 V 14 M 237,104 L 250,110 L 237,116 M 26,26 L 32,14 L 38,26',fill:'none',stroke:'#62739a','stroke-width':2}),svgNode('circle',{cx:126,cy:70,r:6,fill:'#3a459e'}),svgNode('path',{d:'M 126,70 l 62,-40 m -14,3 l 14,-3 l -7,12',stroke:'#3a459e','stroke-width':3,fill:'none'}),svgNode('text',{x:251,y:127,fill:'#172347'},'x'),svgNode('text',{x:10,y:21,fill:'#172347'},'y'));return el('figure',{},svg,el('figcaption',{},'合成示意：点表示位置，箭头表示朝向。图上没有实测数据。'));}
for(const e of C.experiments){
  const head='experiment-'+e.id;
  const stepLinks=el('ol');
  nav.append(el('li',{},el('a',{href:'#'+head},e.title),stepLinks));
  const section=el('section',{id:head,class:'stack'});
  const overview=el('div',{class:'plate pad stack lab-overview'},el('h2',{},e.title),el('p',{},e.goal),el('h3',{},'准备清单'),list(e.preparation),sources(e.sourceRefs));
  if(e.steps.length)overview.append(el('div',{class:'actions'},el('a',{class:'btn',href:'#'+e.steps[0].id},'查看第一步')));
  section.append(overview);
  e.steps.forEach((s,i)=>{
    const number=i+1;
    const marker=el('span',{class:'lab-nav-index','data-step-index':s.id,'data-number':number,'aria-hidden':'true'},number);
    stepLinks.append(el('li',{},el('a',{href:'#'+s.id},marker,el('span',{class:'sr',hidden:''},'已完成：'),
      el('span',{},el('span',{class:'sr'},`步骤 ${number}：`),s.title))));
    const box=el('input',{type:'checkbox','aria-label':`完成步骤 ${i+1}：${s.title}`});
    checkboxMap.set(s.id,box);
    box.onchange=()=>setLabCompletion(s,box.checked);
    const heading=el('header',{class:'lab-step-head'},el('h3',{},
      el('span',{class:'lab-step-number','aria-hidden':'true'},number),
      el('span',{},el('span',{class:'sr'},`步骤 ${number}：`),s.title)));
    const goal=s.goal||e.goal;
    const goalBand=goal?el('div',{class:'lab-step-goal','data-scope':s.goal?'step':'experiment'},
      el('b',{},s.goal?'本步目标':'实验目标'),el('span',{},goal)):null;
    const code=codePanel(codeByStep.get(s.id));
    const visualEntry=C.visuals?.find(v=>v.ownerId===s.id);
    const visual=visualEntry?.kind==='pose-diagram'?poseFigure():lessonVisual(visualEntry);
    const operation=el('div',{class:'lab-step-panel'},el('h4',{},'操作说明'),el('p',{},s.action));
    const work=el('div',{class:visual?'lab-step-work has-visual':'lab-step-work'},
      el('div',{class:'lab-step-instructions'},operation,code),
      visual?el('section',{class:'lab-step-panel lab-visual-panel'},el('h4',{},'示意图'),visual):null);
    const cautions=[
      ...(s.reviewStatus==='checked'?[]:['这一步尚未核对，操作前请对照原文。']),
      ...s.needsConfirmation
    ];
    if(s.screenshot==='source-required'){
      cautions.push(s.reviewStatus==='checked'?'此处需留图，请在这一步截图。':'原文截图要求待核对。');
    }else if(s.screenshot==='suggested'){
      cautions.push('建议截图，便于回看。');
    }
    const criteria=el('div',{class:'lab-step-criteria'},
      s.observe?el('section',{class:'lab-step-panel'},el('h4',{},'完成标准与观察点'),el('p',{},s.observe)):null,
      s.record?el('section',{class:'lab-step-panel'},el('h4',{},'记录要求'),el('p',{},s.record)):null,
      cautions.length?el('section',{class:'lab-step-panel lab-caution'},el('h4',{},'注意事项'),list(cautions)):null);
    const step=el('article',{class:'plate pad stack step-card',id:s.id},heading,goalBand,work,
      criteria.childElementCount?criteria:null,sources(s.sourceRefs),recordsEnabled?makeResultPanel(s.id):null);
    const previous=button('上一项',()=>moveLabStep(s.id,-1));
    const actions=el('div',{class:'lab-step-actions lab-guided-actions'},previous,
      button('下一项',()=>moveLabStep(s.id,1),'btn primary'));
    step.append(el('div',{class:'lab-step-footer'},
      el('label',{class:'check-row'},box,el('b',{},'已完成这一步')),
      el('p',{class:'note warn',hidden:''}),actions));
    section.append(step);
    labSteps.push({id:s.id, section, step, heading, previous});
  });
  if(e.recordColumns?.length){const t=el('table',{},el('caption',{class:'sr'},'空白记录表'),el('thead',{},el('tr',{},e.recordColumns.map(c=>el('th',{scope:'col'},c.label+(c.unit?`（${c.unit}）`:''))))),el('tbody',{},el('tr',{},e.recordColumns.map(()=>el('td',{},'待记录')))));
  section.append(el('section',{class:'plate pad stack lab-record-table'},el('h3',{},'记录表'),el('p',{},'对照下面的字段填写原始记录。勾选步骤不代表填写或提交了报告。'),el('div',{class:'scroll-table',tabindex:'0',role:'region','aria-label':'空白记录表'},t)));}$('lab-content').append(section);
}
if(recordsEnabled)nav.append(el('li',{},el('a',{href:'#lab-export'},'实验报告材料')));
$('lab-mobile-steps').append(nav.cloneNode(true));
const sheet=$('lab-nav-sheet');
$('lab-nav-open').onclick=()=>sheet.showModal();
$('lab-nav-close').onclick=()=>sheet.close();
sheet.addEventListener('click',event=>{
  if(event.target===sheet||event.target.closest('a')) sheet.close();
});
const narrowLab=matchMedia('(max-width: 720px)');
narrowLab.addEventListener('change',()=>{if(!narrowLab.matches&&sheet.open) sheet.close();});
function setLabCompletion(step,checked){
  state.completedSteps=state.completedSteps.filter(item=>item.stepId!==step.id);
  if(checked) state.completedSteps.push({stepId:step.id,revision:step.revision,completedAt:new Date().toISOString()});
  state.resume={targetId:step.id};
  updateLab();
  persist();
}
function moveLabStep(id,delta){
  const index=labSteps.findIndex(step=>step.id===id)+delta;
  if(index<0) return;
  if(index===labSteps.length){
    if(recordsEnabled)selectLabLocation('lab-export');
  }
  else selectLabLocation(labSteps[index].id);
}
function selectLabLocation(id){
  if(location.hash!=='#'+id) location.hash=id;
  else document.getElementById(id)?.scrollIntoView({block:'start'});
}
function syncLabNav(){
  const current=location.hash.slice(1);
  const active=labSteps.find(item=>item.id===current);
  const content=$('lab-content');
  content.classList.toggle('lab-guided',labMode==='guided');
  content.classList.toggle('lab-browse',labMode==='browse');
  $('lab-mode-browse').setAttribute('aria-pressed',labMode==='browse');
  $('lab-mode-guided').setAttribute('aria-pressed',labMode==='guided');
  for(const item of labSteps){
    item.step.hidden=labMode==='guided'&&item!==active;
    item.previous.disabled=item===labSteps[0];
    item.step.querySelector('.lab-guided-actions .primary').disabled=!recordsEnabled&&item===labSteps.at(-1);
  }
  for(const section of content.children){
    section.hidden=labMode==='guided'&&(active?section!==active.section:section.id!==current);
    section.querySelector('.lab-overview').hidden=labMode==='guided'&&Boolean(active);
  }
  const hash=current?'#'+current:nav.querySelector('a')?.hash;
  for(const link of document.querySelectorAll('.lab-nav a')){
    if(link.hash===hash) link.setAttribute('aria-current','location');
    else link.removeAttribute('aria-current');
  }
  $('lab-export').hidden=!recordsEnabled||(labMode==='guided'&&current!=='lab-export');
  const pageHead=$('lab-page-head');
  const stepHead=labMode==='guided'?active?.heading:null;
  const tools=$('lab-page-tools');
  const locationHead=stepHead||pageHead;
  if(tools.parentElement!==locationHead) locationHead.append(tools);
  $('lab-next').hidden=Boolean(stepHead)||!$('lab-next').hasAttribute('href');
  if(labMode==='guided') document.getElementById(current)?.scrollIntoView({block:'start'});
}
function changeLabMode(mode){
  labMode=mode;
  try{localStorage.setItem(saveKey+'/view',mode);}catch{}
}
$('lab-mode-browse').onclick=()=>{
  changeLabMode('browse');
  syncLabNav();
};
function showGuidedStep(){
  const active=labSteps.find(item=>'#'+item.id===location.hash);
  const target=active?.id||$('lab-next').hash.slice(1)||(recordsEnabled?'lab-export':labSteps.at(-1)?.id);
  if(!target){syncLabNav();return;}
  if(location.hash!=='#'+target) location.hash=target;
  else syncLabNav();
}
$('lab-mode-guided').onclick=()=>{
  changeLabMode('guided');
  showGuidedStep();
};
window.addEventListener('hashchange',syncLabNav);
updateLab();
if(labMode==='guided'&&(!location.hash||(!recordsEnabled&&location.hash==='#lab-export')))showGuidedStep();
syncLabNav();
