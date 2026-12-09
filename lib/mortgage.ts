// Canadian mortgage arithmetic for estimates. Rules as of December 2026 (review yearly):
// - Minimum down payment: 5% of the first $500,000 and 10% of the rest; 20% from $1,500,000, where default insurance ends.
// - Default insurance premiums by loan-to-value: 2.80% (80–85%), 3.10% (85–90%), 4.00% (90–95%); +0.20% for a 30-year amortization.
// - Insured 30-year amortizations are for first-time buyers or newly built homes; others are limited to 25 years.
// - Stress test: lenders qualify you at the greater of the contract rate + 2% or 5.25%.
// - CMHC debt limits: GDS 39%, TDS 44% of gross income, with heating and half of condo fees counted.
// - Fixed rates compound semi-annually (Interest Act); variable rates compound monthly.
// - New Brunswick real property transfer tax: 1% of the greater of the price or the assessed value.
export const INSURED_PRICE_CAP=1500000,GDS_LIMIT=0.39,TDS_LIMIT=0.44,STRESS_FLOOR=5.25,STRESS_BUFFER=2,NB_TRANSFER_TAX=0.01;
export type Frequency='monthly'|'semi-monthly'|'biweekly'|'weekly'|'accelerated-biweekly'|'accelerated-weekly';
export type Compounding='semi-annual'|'monthly';
export const frequencies:Frequency[]=['monthly','semi-monthly','biweekly','accelerated-biweekly','weekly','accelerated-weekly'];
export const perYear:Record<Frequency,number>={monthly:12,'semi-monthly':24,biweekly:26,weekly:52,'accelerated-biweekly':26,'accelerated-weekly':52};

export function minimumDown(price:number):number{
 if(!(price>0))return 0;
 if(price>=INSURED_PRICE_CAP)return price*0.2;
 return price<=500000?price*0.05:25000+(price-500000)*0.1;
}

// Premium as a share of the loan; 0 with 20% or more down; null when the loan cannot be insured.
export function insuranceRate(price:number,down:number,years:number):number|null{
 if(!(price>0))return null;
 const ltv=(price-down)/price;
 if(ltv<=0.8+1e-9)return 0;
 if(price>=INSURED_PRICE_CAP||ltv>0.95+1e-9)return null;
 return (ltv>0.9?0.04:ltv>0.85?0.031:0.028)+(years>25?0.002:0);
}

export function periodicRate(annualPct:number,periods:number,compounding:Compounding='semi-annual'):number{
 const r=annualPct/100;
 return compounding==='semi-annual'?Math.pow(1+r/2,2/periods)-1:Math.pow(1+r/12,12/periods)-1;
}
function level(principal:number,annualPct:number,years:number,periods:number,compounding:Compounding):number{
 if(!(principal>0))return 0;
 const i=periodicRate(annualPct,periods,compounding),n=Math.round(years*periods);
 return i===0?principal/n:principal*i/(1-Math.pow(1+i,-n));
}
// Accelerated payments are the monthly payment split in two (or four), which pays the loan off sooner.
export function payment(principal:number,annualPct:number,years:number,frequency:Frequency='monthly',compounding:Compounding='semi-annual'):number{
 if(frequency==='accelerated-biweekly')return level(principal,annualPct,years,12,compounding)/2;
 if(frequency==='accelerated-weekly')return level(principal,annualPct,years,12,compounding)/4;
 return level(principal,annualPct,years,perYear[frequency],compounding);
}

export type YearRow={year:number;interest:number;principal:number;balance:number};
export function schedule(principal:number,annualPct:number,years:number,frequency:Frequency='monthly',compounding:Compounding='semi-annual'){
 const periods=perYear[frequency],i=periodicRate(annualPct,periods,compounding),pay=payment(principal,annualPct,years,frequency,compounding);
 const rows:YearRow[]=[];let balance=principal,totalInterest=0,count=0;
 for(let year=1;year<=40&&balance>0.005;year++){
  let interest=0,paid=0;
  for(let k=0;k<periods&&balance>0.005;k++){const charge=balance*i,part=Math.min(balance,pay-charge);balance-=part;interest+=charge;paid+=part;count++;}
  totalInterest+=interest;rows.push({year,interest,principal:paid,balance:Math.max(0,balance)});
 }
 return {payment:pay,rows,totalInterest,payoffYears:count/periods};
}

export const qualifyingRate=(rate:number)=>Math.max(rate+STRESS_BUFFER,STRESS_FLOOR);
// Insured loans over 25 years need first-time-buyer or new-build eligibility; otherwise they fall back to 25.
export const allowedYears=(price:number,down:number,years:number,eligible30:boolean)=>years>25&&(insuranceRate(price,down,25)??0)>0&&!eligible30?25:years;

export type Ownership={price:number;down:number;premium:number;loan:number;mortgage:number;tax:number;heating:number;insurance:number;condo:number;total:number;years:number;note?:string};
export function ownershipCost(o:{price:number;down?:number|null;rate:number;years?:number;eligible30?:boolean;taxRate:number;heating:number;insurance:number;condoFees?:number|null}):Ownership|null{
 if(!(o.price>0))return null;
 const down=Math.min(o.price,Math.max(o.down??minimumDown(o.price),minimumDown(o.price)));
 const years=allowedYears(o.price,down,o.years??25,!!o.eligible30),rate=insuranceRate(o.price,down,years);
 if(rate===null)return null;
 const premium=(o.price-down)*rate,loan=o.price-down+premium,mortgage=payment(loan,o.rate,years);
 const tax=o.price*o.taxRate/12,condo=o.condoFees??0;
 return {price:o.price,down,premium,loan,mortgage,tax,heating:o.heating,insurance:o.insurance,condo,total:mortgage+tax+o.heating+o.insurance+condo,years,note:years<(o.years??25)?'Insured mortgages are limited to 25 years unless you are a first-time buyer or buying a new build.':undefined};
}

export type Affordability={maxPrice:number;loan:number;payment:number;qualifyingRate:number;limit:'income'|'down payment'|'insurance cap'};
// Highest price that passes the stress test and both debt ratios. With no savings given, assumes the minimum down payment.
export function affordability(a:{income:number;debts?:number;down?:number|null;rate:number;years?:number;eligible30?:boolean;taxRate:number;heating:number;condoFees?:number}):Affordability|null{
 if(!(a.income>0))return null;
 const monthly=a.income/12,q=qualifyingRate(a.rate);
 const check=(price:number):{ok:boolean;why:Affordability['limit'];loan:number;pay:number}=>{
  const down=a.down??minimumDown(price);
  if(down<minimumDown(price)-0.5)return {ok:false,why:'down payment',loan:0,pay:0};
  const years=allowedYears(price,down,a.years??25,!!a.eligible30),rate=insuranceRate(price,Math.min(down,price),years);
  if(rate===null)return {ok:false,why:'insurance cap',loan:0,pay:0};
  const loan=Math.max(0,price-down)*(1+rate),pay=payment(loan,q,years);
  const housing=pay+price*a.taxRate/12+a.heating+0.5*(a.condoFees??0);
  return {ok:housing<=GDS_LIMIT*monthly&&housing+(a.debts??0)<=TDS_LIMIT*monthly,why:'income',loan,pay};
 };
 let low=0,high=5000000,why:Affordability['limit']='income';
 for(let k=0;k<40;k++){const mid=(low+high)/2,c=check(mid);if(c.ok)low=mid;else{high=mid;why=c.why;}}
 const maxPrice=Math.floor(low/1000)*1000,best=check(maxPrice);
 return maxPrice>0?{maxPrice,loan:best.loan,payment:payment(best.loan,a.rate,allowedYears(maxPrice,a.down??minimumDown(maxPrice),a.years??25,!!a.eligible30)),qualifyingRate:q,limit:why}:null;
}

export function closingCosts(price:number,assessed?:number|null,other=2200){
 const transferTax=Math.round(NB_TRANSFER_TAX*Math.max(price,assessed??0));
 return {transferTax,other,total:transferTax+other};
}

// FHSA: $8,000 a year (unused room carries forward up to $8,000), $40,000 per person for life. HBP: up to $60,000 per person from RRSPs.
export const FHSA_ANNUAL=8000,FHSA_LIFETIME=40000,HBP_LIMIT=60000;
export function downPaymentPlan(p:{price:number;saved:number;monthly:number;assessed?:number|null}){
 const minimum=minimumDown(p.price),closing=closingCosts(p.price,p.assessed).total,needed=minimum+closing,gap=Math.max(0,needed-p.saved);
 return {minimum,closing,needed,gap,months:gap===0?0:p.monthly>0?Math.ceil(gap/p.monthly):null};
}
