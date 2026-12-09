// Curated starting points. Each URL is a public careers page or job list that was checked by hand;
// being listed does not mean the employer partners with GazeRadar or that the page is machine-readable.
export type PackSource={name:string;url:string;note:string};
export type SourcePack={id:string;title:string;region:string;summary:string;sources:PackSource[]};
const GNB={name:'GNB — Open competitions',url:'https://ere.gnb.ca/competition.aspx?strIntraSort=t&strSort=d&strType=o',note:'Provincial public service, including education and social development.'};
export const sourcePacks:SourcePack[]=[
 {id:'nb-public',title:'New Brunswick public sector',region:'NB',summary:'Province, city and Crown employers around Fredericton.',sources:[
  GNB,
  {name:'City of Fredericton — jobs',url:'https://careerbeacon.com/en/employer/city-of-fredericton',note:'Municipal postings listed on CareerBeacon.'},
  {name:'NB Power — jobs',url:'https://www.careerbeacon.com/en/employer-showcase/nb-power',note:'Utility postings listed on CareerBeacon.'},
  {name:'UNB — staff postings',url:'https://www.unb.ca/hr/careers/support-staff.php',note:'University of New Brunswick support staff vacancies.'},
 ]},
 {id:'nb-health',title:'New Brunswick health care',region:'NB',summary:'Both regional health authorities.',sources:[
  {name:'Horizon Health Network — careers',url:'https://careers.horizonnb.ca/',note:'English-language regional health authority.'},
  {name:'Vitalité Health Network — careers',url:'https://vitalitenb.ca/en/careers',note:'French-language regional health authority; many roles need French.'},
 ]},
 {id:'nb-education',title:'New Brunswick education',region:'NB',summary:'School district, special education and university roles.',sources:[
  {name:'Anglophone West School District — jobs',url:'https://www.careerbeacon.com/en/employer/anglophone-west-school-district',note:'Teachers, educational assistants and support roles listed on CareerBeacon.'},
  {name:'APSEA — Education careers',url:'https://apseacareers.applytojobs.ca/',note:'Atlantic Provinces Special Education Authority job board.'},
  {name:'UNB — academic postings',url:'https://www.unb.ca/hr/careers/academic-opportunities/index.php',note:'Faculty and academic vacancies.'},
  GNB,
 ]},
 {id:'fredericton-community',title:'Fredericton youth & community services',region:'NB',summary:'Youth, behavioural and community support employers.',sources:[
  {name:'BBI — Youth support careers',url:'https://beyondbehaviouralintervention.ca/careers/',note:'Youth support and behavioural services.'},
  {name:'FRYS — Child and youth careers',url:'https://www.frysinc.com/careers',note:'Child and youth work in Fredericton.'},
  {name:'CareerBeacon — jobs in Fredericton',url:'https://www.careerbeacon.com/en/search/jobs-in-Fredericton_New-Brunswick',note:'Atlantic Canada job board; alerts use your keywords.'},
 ]},
];
