import {jsonBody} from '../../../lib/request-body';
import {context,failure} from '../../../lib/server';
import {updateTracking} from '../../../lib/pipeline';
// Notes, follow-up dates, viewing times and checklists for a saved listing. Only the signed-in owner's items can be changed.
export async function PATCH(req:Request){try{
 const {owner,db}=await context(req),b=await jsonBody<{id?:unknown;notes?:unknown;followUp?:unknown;viewing?:unknown;checklist?:unknown}>(req,8000);
 if(typeof b.id!=='string'||b.id.length>100)throw new Error('Choose an item to update.');
 if(b.notes!==undefined&&typeof b.notes!=='string')throw new Error('Notes must be text.');
 await updateTracking(db,owner,b.id,{notes:b.notes,followUp:b.followUp,viewing:b.viewing,checklist:b.checklist});
 return Response.json({ok:true},{headers:{'cache-control':'no-store'}});
}catch(e){return failure(e);}}
