import test from 'node:test';
import assert from 'node:assert/strict';
import {makeDb} from './d1.mjs';
import {quantize,dequantize,cosine,fitScores,fitLabels,draftLetter,letterPrompt,cleanLetter,EMBED_MODEL,WRITE_MODEL} from '../lib/ai.ts';
import {emailServiceReady,mailerConfigured,sendAppMail} from '../lib/mailer.ts';
import {alertEmailAllowed,alertsOpen,alertDailyLimit,deliverNotifications} from '../lib/notifications.ts';
import {suggestJobWatches} from '../lib/watch-suggestions.ts';
import {sourcePacks} from '../lib/source-packs.ts';
import {emptyJobs} from '../lib/preferences.ts';
import {validUrl} from '../lib/monitor.ts';

const now=1800000000000;
const profile={...emptyJobs,titles:['youth support worker'],skills:['case management']};
const job=n=>({url:`https://example.com/jobs/${n}`,listing:{url:`https://example.com/jobs/${n}`,title:`Role ${n}`,company:'Acme',location:'Fredericton, NB',description:`Description ${n}`,employment:'',remote:false,salary:null,salaryUnit:'',currency:'',expires:null}});

test('int8 vectors keep their direction',()=>{
 const a=dequantize(quantize([1,2,3,4])),b=dequantize(quantize([2,4,6,8])),c=dequantize(quantize([-1,-2,-3,-4]));
 assert.ok(cosine(a,b)>0.99);assert.ok(cosine(a,c)<-0.99);
});

test('fit scores use cached embeddings, respect the AI switch and label relatively',async()=>{
 const db=makeDb();let calls=0,texts=0;
 const AI={run:async(model,input)=>{assert.equal(model,EMBED_MODEL);calls++;texts+=input.text.length;return {data:input.text.map(t=>t.includes('Role 1')?[1,0,0]:t.includes('Role 2')?[0.7,0.7,0]:t.includes('Role 3')?[0,0,1]:[1,0.1,0])};}};
 assert.equal((await fitScores(db,{},profile,[job(1)],now)).size,0);
 const scores=await fitScores(db,{AI},profile,[job(1),job(2),job(3)],now);
 assert.equal(scores.size,3);assert.ok(scores.get(job(1).url)>scores.get(job(3).url));assert.equal(calls,1);assert.equal(texts,4);
 await fitScores(db,{AI},profile,[job(1),job(2),job(3)],now);assert.equal(calls,1);
 const labels=fitLabels(scores);assert.equal(labels.get(job(1).url),'close');assert.equal(labels.get(job(3).url),'distant');
 assert.equal(fitLabels(new Map([['a',1]])).size,0);
 const broken={run:async()=>({data:[]})};
 assert.equal((await fitScores(makeDb(),{AI:broken},profile,[job(1)],now)).size,0);
});

test('AI drafts stay grounded, plain and optional',async()=>{
 const input={title:'Youth Care Worker',company:'FRYS',description:'Support youth in residential care.',name:'Tolu',highlights:['Led after-school programs for 40 youth.'],format:'email'};
 const prompt=letterPrompt(input,profile);
 assert.match(prompt.system,/Never invent/);assert.match(prompt.user,/Led after-school programs/);assert.doesNotMatch(prompt.user,/cvFile/);
 assert.equal(cleanLetter('**Dear Hiring Team,**\n- point\n\n\n\nThanks'),'Dear Hiring Team,\npoint\n\nThanks');
 const AI={run:async(model,input)=>{assert.equal(model,WRITE_MODEL);assert.equal(input.messages.length,2);return {response:'Dear Hiring Team,\n\nI support youth in residential programs and would like to apply for the Youth Care Worker role at FRYS.\n\nKind regards,\nTolu'};}};
 assert.equal((await draftLetter({AI},input,profile)).provider,'Cloudflare Workers AI');
 await assert.rejects(draftLetter({AI:{run:async()=>{throw new Error('5007 upstream');}}},input,profile),/could not draft/);
 await assert.rejects(draftLetter({},input,profile),/not enabled/);
 const fallback=await draftLetter({AI:{run:async()=>{throw new Error('down');}},GROQ_API_KEY:'k'},input,profile,async()=>new Response(JSON.stringify({choices:[{message:{content:'Dear Hiring Team,\n\nA grounded fallback draft that is long enough to keep for review.\n\nKind regards,\nTolu'}}]}),{status:200}));
 assert.equal(fallback.provider,'Groq');
 const groq=await draftLetter({GROQ_API_KEY:'k'},input,profile,async()=>new Response(JSON.stringify({choices:[{message:{content:'Dear Hiring Team,\n\nA grounded draft that is long enough to keep for review.\n\nKind regards,\nTolu'}}]}),{status:200}));
 assert.equal(groq.provider,'Groq');
});

test('Email Service sends alerts when configured and Zoho remains the fallback',async()=>{
 const sent=[];const EMAIL={send:async m=>{sent.push(m);}};
 assert.equal(emailServiceReady({EMAIL}),false);
 const env={EMAIL,ALERT_EMAIL_FROM:'alerts@wiantribe.com'};
 assert.equal(emailServiceReady(env),true);assert.equal(mailerConfigured(env),true);assert.equal(mailerConfigured({}),false);
 await sendAppMail(env,makeDb(),fetch,'Person@Example.com',{subject:'S',content:'C'});
 assert.deepEqual(sent[0],{to:'person@example.com',from:{email:'alerts@wiantribe.com',name:'GazeRadar'},subject:'S',text:'C'});
 await assert.rejects(sendAppMail({...env,EMAIL:{send:async()=>{throw Object.assign(new Error('x'),{code:'E_SENDER_NOT_VERIFIED'});}}},makeDb(),fetch,'a@b.co',{subject:'S',content:'C'}),/Email Service send failed/);
 await assert.rejects(sendAppMail({},makeDb(),fetch,'a@b.co',{subject:'S',content:'C'}),/Zoho is not configured/);
});

test('alerts can open to every verified account with a configurable daily cap',async()=>{
 assert.equal(alertsOpen({ALERT_EMAIL_ALLOWLIST:' * '}),true);
 assert.equal(alertEmailAllowed({ALERT_EMAIL_ALLOWLIST:'*'},'anyone@example.com'),true);
 assert.equal(alertEmailAllowed({ALERT_EMAIL_ALLOWLIST:'*'},null),false);
 assert.equal(alertDailyLimit({}),200);assert.equal(alertDailyLimit({ALERT_EMAIL_DAILY_LIMIT:'900'}),900);assert.equal(alertDailyLimit({ALERT_EMAIL_DAILY_LIMIT:'99999'}),10000);
 const db=makeDb();
 await db.prepare("INSERT INTO users (id,email,created) VALUES ('u','someone@example.com',1)").run();
 await db.prepare("INSERT INTO watches (id,owner,name,url,keywords,created) VALUES ('w','email-otp:u','W','https://example.com/','[]',1)").run();
 await db.prepare("INSERT INTO notifications (owner,frequency,updated) VALUES ('email-otp:u','change',1)").run();
 await db.prepare("INSERT INTO events (id,owner,watch_id,name,url,content,created,emailed) VALUES ('e','email-otp:u','w','W','https://example.com/','{\"v\":3,\"items\":[{\"t\":\"x\"}]}',1,0)").run();
 const to=[];
 const closed=await deliverNotifications({db,env:{AUTH_SECRET:'s'},now,send:async t=>{to.push(t);}});assert.equal(closed.sent,0);
 await db.prepare("UPDATE notifications SET frequency='change'").run();await db.prepare("UPDATE events SET emailed=0").run();
 const open=await deliverNotifications({db,env:{AUTH_SECRET:'s',ALERT_EMAIL_ALLOWLIST:'*'},now,send:async t=>{to.push(t);}});
 assert.equal(open.sent,1);assert.deepEqual(to,['someone@example.com']);
});

test('suggestions no longer point at Workopolis and source packs use public HTTPS pages',()=>{
 const s=suggestJobWatches({...emptyJobs,titles:['youth support worker'],skills:['CPR'],locations:['Fredericton, NB']});
 assert.ok(!s.some(x=>/workopolis/i.test(x.url)));
 assert.ok(s.some(x=>x.url==='https://www.careerbeacon.com/en/search/jobs-in-Fredericton_New-Brunswick'));
 const urls=sourcePacks.flatMap(p=>p.sources.map(x=>x.url));
 for(const u of urls)assert.equal(validUrl(u),new URL(u).toString(),u);
 assert.equal(new Set(sourcePacks.map(p=>p.id)).size,sourcePacks.length);
});
