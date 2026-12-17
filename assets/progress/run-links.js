// Shared by the publisher and live reader: the schema alone does not validate references.
function validRunLinks(s){
  const ids=new Set(s.stages.map(x=>x.id));if(ids.size!==s.stages.length||s.currentStageId&&!ids.has(s.currentStageId))return false;
  const seen=new Set();
  for(const x of s.stages){if(x.dependsOn.some(id=>!seen.has(id)))return false;seen.add(x.id);}
  if(s.status==='completed'&&(s.currentStageId!==null||s.neededInput.length||s.stages.some(x=>x.required&&x.status!=='passed')))return false;
  const stageMap=new Map(s.stages.map(x=>[x.id,x]));
  if(s.outputs.some(x=>stageMap.get(x.stageId)?.status!=='passed'||!x.path.startsWith('outputs/')))return false;
  if(s.previews.some(x=>x.path&&!x.path.startsWith('previews/')))return false;
  return [...s.events,...s.previews,...s.neededInput].every(x=>!x.stageId||ids.has(x.stageId));
}
if(typeof module!=='undefined')module.exports=validRunLinks;
