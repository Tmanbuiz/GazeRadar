// Listings shared into GazeRadar: gazeradar://add?url=…&text=… from the iPhone share shortcut, or ?add=… on the web.
export type SharedListing={url:string;text:string};
export function parseShare(raw:string):SharedListing|null{
 let u:URL;try{u=new URL(raw);}catch{return null;}
 const isApp=u.protocol==='gazeradar:'&&(u.hostname==='add'||u.pathname.replace(/^\/+/,'')==='add');
 const value=isApp?(u.searchParams.get('url')??''):/^https?:$/.test(u.protocol)?(u.searchParams.get('add')??''):'';
 const text=(u.searchParams.get('text')??'').slice(0,20000);
 if(!isApp&&!value)return null;
 // The share sheet may hand over text that contains the link ("Check out this listing https://…").
 const link=/https:\/\/[^\s<>"']{6,2000}/.exec(value)?.[0]??/https:\/\/[^\s<>"']{6,2000}/.exec(text)?.[0]??'';
 const rest=[value.replace(link,''),text.replace(link,'')].map(s=>s.trim()).filter(Boolean).join('\n');
 return link||rest?{url:link,text:rest}:null;
}
