import test from 'node:test';
import assert from 'node:assert/strict';
import {makeDb} from './d1.mjs';
import {textPay,structuredPay} from '../lib/pay.ts';
import {detectFeed,boardUrl,linkedFeeds,parseFeed,validFeed,feedRequest} from '../lib/ats.ts';
import {readFeed,readSource} from '../lib/sources.ts';
import {microdataJobs,structuredListings} from '../lib/structured.ts';
import {jobCandidates} from '../lib/job-discovery.ts';
import {matchJob,relatedTitle} from '../lib/matching.ts';
import {emptyJobs,jobProfile} from '../lib/preferences.ts';
import {similarTitle} from '../lib/title-families.ts';
import {checkWatch,PARSER_VERSION} from '../lib/checker.ts';
import {groupDue,runScheduled,runQueued} from '../lib/scheduler.ts';
import {sharedReader,sourceReader,makeRenderer} from '../lib/render.ts';
import {runReminders,updateTracking,followUpTime} from '../lib/pipeline.ts';
import {listOpportunityRows,updateOpportunityState} from '../lib/opportunities.ts';
import {directoryEntry,listDirectory} from '../lib/directory.ts';
import {listingUrl} from '../lib/listing-url.ts';

const now=1800000000000,owner='email-otp:radar';
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});

test('pay is read only when the posting presents it as pay',()=>{
 assert.deepEqual(textPay('Salary range: $39.22 - $61.65 hourly based on 40 hours per week','Lepreau, NB'),{min:39.22,max:61.65,unit:'HOUR',currency:'CAD'});
 assert.deepEqual(textPay('Salary Scale Step 9: $2,968.49 - $3,710.10 bi-weekly','Fredericton'),{min:2968.49,max:3710.1,unit:'BIWEEK',currency:'CAD'});
 assert.deepEqual(textPay('Salaire : 22,50 $ de l’heure','Edmundston, NB'),{min:22.5,max:null,unit:'HOUR',currency:'CAD'});
 assert.deepEqual(textPay('Salary: $55,000','Moncton, New Brunswick'),{min:55000,max:null,unit:'YEAR',currency:'CAD'});
 assert.equal(textPay('Compensation $120K - $150K','Remote - US').currency,'');
 for(const t of ['Up to $5,000 signing bonus','Tuition reimbursement up to $2,000 per year','We manage $1,000,000 in annual revenue','Starting at $18 40 hours/week'])assert.equal(textPay(t,'Toronto, ON'),null,t);
 assert.deepEqual(structuredPay('55000',65000,'per-year-salary','CAD'),{min:55000,max:65000,unit:'YEAR',currency:'CAD'});
 assert.equal(structuredPay(null,null,'YEAR','CAD'),null);
});

test('official boards are recognised and mapped to fixed provider endpoints',()=>{
 const cases={
  'https://boards.greenhouse.io/acme':'https://boards-api.greenhouse.io/v1/boards/acme/jobs?content=true',
  'https://boards.greenhouse.io/embed/job_board?for=acme':'https://boards-api.greenhouse.io/v1/boards/acme/jobs?content=true',
  'https://jobs.lever.co/acme':'https://api.lever.co/v0/postings/acme?mode=json&limit=100',
  'https://jobs.ashbyhq.com/acme':'https://api.ashbyhq.com/posting-api/job-board/acme?includeCompensation=true',
  'https://acme.recruitee.com/':'https://acme.recruitee.com/api/offers/',
  'https://jobs.smartrecruiters.com/Acme':'https://api.smartrecruiters.com/v1/companies/Acme/postings?limit=100',
  'https://apply.workable.com/acme/':'https://apply.workable.com/api/v1/widget/accounts/acme?details=true',
  'https://acme.wd3.myworkdayjobs.com/en-US/External':'https://acme.wd3.myworkdayjobs.com/wday/cxs/acme/External/jobs',
  'https://acme.jobs.personio.de/':'https://acme.jobs.personio.de/xml?language=en',
 };
 for(const [url,api] of Object.entries(cases))assert.equal(detectFeed(url)?.api,api,url);
 for(const url of ['https://boards.greenhouse.io/acme/jobs/1','https://example.com/careers','https://apply.workable.com/j/ABC123','https://jobs.ashbyhq.com/acme/1b2c3d4e'])assert.equal(detectFeed(url),null,url);
 assert.equal(boardUrl('https://jobs.ashbyhq.com/acme/1b2c3d4e'),'https://jobs.ashbyhq.com/acme');
 assert.equal(boardUrl('https://acme.wd5.myworkdayjobs.com/en-US/External/job/Moncton/Analyst_R1'),'https://acme.wd5.myworkdayjobs.com/External');
 const feeds=linkedFeeds('<script src="https://boards.greenhouse.io/embed/job_board/js?for=acme"></script><a href="https://jobs.lever.co/other/123">x</a>');
 assert.deepEqual(feeds.map(f=>f.provider),['greenhouse','lever']);
 const wd=feedRequest(detectFeed('https://acme.wd3.myworkdayjobs.com/External'),2);
 assert.equal(wd.init.method,'POST');assert.equal(JSON.parse(wd.init.body).offset,40);
});

test('each provider payload becomes comparable job records with published pay',()=>{
 const gh=parseFeed(detectFeed('https://boards.greenhouse.io/acme'),{jobs:[{absolute_url:'https://boards.greenhouse.io/acme/jobs/1',title:'Analyst',location:{name:'Fredericton, NB'},content:'&lt;p&gt;Pay range: $60,000 - $70,000 per year&lt;/p&gt;'}]});
 assert.equal(gh.jobs[0].salary,60000);assert.equal(gh.jobs[0].salaryMax,70000);assert.equal(gh.jobs[0].paySource,'text');assert.doesNotMatch(gh.jobs[0].description,/<p>/);
 const lever=parseFeed(detectFeed('https://jobs.lever.co/acme'),[{hostedUrl:'https://jobs.lever.co/acme/1',text:'Developer',categories:{location:'Moncton, NB',commitment:'Full-time'},descriptionPlain:'Build things',salaryRange:{min:80000,max:90000,currency:'CAD',interval:'per-year-salary'},createdAt:1790000000000}]);
 assert.deepEqual([lever.jobs[0].salary,lever.jobs[0].salaryMax,lever.jobs[0].salaryUnit,lever.jobs[0].currency],[80000,90000,'YEAR','CAD']);assert.ok(lever.jobs[0].posted);
 const ashby=parseFeed(detectFeed('https://jobs.ashbyhq.com/acme'),{jobs:[{title:'Designer',location:'Remote',isListed:true,isRemote:true,jobUrl:'https://jobs.ashbyhq.com/acme/1',descriptionPlain:'Design',compensation:{summaryComponents:[{compensationType:'Salary',interval:'1 YEAR',currencyCode:'CAD',minValue:70000,maxValue:85000}]}},{title:'Hidden',isListed:false,jobUrl:'https://jobs.ashbyhq.com/acme/2'}]});
 assert.equal(ashby.jobs.length,1);assert.equal(ashby.jobs[0].remote,true);assert.equal(ashby.jobs[0].salaryMax,85000);
 const sr=parseFeed(detectFeed('https://jobs.smartrecruiters.com/Acme'),{totalFound:250,content:[{id:'744',name:'Nurse',location:{city:'Saint John',region:'NB',country:'ca'},typeOfEmployment:{label:'Full-time'}}]});
 assert.equal(sr.jobs[0].url,'https://jobs.smartrecruiters.com/Acme/744');assert.equal(sr.total,250);
 const wd=parseFeed(detectFeed('https://acme.wd3.myworkdayjobs.com/en-US/External'),{total:1,jobPostings:[{title:'Clerk',externalPath:'/job/Fredericton/Clerk_R1',locationsText:'Fredericton'}]});
 assert.equal(wd.jobs[0].url,'https://acme.wd3.myworkdayjobs.com/External/job/Fredericton/Clerk_R1');
 const xml='<?xml version="1.0"?><workzag-jobs><position><id>42</id><office>Moncton</office><name>Support Worker</name><jobDescriptions><jobDescription><name>Role</name><value><![CDATA[<p>Help clients. Pay: $25 per hour</p>]]></value></jobDescription></jobDescriptions><createdAt>2026-05-05T08:58:57+00:00</createdAt></position></workzag-jobs>';
 const personio=parseFeed(detectFeed('https://acme.jobs.personio.de/'),xml);
 assert.equal(personio.jobs[0].title,'Support Worker');assert.equal(personio.jobs[0].url,'https://acme.jobs.personio.de/job/42');assert.equal(personio.jobs[0].salary,25);
 assert.equal(validFeed(detectFeed('https://acme.jobs.personio.de/'),'<html>error</html>'),false);
 assert.equal(validFeed(detectFeed('https://jobs.lever.co/acme'),{message:'not found'}),false);
});

test('Workday boards page through results and report partial coverage',async()=>{
 const calls=[];
 const f=async(url,init)=>{const body=JSON.parse(init.body);calls.push(body.offset);return json({total:45,jobPostings:Array.from({length:body.offset>=40?5:20},(_,i)=>({title:`Role ${body.offset+i}`,externalPath:`/job/X/R${body.offset+i}`,locationsText:'Moncton'}))});};
 const page=await readFeed(detectFeed('https://acme.wd1.myworkdayjobs.com/Careers'),f);
 assert.deepEqual(calls,[0,20,40]);assert.equal(page.jobs.length,45);assert.equal(page.truncated,false);assert.equal(page.provider,'workday');
 const big=await readFeed(detectFeed('https://acme.wd1.myworkdayjobs.com/Careers'),async(url,init)=>{const o=JSON.parse(init.body).offset;return json({total:500,jobPostings:Array.from({length:20},(_,i)=>({title:`R${o+i}`,externalPath:`/job/X/R${o+i}`}))});});
 assert.equal(big.jobs.length,80);assert.equal(big.truncated,true);
 await assert.rejects(readFeed(detectFeed('https://jobs.lever.co/acme'),async()=>json({error:'x'})),/unexpected format/);
});

test('Job Bank posting links are followed once, without session IDs',()=>{
 const base='https://www.jobbank.gc.ca/jobsearch/jobsearch?searchstring=youth&fprov=NB';
 const found=jobCandidates([{text:'Youth worker',href:'https://www.jobbank.gc.ca/jobsearch/jobposting/43345678;jsessionid=ABC.jobsearch77?source=searchresults'},{text:'Youth care worker',href:'https://www.jobbank.gc.ca/jobsearch/jobposting/43345678;jsessionid=XYZ?source=searchresults'},{text:'Sign in to apply',href:'https://www.jobbank.gc.ca/login'}],base);
 assert.deepEqual(found,['https://www.jobbank.gc.ca/jobsearch/jobposting/43345678?source=searchresults']);
 assert.equal(listingUrl('https://www.jobbank.gc.ca/jobsearch/jobposting/1;jsessionid=Q','https://www.jobbank.gc.ca/'),'https://www.jobbank.gc.ca/jobsearch/jobposting/1');
 assert.deepEqual(jobCandidates([{text:'Analyst role',href:'https://jobs.ashbyhq.com/acme/1b2c'}],'https://acme.ca/careers'),['https://jobs.ashbyhq.com/acme/1b2c']);
});

test('microdata postings and JSON-LD salary ranges become structured jobs',()=>{
 const html='<div vocab="http://schema.org/" typeof="JobPosting"><h1 property="title">Youth worker</h1><span property="datePosted" content="2026-12-01">Dec 1</span><span property="hiringOrganization" typeof="Organization"><span property="name">FRYS</span></span><span property="jobLocation" typeof="Place"><span property="address" typeof="PostalAddress"><span property="addressLocality">Fredericton</span>, <span property="addressRegion">NB</span></span></span><span property="baseSalary" typeof="MonetaryAmount"><span property="minValue">22.00</span> <span property="unitText">HOUR</span></span></div>';
 const [j]=microdataJobs(html,'https://www.jobbank.gc.ca/jobsearch/jobposting/9;jsessionid=X',['Youth worker details']);
 assert.equal(j.title,'Youth worker');assert.equal(j.company,'FRYS');assert.equal(j.location,'Fredericton, NB');assert.equal(j.salary,22);assert.equal(j.currency,'CAD');assert.equal(j.posted,'2026-12-01');assert.equal(j.url,'https://www.jobbank.gc.ca/jobsearch/jobposting/9');
 assert.deepEqual(microdataJobs('<p>No posting</p>','https://example.com/'),[]);
 const ld=structuredListings('<script type="application/ld+json">{"@type":"JobPosting","title":"Analyst","datePosted":"2026-11-30","baseSalary":{"currency":"CAD","value":{"minValue":50000,"maxValue":60000,"unitText":"YEAR"}}}</script>','https://example.com/jobs/1').jobs[0];
 assert.equal(ld.salaryMax,60000);assert.equal(ld.posted,'2026-11-30');
});

test('related titles widen matching but stay labelled as related',()=>{
 const p={...emptyJobs,titles:['youth support worker'],skills:['case management','CPR'],locations:['Fredericton']};
 const job={url:'https://x.example/1',title:'Youth Care Worker',company:'',location:'Fredericton, NB',description:'Crisis support.',employment:'',remote:false,salary:null,salaryUnit:'',currency:'',expires:null};
 const m=matchJob(job,p);assert.equal(m.relevant,true);assert.equal(m.band,'Possible match');assert.match(m.reasons[0],/Related title/);
 assert.equal(matchJob({...job,title:'Social Worker'},p).relevant,false);
 assert.equal(matchJob({...job,title:'Casual Youth Support Workers'},p).reasons[0],'Job title matches: youth support worker.');
 assert.equal(relatedTitle('Program Facilitator',{...p,relatedTitles:['program facilitator']}).via,'saved');
 assert.equal(similarTitle('Sales Representative','customer service representative'),false);
 assert.equal(similarTitle('Senior Software Developer','web developer'),false);
 assert.deepEqual(jobProfile({titles:['a'],relatedTitles:['b','b','c']}).relatedTitles,['b','c']);
 const pay={...p,minimumSalary:55000,salaryPeriod:'YEAR'};
 const ranged=matchJob({...job,salary:45000,salaryMax:60000,salaryUnit:'YEAR',currency:'CAD'},pay);
 assert.equal(ranged.relevant,true);assert.match(ranged.review.join(' '),/lower end/);
 assert.equal(matchJob({...job,salary:2000,salaryUnit:'BIWEEK',currency:'CAD'},pay).relevant,false);
 assert.equal(matchJob({...job,salary:2200,salaryUnit:'BIWEEK',currency:'CAD'},pay).relevant,true);
});

async function addWatch(db,id,url,category='jobs',options='{}'){
 await db.prepare('INSERT INTO watches (id,owner,name,url,keywords,created,category,options) VALUES (?,?,?,?,?,?,?,?)').bind(id,owner,id,url,'[]',now,category,options).run();
 return db.prepare('SELECT * FROM watches WHERE id=?').bind(id).first();
}
const jobRecord=(n,extra={})=>({url:`https://example.com/jobs/${n}`,title:`Analyst ${n}`,company:'Acme',location:'Fredericton, NB',description:'Analyst work',employment:'',remote:false,salary:null,salaryUnit:'',currency:'',expires:null,...extra});
const pageOf=(jobs,extra={})=>({jobs,homes:[],lines:['Stable'],links:[],structured:true,truncated:false,...extra});

test('a parser upgrade refreshes stored jobs without announcing them as employer updates',async()=>{
 const db=makeDb();let w=await addWatch(db,'w','https://example.com/careers');
 // A baseline stored by the previous parser version.
 await checkWatch({db,watch:w,now,read:async()=>pageOf([jobRecord(1)])});
 await db.prepare("UPDATE watches SET property_snapshot='{\"structured\":true,\"unavailable\":false}' WHERE id='w'").run();
 w=await db.prepare("SELECT * FROM watches WHERE id='w'").first();
 const quiet=await checkWatch({db,watch:w,now:now+60001,read:async()=>pageOf([jobRecord(1,{salary:60000,salaryUnit:'YEAR',currency:'CAD',paySource:'text'})])});
 assert.equal(quiet.changes,0);
 const state=JSON.parse((await db.prepare("SELECT property_snapshot FROM watches WHERE id='w'").first()).property_snapshot);assert.equal(state.pv,PARSER_VERSION);
 w=await db.prepare("SELECT * FROM watches WHERE id='w'").first();
 const real=await checkWatch({db,watch:w,now:now+120002,read:async()=>pageOf([jobRecord(1,{salary:65000,salaryUnit:'YEAR',currency:'CAD',paySource:'text'})])});
 assert.equal(real.changes,1);
});

test('linked official boards are remembered and shared boards reach the directory without owner data',async()=>{
 const db=makeDb(),w=await addWatch(db,'w','https://acme.ca/careers','jobs','{"share":true}');
 await checkWatch({db,watch:w,now,read:async()=>pageOf([jobRecord(1),jobRecord(2,{company:'Acme Health'}),jobRecord(3,{company:'Acme Health'})],{provider:'greenhouse',feeds:[{url:'https://boards.greenhouse.io/acme',provider:'greenhouse'}]})});
 const page=await addWatch(db,'p','https://acme.ca/jobs','jobs','{"share":true}');
 await checkWatch({db,watch:page,now,read:async()=>pageOf([jobRecord(7)])});
 const state=JSON.parse((await db.prepare("SELECT property_snapshot FROM watches WHERE id='w'").first()).property_snapshot);
 assert.deepEqual(state.feeds,[{url:'https://boards.greenhouse.io/acme',provider:'greenhouse'}]);
 const rows=await listDirectory(db,{now});assert.equal(rows.length,1,'ordinary careers pages are not shared');assert.equal(rows[0].provider,'greenhouse');assert.equal(rows[0].name,'Acme Health');assert.equal(rows[0].region,'NB');
 assert.equal(Object.keys(rows[0]).some(k=>/owner/i.test(k)),false);
 assert.equal((await listDirectory(db,{now:now+31*86400000})).length,0);
 assert.equal((await listDirectory(db,{q:'zzz',now})).length,0);
 assert.equal(directoryEntry('https://www.example.org/jobs',pageOf([jobRecord(9,{company:''})])).name,'example.org');
});

test('the scheduler fetches a shared source once and still checks every watch',async()=>{
 const db=makeDb();
 await addWatch(db,'a','https://example.com/careers');await addWatch(db,'b','https://example.com/careers');await addWatch(db,'c','https://other.example/careers');
 await db.prepare("INSERT INTO watches (id,owner,name,url,keywords,created,category) VALUES ('d','email-otp:other','d','https://example.com/careers','[]',?,'jobs')").bind(now).run();
 let reads=0;const read=async()=>{reads++;return pageOf([jobRecord(1)]);};
 const result=await runScheduled(db,{},now,{read});
 assert.equal(result.checked,4);assert.equal(reads,2);
 assert.equal(groupDue([{url:'u',category:'jobs',options:'{}'},{url:'u',category:'jobs',options:'{"render":true}'}],5).length,2);
 let shared=0;const once=sharedReader(async()=>{shared++;return pageOf([]);});await once('x','jobs');await once('x','jobs');assert.equal(shared,1);
});

test('queue mode hands out leased work and the consumer checks each group',async()=>{
 const db=makeDb();await addWatch(db,'a','https://example.com/careers');await addWatch(db,'b','https://example.com/careers');
 const sent=[];const env={CHECK_QUEUE:{sendBatch:async m=>{sent.push(...m);}}};
 const r=await runScheduled(db,env,now,{read:async()=>{throw new Error('not used');}});
 assert.equal(r.queued,1);assert.deepEqual(sent[0].body.ids.sort(),['a','b']);
 assert.ok((await db.prepare("SELECT next_check FROM watches WHERE id='a'").first()).next_check>now);
 let reads=0;const done=await runQueued(db,env,sent,now,{read:async()=>{reads++;return pageOf([jobRecord(1)]);}});
 assert.equal(done.checked,2);assert.equal(reads,1);
 assert.equal((await runQueued(db,env,[{body:{ids:'bad'}},{body:null}],now)).checked,0);
});

test('rendering is used only when enabled, within a daily allowance',async()=>{
 const db=makeDb();
 assert.equal(makeRenderer({},db),null);
 assert.throws(()=>sourceReader({},db)('https://example.com/','jobs',{render:true}),/not enabled/);
 let calls=0;const env={RENDER_DAILY_LIMIT:'1',BROWSER:{quickAction:async(action,o)=>{calls++;assert.equal(action,'content');return json({success:true,result:`<html><body>${[1,2,3,4,5].map(n=>`<p>Open role ${n}: Youth worker in Fredericton, apply soon</p>`).join('')}<a href="${o.url}jobs/1">Youth worker posting</a></body></html>`});}}};
 const page=await readSource('https://example.com/','website',fetch,{render:makeRenderer(env,db,now)});
 assert.equal(page.rendered,true);assert.equal(calls,1);
 await assert.rejects(readSource('https://example.com/','website',fetch,{render:makeRenderer(env,db,now)}),/allowance/);
});

test('pipeline stages, notes, follow-up reminders and closing-soon alerts',async()=>{
 const db=makeDb(),w=await addWatch(db,'w','https://example.com/careers');
 await checkWatch({db,watch:w,now,read:async()=>pageOf([jobRecord(1,{expires:new Date(now+86400000).toISOString()}),jobRecord(2)])});
 const rows=await listOpportunityRows(db,owner,'jobs');const one=rows.find(r=>r.url.endsWith('/1')),two=rows.find(r=>r.url.endsWith('/2'));
 assert.equal(one.created,now);
 await updateOpportunityState(db,owner,one.id,'saved');await updateOpportunityState(db,owner,two.id,'interview');
 await updateTracking(db,owner,two.id,{notes:'Call Sam',followUp:'2027-01-20'},now);
 assert.throws(()=>followUpTime('2030-01-01',now),/within the next year/);
 await assert.rejects(updateTracking(db,'email-otp:other',two.id,{notes:'x'},now),/no longer available/);
 const listed=await listOpportunityRows(db,owner,'jobs');const tracked=listed.find(r=>r.id===two.id);
 assert.equal(tracked.state,'interview');assert.equal(tracked.notes,'Call Sam');assert.equal(tracked.follow_up,Date.parse('2027-01-20T13:00:00Z'));
 const first=await runReminders(db,now+3600000);assert.deepEqual(first,{followUps:0,deadlines:1,viewings:0});
 assert.deepEqual(await runReminders(db,now+7200000),{followUps:0,deadlines:0,viewings:0});
 const later=await runReminders(db,Date.parse('2027-01-20T14:00:00Z'));assert.equal(later.followUps,1);
 const events=await db.prepare('SELECT content FROM events ORDER BY created').all();
 assert.ok(events.results.some(e=>/closes soon/.test(e.content)));assert.ok(events.results.some(e=>/Follow up on/.test(e.content)));
 // A rediscovered job keeps the chosen stage.
 const again=await db.prepare("SELECT * FROM watches WHERE id='w'").first();
 await checkWatch({db,watch:again,now:now+60001,read:async()=>pageOf([jobRecord(2)])});
 assert.equal((await listOpportunityRows(db,owner,'jobs')).find(r=>r.id===two.id).state,'interview');
});
