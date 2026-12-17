const S=C.status, badges={pending:'未开始',running:'进行中','needs-input':'等你补充',passed:'已通过',failed:'未通过',skipped:'已跳过',complete:'已完成',completed:'已完成','waiting-input':'等你补充',planned:'未开始',blocked:'暂不能继续',cancelled:'已取消',incomplete:'任务未完成'};
let shown=S, frame=null, flight=null, nonce=0;
const scheduleDelay=1400, timeout=2200;
function caption(s){return badges[s]??s;}
function badgeTone(s){return ['failed','blocked'].includes(s)?'bad':['waiting-input','needs-input'].includes(s)?'warn':['passed','completed','complete'].includes(s)?'good':s==='running'?'':'neutral';}
function badge(s){return el('span',{class:'tag '+badgeTone(s)},caption(s));}
function mediaPath(path,dir){return typeof path==='string'&&new RegExp(`^${dir}/[a-z0-9_-][a-z0-9_.-]{0,170}\\.(?:html|svg|png|webp|jpg|pdf|docx|csv|json|zip|md)$`,'i').test(path)?path:null;}
function renderJob(s){shown=s;$('job-title').textContent=s.title;$('job-update').textContent=`最后更新：${localDate(s.updatedAt,s.timeZone)} · 第 ${s.revision} 版`;
  const current=s.stages.find(stage=>stage.id===s.currentStageId);
  $('job-current-stage').textContent=current?.title??'任务概况';
  $('job-state').textContent=caption(s.status);
  $('job-state').className='tag '+badgeTone(s.status);
  const required=s.stages.filter(stage=>stage.required);
  const passed=required.filter(stage=>stage.status==='passed').length;
  $('job-total').textContent=`必做阶段：${passed} / ${required.length} 已通过`;
  $('job-meter').max=Math.max(1,required.length);
  $('job-meter').value=passed;
  $('job-stages').replaceChildren(...s.stages.map(x=>el('li',{class:'progress-item','aria-current':x.id===s.currentStageId?'step':null},el('div',{class:'row-split'},el('h3',{},x.title),badge(x.status)),el('p',{},x.goal),x.summary?el('p',{class:'preview-note'},x.summary):null)));
  $('job-events').replaceChildren(...(s.events.length?s.events.slice().reverse().map(x=>el('li',{class:'preview-note'},el('time',{datetime:x.at,class:'small muted'},localDate(x.at,s.timeZone)),el('p',{},x.text))):[el('li',{class:'muted'},'还没有进展记录。')]));
  $('job-input-panel').hidden=!s.neededInput.length;$('job-inputs').replaceChildren(...s.neededInput.map(x=>el('li',{},x.message)));
  $('job-previews').replaceChildren(...(s.previews.length?s.previews.map(x=>{const path=mediaPath(x.path,'previews'),title=el('h3',{},x.title);return el('article',{class:'preview-item stack'},el('span',{class:'tag '+(x.state==='stale'?'warn':'neutral')},x.state==='stale'?'旧预览':'预览，非最终稿'),title,path&&['image','chart'].includes(x.kind)&&/\.(svg|png|jpg|webp)$/i.test(path)?el('img',{src:path,alt:x.alt||x.title,loading:'lazy'}):null,el('p',{},x.summary),path?el('a',{class:'btn artifact-action',href:path,target:'_blank',rel:'noopener noreferrer'},/\.pdf$/i.test(path)?'预览 PDF':/\.(svg|png|jpg|webp)$/i.test(path)?'查看图片':'打开预览'):null);}):[el('p',{class:'muted'},'有小样后会显示在这里。')]));
  $('job-outputs').replaceChildren(...(s.outputs.length?s.outputs.map(x=>{const path=mediaPath(x.path,'outputs');return el('article',{class:'preview-item stack'},el('h3',{},x.title),x.summary?el('p',{},x.summary):null,path?el('a',{class:'btn primary artifact-action',href:path,target:'_blank',rel:'noopener noreferrer',download:/\.zip$/i.test(path)?'':null},/\.zip$/i.test(path)?'下载源码':/\.pdf$/i.test(path)?'打开 PDF':/\.html$/i.test(path)?'打开网页':'打开文件'):null);}):[el('p',{class:'muted'},'完成检查后会列出交付文件。')]));
}
function connection(title,detail){$('channel').textContent=title;$('job-link').textContent=detail;}
function cleanup(){if(!flight)return;clearTimeout(flight.timer);frame?.remove();frame=null;flight=null;}
function sendNext(){
  cleanup();const token=String(++nonce)+'-'+uid();frame=el('iframe',{sandbox:'allow-scripts',class:'progress-frame',title:'本地状态读取',tabindex:'-1','aria-hidden':'true',src:'status-bridge.html?poll='+encodeURIComponent(token)});
  flight={token,timer:setTimeout(()=>{cleanup();connection('暂时读不到状态','保留上次有效状态。面板会自动重试，不用刷新。');setTimeout(sendNext,scheduleDelay);},timeout)};document.body.append(frame);
}
renderJob(S);
const other=$('job-other-view');
other.href=C.live?'progress.html':'progress-live.html';other.textContent=C.live?'查看离线快照':'打开实时面板';other.hidden=false;
if(!C.live)connection('离线快照','这份快照不会自动更新。任务仍在运行时，请打开实时面板。');
else {
  connection('正在连接','等待读取本次任务的状态文件。可以先查看上次记录。');
  window.addEventListener('message',event=>{
    if(!flight||event.source!==frame.contentWindow||event.origin!=='null'||event.data?.kind!=='courseware-status-bridge'||event.data?.token!==flight.token)return;
    const candidate=event.data.status;
    if(candidate?.runId!==S.runId||schemaCheck(CONTRACT,CONTRACT.$defs.run,candidate)||!validRunLinks(candidate)||candidate.revision<shown.revision)return;
    cleanup();if(candidate.revision>shown.revision)renderJob(candidate);
    if(shown.status==='completed'||shown.status==='cancelled')connection('最后一版已同步','已读到任务的最终状态。另可保存离线快照。');
    else {connection('正在自动更新','已连接本次任务的状态文件。进度变化时会自动显示。');setTimeout(sendNext,scheduleDelay);}
  });sendNext();
}

