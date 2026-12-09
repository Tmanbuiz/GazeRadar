import {env} from 'cloudflare:workers';
import {failure} from '../../../lib/server';
import {marketRate} from '../../../lib/rates';
// A public starting rate for estimates (Bank of Canada data, cached for 12 hours). Contains nothing about any account.
export async function GET(){try{
 if(!env.DB)throw new Error('Database is not available.');
 const rate=await marketRate(env.DB);
 return Response.json({rate},{headers:{'cache-control':'public, max-age=3600'}});
}catch(e){return failure(e);}}
