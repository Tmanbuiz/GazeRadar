// robots.txt (RFC 9309) for sources that opt in. Rules for "GazeRadar" win over "*"; the longest matching rule decides,
// and Allow wins a tie. A missing file (4xx) allows everything; a server error or no answer means "don't read for now".
type Rule={allow:boolean;pattern:string};
const AGENT='gazeradar',cache=new Map<string,{rules:Rule[]|null;expires:number}>();

export function parseRobots(body:string):Rule[]{
 const groups:{agents:string[];rules:Rule[]}[]=[];let current:{agents:string[];rules:Rule[]}|null=null,lastWasAgent=false;
 for(const raw of body.slice(0,500000).split(/\r?\n/)){
  const line=raw.replace(/#.*/,'').trim();if(!line)continue;
  const i=line.indexOf(':');if(i<0)continue;
  const key=line.slice(0,i).trim().toLowerCase(),value=line.slice(i+1).trim();
  if(key==='user-agent'){if(!current||!lastWasAgent){current={agents:[],rules:[]};groups.push(current);}current.agents.push(value.toLowerCase());lastWasAgent=true;continue;}
  lastWasAgent=false;
  if(current&&(key==='allow'||key==='disallow'))current.rules.push({allow:key==='allow',pattern:value});
 }
 const mine=groups.filter(g=>g.agents.some(a=>a.replace(/\/.*$/,'').trim()===AGENT)).flatMap(g=>g.rules);
 return mine.length?mine:groups.filter(g=>g.agents.includes('*')).flatMap(g=>g.rules);
}

function matches(pattern:string,path:string):number{
 if(!pattern)return -1;
 const anchored=pattern.endsWith('$'),body=anchored?pattern.slice(0,-1):pattern;
 const re=new RegExp('^'+body.split('*').map(x=>x.replace(/[.+?^${}()|[\]\\]/g,'\\$&')).join('.*')+(anchored?'$':''));
 return re.test(path)?pattern.length:-1;
}
export function allowedBy(rules:Rule[],path:string):boolean{
 let best=-1,allow=true;
 for(const r of rules){const n=matches(r.pattern,path);if(n>best||n===best&&r.allow){best=n;allow=n<0?allow:r.allow;}}
 return best<0||allow;
}

export async function robotsAllows(input:string,f:typeof fetch=fetch,now=Date.now()):Promise<boolean>{
 const u=new URL(input);let entry=cache.get(u.origin);
 if(!entry||entry.expires<now){
  let rules:Rule[]|null=[];
  try{
   const r=await f(`${u.origin}/robots.txt`,{signal:AbortSignal.timeout(8000),headers:{'User-Agent':'GazeRadar/0.2 (website monitoring)'}});
   if(r.ok)rules=parseRobots((await r.text()).slice(0,500000));
   else{await r.body?.cancel();if(r.status>=500||r.status===429)rules=null;}
  }catch{rules=null;}
  entry={rules,expires:now+(rules===null?600000:86400000)};
  if(cache.size>300)cache.delete(cache.keys().next().value!);
  cache.set(u.origin,entry);
 }
 if(entry.rules===null)throw new Error('This site’s robots.txt could not be read right now, so GazeRadar will try again later.');
 return allowedBy(entry.rules,u.pathname+u.search);
}
export const ROBOTS_BLOCKED='This site’s robots.txt asks automated tools not to read this page, so GazeRadar won’t check it.';
