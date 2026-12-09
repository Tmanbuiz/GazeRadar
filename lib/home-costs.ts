import type {Home} from './matching.ts';
import type {FinanceProfile,HousingProfile} from './preferences.ts';
import {areaFor} from './market.ts';
import {closingCosts,minimumDown,ownershipCost} from './mortgage.ts';
// Estimates for comparing places. Every assumption is shown next to the number and can be changed in the finance settings.
export const DEFAULTS={utilities:150,heating:150,homeInsurance:100,rate:4.5};
// Municipal property tax per $100 of assessment, 2026 (owner-occupied homes pay the local rate only).
export const taxRates:Record<string,{rate:number;label:string}>={Fredericton:{rate:1.3086,label:'Fredericton 2026 rate'}};
export const NB_TAX_ESTIMATE=1.4;

export type CostPart={label:string;amount:number};
export type MonthlyCost={kind:'rent'|'buy';total:number;parts:CostPart[];notes:string[];perSqft?:number;vsCurrent?:number};

export function rentOrBuy(h:Home):'rent'|'buy'|null{
 if(h.mode==='rent'||h.mode==='buy')return h.mode;
 return h.price===null?null:h.price<15000?'rent':'buy';
}
export function currentMonthly(p:HousingProfile):number|null{
 const c=p.current;return c?.rent?c.rent+(c.utilities??0):null;
}
function utilityEstimate(h:Home,p:HousingProfile):CostPart|null{
 const estimate=p.utilitiesEstimate??DEFAULTS.utilities,included=h.utilities?.included??[];
 if(h.features?.includes('utilities included')||included.includes('electricity')&&included.includes('heat'))return null;
 if(included.includes('heat'))return {label:'Electricity (estimate)',amount:Math.round(estimate*0.5)};
 return {label:h.utilities?.extra?'Utilities, paid separately (estimate)':'Utilities, if not included (estimate)',amount:estimate};
}

export function homeMonthlyCost(h:Home,p:HousingProfile,f:FinanceProfile,marketRate:number|null):MonthlyCost|null{
 const kind=rentOrBuy(h);if(!kind||h.price===null||h.currency&&h.currency!=='CAD')return null;
 const current=currentMonthly(p),notes:string[]=[];
 if(kind==='rent'){
  const parts:CostPart[]=[{label:'Rent',amount:h.price}];
  const u=utilityEstimate(h,p);if(u)parts.push(u);
  if(h.parkingFee)parts.push({label:'Parking',amount:h.parkingFee});
  const total=parts.reduce((s,x)=>s+x.amount,0);
  return {kind,total,parts,notes,perSqft:h.sqft?h.price/h.sqft:undefined,vsCurrent:current!==null?total-current:undefined};
 }
 const rate=f.rate??marketRate??DEFAULTS.rate,area=areaFor(h.location),tax=f.taxRate??(area?taxRates[area]?.rate:undefined)??NB_TAX_ESTIMATE;
 const closing=closingCosts(h.price).total,saved=f.saved;
 const down=saved!==null?Math.max(minimumDown(h.price),Math.min(h.price,saved-closing)):null;
 const own=ownershipCost({price:h.price,down,rate,years:f.years,eligible30:f.firstTime,taxRate:tax/100,heating:f.heating??DEFAULTS.heating,insurance:f.homeInsurance??DEFAULTS.homeInsurance,condoFees:h.condoFees??null});
 if(!own){notes.push('This price is above the limit for insured mortgages, so at least 20% down is needed.');return null;}
 const parts:CostPart[]=[{label:`Mortgage (${Math.round(own.down/h.price*100)}% down, ${rate}% over ${own.years} years)`,amount:own.mortgage},{label:`Property tax (${f.taxRate!==null?'your rate':area&&taxRates[area]?taxRates[area].label:'NB estimate'})`,amount:own.tax},{label:'Heating (estimate)',amount:own.heating},{label:'Home insurance (estimate)',amount:own.insurance}];
 if(own.condo)parts.push({label:'Condo fees',amount:own.condo});
 if(saved===null)notes.push('Uses the minimum down payment. Add your savings in Money & mortgage to use your own figure.');
 else if(saved-closing<minimumDown(h.price))notes.push(`Your savings cover less than the minimum down payment ($${Math.round(minimumDown(h.price)).toLocaleString('en-CA')}) plus about $${Math.round(closing).toLocaleString('en-CA')} in closing costs.`);
 if(own.premium>0)notes.push(`Includes about $${Math.round(own.premium).toLocaleString('en-CA')} of mortgage insurance added to the loan.`);
 if(own.note)notes.push(own.note);
 return {kind,total:own.total,parts,notes,perSqft:h.sqft?h.price/h.sqft:undefined,vsCurrent:current!==null?own.total-current:undefined};
}
