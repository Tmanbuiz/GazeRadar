// Conservative reading of rental and sale listings from plain text (listing pages, alert emails, pasted text).
// Every value is optional: a missing fact stays missing rather than guessed, and matching treats it as "confirm at the source".
export const homeFeatures=['in-suite laundry','parking','pets allowed','dishwasher','air conditioning','elevator','balcony','storage','furnished','accessible','yard','garage','utilities included'] as const;
export type HomeFeature=typeof homeFeatures[number];
export type Utilities={included:string[];extra:boolean};
export type HomeFacts={
 price?:number;mode?:'rent'|'buy';bedrooms?:number;bathrooms?:number;sqft?:number;lotSqft?:number;
 features:HomeFeature[];excluded:HomeFeature[];utilities?:Utilities;available?:string;condoFees?:number;parkingFee?:number;address?:string;
};

const WORDS:Record<string,number>={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10};
const count=(s:string)=>WORDS[s.toLowerCase()]??Number(s);
const amount=(s:string)=>Number(s.replace(/[\s,  ]/g,''));
const clean=(text:string)=>text.slice(0,60000).replace(/[  ]/g,' ').replace(/[ \t]+/g,' ');

const FEATURE_RULES:{key:HomeFeature;yes:RegExp;no?:RegExp}[]=[
 {key:'in-suite laundry',yes:/\bin[- ]?(?:suite|unit) (?:laundry|washer)|\bwasher ?(?:and|&|\/) ?dryer (?:in[- ]?(?:suite|unit)|included)|\blaundry in[- ]?(?:suite|unit)|\bensuite laundry|\bin[- ]?unit w\/d\b/i,no:/\bno (?:in[- ]?(?:suite|unit) )?laundry\b/i},
 {key:'parking',yes:/\bparking\b|\bdriveway\b|\bcarport\b|\bgarage\b/i,no:/\bno (?:on[- ]site )?parking\b|\bstreet parking only\b/i},
 {key:'pets allowed',yes:/\bpets? (?:are )?(?:allowed|welcome|friendly|ok|okay|considered|negotiable)\b|\bpet[- ]friendly\b|\b(?:cats?|dogs?|small pets?) (?:are )?(?:allowed|welcome|ok|okay|considered)\b/i,no:/\bno (?:pets|animals|dogs|cats)\b|\bpets? (?:are )?not (?:allowed|permitted|accepted)\b|\bnot pet[- ]friendly\b|\bpet[- ]free\b/i},
 {key:'dishwasher',yes:/\bdish ?washer\b/i},
 {key:'air conditioning',yes:/\bair[- ]condition|\ba\/c\b|\bheat pumps?\b|\bmini[- ]splits?\b|\bcentral air\b/i},
 {key:'elevator',yes:/\belevators?\b/i},
 {key:'balcony',yes:/\bbalcon(?:y|ies)\b|\bpatio\b|\bdeck\b/i},
 {key:'storage',yes:/\bstorage\b|\bstorage lockers?\b/i},
 {key:'furnished',yes:/\b(?:fully |partially |semi-)?furnished\b/i,no:/\bunfurnished\b|\bnot furnished\b/i},
 {key:'accessible',yes:/\bwheelchair\b|\baccessib(?:le|ility)\b|\bbarrier[- ]free\b|\bstep[- ]free\b/i},
 {key:'yard',yes:/\byard\b|\bback ?yard\b/i},
 {key:'garage',yes:/\bgarage\b/i},
 {key:'utilities included',yes:/\b(?:all )?utilities (?:are )?included\b|\ball[- ]inclusive\b/i,no:/\butilities (?:are )?(?:extra|not included)\b|\bplus utilities\b|\+ ?utilities\b/i},
];

const UTILITY_RULES:[string,RegExp][]=[
 ['heat',/\bheat(?:ing)? (?:is |are )?included\b|\bheat (?:and|&) (?:hot )?water (?:are |is )?included\b|\bincludes heat\b|\bheated\b/i],
 ['hot water',/\bhot water (?:is )?included\b|\bheat (?:and|&) hot water (?:are |is )?included\b|\bincludes (?:heat (?:and|&) )?hot water\b/i],
 ['electricity',/\b(?:electricity|power|lights|hydro) (?:is |are )?included\b|\bincludes (?:electricity|power|lights)\b/i],
 ['water',/\b(?:water|water ?(?:and|&) ?sewer) (?:is |are )?included\b/i],
 ['internet',/\b(?:internet|wi-?fi) (?:is )?included\b/i],
];
const UTILITY_EXTRA=/\+ ?utilities\b|\bplus utilities\b|\butilities (?:are )?(?:extra|not included)\b|\btenants? pays? (?:for )?(?:the )?(?:power|electricity|heat|utilities|hydro|lights)\b|\b(?:power|electricity|heat|lights|hydro) (?:is |are )?(?:extra|not included)\b/i;

const MONTHS=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
function availableDate(text:string,now:number):string|undefined{
 if(/\b(?:available|move[- ]?in)(?: date)?(?: (?:on|from|starting|as of))?\s*[:-]?\s*(?:now|immediately|today|right away)\b/i.test(text))return 'now';
 const iso=/\b(?:available|move[- ]?in)(?: date)?(?: (?:on|from|starting|as of))?\s*[:-]?\s*(\d{4})-(\d{2})-(\d{2})\b/i.exec(text);
 if(iso)return `${iso[1]}-${iso[2]}-${iso[3]}`;
 const m=/\b(?:available|move[- ]?in)(?: date)?(?: (?:on|from|starting|as of))?\s*[:-]?\s*(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s+(\d{4}))?/i.exec(text);
 if(!m)return undefined;
 const month=MONTHS.indexOf(m[1].slice(0,3).toLowerCase()),day=Number(m[2]);if(month<0||day<1||day>31)return undefined;
 let year=m[3]?Number(m[3]):new Date(now).getUTCFullYear();
 // Without a year, the date means its next occurrence (a "February 1" listing seen in December is next year).
 if(!m[3]&&Date.UTC(year,month,day)<now-30*86400000)year++;
 return `${year}-${String(month+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
}

// Dollar amounts with their surroundings, in reading order.
const MONEY=/\$\s?(\d{1,3}(?:,\d{3})+|\d{3,8})(?:\.\d{1,2})?(?![\d,])|(?<![\d,.])(\d{1,3}(?:[ ,]\d{3})+|\d{3,8})(?:[.,]\d{2})? ?\$/g;
// The word must sit right before the amount ("Damage deposit: $900", "Parking $50"), so "Pet friendly. $1,500" still reads as rent.
const NOT_PRICE=/\b(?:deposits?|fees?|parking|utilities|insurance|application|condo fees?|strata|tax(?:es)?|assessment|assessed(?: value)?|income|salary|bonus|discount|incentive|credit|save|savings|reduced by|price drop|cashback|gift cards?)\s*(?:of|is|are|:|-|=|at|up to|only|approx\.?|about)?\s*$/i;
const RENT_AFTER=/^\s*(?:\/|per|a)\s*(?:month|mo\b|mth)|^\s*(?:monthly|\/mo\b|mo\b)/i;
const RENT_BEFORE=/\b(?:rent(?:al)?(?: is| price| rate| of)?|monthly|lease)\s*[:-]?\s*$/i;
const SALE_BEFORE=/\b(?:price|list(?:ing)? price|asking(?: price)?|sale price|for sale|offered at|listed at)\s*[:-]?\s*$/i;
function price(text:string):{price:number;mode?:'rent'|'buy'}|undefined{
 const rentWords=/\bfor rent\b|\bfor lease\b|\bper month\b|\b\/month\b|\bmonthly rent\b|\brental\b|\blease\b|\btenant/i.test(text);
 const saleWords=/\bfor sale\b|\bmls\b|\blist(?:ing)? price\b|\basking price\b|\bsold\b|\bproperty taxes\b/i.test(text);
 let fallback:{price:number;mode?:'rent'|'buy'}|undefined;
 for(const m of text.matchAll(MONEY)){
  const value=amount(m[1]??m[2]),before=text.slice(Math.max(0,m.index-40),m.index),after=text.slice(m.index+m[0].length,m.index+m[0].length+30);
  if(!Number.isFinite(value)||NOT_PRICE.test(before))continue;
  if((RENT_AFTER.test(after)||RENT_BEFORE.test(before))&&value>=250&&value<=20000)return {price:value,mode:'rent'};
  if(SALE_BEFORE.test(before)&&value>=20000&&value<=50000000)return {price:value,mode:'buy'};
  if(!fallback){
   if(value>=250&&value<10000&&(rentWords||!saleWords))fallback={price:value,mode:rentWords?'rent':undefined};
   else if(value>=30000&&value<=50000000&&(saleWords||!rentWords))fallback={price:value,mode:saleWords?'buy':undefined};
  }
 }
 if(fallback&&!fallback.mode)fallback.mode=fallback.price<10000?'rent':'buy';
 return fallback;
}

const ADDRESS=/\b\d{1,5}[A-Za-z]?(?:-\d{1,5})?,? (?:[A-Z][A-Za-z'’.-]+ ){0,4}(?:Street|St|Road|Rd|Avenue|Ave|Drive|Dr|Lane|Ln|Court|Ct|Crt|Crescent|Cres|Boulevard|Blvd|Way|Place|Pl|Terrace|Row|Circle|Highway|Hwy|Trail|Close|Heights|Square)\b\.?(?:,? (?:[A-Z][A-Za-z'’.-]+ ?){1,3})?(?:,? (?:NB|N\.B\.|New Brunswick))?(?:,? [A-Z]\d[A-Z] ?\d[A-Z]\d)?/;
export function findAddress(text:string):string|undefined{
 for(const line of text.split(/\n/).slice(0,400)){if(line.length>400)continue;const m=ADDRESS.exec(line);if(m)return m[0].replace(/\s+/g,' ').replace(/,\s*$/,'').trim().slice(0,200);}
 return undefined;
}

export function homeFacts(input:string,now=Date.now()):HomeFacts{
 const text=clean(input);
 const facts:HomeFacts={features:[],excluded:[]};
 const p=price(text);if(p){facts.price=p.price;if(p.mode)facts.mode=p.mode;}
 if(!facts.mode){if(/\bfor rent\b|\bfor lease\b|\bmonthly rent\b/i.test(text))facts.mode='rent';else if(/\bfor sale\b|\bmls\b/i.test(text))facts.mode='buy';}
 const beds=/\b(\d{1,2}|one|two|three|four|five|six|seven)[ -]?(?:bed(?:room)?s?|bdrms?|bds?|br)\b|\b(\d) ?chambres?\b/i.exec(text);
 if(beds)facts.bedrooms=count(beds[1]??beds[2]);else if(/\b(?:bachelor|studio)(?: apartment| unit| suite)?\b/i.test(text))facts.bedrooms=0;
 const baths=/\b(\d(?:\.5)?|one|two|three|four)[ -]?(?:full )?(?:bath(?:room)?s?|ba|bths?)\b/i.exec(text);
 if(baths){let b=count(baths[1]);if(Number.isInteger(b)&&/\b(?:one |1 )?(?:half|1\/2|powder)[ -]?(?:bath(?:room)?|room)\b/i.test(text))b+=0.5;facts.bathrooms=b;}
 for(const m of text.matchAll(/\b(\d{1,2},\d{3}|\d{3,5})\s*\+?\s*(?:sq\.?\s?ft\.?|sqft|square f(?:ee|oo)t|sf\b|ft2|ft²)|\b(\d{2,4}(?:[.,]\d+)?)\s*(?:m2|m²|sq\.?\s?m\b|square met(?:re|er)s?)/gi)){
  const lot=/\blot\b[^.\n]{0,20}$/i.test(text.slice(Math.max(0,m.index-25),m.index));
  const value=m[1]?amount(m[1]):Math.round(Number(m[2].replace(',','.'))*10.7639);
  if(lot){if(!facts.lotSqft&&value>=500)facts.lotSqft=value;}
  else if(!facts.sqft&&value>=150&&value<=20000)facts.sqft=value;
 }
 if(!facts.lotSqft){
  const acres=/\b(\d+(?:\.\d+)?)\s*(?:acres?|ac\b)/i.exec(text),ha=/\b(\d+(?:\.\d+)?)\s*(?:hectares?|ha\b)/i.exec(text),dims=/\blot(?: size)?\s*[:-]?\s*(\d{2,4})\s*(?:ft|feet|')?\s*x\s*(\d{2,4})/i.exec(text);
  if(acres&&Number(acres[1])>0&&Number(acres[1])<5000)facts.lotSqft=Math.round(Number(acres[1])*43560);
  else if(ha&&Number(ha[1])>0&&Number(ha[1])<2000)facts.lotSqft=Math.round(Number(ha[1])*107639);
  else if(dims)facts.lotSqft=Number(dims[1])*Number(dims[2]);
 }
 for(const rule of FEATURE_RULES){
  if(rule.no?.test(text))facts.excluded.push(rule.key);
  else if(rule.yes.test(text))facts.features.push(rule.key);
 }
 const included=UTILITY_RULES.filter(([,re])=>re.test(text)).map(([name])=>name);
 const all=facts.features.includes('utilities included');
 if(included.length||all||UTILITY_EXTRA.test(text))facts.utilities={included:all?['heat','hot water','electricity','water']:included,extra:!all&&UTILITY_EXTRA.test(text)};
 const available=availableDate(text,now);if(available)facts.available=available;
 const condo=/\b(?:condo|strata|maintenance|hoa) fees?\s*[:-]?\s*\$\s?(\d{1,3}(?:,\d{3})*|\d{2,5})(?:\.\d{2})?/i.exec(text);if(condo)facts.condoFees=amount(condo[1]);
 const parking=/\bparking\s*(?:is|:|-)?\s*\$\s?(\d{1,3})(?:\.\d{2})?\s*(?:\/|per|a)\s*(?:month|mo)\b/i.exec(text);if(parking)facts.parkingFee=Number(parking[1]);
 const address=findAddress(input);if(address)facts.address=address;
 return facts;
}

// Common rental-scam patterns. These are prompts to slow down, never a verdict about the person who posted.
export function scamSignals(input:string):string[]{
 const text=clean(input),out:string[]=[];
 if(/\b(?:wire transfer|western union|moneygram|gift cards?|bitcoin|crypto(?:currency)?)\b/i.test(text))out.push('Mentions wire transfers, gift cards or crypto. Legitimate landlords rarely ask for these.');
 if(/\bdeposit\b[^.\n]{0,60}\bbefore\b[^.\n]{0,30}\b(?:viewing|showing|seeing|visit|you see)|\bsend (?:the |a )?deposit\b|\be-?transfer\b[^.\n]{0,40}\b(?:to hold|to secure|before (?:viewing|showing))/i.test(text))out.push('Asks for a deposit before you can see the place. View it in person before paying anything.');
 if(/\b(?:out of (?:the )?(?:country|province)|overseas|abroad|missionary|working offshore)\b/i.test(text))out.push('Says the owner is away and can’t show the place, a common scam story.');
 if(/\bkeys? (?:will be )?(?:mailed|shipped|couriered|sent to you)\b/i.test(text))out.push('Offers to mail the keys instead of meeting you.');
 if(/\b(?:no viewings?|sight unseen|cannot be viewed|can't be viewed)\b/i.test(text))out.push('No viewing offered. Ask to see the unit before signing or paying.');
 if(/\b(?:social insurance number|\bSIN\b|passport (?:copy|number)|bank (?:login|password))\b/i.test(text))out.push('Asks for sensitive ID or bank details up front. Share these only after a viewing and a written lease.');
 return out;
}
