// Pay parsing for structured feeds and, conservatively, for posting text.
// A figure is accepted only when the posting ties it to a pay period or labels it as pay,
// so benefits, bonuses and budgets are not mistaken for wages.
export type PayUnit='HOUR'|'DAY'|'WEEK'|'BIWEEK'|'MONTH'|'YEAR';
export type Pay={min:number;max:number|null;unit:PayUnit|'';currency:string};

// Units per year. HOUR depends on the person's weekly hours, so callers supply it.
export const yearlyUnits=(unit:PayUnit,hours=40):number=>({HOUR:hours*52,DAY:260,WEEK:52,BIWEEK:26,MONTH:12,YEAR:1})[unit];

export function payUnit(raw:unknown):PayUnit|'' {
 const s=String(raw??'').toLowerCase();
 if(!s)return '';
 if(/bi-?weekly|every two weeks|fortnight|per[- ]?two[- ]?weeks|aux deux semaines/.test(s))return 'BIWEEK';
 if(/hour|\bhr\b|hourly|heure/.test(s))return 'HOUR';
 if(/\bday\b|daily|per-day|jour/.test(s))return 'DAY';
 if(/week|semaine/.test(s))return 'WEEK';
 if(/month|mois/.test(s))return 'MONTH';
 if(/year|annual|annum|\byr\b|salary|année|\ban\b/.test(s))return 'YEAR';
 return '';
}

const range:Record<PayUnit,[number,number]>={HOUR:[10,500],DAY:[80,4000],WEEK:[300,20000],BIWEEK:[600,40000],MONTH:[1000,60000],YEAR:[15000,1000000]};
export const plausiblePay=(amount:number,unit:PayUnit)=>Number.isFinite(amount)&&amount>=range[unit][0]&&amount<=range[unit][1];

const PROVINCES=/\b(canada|canadian|fredericton|moncton|saint john|bathurst|edmundston|miramichi|oromocto|dieppe|riverview|halifax|dartmouth|charlottetown|st\. john's|toronto|ottawa|montr[eé]al|vancouver|calgary|edmonton|winnipeg|regina|saskatoon|victoria|mississauga|brampton|hamilton|kitchener|waterloo|gatineau|laval|surrey|burnaby|ontario|quebec|québec|nova scotia|new brunswick|nouveau-brunswick|manitoba|british columbia|prince edward island|saskatchewan|alberta|newfoundland|labrador|yukon|nunavut|northwest territories|on|qc|ns|nb|mb|bc|pe|pei|sk|ab|nl|yt|nu|nt)\b/i;
export const canadianLocation=(location:string)=>PROVINCES.test(location);

export function payCurrency(raw:unknown,location=''):string {
 const s=String(raw??'').toUpperCase().replace(/\s/g,''),code=s.replace(/\$$/,'');
 if(['CAD','CA','C','CDN'].includes(code))return 'CAD';
 if(['USD','US'].includes(code))return 'USD';
 if(/^[A-Z]{3}$/.test(code))return code;
 if(s==='$'&&canadianLocation(location))return 'CAD';
 return '';
}

// English "50,000.00" / "65K"; French "50 000,00 $".
function amount(raw:string,french:boolean,k:boolean):number {
 const s=french?raw.replace(/[\s\u00a0\u202f]/g,'').replace(',','.'):raw.replace(/,/g,'');
 const n=Number(s);return k?n*1000:n;
}

const MONEY=/(C\$|CA\$|US\$|CAD\s?\$?|CDN\s?\$?|USD\s?\$?|\$)\s?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)\s?([kK]\b)?|((?:\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)(?:,\d{1,2})?)\s?\$/g;
const PERIOD=/^\s*(?:CAD|CDN|USD|dollars?)?\s*(?:\/\s*|per\s+|an?\s+|each\s+|every\s+|par\s+|de\s+l['’]|l['’])?\s*(bi-?weekly|every two weeks|hour(?:ly)?|hr\b|heure|day\b|daily|jour|week(?:ly)?|semaine|month(?:ly)?|mois|year(?:ly)?|yr\b|annual(?:ly)?|annum|année|an\b)/i;
const LABEL=/(salary|pay(?:\s+range)?|wage|compensation|rate of pay|hourly rate|salaire|rémunération|taux horaire)[^.$\n]{0,40}$/i;

// Returns the first wage figure the text clearly presents as pay.
export function textPay(text:string,location=''):Pay|null {
 const t=text.slice(0,30000);MONEY.lastIndex=0;
 let m:RegExpExecArray|null;
 while((m=MONEY.exec(t))){
  const prefix=m[1]??'$',french=m[4]!==undefined;
  const min=french?amount(m[4],true,false):amount(m[2],false,!!m[3]);
  if(!Number.isFinite(min)||min<=0)continue;
  let end=m.index+m[0].length,max:number|null=null;
  // A range: "$50,000 - $60,000", "$22–$25", "22,50 $ à 25,00 $".
  const rest=t.slice(end,end+40),dash=/^\s*(?:-|–|—|to|à|and|et)\s*/i.exec(rest);
  if(dash){
   const at=end+dash[0].length;MONEY.lastIndex=at;const n=MONEY.exec(t);
   if(n&&n.index===at){const v=n[4]!==undefined?amount(n[4],true,false):amount(n[2],false,!!n[3]);if(Number.isFinite(v)&&v>=min){max=v;end=n.index+n[0].length;}}
   else if(!french){
    // "$50,000 - 60,000" without a second currency sign.
    const bare=/^((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)\s?([kK]\b)?/.exec(t.slice(at,at+20));
    if(bare){const v=amount(bare[1],false,!!bare[2]);if(Number.isFinite(v)&&v>=min){max=v;end=at+bare[0].length;}}
   }
   MONEY.lastIndex=end;
  }
  const period=PERIOD.exec(t.slice(end,end+30));
  let unit:PayUnit|''=period?payUnit(period[1]):'';
  if(!unit&&LABEL.test(t.slice(Math.max(0,m.index-60),m.index))&&min>=15000)unit='YEAR';
  if(!unit||!plausiblePay(min,unit)||(max!==null&&!plausiblePay(max,unit)))continue;
  const currency=payCurrency(french?'$':prefix,location);
  return {min,max:max!==null&&max>min?max:null,unit,currency};
 }
 return null;
}

// Structured feeds: keep the employer's figures (no plausibility filter), but require a positive amount.
export function structuredPay(min:unknown,max:unknown,unit:unknown,currency:unknown,location=''):Pay|null {
 const num=(x:unknown)=>x===null||x===undefined||x===''?NaN:Number(x);
 const a=num(min),b=num(max),low=Number.isFinite(a)&&a>0?a:Number.isFinite(b)&&b>0?b:NaN;
 if(!Number.isFinite(low))return null;
 return {min:low,max:Number.isFinite(b)&&b>low?b:null,unit:payUnit(unit),currency:payCurrency(currency,location)};
}
