import test from 'node:test';
import assert from 'node:assert/strict';
import {makeDb} from './d1.mjs';
import {homeFacts,scamSignals} from '../lib/home-text.ts';
import {areaFor,marketCheck,matchesPlace} from '../lib/market.ts';
import {matchHome} from '../lib/matching.ts';
import {budgets,emptyFinance,emptyHousing,financeProfile,housingProfile} from '../lib/preferences.ts';
import {structuredListings} from '../lib/structured.ts';
import {readSource} from '../lib/sources.ts';
import {allowedBy,parseRobots} from '../lib/robots.ts';
import {affordability,allowedYears,closingCosts,downPaymentPlan,insuranceRate,minimumDown,ownershipCost,payment,qualifyingRate,schedule} from '../lib/mortgage.ts';
import {homeMonthlyCost} from '../lib/home-costs.ts';
import {addManualListing,claimInbox,handleInboundEmail,inboxStatus,listingsFromEmail,systemWatch,unwrapLink} from '../lib/inbound.ts';
import {checklistValue,runReminders,updateTracking} from '../lib/pipeline.ts';
import {listOpportunityRows} from '../lib/opportunities.ts';
import {marketRate,parseValet} from '../lib/rates.ts';
import {commuteTimes} from '../lib/commute.ts';
import {carryHistory,checkWatch} from '../lib/checker.ts';
import {reserveWatch} from '../lib/watch-capacity.ts';
import {parseShare} from '../lib/share-links.ts';
import {sourcePacks} from '../lib/source-packs.ts';

const now=Date.UTC(2026,11,9,15,0,0),owner='email-otp:home';
const html=(body,status=200)=>new Response(body,{status,headers:{'content-type':'text/html; charset=utf-8'}});
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
const close=(a,b,eps=0.01)=>assert.ok(Math.abs(a-b)<=eps,`${a} ≉ ${b}`);

test('listing text: rent, rooms, size, what is included and the move-in date',()=>{
 const f=homeFacts('Spacious 2 bed 1.5 bath apartment, 950 sq ft. $1,650/month + utilities. Heat included. Pet friendly. In-suite laundry. Available February 1st.\n123 Main Street, Fredericton, NB',now);
 assert.equal(f.price,1650);assert.equal(f.mode,'rent');assert.equal(f.bedrooms,2);assert.equal(f.bathrooms,1.5);assert.equal(f.sqft,950);
 assert.ok(f.features.includes('pets allowed')&&f.features.includes('in-suite laundry'));
 assert.deepEqual(f.utilities,{included:['heat'],extra:true});
 assert.equal(f.available,'2027-02-01');assert.equal(f.address,'123 Main Street, Fredericton, NB');
 const sale=homeFacts('For sale: 4 bedroom, 2 bath home on 1.2 acres. List price $389,900. MLS® 12345',now);
 assert.equal(sale.price,389900);assert.equal(sale.mode,'buy');assert.equal(sale.bedrooms,4);assert.equal(sale.lotSqft,Math.round(1.2*43560));
 assert.equal(homeFacts('Damage deposit: $900. Rent $1,400 per month.').price,1400);
 assert.equal(homeFacts('Pet friendly. $1,500/month, 1 bedroom.').price,1500);
 const no=homeFacts('No pets. Street parking only. Unfurnished.');
 assert.ok(no.excluded.includes('pets allowed')&&no.excluded.includes('parking')&&no.excluded.includes('furnished'));
 const fr=homeFacts('Logement 3 chambres, 1 200 $ par mois');assert.equal(fr.price,1200);assert.equal(fr.mode,'rent');assert.equal(fr.bedrooms,3);
 assert.equal(homeFacts('Bachelor apartment downtown, $950/month').bedrooms,0);
 assert.equal(homeFacts('Available now! 1 bedroom $1,100/mo').available,'now');
 assert.deepEqual(homeFacts('All utilities included. 2 bedrooms $1,800 a month').utilities,{included:['heat','hot water','electricity','water'],extra:false});
});

test('rental scam patterns are flagged as prompts to slow down',()=>{
 const flags=scamSignals('I am overseas for missionary work. Send the deposit by Western Union and the keys will be mailed to you.');
 assert.ok(flags.length>=3);
 assert.deepEqual(scamSignals('Lovely 2 bedroom near UNB. Viewings Saturday.'),[]);
});

test('New Brunswick rent comparisons and neighbourhoods',()=>{
 assert.equal(areaFor('45 Main St, Nashwaaksis, NB'),'Fredericton');assert.equal(areaFor('Dieppe, NB'),'Moncton');assert.equal(areaFor('787 Prospect Street, E3B 9Y5'),'Fredericton');
 assert.equal(areaFor('Toronto, ON'),null);
 const m=marketCheck('Fredericton, NB',2,1507);assert.equal(m.average,1507);close(m.difference,0);
 assert.equal(marketCheck('Saint John, NB',5,1500).bedrooms,3);
 assert.equal(marketCheck('Miramichi, NB',3,1500),null);
 assert.ok(matchesPlace('12 Elm St, Skyline Acres','Fredericton'));assert.ok(!matchesPlace('Dieppe, NB','Moncton'));assert.ok(!matchesPlace('Oromocto, NB','Fredericton'));
});

const rental={url:'https://example.ca/rentals/1',title:'2 bedroom apartment',location:'Fredericton, NB',price:1700,currency:'CAD',bedrooms:2,propertyType:'Apartment',mode:'rent',status:'',description:'Two bedroom apartment',photos:[],openHouse:[]};
test('separate rent and purchase budgets, must-haves, move-in dates and unit types',()=>{
 const p={...emptyHousing,rentMax:1800,buyMax:400000};
 assert.equal(matchHome(rental,p,now).relevant,true);
 assert.equal(matchHome({...rental,price:1900},p,now).relevant,false);
 const sale={...rental,url:'https://example.ca/homes/2',price:380000,mode:'buy'};
 assert.equal(matchHome(sale,p,now).relevant,true);assert.equal(matchHome({...sale,price:450000},p,now).relevant,false);
 // Older single budgets still apply to the right kind of listing.
 assert.deepEqual(budgets({...emptyHousing,maximumPrice:1600,rentMax:undefined,buyMax:undefined}),{rent:1600,buy:null});
 assert.deepEqual(budgets({...emptyHousing,maximumPrice:300000,rentMax:undefined,buyMax:undefined}),{rent:null,buy:300000});
 const must={...emptyHousing,mustHaves:['pets allowed','parking']};
 assert.equal(matchHome({...rental,excluded:['pets allowed']},must,now).relevant,false);
 const missing=matchHome({...rental,features:['pets allowed']},must,now);assert.equal(missing.relevant,true);assert.match(missing.review.join(' '),/Not mentioned: parking/);
 assert.equal(matchHome({...rental,available:'2027-03-01'},{...emptyHousing,moveInBy:'2027-02-01'},now).relevant,false);
 assert.equal(matchHome({...rental,available:'now'},{...emptyHousing,moveInBy:'2027-02-01'},now).relevant,true);
 assert.equal(matchHome({...rental,location:'Nashwaaksis, NB'},{...emptyHousing,locations:['Fredericton']},now).relevant,true);
 const complex={...rental,bedrooms:null,price:1600,units:[{name:'2 Bedroom',bedrooms:2,bathrooms:1,sqft:850,price:1600},{name:'3 Bedroom',bedrooms:3,bathrooms:2,sqft:1150,price:1950}]};
 const u=matchHome(complex,{...emptyHousing,bedrooms:3,rentMax:2000},now);assert.equal(u.relevant,true);assert.equal(u.unit,'3 Bedroom');
 const cheap=matchHome({...rental,price:700},emptyHousing,now);assert.ok(cheap.flags.some(f=>/far below/.test(f)));assert.ok(cheap.market.difference<-0.5);
});

test('profile validation for budgets, places, current home and money settings',()=>{
 const h=housingProfile({...emptyHousing,mode:'rent',rentMax:1800,mustHaves:['parking'],moveInBy:'2027-02-01',places:[{label:'Work',address:'123 Main St, Fredericton'}],current:{label:'Now',rent:1500,utilities:null,sqft:750,bedrooms:2}});
 assert.equal(h.maximumPrice,1800);assert.equal(h.places.length,1);assert.equal(h.current.rent,1500);
 assert.throws(()=>housingProfile({...emptyHousing,mustHaves:['a moat']}));
 assert.throws(()=>housingProfile({...emptyHousing,places:Array(5).fill({label:'x',address:'y'})}));
 assert.throws(()=>housingProfile({...emptyHousing,moveInBy:'next week'}));
 const f=financeProfile({...emptyFinance,income:85000,saved:30000,rate:4.4,years:30,firstTime:true,taxRate:1.3086});
 assert.equal(f.years,30);assert.equal(f.rate,4.4);
 assert.throws(()=>financeProfile({...emptyFinance,years:40}));assert.throws(()=>financeProfile({...emptyFinance,rate:0.1}));
});

test('structured data: apartment buildings with unit types, offers of a unit, and richer facts',()=>{
 const building={'@context':'https://schema.org','@type':'ApartmentComplex',name:'River View Apartments',url:'/buildings/river-view',description:'Apartments for rent near downtown.',address:{streetAddress:'10 River Rd',addressLocality:'Fredericton',addressRegion:'NB'},petsAllowed:true,amenityFeature:[{'@type':'LocationFeatureSpecification',name:'In-suite laundry',value:true}],geo:{latitude:45.96,longitude:-66.64},offers:{'@type':'AggregateOffer',lowPrice:1600,priceCurrency:'CAD'},
  containsPlace:[{'@type':'Apartment',name:'2 Bedroom',numberOfBedrooms:2,numberOfBathroomsTotal:1,floorSize:{value:850,unitCode:'FTK'},offers:{price:1600}},{'@type':'Apartment',name:'3 Bedroom',numberOfBedrooms:3,numberOfBathroomsTotal:2,floorSize:{value:107,unitCode:'MTK'},offers:{price:1950}}]};
 const offer={'@type':'Offer',url:'/units/4',price:1450,priceCurrency:'CAD',priceSpecification:{'@type':'UnitPriceSpecification',price:1450,unitCode:'MON'},itemOffered:{'@type':'Apartment',name:'Unit 4',numberOfBedrooms:1,numberOfBathroomsTotal:1,floorSize:{value:650,unitCode:'FTK'},address:{addressLocality:'Fredericton'}}};
 const page=`<script type="application/ld+json">${JSON.stringify(building)}</script><script type="application/ld+json">${JSON.stringify(offer)}</script>`;
 const homes=structuredListings(page,'https://landlord.ca/apartments').homes;
 assert.equal(homes.length,2);
 const b=homes.find(h=>h.url.endsWith('/buildings/river-view'));
 assert.equal(b.price,1600);assert.equal(b.mode,'rent');assert.equal(b.units.length,2);assert.equal(b.units[1].sqft,Math.round(107*10.7639));
 assert.ok(b.features.includes('pets allowed')&&b.features.includes('in-suite laundry'));assert.equal(b.lat,45.96);assert.equal(b.lon,-66.64);
 const unit=homes.find(h=>h.url.endsWith('/units/4'));
 assert.equal(unit.mode,'rent');assert.equal(unit.price,1450);assert.equal(unit.bedrooms,1);assert.equal(unit.sqft,650);assert.equal(unit.bathrooms,1);
});

test('rental list pages: linked listing pages are read, and robots.txt is honoured when asked',async()=>{
 const pages={
  'https://pm.example.ca/robots.txt':'User-agent: *\nDisallow: /private/\n',
  'https://pm.example.ca/available':`<html><body><h1>Available units</h1><p>${'Our team manages quality homes across Fredericton. '.repeat(4)}</p><a href="/rentals/123-main-st">123 Main St</a><a href="/rentals/45-king-st">45 King St</a><a href="/contact">Contact</a><a href="/private/rentals/9-x">Hidden</a></body></html>`,
  'https://pm.example.ca/rentals/123-main-st':'<html><head><title>123 Main St</title><meta property="og:image" content="https://pm.example.ca/p/1.jpg"></head><body><p>2 bedroom apartment for rent. $1,550/month, heat included. 123 Main Street, Fredericton, NB. Available now.</p></body></html>',
  'https://pm.example.ca/rentals/45-king-st':'<html><head><title>45 King St</title></head><body><p>3 bed, 2 bath townhouse. Rent: $1,950 per month plus utilities. 45 King Street, Fredericton, NB.</p></body></html>',
 };
 const seen=[];
 const f=async url=>{seen.push(String(url));const body=pages[String(url)];if(body===undefined)return html('missing',404);return String(url).endsWith('robots.txt')?new Response(body,{headers:{'content-type':'text/plain'}}):html(body);};
 const page=await readSource('https://pm.example.ca/available','housing',f,{robots:true});
 assert.equal(page.structured,true);assert.equal(page.truncated,true);assert.equal(page.homes.length,2);
 const main=page.homes.find(h=>h.url.endsWith('123-main-st'));
 assert.equal(main.price,1550);assert.equal(main.bedrooms,2);assert.equal(main.currency,'CAD');assert.equal(main.title,'123 Main St');assert.deepEqual(main.photos,['https://pm.example.ca/p/1.jpg']);
 assert.ok(!seen.some(u=>u.includes('/private/')));
 const blocked={...pages,'https://pm.example.ca/robots.txt':'User-agent: GazeRadar\nDisallow: /available\n\nUser-agent: *\nAllow: /\n'};
 await assert.rejects(readSource('https://pm2.example.ca/available','housing',async url=>{const k=String(url).replace('pm2.','pm.');const body=blocked[k];return body===undefined?html('',404):k.endsWith('robots.txt')?new Response(body,{headers:{'content-type':'text/plain'}}):html(body);},{robots:true}),/robots\.txt asks/);
});

test('robots.txt rules: own group first, longest match, allow wins ties, wildcards and anchors',()=>{
 const rules=parseRobots('User-agent: *\nDisallow: /\n\nUser-agent: GazeRadar\nAllow: /listings/\nDisallow: /*.pdf$\nDisallow: /listings/private\n');
 assert.equal(allowedBy(rules,'/listings/1'),true);assert.equal(allowedBy(rules,'/listings/private/2'),false);assert.equal(allowedBy(rules,'/brochure.pdf'),false);assert.equal(allowedBy(rules,'/about'),true);
 assert.equal(allowedBy(parseRobots('User-agent: *\nDisallow: /\n'),'/x'),false);
 assert.equal(allowedBy(parseRobots('User-agent: *\nDisallow:\n'),'/x'),true);
});

test('Canadian mortgage rules: minimum down, insurance, payments, stress test and closing costs',()=>{
 assert.equal(minimumDown(400000),20000);assert.equal(minimumDown(700000),45000);assert.equal(minimumDown(1600000),320000);
 assert.equal(insuranceRate(400000,20000,25),0.04);assert.equal(insuranceRate(400000,40000,25),0.031);assert.equal(insuranceRate(400000,60000,25),0.028);assert.equal(insuranceRate(400000,80000,25),0);
 close(insuranceRate(400000,20000,30),0.042,1e-9);assert.equal(insuranceRate(1600000,160000,25),null);
 assert.equal(allowedYears(400000,20000,30,false),25);assert.equal(allowedYears(400000,20000,30,true),30);assert.equal(allowedYears(400000,80000,30,false),30);
 const principal=395200,i=Math.pow(1+0.045/2,1/6)-1,expected=principal*i/(1-Math.pow(1+i,-300));
 close(payment(principal,4.5,25),expected);close(payment(principal,4.5,25,'accelerated-biweekly'),expected/2);
 const s=schedule(principal,4.5,25);close(s.rows[s.rows.length-1].balance,0,0.5);close(s.payoffYears,25,0.01);
 assert.ok(schedule(principal,4.5,25,'accelerated-biweekly').payoffYears<23);
 assert.equal(qualifyingRate(4),6);assert.equal(qualifyingRate(3),5.25);
 assert.deepEqual(closingCosts(300000,320000),{transferTax:3200,other:2200,total:5400});
 assert.deepEqual(downPaymentPlan({price:300000,saved:10000,monthly:1000}),{minimum:15000,closing:5200,needed:20200,gap:10200,months:11});
 const own=ownershipCost({price:300000,rate:4.5,taxRate:0.013086,heating:150,insurance:100});
 assert.equal(own.down,15000);close(own.premium,285000*0.04);close(own.tax,300000*0.013086/12);
});

test('affordability stops where the stress-tested housing costs reach 39% of income',()=>{
 const a=affordability({income:90000,rate:4.5,taxRate:0.013086,heating:150});
 assert.ok(a.maxPrice>200000&&a.maxPrice<500000,String(a.maxPrice));
 const gds=price=>{const down=minimumDown(price),loan=(price-down)*(1+insuranceRate(price,down,25));return (payment(loan,qualifyingRate(4.5),25)+price*0.013086/12+150)/7500;};
 assert.ok(gds(a.maxPrice)<=0.39+1e-9);assert.ok(gds(a.maxPrice+5000)>0.385);
 assert.equal(affordability({income:90000,debts:3000,rate:4.5,taxRate:0.013,heating:150}).maxPrice<a.maxPrice,true);
 assert.equal(affordability({income:0,rate:4.5,taxRate:0.013,heating:150}),null);
});

test('monthly cost estimates for renting and owning, compared with the current place',()=>{
 const p={...emptyHousing,current:{label:'Now',rent:1500,utilities:null,sqft:750,bedrooms:2}};
 const r=homeMonthlyCost({...rental,price:1650,utilities:{included:['heat'],extra:true},sqft:950},p,emptyFinance,null);
 assert.equal(r.kind,'rent');assert.equal(r.total,1650+75);assert.equal(r.vsCurrent,225);close(r.perSqft,1650/950);
 const all=homeMonthlyCost({...rental,price:1650,features:['utilities included']},p,emptyFinance,null);assert.equal(all.total,1650);
 const b=homeMonthlyCost({...rental,mode:'buy',price:300000},p,{...emptyFinance,saved:65200},4.5);
 assert.equal(b.kind,'buy');assert.match(b.parts[0].label,/20% down, 4.5% over 25 years/);assert.ok(b.total>1500&&b.total<3000);
 assert.equal(homeMonthlyCost({...rental,price:null},p,emptyFinance,null),null);
});

const alertEmail=`<html><body><p>New listings for your saved search</p>
<table><tr><td><a href="https://click.alerts.example/ls?url=https%3A%2F%2Fwww.realtor.ca%2Freal-estate%2F2840001%2F12-elm-street-fredericton"><img src="https://cdn.realtor.ca/photo1.jpg"></a>
<a href="https://click.alerts.example/ls?url=https%3A%2F%2Fwww.realtor.ca%2Freal-estate%2F2840001%2F12-elm-street-fredericton">12 Elm Street, Fredericton, NB</a>
<p>$329,900</p><p>3 bed · 2 bath · 1,450 sq ft</p><a href="https://click.alerts.example/ls?url=https%3A%2F%2Fwww.realtor.ca%2Freal-estate%2F2840001%2F12-elm-street-fredericton">View listing</a></td></tr>
<tr><td><a href="https://www.kijiji.ca/v-apartments-condos/fredericton/2-bed/1712345678">2 bedroom apartment - Nashwaaksis</a><p>$1,450/month, heat included, pets allowed</p><p>45 Main Street, Fredericton, NB</p></td></tr></table>
<p><a href="https://alerts.example/unsubscribe?id=1">Unsubscribe</a> · <a href="https://www.facebook.com/alerts">Follow us</a></p></body></html>`;
test('alert emails: listings are read from the message, tracking links unwrapped, footer links ignored',()=>{
 assert.equal(unwrapLink('https://www.google.com/url?q=https://www.realtor.ca/real-estate/1/x&sa=D'),'https://www.realtor.ca/real-estate/1/x');
 const homes=listingsFromEmail({html:alertEmail},now);
 assert.equal(homes.length,2);
 const house=homes[0];
 assert.equal(house.url,'https://www.realtor.ca/real-estate/2840001/12-elm-street-fredericton');assert.equal(house.price,329900);assert.equal(house.bedrooms,3);assert.equal(house.bathrooms,2);assert.equal(house.sqft,1450);
 assert.equal(house.title,'12 Elm Street, Fredericton, NB');assert.deepEqual(house.photos,['https://cdn.realtor.ca/photo1.jpg']);assert.equal(house.currency,'CAD');assert.equal(house.source,'email');
 const apt=homes[1];assert.equal(apt.price,1450);assert.equal(apt.mode,'rent');assert.ok(apt.features.includes('pets allowed'));assert.equal(apt.title,'2 bedroom apartment - Nashwaaksis');
 const plain=listingsFromEmail({text:'New: 2 bed condo $1,200/month https://www.rentals.ca/fredericton/abc-123\nManage alerts: https://www.rentals.ca/unsubscribe'},now);
 assert.equal(plain.length,1);assert.equal(plain[0].price,1200);
});

const mime=(to,subject,body,from='Alerts <alerts@example.ca>')=>new TextEncoder().encode(`From: ${from}\r\nTo: ${to}\r\nSubject: ${subject}\r\nMIME-Version: 1.0\r\nContent-Type: text/html; charset=utf-8\r\n\r\n${body}`).buffer;
test('inbound email: private address, stored listings, alerts, Gmail confirmation and limits',async()=>{
 const db=makeDb(),env={INBOUND_EMAIL_DOMAIN:'in.example.ca',APP_URL:'https://app.example.ca'};
 await db.prepare("INSERT INTO profiles (id,owner,kind,content,updated) VALUES (?,?,'housing',?,?)").bind(`${owner}:housing`,owner,JSON.stringify({...emptyHousing,rentMax:1600,buyMax:350000}),now).run();
 assert.equal((await inboxStatus(db,{},owner)).address,null);
 await assert.rejects(claimInbox(db,{},owner),/not set up/);
 const box=await claimInbox(db,env,owner,false,now);assert.match(box.address,/^listings\+h[a-z0-9]{14}@in\.example\.ca$/);
 assert.equal((await claimInbox(db,env,owner,false,now)).address,box.address);
 let rejected='';
 const message=(to,raw)=>({from:'me@gmail.com',to,rawSize:raw.byteLength,raw,setReject:r=>{rejected=r;}});
 assert.equal((await handleInboundEmail(db,env,message('hnope12345678@in.example.ca',mime('x','y','z')),now)).status,'unknown');assert.equal(rejected,'Unknown address');
 const r=await handleInboundEmail(db,env,message(box.address,mime(box.address,'2 new listings',alertEmail)),now);
 assert.deepEqual(r,{status:'stored',stored:2});
 const rows=await listOpportunityRows(db,owner,'housing');assert.equal(rows.length,2);assert.equal(rows[0].source_name,'Email alerts');
 const events=await db.prepare('SELECT content FROM events WHERE owner=?').bind(owner).all();
 assert.equal(events.results.length,1);assert.match(events.results[0].content,/12 Elm Street/);assert.match(events.results[0].content,/2 bedroom apartment/);
 const conf=await handleInboundEmail(db,env,message(box.address,mime(box.address,'(#123456789) Gmail Forwarding Confirmation - Receive Mail from me@gmail.com','<p>Confirmation code: 123456789</p><p>https://mail-settings.google.com/mail/vf-abc123def456</p>','Gmail Team <forwarding-noreply@google.com>')),now);
 assert.equal(conf.status,'confirmation');
 const status=await inboxStatus(db,env,owner);assert.equal(status.confirm.code,'123456789');assert.equal(status.confirm.link,'https://mail-settings.google.com/mail/vf-abc123def456');
 const watch=await db.prepare("SELECT * FROM watches WHERE owner=? AND name='Email alerts'").bind(owner).first();
 await assert.rejects(checkWatch({db,watch,now:now+120000}),/listing-alert inbox/);
 // System holders never count toward the watch limit.
 await reserveWatch(db,{id:'w1',owner,name:'One',url:'https://x.example.ca/',keywords:'[]',created:now,category:'housing',hours:6,emailEnabled:true,options:'{}'},1);
 const rotated=await claimInbox(db,env,owner,true,now);assert.notEqual(rotated.address,box.address);
 assert.equal((await handleInboundEmail(db,env,message(box.address,mime(box.address,'x',alertEmail)),now)).status,'unknown');
});

test('adding a listing by hand: text alone, or a blocked link with its text',async()=>{
 const db=makeDb(),env={APP_URL:'https://app.example.ca'};
 await assert.rejects(addManualListing(db,env,owner,{text:'short'}),/Paste a listing/);
 const a=await addManualListing(db,env,owner,{text:'Cozy 1 bedroom basement apartment, $1,100/month, all utilities included. 9 Oak Ave, Fredericton, NB'},async()=>{throw new Error('offline');},now);
 assert.equal(a.price,1100);assert.match(a.url,/^https:\/\/app\.example\.ca\/\?view=housing&listing=/);
 const b=await addManualListing(db,env,owner,{url:'https://www.facebook.com/marketplace/item/123456/',text:'2 bed 1 bath, $1,350 a month, parking included'},async()=>html('Log in',400),now);
 assert.equal(b.url,'https://www.facebook.com/marketplace/item/123456');assert.equal(b.price,1350);assert.equal(b.bedrooms,2);
 const rows=await listOpportunityRows(db,owner,'housing');assert.equal(rows.length,2);assert.ok(rows.every(r=>r.state==='saved'));
 const holder=await systemWatch(db,env,owner,'manual',now);assert.equal(holder.name,'Listings I added');
});

test('housing pipeline: viewing reminders and the documents checklist',async()=>{
 const db=makeDb(),env={APP_URL:'https://app.example.ca'};
 const home=await addManualListing(db,env,owner,{text:'2 bedroom apartment $1,500/month at 1 Pine St, Fredericton, NB'},async()=>{throw new Error('x');},now);
 const row=await db.prepare('SELECT id FROM opportunities WHERE owner=? AND url=?').bind(owner,home.url).first();
 assert.throws(()=>checklistValue(['passport-scan']));
 await updateTracking(db,owner,row.id,{viewing:new Date(now+3*3600000).toISOString(),checklist:['id','income']},now);
 const listed=(await listOpportunityRows(db,owner,'housing'))[0];assert.equal(listed.checklist,'id,income');assert.equal(listed.viewing,now+3*3600000);
 assert.equal((await runReminders(db,now)).viewings,0);
 const r=await runReminders(db,now+3600000+60000);assert.equal(r.viewings,1);
 const ev=await db.prepare("SELECT content FROM events WHERE owner=? AND content LIKE '%Viewing reminder%'").bind(owner).first();assert.match(ev.content,/in about \d+ minutes|in about 2 hours/);
 assert.equal((await runReminders(db,now+3600000+120000)).viewings,0);
 await updateTracking(db,owner,row.id,{notes:'Ask about parking'},now);
 assert.equal((await listOpportunityRows(db,owner,'housing'))[0].checklist,'id,income');
});

test('price history is carried with a listing and kept short',()=>{
 const next={...rental,price:1600};carryHistory(next,{...rental,price:1700},now);assert.deepEqual(next.history,[{t:now,price:1700}]);
 const same={...rental};carryHistory(same,{...rental},now);assert.equal(same.history,undefined);
});

test('Bank of Canada starting rate: parsed, cached and replaced by the posted rate only as a fallback',async()=>{
 assert.deepEqual(parseValet({observations:[{d:'2026-11-01',V1:{v:'4.10'}},{d:'2026-12-01',V1:{v:'4.12'}}]},'V1'),{rate:4.12,date:'2026-12-01'});
 assert.equal(parseValet({observations:[]},'V1'),null);
 const db=makeDb();let calls=0;
 const f=async url=>{calls++;return String(url).includes('V122667780')?json({},404):json({observations:[{d:'2026-11-18',V80691335:{v:'6.19'}}]});};
 const r=await marketRate(db,f,now);assert.equal(r.rate,6.19);assert.equal(r.series,'V80691335');assert.match(r.label,/posted/);
 assert.equal(calls,2);await marketRate(db,f,now+3600000);assert.equal(calls,2);
});

test('travel times: places and listings are geocoded once and times are cached',async()=>{
 const db=makeDb(),env={ORS_API_KEY:'k'.repeat(20)};let calls=0;
 const f=async(url,init)=>{calls++;const u=String(url);
  if(u.includes('/geocode/search'))return json({features:[{geometry:{coordinates:u.includes('Work')||u.includes('100+Queen')?[-66.64,45.96]:[-66.66,45.95]}}]});
  if(u.includes('/v2/matrix/driving-car')){const b=JSON.parse(init.body);return json({durations:b.sources.map(()=>[540]),distances:b.sources.map(()=>[4.2])});}
  return json({},404);};
 const homes=[{...rental,url:'https://example.ca/rentals/1',location:'12 Elm St, Fredericton, NB'},{...rental,url:'https://example.ca/rentals/2',lat:45.95,lon:-66.7,location:'Fredericton'},{...rental,url:'https://example.ca/rentals/3',location:'Fredericton'}];
 const times=await commuteTimes(db,env,homes,[{label:'Work',address:'100 Queen St, Fredericton'}],f,now);
 assert.deepEqual(times['https://example.ca/rentals/1'],[{label:'Work',minutes:9,km:4.2}]);assert.ok(times['https://example.ca/rentals/2']);assert.equal(times['https://example.ca/rentals/3'],undefined);
 const before=calls;await commuteTimes(db,env,homes.slice(0,2),[{label:'Work',address:'100 Queen St, Fredericton'}],f,now+1000);assert.equal(calls,before);
 assert.deepEqual(await commuteTimes(db,{},homes,[{label:'Work',address:'x'}],f,now),{});
});

test('share links from the iPhone shortcut and the web',()=>{
 assert.deepEqual(parseShare('gazeradar://add?url=https%3A%2F%2Fwww.kijiji.ca%2Fv-1'),{url:'https://www.kijiji.ca/v-1',text:''});
 assert.deepEqual(parseShare('gazeradar://add?url='+encodeURIComponent('Check this out https://www.facebook.com/marketplace/item/9/ cute 2 bed')),{url:'https://www.facebook.com/marketplace/item/9/',text:'Check this out  cute 2 bed'});
 assert.deepEqual(parseShare('https://gazeradar.wiantribe.com/?add=https://rentals.ca/x'),{url:'https://rentals.ca/x',text:''});
 assert.equal(parseShare('https://gazeradar.wiantribe.com/'),null);assert.equal(parseShare('notaurl'),null);
});

test('housing source packs are HTTPS rental pages marked for robots.txt checks',()=>{
 const housing=sourcePacks.filter(p=>p.category==='housing');
 assert.ok(housing.length>=2);
 for(const s of housing.flatMap(p=>p.sources))assert.ok(s.url.startsWith('https://'),s.url);
 assert.ok(sourcePacks.filter(p=>!p.category).every(p=>p.sources.length));
});
