function navLink(title,id){return el('li',{},el('a',{class:'chapter-link',href:'#'+id},title));}
function rememberSection(id){state.resume={targetId:id};persist();}
function continueLink(id){return el('a',{class:'btn',href:'#'+id},'继续上次学习');}
function svgNode(tag,attributes,text){const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attributes))n.setAttribute(k,v);if(text)n.textContent=text;return n;}
