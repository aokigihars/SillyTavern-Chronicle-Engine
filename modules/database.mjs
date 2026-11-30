export const VERSION = 1;
export const KEY = 'chronicle_engine_v1';
export const empty = () => ({schema:VERSION, characters:[]});
const str = x => typeof x === 'string' ? x : '';
const strings = x => Array.isArray(x) ? x.filter(v=>typeof v==='string').map(v=>v.trim()).filter(Boolean) : [];
export const unique = x => [...new Set(x)];
export const newId = () => globalThis.crypto?.randomUUID?.() ?? `ce-${Date.now()}-${Math.random().toString(36).slice(2)}`;
export function character(x={}) {
  return {id:str(x.id)||newId(),name:str(x.name).trim()||'Без имени',aliases:unique(strings(x.aliases)),profile:str(x.profile),role:['central','support','episodic','user'].includes(x.role)?x.role:'support',locked:x.locked!==false,enabled:x.enabled!==false,source:str(x.source),sourceUid:str(x.sourceUid),state:{location:str(x.state?.location),status:str(x.state?.status),knowledge:str(x.state?.knowledge),experience:str(x.state?.experience),goals:str(x.state?.goals)},notes:str(x.notes)};
}
export function validate(data){
  if(!data || data.schema!==VERSION || !Array.isArray(data.characters)) throw Error('Неизвестный формат базы Chronicle Engine.');
  const ids=new Set();
  return {schema:VERSION,characters:data.characters.map(x=>{if(!x||typeof x!=='object'||typeof x.name!=='string'||typeof x.profile!=='string')throw Error('Некорректная запись персонажа.');const c=character(x);if(ids.has(c.id))throw Error('Повторяющийся ID в резервной копии.');ids.add(c.id);return c;})};
}
function inferredName(e){
  const content=str(e.content); const profile=content.match(/(?:Character Profile|Профиль персонажа)\s*:\s*([^\n\r]+)/i)?.[1]?.trim();
  return str(e.comment).trim() || (profile?.replace(/\s*\([^)]*\)\s*$/,'') ?? '') || strings(e.key??e.keys)[0] || 'Без имени';
}
export function candidates(data,source){
  const book=data?.data?.character_book ?? data?.character_book ?? data;
  if(!book?.entries || typeof book.entries!=='object')throw Error('Не найден массив или объект entries. Выбери JSON лорбука или карточки с встроенным лорбуком.');
  return Object.entries(book.entries).filter(([,e])=>e && typeof e.content==='string').map(([key,e])=>{
    const name=inferredName(e), disabled=e.disable===true||e.enabled===false;
    return {selected:!disabled,entry:character({name,aliases:strings(e.key??e.keys),profile:e.content,enabled:!disabled,source,sourceUid:String(e.uid??e.id??key)})};
  });
}
export function merge(db,items){
  const existing=new Set(db.characters.map(c=>c.name.trim().toLocaleLowerCase('ru')));
  const result={schema:VERSION,characters:[...db.characters]};let added=0,skipped=0;
  for(const item of items){const c=character(item);const name=c.name.toLocaleLowerCase('ru');if(existing.has(name)){skipped++;continue;}if(result.characters.some(y=>y.id===c.id))c.id=newId();existing.add(name);result.characters.push(c);added++;}
  return {db:result,added,skipped};
}
