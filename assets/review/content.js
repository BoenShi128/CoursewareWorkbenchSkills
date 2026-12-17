function reviewSources(refs){
  if(!refs.length)return null;
  const rows=sourceList(refs);
  return el('details',{class:'review-sources'},el('summary',{},`出处（${refs.length}）`),rows);
}
function formulaBlock(f,visualByOwner){
  let content=el('code',{},f.plainText);
  const tree=visualByOwner.get(f.id);
  if(f.reviewStatus==='checked'&&tree?.kind==='math-tree'){
    function mathNode([tag,...children]){const n=document.createElementNS('http://www.w3.org/1998/Math/MathML',tag);for(const child of children)n.append(Array.isArray(child)?mathNode(child):document.createTextNode(child));return n;}
    content=mathNode(['math',tree.tree]);content.setAttribute('aria-label',f.plainText);
  }
  return el('figure',{class:'formula-box'},el('div',{},content),f.reviewStatus==='checked'?el('p',{class:'formula-rule'},'适用条件：'+(f.conditions.join('；')||'材料未列出。')):el('p',{class:'note warn'},'这条公式仍待核对，请以原文为准。'),el('details',{},el('summary',{},'符号和单位'),list(f.symbols.map(x=>`${x.symbol}：${x.definition}${x.unit?'（'+x.unit+'）':''}`))),reviewSources(f.sourceRefs));
}
