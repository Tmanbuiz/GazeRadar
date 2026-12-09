import {env} from 'cloudflare:workers';
import {jsonBody} from '../../../lib/request-body';
import {context,failure} from '../../../lib/server';
import {addManualListing} from '../../../lib/inbound';
import {hit} from '../../../lib/login';
// "Add a listing": a link, pasted listing text, or both (also used by the iPhone share shortcut).
export async function POST(req:Request){try{
 const {owner,db}=await context(req),b=await jsonBody<{url?:unknown;text?:unknown}>(req,30000);
 if(!(await hit(db,`homes:add:${owner}`,60,3600000,Date.now())))throw new Error('You’ve added a lot of listings this hour. Try again later.');
 const home=await addManualListing(db,env,owner,b);
 return Response.json({ok:true,home:{title:home.title,url:home.url}},{headers:{'cache-control':'no-store'}});
}catch(e){return failure(e);}}
