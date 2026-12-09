import {env} from 'cloudflare:workers';
import {context,failure} from '../../../lib/server';
import {emptyHousing,jsonValue,type HousingProfile} from '../../../lib/preferences';
import {commuteReady,commuteTimes} from '../../../lib/commute';
import type {Home} from '../../../lib/matching';
// Driving times from current listings to the places saved in the housing profile (openrouteservice, cached).
export async function GET(req:Request){try{
 const {owner,db}=await context(req);
 if(!commuteReady(env))return Response.json({enabled:false,times:{}},{headers:{'cache-control':'no-store'}});
 const p=jsonValue<HousingProfile>((await db.prepare("SELECT content FROM profiles WHERE owner=? AND kind='housing'").bind(owner).first<{content:string}>())?.content,emptyHousing);
 if(!p.places?.length)return Response.json({enabled:true,times:{}},{headers:{'cache-control':'no-store'}});
 const rows=await db.prepare("SELECT url,content FROM opportunities WHERE owner=? AND category='housing' AND available=1 AND state!='dismissed' ORDER BY updated DESC LIMIT 120").bind(owner).all<{url:string;content:string}>();
 const homes=[...new Map(rows.results.flatMap(r=>{const h=jsonValue<Home|null>(r.content,null);return h?[[h.url,h] as const]:[];})).values()];
 return Response.json({enabled:true,times:await commuteTimes(db,env,homes,p.places)},{headers:{'cache-control':'no-store'}});
}catch(e){return failure(e);}}
