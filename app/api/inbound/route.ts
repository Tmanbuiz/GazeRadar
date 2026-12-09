import {env} from 'cloudflare:workers';
import {jsonBody} from '../../../lib/request-body';
import {context,failure} from '../../../lib/server';
import {claimInbox,inboxStatus} from '../../../lib/inbound';
import {hit} from '../../../lib/login';
// The account's private forwarding address for listing-alert emails.
export async function GET(req:Request){try{
 const {owner,db}=await context(req);
 return Response.json(await inboxStatus(db,env,owner),{headers:{'cache-control':'no-store'}});
}catch(e){return failure(e);}}
export async function POST(req:Request){try{
 const {owner,db}=await context(req),b=await jsonBody<{rotate?:unknown}>(req,1000);
 if(!(await hit(db,`inbound:${owner}`,10,86400000,Date.now())))throw new Error('Too many address changes today. Try again tomorrow.');
 return Response.json(await claimInbox(db,env,owner,b.rotate===true),{headers:{'cache-control':'no-store'}});
}catch(e){return failure(e);}}
