const fs=require('node:fs'), path=require('node:path'), {isDeepStrictEqual}=require('node:util');
const root=path.resolve(__dirname,'..'), assets=path.join(root,'assets');
const {pathToFileURL}=require('node:url');
const schemaCheck=require('../assets/shared/schema-check.js'), validRunLinks=require('../assets/progress/run-links.js');
const read=(f)=>fs.readFileSync(f,'utf8').replace(/^\uFEFF/,'');
const json=f=>JSON.parse(read(f));
const core=json(path.join(root,'references/stage-1-contract.schema.json'));
const contract=structuredClone(core);
const ref=(id)=>({$ref:'#/$defs/'+id});
const enumOf=(...items)=>({enum:items});
const obj=(properties,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false});
const arr=(items,maxItems,minItems=0)=>({type:'array',items,maxItems,minItems});
const methods=enumOf('sequence','random','wrong','saved');
const row={questionId:ref('id'),revision:ref('revision')};
const d=contract.$defs;
d.save.properties.quizDraft=obj({id:ref('id'),mode:methods,index:{type:'integer',minimum:0,maximum:9999},items:arr(obj({...row,response:ref('answer')},Object.keys(row)),10000,1)});
d.save.properties.quizHistory=arr(obj({id:ref('id'),mode:methods,submittedAt:ref('timestamp'),items:arr(obj({...row,attemptId:ref('id')},Object.keys(row)),10000,1)}),10000);
d.save.allOf.push({if:{properties:{mode:{enum:['lab','review']}},required:['mode']},then:{properties:{quizDraft:false,quizHistory:false}}});
d.save.properties.reviewedChapterIds=arr(ref('id'),10000);
d.save.allOf.push({if:{properties:{mode:{enum:['lab','quiz']}},required:['mode']},then:{properties:{reviewedChapterIds:false}}});
const pages={
  lab:{
    template:'lab/template.html',label:'实验手册',
    scripts:['shared/study.js','shared/lesson-visual.js','lab/lab.js'],
    styles:['shared/base.css','shared/layout.css','lab/lab.css','shared/workbench.css']
  },
  review:{
    template:'review/summary.template.html',label:'重点速览',
    scripts:['shared/study.js','review/content.js','review/summary.js'],
    styles:['shared/base.css','shared/layout.css','review/summary.css']
  },
  interactive:{
    template:'review/interactive.template.html',label:'互动复习',
    scripts:['shared/study.js','shared/lesson-visual.js','review/content.js','review/interactive.js'],
    styles:['review/interactive.css','shared/workbench.css']
  },
  quiz:{
    template:'quiz/template.html',label:'离线刷题',
    scripts:['quiz/quiz.js'],
    styles:['shared/base.css','shared/layout.css']
  },
  progress:{
    template:'progress/template.html',label:'任务进度',
    scripts:['progress/run-links.js','progress/progress.js'],
    styles:['shared/base.css','shared/layout.css','shared/workbench.css','progress/progress.css']
  }
};
const safeJson=x=>JSON.stringify(x).replace(/[<>&\u2028\u2029]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
const asset=file=>read(path.join(assets,file));
// Keep slot comments in the output. Paired HTML comments enclose valid defaults for tags and attributes.
function inject(template, values){
  return template.replace(/(<!-- BUILD:([A-Z]+) -->)(?:([\s\S]*?)(<!-- \/BUILD:\2 -->))?|(\/\* BUILD:([A-Z]+) \*\/)/g,
    (_,htmlMarker,htmlKey,fallback,endMarker,codeMarker,codeKey)=>{
      const key=htmlKey||codeKey;
      if(!Object.hasOwn(values,key))throw Error('unknown slot: '+key);
      const value=values[key];
      if(typeof value==='function'&&fallback===undefined)throw Error('missing slot default: '+key);
      return (htmlMarker||codeMarker)+(typeof value==='function'?value(fallback):value)+(endMarker||'');
    });
}
const jsonSlot=data=>markup=>markup.replace('>{}</script>',()=> '>'+safeJson(data)+'</script>');
const workbenchBrand=(label,target='#main')=>inject(asset('shared/workbench-brand.html'),{
  LABEL:label,TARGET:markup=>markup.replace('href="#main"','href="'+target+'"')
});
const workbenchNav=items=>inject(asset('shared/workbench-nav.html'),{ITEMS:items});
const version='2.4.0';
function validateVisuals(c,visuals){
  if(!Array.isArray(visuals)||visuals.length>500)throw Error('教学图解列表有误');
  const atom=new Set(['mi','mn','mo','mtext']), sequence=new Set(['mrow','mfenced']), arity={mfrac:2,msup:2,msub:2,msubsup:3,msqrt:1};
  function tree(t,depth=0){if(!Array.isArray(t)||depth>15)return false;const [tag,...xs]=t;if(typeof tag!=='string')return false;if(atom.has(tag))return xs.length===1&&typeof xs[0]==='string'&&xs[0].length<=120;if(sequence.has(tag))return xs.length>=1&&xs.length<=50&&xs.every(x=>tree(x,depth+1));return Object.hasOwn(arity,tag)&&xs.length===arity[tag]&&xs.every(x=>tree(x,depth+1));}
  const cleanText=(x,max)=>typeof x==='string'&&x.trim().length>0&&x.length<=max;
  const palette=new Set(['#172347','#3a459e','#64748b','#1b735c','#a13e30','#a9b6d8','#e8edf6','none']);
  const validShapes=shapes=>Array.isArray(shapes)&&shapes.length>0&&shapes.length<=64&&shapes.every(s=>{
    if(!s||typeof s!=='object'||!palette.has(s.color))return false;
    const n=(x,max)=>Number.isFinite(x)&&x>=0&&x<=max, xy=(x,y)=>n(x,480)&&n(y,300);
    if(s.kind==='line'||s.kind==='arrow')return xy(s.x,s.y)&&xy(s.x2,s.y2);
    if(s.kind==='circle')return xy(s.x,s.y)&&n(s.r,100)&&s.r>0;
    if(s.kind==='rect')return xy(s.x,s.y)&&n(s.w,480-s.x)&&n(s.h,300-s.y);
    if(s.kind==='text')return xy(s.x,s.y)&&cleanText(s.text,80)&&s.color!=='none';
    if(s.kind==='path')return Array.isArray(s.points)&&s.points.length>=2&&s.points.length<=120&&s.points.every(a=>Array.isArray(a)&&a.length===2&&xy(...a));
    return false;
  });
  const owner=v=>c.mode==='lab'?c.experiments.some(e=>e.steps.some(s=>s.id===v.ownerId&&s.reviewStatus==='checked')):c.mode==='review'&&c.reviewDepth==='interactive'&&c.knowledgePoints.some(s=>s.id===v.ownerId&&s.reviewStatus==='checked');
  const used=new Set();for(const v of visuals){if(!v||typeof v!=='object'||used.has(v.ownerId))throw Error('图解的目标重复或不正确');used.add(v.ownerId);
    if(v.kind==='pose-diagram'){if(c.mode!=='lab'||!c.experiments.some(e=>e.origin==='synthetic-test'&&e.steps.some(s=>s.id===v.ownerId)))throw Error('合成位姿图仅用于指定的合成样例');}
    else if(v.kind==='math-tree'){if(c.mode!=='review'||!c.formulas.some(x=>x.id===v.ownerId&&x.reviewStatus==='checked')||!tree(v.tree))throw Error('公式图解有误');}
    else if(v.kind==='steps-svg'){if(c.mode!=='review'||c.reviewDepth!=='interactive'||!c.knowledgePoints.some(x=>x.id===v.ownerId&&x.reviewStatus==='checked')||!cleanText(v.title,120)||!Array.isArray(v.frames)||v.frames.length<2||v.frames.length>6||!v.frames.every(x=>cleanText(x,200)))throw Error('分步图需要已核对的要点及 2–6 帧文字');}
    else if(v.kind==='scene-svg'){
      if(!owner(v)||!cleanText(v.title,120)||!Array.isArray(v.frames)||!v.frames.length||v.frames.length>6||!v.frames.every(f=>f&&cleanText(f.description,300)&&validShapes(f.shapes))||(v.frames.length>1&&new Set(v.frames.map(f=>JSON.stringify(f.shapes))).size!==v.frames.length))throw Error('教学图解须画出可区分的知识状态，并逐帧附可读说明');
    }else if(v.kind==='illustration'){
      if(!owner(v)||!cleanText(v.title,120)||!cleanText(v.description,300)||(v.origin!==undefined&&!['source','ai-generated','teaching'].includes(v.origin))||!['image/png','image/jpeg','image/webp'].includes(v.mime)||typeof v.base64!=='string'||v.base64.length>2000000||!/^[A-Za-z0-9+/]+={0,2}$/.test(v.base64)||v.base64.length%4!==0)throw Error('资料图或示意图须是带说明的内嵌 PNG、JPEG 或 WebP');
      const b=Buffer.from(v.base64,'base64');if(!(v.mime==='image/png'?b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):v.mime==='image/jpeg'?b.subarray(0,3).equals(Buffer.from([255,216,255])):b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP'))throw Error('示意图文件类型不符');
    }else throw Error('不支持此类教学图解');
  }
}
function validateCourse(raw){
  const {visuals=[],codeBlocks=[],reviewTasks=[],...c}=raw;
  const err=d.course&&schemaCheck(core,core.$defs.course,c);if(err)throw Error(`课程数据不合规：${err}`);
  const sourceSet=new Set(), chapterSet=new Set(), formulaSet=new Set(), ids=new Set();
  const sourceById=new Map(c.sources.map(source=>[source.sourceId,source]));
  function validateSourceRefs(refs,owner){
    for(const ref of refs){
      const source=sourceById.get(ref.sourceId);
      if(!source)throw Error('存在未登记的出处：'+owner);
      if(ref.kind==='pdf-page'&&source.pageCount&&ref.value>source.pageCount)throw Error('出处页码超出原文件：'+owner);
    }
  }
  function unique(set,id){if(set.has(id))throw Error('重复编号：'+id);set.add(id);}
  for(const x of c.sources)unique(sourceSet,x.sourceId);for(const x of c.chapters){unique(chapterSet,x.id);unique(ids,x.id);validateSourceRefs(x.sourceRefs||[],x.id);}
  for(const x of c.formulas){unique(formulaSet,x.id);unique(ids,x.id);}
  const items=[...c.formulas,...c.knowledgePoints,...c.questions,...c.experiments,...c.experiments.flatMap(e=>e.steps)];
  for(const x of items){if(!formulaSet.has(x.id)||!c.formulas.includes(x))unique(ids,x.id);if(x.chapterId&&!chapterSet.has(x.chapterId)||x.formulaIds?.some(id=>!formulaSet.has(id)))throw Error('存在未定义的章节或公式：'+x.id);validateSourceRefs(x.sourceRefs,x.id);}
  for(const point of c.knowledgePoints){
    if(point.table?.rows.some(row=>row.length!==point.table.headers.length))throw Error('表格列数不一致：'+point.id);
  }
  if(c.mode==='review'&&c.reviewDepth==='interactive'&&c.questions.some(q=>q.type==='subjective')&&!c.reviewBackground?.trim())throw Error('含主观题的互动复习须预先写明题库背景。');
  for(const q of c.questions){
    const o=new Set();for(const x of q.options||[])unique(o,x.id);
    if(q.answer?.optionIds?.some(id=>!o.has(id)))throw Error('答案引用了不存在的选项：'+q.id);
    if(q.answerStatus==='verified'&&q.reviewStatus!=='checked')throw Error('答案标记为可判前须完成核对：'+q.id);
  }
  const steps=new Set(c.experiments.flatMap(e=>e.steps.map(s=>s.id)));
  const codes=new Set();if(!Array.isArray(codeBlocks)||codeBlocks.length>300||codeBlocks.some(x=>!x||c.mode!=='lab'||!steps.has(x.ownerId)||codes.has(x.ownerId)||!codes.add(x.ownerId)||typeof x.code!=='string'||!x.code.trim()||x.code.length>16000||typeof x.label!=='string'||!x.label.trim()||x.label.length>100))throw Error('代码框只用于实验步骤，每步最多一个，且需有简短标题和原始文本');
  const taskChapters=new Set();
  if(!Array.isArray(reviewTasks)||reviewTasks.length>3||reviewTasks.some(x=>!x||c.mode!=='review'||c.reviewDepth!=='interactive'||Object.keys(x).length!==2||!chapterSet.has(x.chapterId)||!c.knowledgePoints.some(k=>k.chapterId===x.chapterId&&k.reviewStatus==='checked')||taskChapters.has(x.chapterId)||!taskChapters.add(x.chapterId)||typeof x.action!=='string'||!x.action.trim()||x.action.length>100))throw Error('复习首页最多三项行动，每项对应一个有已核对要点的不同章节。');
  validateVisuals(c,visuals);return {...c,visuals,codeBlocks,reviewTasks};
}
function validateStatus(s){const err=schemaCheck(core,core.$defs.run,s);if(err||!validRunLinks(s))throw Error(`任务状态有误：${err||'存在无效的阶段引用或阶段依赖'}`);return s;}
function render(mode,data){
 const {template,label,scripts,styles}=pages[mode], progress=mode==='progress', interactive=mode==='interactive';
 const lab=mode==='lab', sharedTop=interactive||lab||progress;
 const js="'use strict';\n"+[
   'shared/common.js','shared/schema-check.js',...(progress?[]:['shared/save.js']),
   ...scripts,...(sharedTop?['shared/workbench-nav.js']:[])
 ].map(asset).join('\n');
 if(/<\/script/i.test(js))throw Error('template script closes unexpectedly');
 const csp=`default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'${progress?'; frame-src file:; img-src file: data:':'; img-src data:'}`;
 const body=inject(asset(template),progress?{CHANNEL:asset('progress/channel-badge.html')}:{SAVE:asset('shared/save-dialog.html')});
 const css=styles.map(asset).join('\n');
 const header=progress?'':asset('shared/save-button.html');
 const items=interactive?'<nav id="menu" aria-label="复习功能"></nav>'+header:lab?asset('lab/nav-items.html'):progress?asset('progress/nav-items.html'):'';
 const top=inject(asset(sharedTop?'shared/workbench-header.html':'shared/study-header.html'),{
   LABEL:label,HEADER:header,
   BRAND:interactive?workbenchBrand('复习首页','#home'):lab?workbenchBrand('实验指导'):progress?workbenchBrand(label):'',
   NAV:sharedTop?workbenchNav(items):''
 });
 return inject(asset('shared/shell.html'),{
   CSP:markup=>markup.replace('content="default-src \u0027none\u0027"','content="'+csp+'"'),
   TITLE:markup=>markup.replace('>课件工坊</title>','>'+label+' · 课件工坊</title>'),
   BODYATTRS:markup=>markup.replace('data-mode="review"','data-mode="'+(interactive?'review':mode)+'"')
     .replace('data-template-version=""','data-template-version="'+version+'"'),
   CSS:css,TOP:top,BODY:body,DATA:jsonSlot(data),JS:`const CONTRACT=${safeJson({$defs:contract.$defs})};\n`+
     (lab?`const REPORT_REQUEST_HTML=${safeJson(buildRequest({purpose:'report',course:data.title}))};\n`:'')+js
 });
}
function build(course,sourceFiles=new Map(),options={}){
 const c=validateCourse(course);
 const mode=c.mode==='review'&&c.reviewDepth==='interactive'?'interactive':c.mode;
 const sourceDocuments=Object.fromEntries(c.sources.flatMap(source=>{
   const file=sourceFiles.get(source.sourceId);
   return c.mode==='review'&&file&&path.isAbsolute(file)?[[source.sourceId,pathToFileURL(file).href]]:[];
 }));
 const pageOptions={};
 if(mode==='lab'&&options.lab!==undefined){
   const {view,record}=options.lab??{};
   if(!['guided','overview'].includes(view)||typeof record!=='boolean')throw Error('实验指导页面配置无效。');
   Object.assign(pageOptions,{view,record});
 }
 if(mode==='interactive'&&options.review!==undefined){
   const {lecture,depth}=options.review??{};
   if(typeof lecture!=='boolean'||(lecture?!['chapter','summary'].includes(depth):depth!==null))throw Error('互动复习页面配置无效。');
   Object.assign(pageOptions,{lecture,depth});
 }
 return render(mode,{...c,sourceDocuments,...(Object.keys(pageOptions).length?{pageOptions}:{})});
}
function buildRequest(prefill={}){
 if(!prefill||typeof prefill!=='object'||Array.isArray(prefill))throw Error('问卷预填数据须为 JSON 对象。');
 return inject(asset('request/template.html'),{
   DATA:jsonSlot(prefill),BRAND:workbenchBrand('生成需求'),THEME:asset('shared/workbench.css'),
   NAV:workbenchNav(asset('request/nav-items.html')),NAVSCRIPT:asset('shared/workbench-nav.js')
 });
}
function progress(s,live=false){return render('progress',{status:validateStatus(s),live});}
function bridge(status){const s=validateStatus(status);return `<!doctype html><html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; base-uri 'none'"><script>'use strict';parent.postMessage({kind:'courseware-status-bridge',token:new URLSearchParams(location.search).get('poll'),status:${safeJson(s)}},'*');</script></html>\n`;}
function atomic(file,text){
  fs.mkdirSync(path.dirname(path.resolve(file)),{recursive:true});const tmp=file+'.'+process.pid+'.part';
  try{
    fs.writeFileSync(tmp,text,{flag:'wx'});
    // Antivirus, preview tools and local-file browsers can briefly hold the destination on Windows.
    const wait=new Int32Array(new SharedArrayBuffer(4));
    for(let attempt=0;;attempt++){
      try{fs.renameSync(tmp,file);break;}
      catch(e){if(!['EPERM','EBUSY','EACCES'].includes(e.code)||attempt>=7)throw e;Atomics.wait(wait,0,0,35+attempt*30);}
    }
  }finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
}
function publish(dir,status){validateStatus(status);const dest=path.join(dir,'status.json');if(fs.existsSync(dest)){const old=json(dest);if(old.runId!==status.runId||old.revision>status.revision||old.revision===status.revision&&!isDeepStrictEqual(old,status))throw Error('已有另一任务或相同／更新的状态，未覆盖');}
  atomic(dest,JSON.stringify(status,null,2)+'\n');atomic(path.join(dir,'status-bridge.html'),bridge(status));atomic(path.join(dir,'progress.html'),progress(status));
  if(!fs.existsSync(path.join(dir,'progress-live.html')))atomic(path.join(dir,'progress-live.html'),progress(status,true));}
if(require.main===module){try{const [action,input,out]=process.argv.slice(2);if(!input||!out)throw Error('用法：node scripts/build.cjs course <课程.json> <输出.html>，或 publish-status <状态.json> <任务目录>');
  const data=json(input);if(action==='course')atomic(out,build(data));else if(action==='publish-status')publish(out,data);else throw Error('未知操作');}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={build,buildRequest,progress,bridge,publish,atomic,contract,validateCourse,validateStatus,json};
