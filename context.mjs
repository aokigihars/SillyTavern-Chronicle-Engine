// Pure, opt-in cleanup of disposable formatting in a copied generation history.
export const CONTEXT_KEY='chronicle_engine_context_v1';
const bounded=(x,d)=>x===null||x===''||!Number.isFinite(Number(x))?d:Math.max(1,Math.min(50,Math.round(Number(x))));
export function contextSettings(raw={}) {
 const s=raw??{};
 return {enabled:s.enabled===true,plans:s.plans!==false,keepPlans:bounded(s.keepPlans,2),infos:s.infos!==false,keepInfos:bounded(s.keepInfos,1),css:s.css!==false,images:s.images===true,keepImages:bounded(s.keepImages,1)};
}
const patterns={plans:/\[SCENE PLAN\][\s\S]*?\[\/SCENE PLAN\]/gi,infos:/<infoblock\b[^>]*>[\s\S]*?<\/infoblock\s*>/gi,css:/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi,images:/<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi};
const assistant=m=>m&&m.is_user===false&&!m.is_system&&!m.extra?.isHidden&&typeof m.mes==='string';
export function cleanHistory(chat,raw,type='normal') {
 const s=contextSettings(raw);const report={plans:0,infos:0,css:0,images:0,messages:0,removedChars:0,skipped:''};
 if(!Array.isArray(chat)||!s.enabled||!['normal','regenerate','swipe','preview'].includes(type)) {report.skipped=!s.enabled?'выключено':'тип генерации не обрабатывается';return {chat,report};}
 const ids=chat.flatMap((m,i)=>assistant(m)?[i]:[]);const ranks=new Map(ids.map((id,i)=>[id,ids.length-1-i]));
 const result=chat.map((m,i)=>{
  if(!ranks.has(i))return m; const rank=ranks.get(i);const local={plans:0,infos:0,css:0,images:0};let mes=m.mes;
  const remove=(str,pattern,key)=>str.replace(pattern,()=>{local[key]++;return '';});
  if(s.plans&&rank>=s.keepPlans)mes=remove(mes,patterns.plans,'plans');
  if(s.infos&&rank>=s.keepInfos)mes=remove(mes,patterns.infos,'infos');
  if(s.css)mes=mes.replace(patterns.infos,block=>remove(block,patterns.css,'css'));
  if(s.images&&rank>=s.keepImages)mes=mes.replace(patterns.images,tag=>tag.replace(/\sdata-iig-instruction\s*=\s*(?:'[^']*'|"[^"]*")/gi,()=>{local.images++;return '';}));
  if(mes===m.mes||!mes.trim())return m; // never erase a whole history message
  for(const key of Object.keys(local))report[key]+=local[key];report.messages++;report.removedChars+=m.mes.length-mes.length;
  return {...m,mes};
 });
 return {chat:result,report};
}
