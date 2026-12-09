// Shared directory of public employer job boards. Entries come only from watches whose owners
// opted in, and only after a successful structured check. Nothing about the person is stored:
// the public URL, the employer name taken from the listings, the board type and a region.
import type {SourcePage} from './sources.ts';

const REGIONS:[string,RegExp][]=[
 ['NB',/\b(new brunswick|nouveau-brunswick|nb|fredericton|moncton|saint john|bathurst|edmundston|miramichi|oromocto|dieppe|riverview|campbellton|woodstock|sussex|shediac|caraquet|grand falls)\b/i],
 ['NS',/\b(nova scotia|ns|halifax|dartmouth|sydney|truro)\b/i],['PE',/\b(prince edward island|pei|pe|charlottetown|summerside)\b/i],
 ['NL',/\b(newfoundland|labrador|nl|st\. john's)\b/i],['QC',/\b(quebec|québec|qc|montr[eé]al|laval|gatineau)\b/i],
 ['ON',/\b(ontario|on|toronto|ottawa|mississauga|brampton|hamilton|kitchener|waterloo)\b/i],['MB',/\b(manitoba|mb|winnipeg)\b/i],
 ['SK',/\b(saskatchewan|sk|regina|saskatoon)\b/i],['AB',/\b(alberta|ab|calgary|edmonton)\b/i],['BC',/\b(british columbia|bc|vancouver|victoria|surrey|burnaby)\b/i],
 ['Remote',/\bremote\b/i],
];
export const directoryRegions=REGIONS.map(([code])=>code);
function mostCommon(values:string[]):string{const counts=new Map<string,number>();for(const v of values)if(v)counts.set(v,(counts.get(v)??0)+1);return [...counts.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0]?.[0]??'';}
export function directoryEntry(url:string,page:SourcePage){
 const host=new URL(url).hostname.replace(/^www\./,'');
 const company=mostCommon(page.jobs.map(j=>j.company.replace(/\s+/g,' ').trim()).filter(c=>c.length>=2&&c.length<=80));
 const region=mostCommon(page.jobs.map(j=>REGIONS.find(([,re])=>re.test(j.location))?.[0]??''));
 return {name:(company||host).slice(0,80),provider:page.provider??'page',region,jobs:Math.min(page.jobs.length,9999)};
}
export function directoryStatement(db:D1Database,url:string,page:SourcePage,now:number):D1PreparedStatement {
 const e=directoryEntry(url,page);
 return db.prepare('INSERT INTO source_directory (url,name,provider,region,jobs,last_ok,added) VALUES (?,?,?,?,?,?,?) ON CONFLICT(url) DO UPDATE SET name=excluded.name,provider=excluded.provider,region=excluded.region,jobs=excluded.jobs,last_ok=excluded.last_ok')
  .bind(url,e.name,e.provider,e.region,e.jobs,now,now);
}
export type DirectoryRow={url:string;name:string;provider:string;region:string;jobs:number;last_ok:number};
// Only boards confirmed readable in the last 30 days are offered to others.
export async function listDirectory(db:D1Database,{q='',region='',now=Date.now()}:{q?:string;region?:string;now?:number}):Promise<DirectoryRow[]>{
 const term=`%${q.trim().toLowerCase().replace(/[%_\\]/g,'').slice(0,60)}%`;
 const rows=await db.prepare("SELECT url,name,provider,region,jobs,last_ok FROM source_directory WHERE last_ok>=? AND (lower(name) LIKE ? OR lower(url) LIKE ?) AND (?='' OR region=?) ORDER BY last_ok DESC LIMIT 100")
  .bind(now-30*86400000,term,term,region,region).all<DirectoryRow>();
 return rows.results;
}
