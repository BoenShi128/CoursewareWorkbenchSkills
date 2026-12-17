// Compile the Agent checklist from the same validated data as the HTML.
const B=require('./build.cjs');
const safe=x=>String(x).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/[\\`*_{}\[\]()#+\-.!|]/g,'\\$&').replace(/\r\n?|\n/g,' ');
function buildLabGuide(raw){
  const c=B.validateCourse(raw);
  if(c.mode!=='lab')throw Error('只有实验手册可生成实验步骤与进度。');
  const src=new Map(c.sources.map(s=>[s.sourceId,s.title])),codes=new Map(c.codeBlocks.map(b=>[b.ownerId,b]));
  const refs=xs=>xs.length?xs.map(r=>`${safe(src.get(r.sourceId))}，${r.kind==='pdf-page'?`第 ${r.value} 页`:r.kind==='slide'?`第 ${r.value} 张`:safe(r.value)}`).join('；'):'未提供，需核对原件';
  const first=c.experiments.find(e=>e.steps.length)?.steps[0];
  const out=['# 实验步骤与进度','',safe(c.title),'',`课程编号：\`${c.courseId}\`；内容版本：${c.contentVersion}。`,'','## 当前进度','',`- 当前步骤：${first?'`'+first.id+'`':'无'}`,'- 已完成：0 步','- 卡点：无','- 实测证据：尚未提供','','在聊天里说「一步步教我」可开始带做，说「继续」可接着做。只提问不算完成；手册里的浏览器勾选不会自动写入本文件。',''];
  for(const e of c.experiments){
    out.push(`## ${safe(e.title)}（\`${e.id}\`）`,'',safe(e.goal),'','准备：'+e.preparation.map(safe).join('；'),'','模块出处：'+refs(e.sourceRefs),'');
    for(const [i,s] of e.steps.entries()){
      out.push(`### 第 ${String(i+1).padStart(2,'0')} 步：${safe(s.title)}（\`${s.id}\`）`,'','- 状态：未开始',`- 操作：${safe(s.action)}`,`- 验收观察：${safe(s.observe)}`,`- 记录与留证：${safe(s.record)}`,`- 截图：${s.screenshot==='required'?(s.reviewStatus==='checked'?'按要求截图':'截图要求待核对'):s.screenshot==='recommended'?'建议截图':'不单独要求截图'}`,`- 出处：${refs(s.sourceRefs)}`);
      if(s.reviewStatus!=='checked')out.push('- 核对状态：尚未核对，请对照原文后再做。');
      if(s.needsConfirmation.length)out.push('- 操作前确认：'+s.needsConfirmation.map(safe).join('；'));
      const b=codes.get(s.id);if(b)out.push('',safe(b.label),'',...b.code.split(/\r\n?|\n/).map(line=>'    '+line));
      out.push('');
    }
  }
  return out.join('\n');
}
if(require.main===module){try{const [input,out]=process.argv.slice(2);if(!input||!out)throw Error('用法：node scripts/lab-guide.cjs <实验数据.json> <实验进度.md>');if(require('node:fs').existsSync(out))throw Error('已存在实验步骤与进度，不覆盖已有记录。');B.atomic(out,buildLabGuide(B.json(input)));}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={buildLabGuide};
