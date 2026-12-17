const visualMotion=matchMedia('(prefers-reduced-motion: reduce)'), activeLessons=new Set();
function stopLessonVisuals(){for(const stop of activeLessons)stop();}
window.addEventListener('pagehide',stopLessonVisuals);
window.addEventListener('hashchange',stopLessonVisuals);
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopLessonVisuals()});
visualMotion.addEventListener('change',stopLessonVisuals);
function drawLesson(svg,shapes){
  svg.replaceChildren(...shapes.flatMap(s=>{
    const stroke={stroke:s.color,'stroke-width':2.5,'stroke-linecap':'round',fill:'none'};
    if(s.kind==='text')return [svgNode('text',{x:s.x,y:s.y,fill:s.color,'font-size':16},s.text)];
    if(s.kind==='circle')return [svgNode('circle',{cx:s.x,cy:s.y,r:s.r,fill:s.color})];
    if(s.kind==='rect')return [svgNode('rect',{x:s.x,y:s.y,width:s.w,height:s.h,fill:s.color})];
    if(s.kind==='path')return [svgNode('polyline',{...stroke,points:s.points.map(p=>p.join(',')).join(' ')})];
    const line=svgNode('line',{...stroke,x1:s.x,y1:s.y,x2:s.x2,y2:s.y2});
    if(s.kind!=='arrow')return [line];
    const a=Math.atan2(s.y2-s.y,s.x2-s.x), wing=d=>[s.x2-10*Math.cos(a+d),s.y2-10*Math.sin(a+d)].join(',');
    return [line,svgNode('polyline',{...stroke,points:`${wing(-.55)} ${s.x2},${s.y2} ${wing(.55)}`})];
  }));
}
function lessonVisual(v){
  if(!v)return null;
  if(v.kind==='illustration')return el('figure',{class:'lesson-visual stack'},el('h3',{},v.title),el('img',{src:`data:${v.mime};base64,${v.base64}`,alt:v.description,loading:'lazy'}),el('figcaption',{},(v.origin==='source'?'资料图：':v.origin==='ai-generated'?'AI 教学示意：':'教学示意：')+v.description));
  if(v.kind!=='scene-svg')return null;
  const svg=svgNode('svg',{viewBox:'0 0 480 300',class:'lesson-scene',role:'img','aria-label':v.title});
  const cap=el('figcaption',{'aria-live':'polite',class:'flow-label'});
  const figure=el('figure',{class:'lesson-visual stack'},el('h3',{},v.title),svg,cap);
  let index=0,timer=null;
  const draw=()=>{const f=v.frames[index];drawLesson(svg,f.shapes);svg.setAttribute('aria-label',v.title+'：'+f.description);cap.textContent=(v.frames.length>1?`${index+1}/${v.frames.length} · `:'')+f.description;};
  draw();
  if(v.frames.length===1)return figure;
  const pause=()=>{if(timer)clearInterval(timer);timer=null;play.textContent='播放';play.disabled=visualMotion.matches;};
  const play=button('播放',()=>{if(timer){pause();return;}if(visualMotion.matches)return;if(index===v.frames.length-1){index=0;draw();}play.textContent='暂停';timer=setInterval(()=>{index++;draw();if(index===v.frames.length-1)pause();},1800);});
  const go=i=>{pause();index=Math.max(0,Math.min(v.frames.length-1,i));draw();};
  figure.append(el('div',{class:'actions'},button('上一步',()=>go(index-1)),button('下一步',()=>go(index+1)),play,button('重播',()=>{go(0);if(!visualMotion.matches)play.click()})),el('details',{},el('summary',{},'查看图解说明'),list(v.frames.map(f=>f.description),true)));
  activeLessons.add(pause);pause();return figure;
}
