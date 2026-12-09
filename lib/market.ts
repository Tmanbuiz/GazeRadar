import {hasTerm} from './terms.ts';
// CMHC Rental Market Survey, October 2026: average rent in the primary (purpose-built) rental market,
// row and apartment structures, New Brunswick centres. Values are monthly CAD; null where CMHC suppressed the figure.
// Source: CMHC Housing Market Information Portal (retrieved December 2026). Update yearly after the December release.
export const MARKET_SURVEY='CMHC Rental Market Survey, October 2026';
type Rents=[studio:number,one:number,two:number,three:number|null];
export const marketRents:Record<string,Rents>={
 Fredericton:[1160,1289,1507,1891],
 Moncton:[1032,1183,1501,1741],
 'Saint John':[866,1077,1338,1368],
 Bathurst:[686,794,1241,1510],
 Campbellton:[675,911,1042,1182],
 Edmundston:[587,733,1035,1253],
 Miramichi:[878,943,1209,null],
 Oromocto:[908,1019,1299,null],
 'New Brunswick':[965,1137,1436,1645],
};

// Neighbourhoods inside a city, so a listing that names only "Nashwaaksis" still counts as Fredericton.
// Fredericton postal prefixes are the ones seen on current Fredericton listings.
export const neighbourhoods:Record<string,string[]>={
 Fredericton:['North Devon','Nashwaaksis','Skyline Acres','Silverwood','Marysville','Barker’s Point',"Barker's Point",'Barkers Point','Lincoln Heights','College Hill','Brookside','Sunshine Gardens','Garden Creek','Southwood Park','Doak Road','Forest Hill','Douglas','E3A','E3B','E3C','E3G'],
};
// Separate communities inside the same survey area (census metropolitan area). Used for rent comparisons only.
const surveyArea:Record<string,string[]>={
 Fredericton:['New Maryland','Hanwell'],
 Moncton:['Dieppe','Riverview'],
 'Saint John':['Quispamsis','Rothesay','Grand Bay-Westfield'],
};

// Which survey area a listing's location belongs to, most specific first.
export function areaFor(location:string):string|null{
 if(!location)return null;
 for(const area of Object.keys(marketRents))if(area!=='New Brunswick'&&hasTerm(location,area))return area;
 for(const table of [neighbourhoods,surveyArea])for(const [area,names] of Object.entries(table))if(names.some(n=>hasTerm(location,n)))return area;
 return null;
}

// A saved place matches its own name or a neighbourhood inside it ("Fredericton" matches "Nashwaaksis, NB").
export function matchesPlace(location:string,wanted:string):boolean{
 if(!location||!wanted)return false;
 if(hasTerm(location,wanted))return true;
 const city=Object.keys(neighbourhoods).find(a=>a.toLowerCase()===wanted.trim().toLowerCase());
 return !!city&&neighbourhoods[city].some(n=>hasTerm(location,n));
}

export type MarketCheck={area:string;average:number;bedrooms:number;difference:number;survey:string};
export function marketCheck(location:string,bedrooms:number|null|undefined,rent:number|null|undefined):MarketCheck|null{
 if(bedrooms===null||bedrooms===undefined||!rent||rent<=0)return null;
 const area=areaFor(location);if(!area)return null;
 const row=marketRents[area],index=Math.min(3,Math.max(0,Math.floor(bedrooms))),average=row[index];
 if(!average)return null;
 return {area,average,bedrooms:index,difference:(rent-average)/average,survey:MARKET_SURVEY};
}
export function marketNote(m:MarketCheck):string{
 const size=m.bedrooms===0?'studio':m.bedrooms>=3?'3+ bedroom':`${m.bedrooms}-bedroom`,pct=Math.round(Math.abs(m.difference)*100);
 const where=`${m.area}’s average of $${m.average.toLocaleString('en-CA')} for ${size} units (${m.survey})`;
 return pct<3?`Close to ${where}.`:`About ${pct}% ${m.difference>0?'above':'below'} ${where}. Survey averages include long-term tenants, so asking rents usually run higher.`;
}
