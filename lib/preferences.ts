export const categories = ['jobs', 'housing', 'website'] as const;
export type Category = typeof categories[number];
export const intervals = [1, 6, 12, 24, 168];
export const frequencies = ['off', 'change', 'daily', 'weekly'] as const;
export type Frequency = typeof frequencies[number];
export type JobProfile = { skills:string[]; titles:string[]; relatedTitles?:string[]; locations:string[]; workMode:'any'|'remote'|'hybrid'|'onsite'; employment:string[]; minimumSalary:number|null; salaryPeriod?:'HOUR'|'MONTH'|'YEAR'; hoursPerWeek?:number; excludeUnknownSalary?:boolean; salaryStrict?:boolean };
export type Place = {label:string; address:string};
export type CurrentHome = {label:string; rent:number|null; utilities:number|null; sqft:number|null; bedrooms:number|null};
// maximumPrice is kept for profiles saved before separate rent and purchase budgets; budgets() reads either form.
export type HousingProfile = { mode:'any'|'rent'|'buy'; locations:string[]; maximumPrice:number|null; rentMax?:number|null; buyMax?:number|null; bedrooms:number|null; bathrooms?:number|null; minSqft?:number|null; minLotAcres?:number|null; mustHaves?:string[]; moveInBy?:string|null; propertyType:string; places?:Place[]; current?:CurrentHome|null; utilitiesEstimate?:number|null };
// Money settings for mortgage and affordability estimates. Every field is optional and private to the account.
export type FinanceProfile = { income:number|null; debts:number|null; saved:number|null; monthlySaving:number|null; rate:number|null; years:number; firstTime:boolean; heating:number|null; homeInsurance:number|null; taxRate:number|null; fhsaContributed:number|null; rrsp:number|null };
// robots: honour the site's robots.txt before each read (set for curated housing sources).
// inbox/manual: internal holders for listings from alert emails and listings added by hand; never fetched.
export type WatchOptions = { price:boolean; status:boolean; details:boolean; openHouse:boolean; photos:boolean; render:boolean; share:boolean; robots:boolean; inbox:boolean; manual:boolean };
export const defaultOptions:WatchOptions = {price:true,status:true,details:true,openHouse:true,photos:false,render:false,share:false,robots:false,inbox:false,manual:false};
export const emptyJobs:JobProfile = {skills:[],titles:[],relatedTitles:[],locations:[],workMode:'any',employment:[],minimumSalary:null,salaryPeriod:'YEAR',hoursPerWeek:40,excludeUnknownSalary:false,salaryStrict:false};
export const emptyHousing:HousingProfile = {mode:'any',locations:[],maximumPrice:null,rentMax:null,buyMax:null,bedrooms:null,bathrooms:null,minSqft:null,minLotAcres:null,mustHaves:[],moveInBy:null,propertyType:'',places:[],current:null,utilitiesEstimate:null};
export const emptyFinance:FinanceProfile = {income:null,debts:null,saved:null,monthlySaving:null,rate:null,years:25,firstTime:true,heating:null,homeInsurance:null,taxRate:null,fhsaContributed:null,rrsp:null};
// Rent budgets are monthly and purchase budgets are prices; an older single budget is read by its size.
export function budgets(p:HousingProfile):{rent:number|null;buy:number|null}{
 const legacy=p.maximumPrice;
 return {
  rent:p.rentMax!==undefined&&p.rentMax!==null?p.rentMax:legacy!==null&&(p.mode==='rent'||p.mode==='any'&&legacy<15000)?legacy:null,
  buy:p.buyMax!==undefined&&p.buyMax!==null?p.buyMax:legacy!==null&&(p.mode==='buy'||p.mode==='any'&&legacy>=15000)?legacy:null,
 };
}
export function jsonValue<T>(raw:string|null|undefined, fallback:T):T {try{return raw?JSON.parse(raw) as T:fallback;}catch{return fallback;}}
function strings(v:unknown, max:number, length=70):string[] {
 if (!Array.isArray(v) || v.length>max || v.some(x=>typeof x!=='string'||x.length>length)) throw new Error(`Use at most ${max} short entries.`);
 return [...new Set(v.map(x=>x.trim()).filter(Boolean))];
}
function positive(v:unknown,max:number):number|null {
 if(v===null||v===undefined||v==='')return null;
 const n=Number(v);if(!Number.isFinite(n)||n<0||n>max)throw new Error('Enter a valid amount.');return n;
}
export function jobProfile(v:Record<string,unknown>):JobProfile {
 const salaryPeriod=v.salaryPeriod??'YEAR';if(!['HOUR','MONTH','YEAR'].includes(String(salaryPeriod)))throw new Error('Choose hourly, monthly or annual pay.');
 const hoursPerWeek=v.hoursPerWeek??40;if(typeof hoursPerWeek!=='number'||!Number.isFinite(hoursPerWeek)||hoursPerWeek<=0||hoursPerWeek>168)throw new Error('Enter weekly hours between 0 and 168.');
 for(const key of ['excludeUnknownSalary','salaryStrict'])if(v[key]!==undefined&&typeof v[key]!=='boolean')throw new Error('Choose a valid pay filter.');
 const workMode=v.workMode??'any';if(!['any','remote','hybrid','onsite'].includes(String(workMode)))throw new Error('Choose a work preference.');
 return {skills:strings(v.skills??[],30),titles:strings(v.titles??[],8),relatedTitles:strings(v.relatedTitles??[],20),locations:strings(v.locations??[],8),workMode:workMode as JobProfile['workMode'],employment:strings(v.employment??[],5),minimumSalary:positive(v.minimumSalary,2000000),salaryPeriod:salaryPeriod as JobProfile['salaryPeriod'],hoursPerWeek,excludeUnknownSalary:v.excludeUnknownSalary===true,salaryStrict:v.salaryStrict===true};
}
const HOME_FEATURES=['in-suite laundry','parking','pets allowed','dishwasher','air conditioning','elevator','balcony','storage','furnished','accessible','yard','garage','utilities included'];
function text(v:unknown,max:number,field:string):string{if(v===undefined||v===null)return '';if(typeof v!=='string'||v.length>max)throw new Error(`${field} is too long.`);return v.trim();}
export function housingProfile(v:Record<string,unknown>):HousingProfile {
 const mode=v.mode??'any';if(!['any','rent','buy'].includes(String(mode)))throw new Error('Choose rent or buy.');
 const bedrooms=positive(v.bedrooms,20);if(bedrooms!==null&&!Number.isInteger(bedrooms))throw new Error('Bedrooms must be a whole number.');
 const bathrooms=positive(v.bathrooms,20);if(bathrooms!==null&&bathrooms*2!==Math.round(bathrooms*2))throw new Error('Use whole or half bathrooms.');
 const mustHaves=strings(v.mustHaves??[],13,40);if(mustHaves.some(x=>!HOME_FEATURES.includes(x)))throw new Error('Choose must-haves from the list.');
 const moveInBy=v.moveInBy===undefined||v.moveInBy===null||v.moveInBy===''?null:String(v.moveInBy);
 if(moveInBy!==null&&(!/^\d{4}-\d{2}-\d{2}$/.test(moveInBy)||!Number.isFinite(Date.parse(moveInBy))))throw new Error('Choose a valid move-in date.');
 if(v.places!==undefined&&(!Array.isArray(v.places)||v.places.length>4))throw new Error('Save up to 4 places for commute times.');
 const places=((v.places??[]) as Record<string,unknown>[]).map(x=>({label:text(x?.label,40,'Place name'),address:text(x?.address,200,'Address')})).filter(x=>x.label&&x.address);
 let current:CurrentHome|null=null;
 if(v.current&&typeof v.current==='object'){const c=v.current as Record<string,unknown>;current={label:text(c.label,60,'Current home name')||'Current home',rent:positive(c.rent,100000),utilities:positive(c.utilities,10000),sqft:positive(c.sqft,20000),bedrooms:positive(c.bedrooms,20)};if(current.rent===null&&current.sqft===null&&current.bedrooms===null)current=null;}
 const rentMax=positive(v.rentMax,100000),buyMax=positive(v.buyMax,100000000),single=positive(v.maximumPrice,100000000);
 // A profile saved with separate budgets keeps maximumPrice only as the budget for its chosen mode, for older readers.
 const legacy=rentMax!==null||buyMax!==null?(mode==='rent'?rentMax:mode==='buy'?buyMax:null):single;
 return {mode:mode as HousingProfile['mode'],locations:strings(v.locations??[],8),maximumPrice:legacy,rentMax,buyMax,bedrooms,bathrooms,minSqft:positive(v.minSqft,20000),minLotAcres:positive(v.minLotAcres,1000),mustHaves,moveInBy,propertyType:String(v.propertyType??'').trim().slice(0,60),places,current,utilitiesEstimate:positive(v.utilitiesEstimate,5000)};
}
export function financeProfile(v:Record<string,unknown>):FinanceProfile {
 const years=v.years===undefined?25:Number(v.years);if(!Number.isInteger(years)||years<5||years>30)throw new Error('Choose an amortization between 5 and 30 years.');
 const rate=positive(v.rate,25);if(rate!==null&&rate<0.5)throw new Error('Enter an interest rate of at least 0.5%.');
 for(const key of ['firstTime'])if(v[key]!==undefined&&typeof v[key]!=='boolean')throw new Error('Choose yes or no for first-time buyer.');
 return {income:positive(v.income,10000000),debts:positive(v.debts,100000),saved:positive(v.saved,50000000),monthlySaving:positive(v.monthlySaving,1000000),rate,years,firstTime:v.firstTime!==false,heating:positive(v.heating,5000),homeInsurance:positive(v.homeInsurance,5000),taxRate:positive(v.taxRate,5),fhsaContributed:positive(v.fhsaContributed,40000),rrsp:positive(v.rrsp,10000000)};
}
export function watchOptions(v:unknown):WatchOptions {
 const o=(v&&typeof v==='object'?v:{}) as Record<string,unknown>;
 return Object.fromEntries(Object.entries(defaultOptions).map(([k,d])=>[k,typeof o[k]==='boolean'?o[k]:d])) as WatchOptions;
}
