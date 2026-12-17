const $=(id)=>document.getElementById(id);
const C=JSON.parse($('page-data').textContent);
function el(name,attrs={},...children){
  const n=document.createElement(name);
  for(const [key,v] of Object.entries(attrs))if(v!==undefined&&v!==null)n.setAttribute(key,String(v));
  for(const child of children.flat(Infinity))if(child!==null&&child!==undefined)n.append(child instanceof Node?child:document.createTextNode(String(child)));
  return n;
}
function button(text,fn,cls='btn',attrs={}){const b=el('button',{type:'button',class:cls,...attrs},text);b.addEventListener('click',fn);return b;}
function list(items,ordered=false){return el(ordered?'ol':'ul',{},items.map(x=>el('li',{},x)));}
function localDate(iso,zone){try{return new Intl.DateTimeFormat('zh-CN',{dateStyle:'short',timeStyle:'short',timeZone:zone}).format(new Date(iso));}catch{return iso;}}
function byId(records,key='id'){return new Map(records.map(x=>[x[key],x]));}
function uid(){return crypto.randomUUID?.() ?? `id-${Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')}`;}
const sourcesById=byId(C.sources||[],'sourceId');
function sourceLocation(ref){
  if(ref.kind==='pdf-page')return '第 '+ref.value+' 页';
  if(ref.kind==='slide')return '第 '+String(ref.value)+' 张';
  return String(ref.value);
}
function sourceList(refs){
  return list(refs.map(ref=>{
    const source=sourcesById.get(ref.sourceId);
    const title=source?.title||ref.sourceId;
    const location=sourceLocation(ref);
    const href=Object.hasOwn(C.sourceDocuments||{},ref.sourceId)?C.sourceDocuments[ref.sourceId]:null;
    const page=source?.type==='pdf'&&ref.kind==='pdf-page'&&Number.isInteger(ref.value)?'#page='+ref.value:'';
    const label=title+' · '+location;
    return el('span',{},href?el('a',{href:href+page,target:'_blank',rel:'noopener noreferrer'},label):label,
      ref.excerpt?' · '+ref.excerpt:null);
  }));
}
function distinctSourceRefs(refs){
  const map=new Map();
  for(const ref of refs){
    const key=JSON.stringify([ref.sourceId,ref.kind,ref.value]);
    if(!map.has(key))map.set(key,{sourceId:ref.sourceId,kind:ref.kind,value:ref.value});
  }
  return [...map.values()];
}
function sources(refs){return el('div',{class:'source'},el('b',{},'出处'),sourceList(refs));}
function show(node,text){node.hidden=!text;node.textContent=text||'';}

