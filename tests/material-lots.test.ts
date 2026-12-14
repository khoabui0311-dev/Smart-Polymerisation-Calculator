import { describe, expect, it } from 'vitest';
import { calculate, C, newFormulation, newLine, type Chemical } from '../src/engine';
import { newMaterialLot, materialGradeId } from '../src/engine/materialLots';
const t='2026-01-01';
const resin: Chemical = {id:'resin-1',name:'Commercial epoxy',kind:'mixture',category:'oligomer',supplier:'Supplier A',lot:'A1',purity:98.5,solidsContent:95,groups:[{group:'epoxide',ew:185,ewBasis:'as_supplied',ewSource:'Lot A1 CoA',count:2,countKind:'measured'}],mn:370,createdAt:t,updatedAt:t,revision:1};
const hardener: Chemical = {id:'hardener',name:'Commercial amine',kind:'mixture',category:'oligomer',groups:[],ahew:50,createdAt:t,updatedAt:t,revision:1};
const recipe=(c:Chemical)=>{const f=newFormulation('Lot test','epoxy_amine');f.lines=[newLine(c),newLine(hardener)];f.constraints=[C.batch('total',100),C.stoich(f.reactions[0].id,'B',1)];return f;};
describe('Independent material lots',()=>{
  it('copies grade identity but not batch measurements',()=>{
    const lot=newMaterialLot(resin,'resin-2',t);
    expect(materialGradeId(lot)).toBe(materialGradeId(resin));
    expect(lot.id).not.toBe(resin.id);
    expect(lot.lot).toBeUndefined();expect(lot.purity).toBeUndefined();expect(lot.solidsContent).toBeUndefined();expect(lot.mn).toBeUndefined();expect(lot.groups[0].ew).toBeUndefined();expect(lot.groups[0].count).toBeUndefined();
    expect(newMaterialLot(lot,'resin-3',t).gradeId).toBe(resin.id);
  });
  it('keeps old recipe snapshots and solves the new lot using its measured EW',()=>{
    const f1=recipe(resin);
    const lot={...newMaterialLot(resin,'resin-2',t),lot:'A2',purity:97.2,groups:[{group:'epoxide',ew:192,ewBasis:'as_supplied' as const}]};
    const f2=recipe(lot);
    expect(calculate(f1).solve.masses![0]).toBeCloseTo(100*185/235,6);
    expect(calculate(f2).solve.masses![0]).toBeCloseTo(100*192/242,6);
    lot.groups[0].ew=210;
    expect(f2.lines[0].chemical.groups[0].ew).toBe(192);
    expect(f1.lines[0].chemical.lot).toBe('A1');
    expect(f1.lines[0].chemical.purity).toBe(98.5);
  });
});
