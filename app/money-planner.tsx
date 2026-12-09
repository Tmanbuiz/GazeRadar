'use client';
import {useState} from 'react';
import {Calculator,Landmark,PiggyBank,Save,Trash2} from 'lucide-react';
import {affordability,allowedYears,closingCosts,downPaymentPlan,FHSA_ANNUAL,FHSA_LIFETIME,frequencies,HBP_LIMIT,insuranceRate,minimumDown,payment,qualifyingRate,schedule,type Compounding,type Frequency} from '../lib/mortgage';
import {DEFAULTS,taxRates} from '../lib/home-costs';
import type {FinanceProfile,HousingProfile} from '../lib/preferences';
import type {MarketRate} from '../lib/rates';
const money=(n:number)=>`$${Math.round(n).toLocaleString('en-CA')}`;
const cents=(n:number)=>`$${n.toLocaleString('en-CA',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
const frequencyName:Record<Frequency,string>={monthly:'Monthly','semi-monthly':'Twice a month',biweekly:'Every two weeks','accelerated-biweekly':'Every two weeks (accelerated)',weekly:'Weekly','accelerated-weekly':'Weekly (accelerated)'};
const num=(v:string)=>v.trim()===''?null:Number(v);
const programs=[
 {name:'First Home Savings Account (FHSA)',what:'Save up to $8,000 a year ($40,000 in total) with a tax deduction; qualifying withdrawals for a first home are tax-free.',href:'https://www.canada.ca/en/revenue-agency/services/tax/individuals/topics/first-home-savings-account/contributing-your-fhsa.html'},
 {name:'Home Buyers’ Plan (HBP)',what:'Take up to $60,000 per person from your RRSPs toward a first home, and pay it back over 15 years.',href:'https://www.canada.ca/home-buyers-plan'},
 {name:'CMHC Home Start',what:'First-time buyers and buyers of newly built homes can spread an insured mortgage over 30 years.',href:'https://www.cmhc-schl.gc.ca/homestart'},
 {name:'NB Homeownership Assistance Program',what:'Help for low- and modest-income families to buy or build a first home in New Brunswick.',href:'https://www2.gnb.ca/content/gnb/en/corporate/promo/housing/homeownership.html'},
 {name:'Fredericton First Time Homebuyers Grant',what:'For moderate-income first-time buyers building a new, modestly designed and priced home in Fredericton.',href:'https://www.fredericton.ca/sites/default/files/2026-03/Revised%20HAF%20First%20Time%20Homebuyers%20Grant%20February%2023%202026%20.pdf'},
 {name:'Canada housing benefit (renters)',what:'Rent help for eligible households, listed with New Brunswick’s housing programs.',href:'https://www2.gnb.ca/content/gnb/en/corporate/promo/housing/homeownership.html'},
];

function Settings({finance,signedIn,save,remove}:{finance:FinanceProfile;signedIn:boolean;save:(f:FinanceProfile)=>Promise<boolean>;remove:()=>Promise<boolean>}){
 const field=(k:keyof FinanceProfile)=>finance[k]===null||finance[k]===undefined?'':String(finance[k]);
 const [d,setD]=useState<Record<string,string>>({income:field('income'),debts:field('debts'),saved:field('saved'),monthlySaving:field('monthlySaving'),rate:field('rate'),heating:field('heating'),homeInsurance:field('homeInsurance'),taxRate:field('taxRate'),fhsaContributed:field('fhsaContributed'),rrsp:field('rrsp')});
 const [years,setYears]=useState(finance.years||25),[firstTime,setFirstTime]=useState(finance.firstTime),[busy,setBusy]=useState(false),[status,setStatus]=useState('');
 const input=(k:string,label:string,hint?:string,step='1')=><label key={k}>{label}<input type="number" min="0" step={step} inputMode="decimal" value={d[k]} onChange={e=>setD({...d,[k]:e.target.value})} placeholder="Optional"/>{hint&&<span>{hint}</span>}</label>;
 async function submit(e:React.FormEvent){e.preventDefault();setBusy(true);setStatus('');try{const ok=await save({income:num(d.income),debts:num(d.debts),saved:num(d.saved),monthlySaving:num(d.monthlySaving),rate:num(d.rate),years,firstTime,heating:num(d.heating),homeInsurance:num(d.homeInsurance),taxRate:num(d.taxRate),fhsaContributed:num(d.fhsaContributed),rrsp:num(d.rrsp)});setStatus(ok?'Money settings saved.':'Could not save. Check the amounts and try again.');}finally{setBusy(false);}}
 return <details className="profile-editor"><summary>Your money settings<span>Private · optional</span></summary>
  <p className="field-hint">Used only for estimates on your own screen: home prices, monthly costs and the job-pay hint. Leave anything blank.</p>
  <form className="profile-form" onSubmit={submit}><div className="profile-fields">
   {input('income','Household income per year (before tax)')}{input('debts','Other debt payments per month','Car, student, credit card minimums.')}
   {input('saved','Saved for a home','Include FHSA and RRSP money you’d use.')}{input('monthlySaving','Saving per month')}
   {input('rate','Your quoted mortgage rate (%)','Blank uses the Bank of Canada figure.','0.01')}
   <label>Amortization<select value={years} onChange={e=>setYears(Number(e.target.value))}><option value={25}>25 years</option><option value={30}>30 years</option><option value={20}>20 years</option></select></label>
   <label className="check-label"><input type="checkbox" checked={firstTime} onChange={e=>setFirstTime(e.target.checked)}/>First-time buyer<span className="field-hint">Allows a 30-year insured mortgage.</span></label>
   {input('fhsaContributed','FHSA contributions so far')}{input('rrsp','RRSP savings available for the HBP')}
   {input('heating','Heating per month (estimate)',`Default $${DEFAULTS.heating}.`)}{input('homeInsurance','Home insurance per month (estimate)',`Default $${DEFAULTS.homeInsurance}.`)}
   {input('taxRate','Property tax rate (% per year)',`Fredericton’s 2026 rate is ${taxRates.Fredericton.rate}%.`,'0.0001')}
  </div><div className="profile-actions"><button type="button" className="btn secondary" disabled={busy||!signedIn} onClick={async()=>{setBusy(true);try{setStatus(await remove()?'Money settings deleted.':'Could not delete.');}finally{setBusy(false);}}}><Trash2 size={15}/>Delete</button><button className="btn primary" disabled={busy||!signedIn}><Save size={15}/>{busy?'Saving…':'Save money settings'}</button></div></form>
  <p className="field-hint" role="status">{status}</p>
 </details>;
}

export default function MoneyPlanner({finance,housing,rate,signedIn,save,remove}:{finance:FinanceProfile;housing:HousingProfile;rate:MarketRate|null;signedIn:boolean;save:(f:FinanceProfile)=>Promise<boolean>;remove:()=>Promise<boolean>}){
 const startRate=finance.rate??rate?.rate??DEFAULTS.rate,startPrice=housing.buyMax??350000;
 const [price,setPrice]=useState(String(startPrice)),[down,setDown]=useState(''),[r,setR]=useState(String(startRate)),[years,setYears]=useState(finance.years||25);
 const [frequency,setFrequency]=useState<Frequency>('monthly'),[compounding,setCompounding]=useState<Compounding>('semi-annual'),[assessed,setAssessed]=useState('');
 const p=Math.max(0,Number(price)||0),rateNum=Math.min(25,Math.max(0.5,Number(r)||startRate)),min=minimumDown(p);
 const d=down.trim()===''?(finance.saved!==null?Math.max(min,Math.min(p,finance.saved-closingCosts(p).total)):min):Math.min(p,Number(down)||0);
 const effectiveYears=allowedYears(p,d,years,finance.firstTime);
 const prem=insuranceRate(p,d,effectiveYears),loan=prem===null?0:(p-d)*(1+prem);
 const plan=schedule(loan,rateNum,effectiveYears,frequency,compounding),monthly=payment(loan,rateNum,effectiveYears,'monthly',compounding);
 const taxPct=finance.taxRate??taxRates.Fredericton.rate,tax=p*taxPct/100/12,heat=finance.heating??DEFAULTS.heating,ins=finance.homeInsurance??DEFAULTS.homeInsurance;
 const closing=closingCosts(p,num(assessed)),q=qualifyingRate(rateNum),stressed=payment(loan,q,effectiveYears,'monthly');
 const afford=finance.income?affordability({income:finance.income,debts:finance.debts??0,down:finance.saved,rate:rateNum,years:finance.years||25,eligible30:finance.firstTime,taxRate:taxPct/100,heating:heat}):null;
 const goal=downPaymentPlan({price:p,saved:finance.saved??0,monthly:finance.monthlySaving??0,assessed:num(assessed)});
 const rent=housing.current?.rent?housing.current.rent+(housing.current.utilities??0):null,own=monthly+tax+heat+ins;
 return <section className="settings-card money-planner" aria-labelledby="money-title">
  <span className="settings-icon"><Calculator size={22}/></span><h2 id="money-title">Money & mortgage</h2>
  <p>Canadian rules built in: minimum down payment, mortgage insurance, the stress test and New Brunswick’s 1% transfer tax. {rate?<>Starting rate: <strong>{rate.rate}%</strong> — {rate.label}{rate.date?`, ${rate.date}`:''}.</>:'Enter the rate you were quoted.'}</p>
  <Settings finance={finance} signedIn={signedIn} save={save} remove={remove}/>
  <div className="calc-grid">
   <label>Home price<input type="number" min="0" step="1000" inputMode="decimal" value={price} onChange={e=>setPrice(e.target.value)}/></label>
   <label>Down payment<input type="number" min="0" step="500" inputMode="decimal" value={down} placeholder={String(Math.round(d))} onChange={e=>setDown(e.target.value)}/><span>Minimum {money(min)}.</span></label>
   <label>Interest rate (%)<input type="number" min="0.5" max="25" step="0.01" inputMode="decimal" value={r} onChange={e=>setR(e.target.value)}/></label>
   <label>Amortization<select value={years} onChange={e=>setYears(Number(e.target.value))}>{[15,20,25,30].map(y=><option key={y} value={y}>{y} years</option>)}</select></label>
   <label>Payments<select value={frequency} onChange={e=>setFrequency(e.target.value as Frequency)}>{frequencies.map(f=><option key={f} value={f}>{frequencyName[f]}</option>)}</select></label>
   <label>Rate type<select value={compounding} onChange={e=>setCompounding(e.target.value as Compounding)}><option value="semi-annual">Fixed</option><option value="monthly">Variable</option></select></label>
   <label>Assessed value <small>Optional</small><input type="number" min="0" step="1000" inputMode="decimal" value={assessed} onChange={e=>setAssessed(e.target.value)}/><span>NB transfer tax uses the higher of price and assessment.</span></label>
  </div>
  {d<min-0.5?<p className="form-error" role="alert">The down payment is below the minimum of {money(min)} for this price.</p>:prem===null?<p className="form-error" role="alert">Mortgage insurance isn’t available at this price and down payment. Put down at least 20%.</p>:<>
   {effectiveYears<years&&<p className="field-hint">30-year insured mortgages are for first-time buyers and new builds, so this uses 25 years.</p>}
   <dl className="calc-results">
    <div><dt>{frequencyName[frequency]} payment</dt><dd>{cents(plan.payment)}</dd></div>
    <div><dt>Mortgage amount</dt><dd>{money(loan)}{prem>0?` (includes ${money((p-d)*prem)} insurance)`:''}</dd></div>
    <div><dt>Total interest</dt><dd>{money(plan.totalInterest)} · paid off in {plan.payoffYears.toFixed(1)} years</dd></div>
    <div><dt>All-in per month</dt><dd>{money(own)} <small>mortgage, tax ({taxPct}%), heating, insurance</small></dd></div>
    {rent!==null&&<div><dt>Compared with your rent</dt><dd>{own>=rent?`${money(own-rent)} more`:`${money(rent-own)} less`} per month than {money(rent)}</dd></div>}
    <div><dt>Stress test</dt><dd>Lenders check {money(stressed)}/month at {q.toFixed(2)}%</dd></div>
    <div><dt>Cash needed to close</dt><dd>{money(d+closing.total)} <small>down payment, {money(closing.transferTax)} transfer tax, about {money(closing.other)} lawyer, inspection and fees</small></dd></div>
   </dl>
   <details className="review-notes"><summary>Year-by-year balance</summary><div className="comparison-scroll"><table><thead><tr><th scope="col">Year</th><th scope="col">Interest</th><th scope="col">Principal</th><th scope="col">Balance</th></tr></thead><tbody>{plan.rows.map(row=><tr key={row.year}><th scope="row">{row.year}</th><td>{money(row.interest)}</td><td>{money(row.principal)}</td><td>{money(row.balance)}</td></tr>)}</tbody></table></div></details>
  </>}
  <div className="money-split">
   <article><h3><Landmark size={16}/> What you could buy</h3>{afford?<p>About <strong>{money(afford.maxPrice)}</strong>, passing the stress test at {afford.qualifyingRate.toFixed(2)}% with debt limits of 39% (housing) and 44% (all debts). {afford.limit==='down payment'?'Your savings set this limit.':afford.limit==='insurance cap'?'The insured-mortgage limit sets this.':'Your income sets this limit.'}</p>:<p className="field-hint">Add your household income in money settings to see this.</p>}</article>
   <article><h3><PiggyBank size={16}/> Down payment plan</h3><p>For {money(p)}: minimum down {money(goal.minimum)} plus about {money(goal.closing)} closing costs = <strong>{money(goal.needed)}</strong>. {finance.saved!==null?goal.gap===0?'Your savings cover it.':`You need ${money(goal.gap)} more${goal.months?`, about ${goal.months} month${goal.months===1?'':'s'} at your saving rate`:''}.`:'Add your savings to track the gap.'}</p>
    <p className="field-hint">FHSA: up to {money(FHSA_ANNUAL)} a year, {money(FHSA_LIFETIME)} in total{finance.fhsaContributed!==null?` (${money(Math.max(0,FHSA_LIFETIME-finance.fhsaContributed))} of lifetime room left)`:''}. HBP: up to {money(HBP_LIMIT)} per person from RRSPs{finance.rrsp!==null?` (you could use ${money(Math.min(HBP_LIMIT,finance.rrsp))})`:''}. A couple can each use both.</p></article>
  </div>
  <details className="source-guide"><summary>Programs to check</summary><ul className="program-list">{programs.map(x=><li key={x.name}><a className="text-link" href={x.href} target="_blank" rel="noreferrer noopener">{x.name}</a><span>{x.what}</span></li>)}</ul><p className="field-hint">New Brunswick’s transfer tax has no first-time buyer exemption. Eligibility rules change; confirm on each program’s page.</p></details>
  <p className="field-hint">Estimates only, not financial advice. A lender or mortgage broker confirms what you qualify for.</p>
 </section>;
}
