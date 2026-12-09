import {context,failure} from '../../../lib/server';
import {directoryRegions,listDirectory} from '../../../lib/directory';
export async function GET(req:Request){try{
 const {db}=await context(req),u=new URL(req.url),region=u.searchParams.get('region')||'';
 if(region&&!directoryRegions.includes(region))throw new Error('Choose a valid region.');
 return Response.json({regions:directoryRegions,boards:await listDirectory(db,{q:u.searchParams.get('q')||'',region})},{headers:{'cache-control':'no-store'}});
}catch(e){return failure(e);}}
