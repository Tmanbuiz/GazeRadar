// Tiny expiring key-value cache in D1. Failures (including the short window before a migration) behave like a miss.
export async function cached<T>(db:D1Database,key:string,now=Date.now()):Promise<T|null>{
 try{const row=await db.prepare('SELECT value FROM cache WHERE key=? AND expires>?').bind(key,now).first<{value:string}>();return row?JSON.parse(row.value) as T:null;}catch{return null;}
}
export async function putCache(db:D1Database,key:string,value:unknown,ttl:number,now=Date.now()):Promise<void>{
 try{await db.prepare('INSERT INTO cache (key,value,expires) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,expires=excluded.expires').bind(key,JSON.stringify(value),now+ttl).run();}catch{}
}
export async function pruneCache(db:D1Database,now=Date.now()):Promise<void>{
 try{await db.prepare('DELETE FROM cache WHERE expires<?').bind(now).run();}catch{}
}
