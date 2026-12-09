// Small, editable groups of job titles that employers use for the same kind of work.
// A family match is shown as a "related title" for the person to review, never as a qualification claim.
// Keep entries specific: broad words such as "driver", "nurse" or "therapist" would cross professions.
export const titleFamilies:string[][] = [
 ['youth support worker','youth care worker','youth worker','child and youth worker','child and youth care worker','child and youth care practitioner','youth counsellor','youth counselor','residential youth worker','youth residential worker','youth outreach worker','youth program worker'],
 ['support worker','community support worker','direct support worker','direct support professional','disability support worker','developmental services worker','residential support worker','residential care worker','life skills worker','human services counsellor','human services counselor'],
 ['behaviour interventionist','behavioural interventionist','behavior interventionist','behaviour intervention worker','behaviour intervention mentor','behaviour therapist','behavioural therapist','autism support worker','autism interventionist','registered behaviour technician'],
 ['personal support worker','personal care worker','personal care attendant','home support worker','home care worker','continuing care assistant','resident attendant','patient care attendant','health care aide','healthcare aide','care aide','nursing attendant'],
 ['educational assistant','education assistant','teacher assistant','teacher’s assistant',"teacher's assistant",'classroom assistant','special education assistant','student attendant','learning support assistant'],
 ['teacher','classroom teacher','supply teacher','substitute teacher','occasional teacher','elementary teacher','secondary teacher','high school teacher'],
 ['counsellor','counselor','guidance counsellor','guidance counselor','school counsellor','school counselor','mental health counsellor','mental health counselor','addictions counsellor','addiction counsellor','career counsellor','clinical counsellor'],
 ['social worker','school social worker','case manager','case worker','caseworker','child protection worker','family support worker','social services worker','social service worker','outreach worker','community outreach worker'],
 ['administrative assistant','administrative officer','administrative coordinator','administrative support','office administrator','office assistant','office clerk','administrative clerk','program assistant','secretary'],
 ['receptionist','front desk agent','front desk coordinator','front desk administrator','office receptionist'],
 ['executive assistant','executive administrative assistant','executive coordinator'],
 ['customer service representative','customer service agent','customer service associate','customer service advisor','client services representative','client service representative','call centre agent','call center agent','contact centre agent','contact center agent'],
 ['registered nurse','staff nurse','RN'],
 ['licensed practical nurse','practical nurse','LPN'],
 ['software developer','software engineer','web developer','full stack developer','full-stack developer','front end developer','front-end developer','frontend developer','back end developer','back-end developer','backend developer','application developer','software programmer','programmer analyst'],
 ['data analyst','business intelligence analyst','BI analyst','reporting analyst','analytics specialist','data specialist'],
 ['IT support','IT support specialist','IT technician','help desk technician','helpdesk technician','service desk analyst','service desk technician','desktop support technician','technical support specialist','computer technician'],
 ['network administrator','system administrator','systems administrator','IT administrator','network technician','infrastructure analyst'],
 ['warehouse associate','warehouse worker','warehouse clerk','material handler','shipper receiver','shipper/receiver','order picker','picker packer','general labourer'],
 ['truck driver','class 1 driver','long haul driver','AZ driver','transport truck driver'],
 ['delivery driver','courier driver','route driver'],
 ['sales associate','retail associate','retail sales associate','store associate','retail sales representative','cashier'],
 ['retail supervisor','store supervisor','assistant store manager','shift supervisor','team lead retail'],
 ['cook','line cook','prep cook','short order cook','kitchen helper','food service worker','dietary aide','food service aide'],
 ['cleaner','custodian','janitor','housekeeper','housekeeping attendant','environmental services worker'],
 ['bookkeeper','accounting clerk','accounting assistant','accounts payable clerk','accounts receivable clerk','accounts payable specialist'],
 ['payroll administrator','payroll clerk','payroll specialist','payroll officer'],
 ['accountant','staff accountant','financial accountant','general accountant'],
 ['project manager','program manager','project lead'],
 ['coordinator','project coordinator','program coordinator','program officer'],
 ['marketing specialist','marketing coordinator','marketing officer','digital marketing specialist','communications officer','communications specialist','social media coordinator'],
 ['research assistant','research associate','research coordinator','research technician'],
 ['electrician','industrial electrician','construction electrician','electrical technician'],
 ['plumber','pipefitter','steamfitter'],
 ['carpenter','finish carpenter','framer'],
 ['welder','welder fitter','welder-fitter','fabricator'],
];

export const allFamilyTitles=[...new Set(titleFamilies.flat())];
export const normalizeTitle=(t:string)=>t.toLowerCase().replace(/[’']/g,"'").replace(/\s+/g,' ').trim();
const index=new Map<string,number[]>();
titleFamilies.forEach((family,i)=>{for(const t of family){const k=normalizeTitle(t);index.set(k,[...(index.get(k)??[]),i]);}});
// Titles that employers also use for the given title (excluding the title itself).
export function familyTitles(title:string):string[] {
 const ids=index.get(normalizeTitle(title))??[];
 return [...new Set(ids.flatMap(i=>titleFamilies[i]).filter(t=>normalizeTitle(t)!==normalizeTitle(title)))];
}

// Token-level near match: same core noun plus a shared qualifier ("youth support worker" ~ "Youth Care Worker").
const filler=new Set('and of the for in to with at a an & senior sr junior jr lead i ii iii iv v 1 2 3 casual relief temporary temp term permanent contract seasonal part full time part-time full-time bilingual english french level entry new grad graduate trainee apprentice'.split(' '));
function core(title:string):string[] {
 const main=title.split(/\s[-–—|]\s|[(,/]/)[0];
 return normalizeTitle(main).replace(/[^a-z0-9' -]/g,' ').split(/[\s-]+/).filter(w=>w&&!filler.has(w)).map(w=>w.endsWith('s')&&w.length>4&&!w.endsWith('ss')?w.slice(0,-1):w);
}
export function similarTitle(jobTitle:string,wanted:string):boolean {
 const a=core(wanted),b=core(jobTitle);
 if(a.length<2||!b.length||a[a.length-1]!==b[b.length-1])return false;
 const rest=new Set(b.slice(0,-1));
 return a.slice(0,-1).some(w=>w.length>2&&rest.has(w));
}
