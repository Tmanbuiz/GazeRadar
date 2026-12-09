// Whole-word, case-insensitive phrase test shared by matching and place lookups.
const terms=new Map<string,RegExp>();
export function hasTerm(text:string, term:string):boolean {
 const t=term.toLowerCase().trim();if(!t)return false;
 let re=terms.get(t);if(!re){re=new RegExp(`(?<![\\p{L}\\p{N}])${t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}(?![\\p{L}\\p{N}])`,'iu');if(terms.size>=1000)terms.delete(terms.keys().next().value!);terms.set(t,re);}return re.test(text);
}
