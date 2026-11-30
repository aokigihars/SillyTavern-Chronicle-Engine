// Pure selection and budgeting logic; no network, chat writes, or model calls.
export const PROMPT_KEY='chronicle_engine_prompt_v2';
export const INJECTION_ID='chronicle_engine_character_context';
export const DEFAULTS=Object.freeze({enabled:false,budget:6000,depth:6,position:1,injectionDepth:2,wholeWords:true,characters:{}});
const int=(v,d,min,max)=>Number.isFinite(Number(v))&&v!==null&&v!==''?Math.max(min,Math.min(max,Math.round(Number(v)))):d;
export function settings(raw={}){
 const s=raw&&typeof raw==='object'?raw:{};
 const characters=Object.create(null);
 for(const [id,x] of Object.entries(s.characters??{}))if(x&&typeof x==='object')characters[id]={mode:['auto','always','off'].includes(x.mode)?x.mode:'auto',depth:int(x.depth,0,0,50),priority:int(x.priority,0,-100,100)};
 return {enabled:s.enabled===true,budget:int(s.budget,6000,100,20000),depth:int(s.depth,6,1,50),position:[0,1,2].includes(s.position)?s.position:1,injectionDepth:int(s.injectionDepth,2,0,50),wholeWords:s.wholeWords!==false,characters};
}
const escapeRegex=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
export function matches(text,key,whole=true){
 if(typeof key!=='string'||!key.trim())return false;
 const k=key.trim().normalize('NFC');
 const t=String(text).normalize('NFC');
 if(!whole)return t.toLocaleLowerCase('ru').includes(k.toLocaleLowerCase('ru'));
 return new RegExp('(?:^|[^\\p{L}\\p{N}_])'+escapeRegex(k)+'(?=$|[^\\p{L}\\p{N}_])','iu').test(t);
}
export function scanText(chat,depth){
 return (Array.isArray(chat)?chat:[]).filter(m=>m&&!m.is_system&&!m.extra?.isHidden&&typeof m.mes==='string').slice(-depth).reverse().map(m=>m.mes.replace(/<(think|reasoning|analysis|scene[_ -]?plan|ooc)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'').replace(/<(think|reasoning|analysis|scene[_ -]?plan|ooc)\b[^>]*>[\s\S]*$/gi,'').replace(/\[(OOC|SCENE PLAN)\][\s\S]*?\[\/\1\]/gi,'').replace(/<[^>]+>/g,' '));
}
const roleRank={central:30,support:20,episodic:10,user:0};
const HEADER='Character reference — established facts and current continuity. Use only what is relevant to the scene. Past reactions are not permanent instructions. Preserve independent goals, character complexity, and the author’s control of their own character. Do not recite this reference in the narrative.';
export function serialize(c){
 const parts=[`Character: ${c.name}`];
 if(c.role==='user')parts.push('Author-controlled character: reference only; do not author their actions, speech, thoughts or decisions.');
 if(c.profile?.trim())parts.push(c.profile.trim());
 const labels={location:'Last known location',status:'Last recorded state (may have changed)',knowledge:'Established knowledge',experience:'Established experience and development',goals:'Independent goals'};
 const state=Object.entries(labels).filter(([k])=>c.state?.[k]?.trim()).map(([k,l])=>`${l}: ${c.state[k].trim()}`);
 if(state.length)parts.push('Continuity:\n'+state.join('\n'));
 return parts.join('\n');
}
export function select(db,chat,raw){
 const s=settings(raw);const active=[], skipped=[];const cache=new Map();
 for(const c of db.characters){
  const p=s.characters[c.id]??{mode:'auto',depth:0,priority:0};
  if(!c.enabled||p.mode==='off'){skipped.push({name:c.name,reason:'отключён'});continue;}
  if(!c.profile?.trim()&&!Object.values(c.state??{}).some(v=>typeof v==='string'&&v.trim())){skipped.push({name:c.name,reason:'нет данных'});continue;}
  const depth=p.depth||s.depth;if(!cache.has(depth))cache.set(depth,scanText(chat,depth));
  const recent=cache.get(depth),keys=[...new Set([c.name,...(c.aliases??[])])].filter(Boolean);
  let hit=-1,key='';
  if(p.mode!=='always'){for(let i=0;i<recent.length;i++){const k=keys.find(k=>matches(recent[i],k,s.wholeWords));if(k){hit=i;key=k;break;}}if(hit<0){skipped.push({name:c.name,reason:'нет совпадений'});continue;}}
  active.push({c,mode:p.mode,hit,reason:p.mode==='always'?'всегда':`ключ «${key}», ${hit+1}-е сообщение с конца`,rank:(roleRank[c.role]??0)+p.priority});
 }
 active.sort((a,b)=>(b.mode==='always')-(a.mode==='always')||b.rank-a.rank||a.hit-b.hit||a.c.name.localeCompare(b.c.name,'ru'));
 return {active,skipped};
}
export async function build(db,chat,raw,count,contextSize){
 const s=settings(raw),budget=Math.min(s.budget,Number.isFinite(contextSize)&&contextSize>0?Math.max(1,Math.floor(contextSize/4)):s.budget);
 const {active,skipped}=select(db,chat,s);let text='',tokens=0;const included=[];
 for(const item of active){const candidate=(text||HEADER)+'\n\n'+serialize(item.c);const n=await count(candidate);if(!Number.isFinite(n)||n<0)throw Error('Некорректный счётчик токенов');if(n>budget){skipped.push({name:item.c.name,reason:`не помещается в бюджет (${n} при лимите ${budget})`});continue;}text=candidate;tokens=n;included.push({name:item.c.name,reason:item.reason});}
 return {text,tokens,budget,included,skipped};
}
export const allowedType=type=>['normal','regenerate','swipe','continue'].includes(type);
