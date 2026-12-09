'use client';
import {Capacitor} from '@capacitor/core';
import {App} from '@capacitor/app';
import {parseShare,type SharedListing} from './share-links.ts';
export {parseShare,type SharedListing};
let started=false;
export async function listenForShares(open:(share:SharedListing)=>void):Promise<void>{
 if(started)return;started=true;
 const here=parseShare(window.location.href);
 if(here){open(here);const clean=new URL(window.location.href);clean.searchParams.delete('add');clean.searchParams.delete('text');window.history.replaceState(null,'',clean.toString());}
 if(!Capacitor.isNativePlatform())return;
 await App.addListener('appUrlOpen',e=>{const s=parseShare(e.url);if(s)open(s);});
 const launch=await App.getLaunchUrl().catch(()=>undefined);
 if(launch?.url){const s=parseShare(launch.url);if(s)open(s);}
}
