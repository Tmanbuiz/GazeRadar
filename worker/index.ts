import handler from 'vinext/server/fetch-handler';
import {runQueued,runScheduled} from '../lib/scheduler';
import {withSecurityHeaders} from '../lib/security-headers';
const worker = {
 async fetch(request:Request,env:Cloudflare.Env,ctx:ExecutionContext){return withSecurityHeaders(await handler.fetch(request,env,ctx));},
 async scheduled(_controller:ScheduledController,env:Cloudflare.Env){try{if(!env.DB)throw new Error('Database is not available.');const result=await runScheduled(env.DB,env);console.log('GazeRadar scheduled run',JSON.stringify(result));}catch(error){console.error('GazeRadar scheduled run failed',error);throw error;}},
 // Optional: only used when a CHECK_QUEUE producer and consumer are configured (see docs/WATCH_CAPACITY.md).
 async queue(batch:MessageBatch<unknown>,env:Cloudflare.Env){if(!env.DB)throw new Error('Database is not available.');const result=await runQueued(env.DB,env,batch.messages.map(m=>({body:m.body})));console.log('GazeRadar queued checks',JSON.stringify(result));},
};
export default worker;
