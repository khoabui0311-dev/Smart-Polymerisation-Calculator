import { describe,it,expect } from 'vitest';
import { groupRegistry, type Chemical } from '../src/engine';
import { materialMatches,groupMaterialGrades } from '../src/ui/materialSearch';

const material=(id:string,extra:Partial<Chemical>={}):Chemical=>({
  id,name:'Glycidyl methacrylate',abbreviation:'GMA',kind:'small_molecule',category:'monomer',
  groups:[{group:'epoxide',count:1},{group:'methacrylate',count:1}],cas:'106-91-2',
  createdAt:'2026-01-01',updatedAt:'2026-01-01',revision:1,...extra
});
const reg=groupRegistry();
describe('Material browsing',()=>{
  it('finds multifunctional materials in every applicable group and their intersection',()=>{
    const c=material('a');
    for(const groups of [['epoxide'],['methacrylate'],['epoxide','methacrylate']]) expect(materialMatches(c,'',reg,'Monomer',groups)).toBe(true);
    expect(materialMatches(c,'',reg,'Monomer',['epoxide','hydroxyl'])).toBe(false);
    expect(materialMatches(c,'methacrylate epoxide',reg,'Monomer')).toBe(true);
  });
  it('searches supplier, lot, CAS and group labels together on the same record',()=>{
    const a=material('a',{supplier:'Supplier X',lot:'A23'});
    expect(materialMatches(a,'supplier a23 epoxide',reg,'Monomer')).toBe(true);
    expect(materialMatches(a,'106-91-2',reg,'Monomer')).toBe(true);
    expect(materialMatches(a,'a24 epoxide',reg,'Monomer')).toBe(false);
  });
  it('keeps AHEW-only records searchable without fabricating a primary amine group',()=>{
    const c=material('a',{groups:[],ahew:50});
    expect(materialMatches(c,'AHEW',reg,'Monomer')).toBe(true);
    expect(materialMatches(c,'',reg,'Monomer',['amine_primary'])).toBe(false);
  });
  it('groups only explicitly related lots and retains their exact record identities',()=>{
    const a=material('a',{lot:'A',purity:99}), b=material('b',{gradeId:'a',lot:'B',purity:95}), c=material('c',{supplier:'Another supplier'});
    const grades=groupMaterialGrades([a,b,c]);
    expect(grades.map(g=>g.records.map(r=>r.id))).toEqual([['a','b'],['c']]);
    expect(grades[0].records.map(r=>r.purity)).toEqual([99,95]);
    expect(groupMaterialGrades([b,c])[0].id).toBe('a');
  });
  it('scales to a 2,000-record catalogue without merging unrelated entries',()=>{
    const records=Array.from({length:2000},(_,i)=>material('m'+i,{lot:'LOT-'+i}));
    expect(groupMaterialGrades(records)).toHaveLength(2000);
    expect(records.filter(c=>materialMatches(c,'lot-1999 epoxide',reg,'Monomer'))).toHaveLength(1);
  });
});
