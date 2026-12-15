import { describe,it,expect } from 'vitest';
import { chemicalsFromRows,chemicalsToRows,parseCSV } from '../src/io/chemicalsCsv';
import { toCSV } from '../src/io/export';
import { C,calculate } from '../src/engine';
import { add,chem,form } from './helpers';

const known=new Set(['epoxide','amine_primary']);
const resin=chem('Resin, lot "B7"',{
  kind:'oligomer',category:'oligomer',purity:90,solidsContent:80,
  groups:[{group:'epoxide',count:2,countKind:'measured',ew:190,ewBasis:'active',ewSource:'CoA'}],
  gradeId:'grade-1',lot:'B7',degreeOfFunctionalization:95,volatile:false,vocExempt:true,
  notes:'Line 1\nLine 2; café',costPerKg:0,
  defaultStock:{basis:'wt_percent',value:50,solventVolatile:false},
});
describe('D-1: versioned CSV material metadata',()=>{
  it('preserves the complete record and formulation result',()=>{
    const r=chemicalsFromRows(parseCSV(toCSV(chemicalsToRows([resin]))),known);
    expect(r.skipped).toEqual([]);
    expect(r.chemicals).toEqual([JSON.parse(JSON.stringify(resin))]);
    const hardenerMass=(material:typeof resin)=>{
      const f=form('epoxy_amine');
      const a=add(f,material,'reactive');
      add(f,chem('IPDA',{mw:170.3,groups:[{group:'amine_primary',count:2}]}),'reactive');
      f.constraints=[C.fixedMass(a.id,10),C.stoich(f.reactions[0].id,'B',1)];
      const result=calculate(f).solve;
      expect(result.status).toBe('solved');
      return result.masses![1];
    };
    expect(hardenerMass(r.chemicals[0])).toBeCloseTo(hardenerMass(resin),12);
  });
  it('rejects unknown version, corrupt payload, and preview edits',()=>{
    for(const field of ['version','payload','preview']){
      const rows=chemicalsToRows([resin]).map(row=>row.map(String));
      if(field==='version')rows[1][rows[0].indexOf('polylabMaterialVersion')]='99';
      if(field==='payload')rows[1][rows[0].indexOf('polylabMaterialJSON')]='{}';
      if(field==='preview')rows[1][rows[0].indexOf('purity')]='100';
      const r=chemicalsFromRows(rows,known);
      expect(r.chemicals).toEqual([]);
      expect(r.skipped).toHaveLength(1);
    }
  });
  it('does not silently accept duplicate IDs or unknown groups',()=>{
    const r=chemicalsFromRows(parseCSV(toCSV(chemicalsToRows([resin,resin]))),known);
    expect(r.chemicals).toHaveLength(1);expect(r.skipped.join(' ')).toMatch(/Duplicate/);
    const bad=chemicalsFromRows(parseCSV(toCSV(chemicalsToRows([resin]))),new Set());
    expect(bad.chemicals).toHaveLength(0);expect(bad.skipped.join(' ')).toMatch(/Unknown functional group/);
  });
  it('marks legacy inputs so UI can require explicit interpretation',()=>{
    expect(chemicalsFromRows(parseCSV('name,mw,groups\nOld,190,epoxide:2@190'),known).legacy).toBe(true);
  });
});
