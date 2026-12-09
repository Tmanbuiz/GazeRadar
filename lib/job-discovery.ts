import {validUrl,type Link} from './monitor.ts';

export const LINKED_JOB_LIMIT=3;
const ATS_HOSTS=['jobs.lever.co','jobs.eu.lever.co','boards.greenhouse.io','job-boards.greenhouse.io','jobs.ashbyhq.com','jobs.smartrecruiters.com','apply.workable.com'];
const ATS_SUFFIX=/\.(recruitee\.com|myworkdayjobs\.com|jobs\.personio\.(de|com))$/;
// Follow only direct posting links. Navigation, application forms and arbitrary
// off-site links never become jobs just because their anchor contains a title.
export function jobCandidates(links:Link[],base:string):string[]{
 const origin=new URL(base),seen=new Set<string>();
 for(const link of links){
  try{
   const u=new URL(validUrl(link.href));
   const ats=ATS_HOSTS.includes(u.hostname)||ATS_SUFFIX.test(u.hostname);
   const trusted=u.origin===origin.origin||/(^|\.)applytojobs\.ca$/.test(u.hostname)||ats;
   // Job Bank postings live at /jobsearch/jobposting/<id>; hosted ATS postings sit one level below the board.
   const direct=/\/(jobs?|positions?|postings?|vacancies|careers)\/[^/]+/i.test(u.pathname)||/JobDescription\.aspx/i.test(u.pathname)||/\/jobposting\/\d+/i.test(u.pathname)||ats&&u.pathname.split('/').filter(Boolean).length>=2;
   if(!trusted||!direct||/\/(apply|login|sign-?in)(\/|$)/i.test(u.pathname))continue;
   u.hash='';u.pathname=u.pathname.replace(/;jsessionid=[^/]*/gi,'');if(u.href!==origin.href)seen.add(u.href);
  }catch{}
 }
 return [...seen];
}
