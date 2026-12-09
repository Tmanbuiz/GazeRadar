import {budgets,type JobProfile,type HousingProfile} from './preferences.ts';
import {marketCheck,marketNote,matchesPlace,type MarketCheck} from './market.ts';
import {scamSignals,type Utilities} from './home-text.ts';
import {allFamilyTitles,familyTitles,similarTitle} from './title-families.ts';
import {yearlyUnits,type PayUnit} from './pay.ts';
import {hasTerm} from './terms.ts';
export {hasTerm};

// Deliberately small, editable vocabulary. A suggestion is never a qualification claim.
export const skillTerms = ['administration','customer service','Microsoft Office','Excel','Word','PowerPoint','data entry','scheduling','bookkeeping','payroll','accounting','QuickBooks','communication','teamwork','leadership','project management','teaching','counselling','youth support','case management','social work','First Aid','CPR','ASIST','MANDT','nursing','patient care','personal care','food safety','driving','forklift','welding','electrical','plumbing','carpentry','sales','retail','cash handling','inventory','warehouse','cleaning','hospitality','French','English','bilingual','Python','JavaScript','TypeScript','React','SQL','Linux','AWS','Azure','Cloudflare','cybersecurity','networking','software development','engineering','AutoCAD','research','marketing','SEO','graphic design'];
const titleTerms = ['administrative assistant','office administrator','receptionist','executive assistant','customer service representative','educational assistant','teacher','youth support worker','youth care worker','support worker','social worker','counsellor','nurse','personal support worker','accountant','bookkeeper','payroll administrator','project manager','coordinator','software developer','software engineer','web developer','data analyst','IT support','network administrator','electrician','plumber','carpenter','welder','truck driver','delivery driver','warehouse associate','sales associate','retail supervisor','cook','food service worker','cleaner','research assistant','marketing specialist'];
export function suggestProfile(text:string) {
 const clean=text.slice(0,100000);
 return {skills:skillTerms.filter(t=>hasTerm(clean,t)).slice(0,30),titles:titleTerms.filter(t=>hasTerm(clean,t)).slice(0,8)};
}
export type Job = {url:string; title:string; company:string; location:string; description:string; employment:string; remote:boolean; salary:number|null; salaryUnit:string; currency:string; expires:string|null; salaryMax?:number|null; paySource?:'text'; posted?:string|null};
export type HomeUnit = {name:string; bedrooms:number|null; bathrooms:number|null; sqft:number|null; price:number|null};
// Optional fields come from richer listings, alert emails and pasted text; older stored listings simply lack them.
export type Home = {url:string; title:string; location:string; price:number|null; currency:string; bedrooms:number|null; propertyType:string; mode:'rent'|'buy'|'unknown'; status:string; description:string; photos:string[]; openHouse:string[];
 bathrooms?:number|null; sqft?:number|null; lotSqft?:number|null; features?:string[]; excluded?:string[]; utilities?:Utilities|null; available?:string|null; condoFees?:number|null; parkingFee?:number|null; lat?:number|null; lon?:number|null; units?:HomeUnit[]; source?:'email'|'manual'; history?:{t:number;price:number}[]};
export type HomeMatch = {relevant:boolean; reasons:string[]; review:string[]; market?:MarketCheck|null; flags?:string[]; unit?:string};
export type Match = {relevant:boolean; band:'Strong match'|'Possible match'|'Stretch role'; reasons:string[]; review:string[]};
// Titles employers use for similar work: ones the person saved, curated families, then near matches.
export function relatedTitle(jobTitle:string,p:JobProfile):{title:string;via:'saved'|'family'|'similar'}|null {
 for(const t of p.relatedTitles??[])if(hasTerm(jobTitle,t))return {title:t,via:'saved'};
 for(const wanted of p.titles){
  let family=familyTitles(wanted);
  if(!family.length){const inner=allFamilyTitles.filter(t=>hasTerm(wanted,t)).sort((a,b)=>b.length-a.length)[0];if(inner)family=[inner,...familyTitles(inner)];}
  if(family.some(t=>hasTerm(jobTitle,t))||similarTitle(jobTitle,wanted))return {title:wanted,via:family.some(t=>hasTerm(jobTitle,t))?'family':'similar'};
 }
 return null;
}
const periodName:Record<string,string>={HOUR:'hourly',DAY:'daily',WEEK:'weekly',BIWEEK:'bi-weekly',MONTH:'monthly',YEAR:'annual'};
// Daily rates are left out: casual and supply work rarely has a predictable number of paid days.
const payUnits=['HOUR','WEEK','BIWEEK','MONTH','YEAR'];
export function matchJob(j:Job,p:JobProfile,now=Date.now()):Match {
 const all=`${j.title} ${j.description} ${j.company}`;
 const titles=p.titles.filter(t=>hasTerm(j.title,t)||hasTerm(j.title,t+'s'));
 const related=titles.length?null:relatedTitle(j.title,p);
 const skills=p.skills.filter(s=>hasTerm(all,s));
 const reasons:string[]=[],review:string[]=[];
 if(titles.length)reasons.push(`Job title matches: ${titles.join(', ')}.`);
 else if(related)reasons.push(related.via==='saved'?`Matches a related title you saved: ${related.title}.`:`Related title: “${j.title.slice(0,120)}” is close to your “${related.title}”.`);
 if(skills.length)reasons.push(`Your listed skills appear: ${skills.slice(0,6).join(', ')}.`);
 let relevant=(!p.titles.length&&!p.skills.length&&!p.relatedTitles?.length)||titles.length>0||!!related||skills.length>=2;
 if(j.expires&&Number.isFinite(Date.parse(j.expires))&&Date.parse(j.expires)<now){relevant=false;review.push('The advertised deadline has passed.');}
 if(p.locations.length){
  if(p.locations.some(l=>hasTerm(j.location,l)))reasons.push(`Location matches ${j.location}.`);
  else if(j.remote&&p.workMode==='remote')review.push('Remote role: check country and province eligibility.');
  else if(j.location){relevant=false;review.push('Location is outside your preferences.');}
  else review.push('Location was not provided.');
 }
 if(p.workMode==='remote'&&!j.remote){relevant=false;review.push('Not identified as a remote role.');}
 if(p.workMode==='hybrid'&&!hasTerm(all+' '+j.location,'hybrid')){relevant=false;review.push('Not identified as a hybrid role.');}
 if(p.workMode==='onsite'&&j.remote){relevant=false;review.push('Remote role rather than your on-site preference.');}
 if(p.employment.length&&j.employment&&!p.employment.some(t=>j.employment.toLowerCase().replace(/[_-]/g,' ').includes(t.toLowerCase().replace(/[_-]/g,' '))))relevant=false;
 if(p.minimumSalary!==null){
  const wanted=p.salaryPeriod??'YEAR',unit=j.salaryUnit.toUpperCase(),hours=p.hoursPerWeek??40;
  const valid=j.salary!==null&&Number.isFinite(j.salary)&&j.salary>=0&&j.currency==='CAD'&&payUnits.includes(unit);
  if(valid){
   const convert=(x:number)=>x*yearlyUnits(unit as PayUnit,hours)/yearlyUnits(wanted,hours);
   const low=convert(j.salary!),high=j.salaryMax!=null&&j.salaryMax>j.salary!?convert(j.salaryMax):low;
   const below=(x:number)=>p.salaryStrict?x<=p.minimumSalary!:x<p.minimumSalary!;
   if(below(high)){relevant=false;review.push('Published CAD pay is below your selected requirement.');}
   else if(below(low)){reasons.push(`The top of the published CAD pay range meets your ${periodName[wanted]} minimum.`);review.push('The lower end of the pay range is below your minimum; confirm the starting rate with the employer.');}
   else reasons.push(`Published CAD pay meets your ${periodName[wanted]} minimum.`);
   if(unit!==wanted)review.push(`Pay comparison converts ${unit==='BIWEEK'?'bi-weekly pay':unit.toLowerCase()} to ${wanted.toLowerCase()}; hourly conversions assume ${hours} hours/week and 52 weeks/year. Actual hours and paid weeks may differ.`);
   if(j.paySource==='text')review.push('Pay was read from the posting text; confirm it with the employer.');
  }else{
   if(p.excludeUnknownSalary)relevant=false;
   review.push(`Comparable CAD salary is unavailable; ${p.excludeUnknownSalary?'excluded by your pay filter':'check pay with the employer'}.`);
  }
 }

 const unlisted=skillTerms.filter(s=>hasTerm(j.description,s)&&!p.skills.some(x=>x.toLowerCase()===s.toLowerCase()));
 if(unlisted.length)review.push(`Also mentioned in the posting: ${unlisted.slice(0,5).join(', ')}. Review whether these are required.`);
 review.push('Rule-based suggestion. Review qualifications, work eligibility and the original posting.');
 if(!reasons.length)reasons.push('Shown from your selected source; add titles and skills for closer matching.');
 const strong=titles.length?skills.length>=2:!!related&&skills.length>=3;
 return {relevant,band:strong?'Strong match':titles.length||related||skills.length>=2?'Possible match':'Stretch role',reasons,review};
}
// Buildings that list several unit types match when any unit fits; the card names the unit that did.
export function matchHome(h:Home,p:HousingProfile,now=Date.now()):HomeMatch {
 if(h.units?.length){
  const results=h.units.slice(0,12).map(u=>({u,m:matchOneHome({...h,bedrooms:u.bedrooms??h.bedrooms,bathrooms:u.bathrooms??h.bathrooms,sqft:u.sqft??h.sqft,price:u.price??h.price},p,now)}));
  const best=results.find(r=>r.m.relevant)??results[0];
  return {...best.m,reasons:best.u.name?[`Unit type: ${best.u.name}.`,...best.m.reasons]:best.m.reasons,unit:best.u.name||undefined};
 }
 return matchOneHome(h,p,now);
}
const money=(n:number)=>`$${Math.round(n).toLocaleString('en-CA')}`;
function matchOneHome(h:Home,p:HousingProfile,now:number):HomeMatch {
 let relevant=true;const reasons:string[]=[],review:string[]=[];
 const kind=h.mode==='rent'||h.mode==='buy'?h.mode:h.price===null?null:h.price<15000?'rent':'buy';
 if(p.mode!=='any'){
  if(h.mode==='unknown'){if(kind&&kind!==p.mode)relevant=false;review.push(kind?`Rent or sale wasn’t stated; the price suggests ${kind==='rent'?'a rental':'a sale'}.`:'Rent or buy was not provided by the source.');}
  else if(h.mode!==p.mode)relevant=false;
 }
 const b=budgets(p),limit=kind==='rent'?b.rent:kind==='buy'?b.buy:null;
 if(limit!==null){
  if(h.price===null||h.currency!=='CAD')review.push('Comparable CAD price is unavailable; review the source.');
  else if(h.price>limit){relevant=false;review.push(`${kind==='rent'?'Rent':'Price'} is above your budget of ${money(limit)}.`);}
  else reasons.push(kind==='rent'?'Rent is within your monthly budget.':'Price is within your purchase budget.');
 }else if(kind===null&&(b.rent!==null||b.buy!==null))review.push('Comparable CAD price is unavailable; review the source.');
 if(p.bedrooms!==null){if(h.bedrooms===null)review.push('Bedroom count was not provided.');else if(h.bedrooms<p.bedrooms)relevant=false;else reasons.push(`${h.bedrooms} bedroom${h.bedrooms===1?'':'s'} meets your minimum.`);}
 if(p.bathrooms!=null){if(h.bathrooms==null)review.push('Bathroom count was not provided.');else if(h.bathrooms<p.bathrooms)relevant=false;else reasons.push(`${h.bathrooms} bathroom${h.bathrooms===1?'':'s'} meets your minimum.`);}
 if(p.minSqft!=null){if(!h.sqft)review.push('Size was not provided.');else if(h.sqft<p.minSqft)relevant=false;else reasons.push(`${h.sqft.toLocaleString('en-CA')} sq ft meets your minimum.`);}
 if(p.minLotAcres!=null&&kind!=='rent'){if(!h.lotSqft)review.push('Lot size was not provided.');else if(h.lotSqft<p.minLotAcres*43560)relevant=false;else reasons.push(`Lot of about ${(h.lotSqft/43560).toFixed(2)} acres meets your minimum.`);}
 const must=p.mustHaves??[];
 if(must.length){
  const ruled=must.filter(m=>h.excluded?.includes(m)),has=must.filter(m=>h.features?.includes(m)),missing=must.filter(m=>!ruled.includes(m)&&!has.includes(m));
  if(ruled.length){relevant=false;review.push(`The listing rules out: ${ruled.join(', ')}.`);}
  if(has.length)reasons.push(`Has ${has.join(', ')}.`);
  if(missing.length)review.push(`Not mentioned: ${missing.join(', ')}. Confirm before you visit.`);
 }
 if(p.moveInBy){
  if(!h.available)review.push('Move-in date was not given.');
  else if(h.available==='now')reasons.push('Available now.');
  else if(h.available>p.moveInBy){relevant=false;review.push(`Available ${h.available}, after your move-in date.`);}
  else reasons.push(`Available ${h.available}.`);
 }
 if(p.locations.length){if(p.locations.some(l=>matchesPlace(h.location,l)))reasons.push(`Location matches ${h.location}.`);else if(h.location)relevant=false;else review.push('Location was not provided.');}
 if(p.propertyType){
  const evidence=h.propertyType+' '+h.title+' '+h.description;
  const house=/^house$/i.test(p.propertyType.trim())&&/SingleFamilyResidence|DetachedHouse/i.test(h.propertyType);
  const generic=!h.propertyType||/^(RealEstateListing|Residence|Accommodation|ApartmentComplex)$/i.test(h.propertyType);
  if(!house&&!hasTerm(evidence,p.propertyType)){
   if(generic)review.push('Specific property type was not provided; confirm it at the source.');
   else {relevant=false;review.push('Published property type does not match your preference.');}
  }
 }
 const flags=scamSignals(`${h.title}\n${h.description}`);
 const market=kind==='rent'&&h.currency==='CAD'?marketCheck(h.location,h.bedrooms,h.price):null;
 if(market){review.push(marketNote(market));if(market.difference<=-0.35)flags.push('Rent is far below the area average. Be careful with deposits before a viewing.');}
 if(kind==='rent'&&!h.location&&h.source)flags.push('No address given. Ask for the address and visit before paying anything.');
 if(h.available&&h.available!=='now'&&Date.parse(h.available)<now-60*86400000)review.push('The availability date has passed; confirm the unit is still available.');
 if(!reasons.length)reasons.push('Found on your selected property source.');
 return {relevant,reasons,review,market,flags};
}
