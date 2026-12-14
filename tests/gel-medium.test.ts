import { describe,it,expect } from 'vitest';
import { C, calculate, newFormulation, newLine, type Chemical } from '../src/engine';
import { buildSpec, detectSpec } from '../src/ui/specs';
import { emptyDatabase,validateDatabase } from '../src/storage/db';

const chem=(name:string,extra:Partial<Chemical>={}):Chemical=>({id:name,name,kind:'small_molecule',category:'additive',groups:[],revision:1,createdAt:'2026-01-01',updatedAt:'2026-01-01',...extra});
function fixture() {
  const f=newFormulation('Ionogel','none');
  const matrix=newLine(chem('Matrix',{category:'polymer'}),'polymer');
  const medium=newLine(chem('Ionic liquid',{category:'solvent'}),'solvent');
  medium.processingFate='retained_liquid';
  const dmf=newLine(chem('DMF',{category:'solvent'}),'solvent');
  f.lines=[matrix,medium,dmf];
  f.constraints=[C.fixedMass(matrix.id,10),buildSpec('retainedwt',medium.id,{value:40}).c!,C.batch('total',100/1.5)];
  return {f,matrix,medium,dmf};
}
describe('Explicit gel-medium mass balance',()=>{
  it('solves 40 wt% retained ionic liquid with processing solvent separately',()=>{
    const {f,medium}=fixture();
    const r=calculate(f);
    expect(r.solve.status).toBe('solved');
    expect(r.solve.masses![1]).toBeCloseTo(20/3,8);
    expect(r.solve.masses![2]).toBeCloseTo(50,8);
    const t=r.evaluation!.totals;
    expect(t.solids).toBeCloseTo(10,8);
    expect(t.solvent).toBeCloseTo(50,8);
    expect(t.retainedLiquid).toBeCloseTo(20/3,8);
    expect(t.retained).toBeCloseTo(50/3,8);
    expect(r.evaluation!.massBalance.ok).toBe(true);
    expect(detectSpec(f,medium.id).kind).toBe('retainedwt');
    expect(r.composition!.flatMap(s=>s.items).find(x=>x.key==='gelLiquidPct')?.value).toBeCloseTo(40,8);
  });
  it('counts only retained portion of a dispensed stock, not all stock mass',()=>{
    const {f,medium,dmf}=fixture();
    medium.stock={basis:'wt_percent',value:50,solventVolatile:true};
    const r=calculate(f);
    expect(r.solve.status).toBe('solved');
    expect(r.solve.masses![1]).toBeCloseTo(40/3,8);
    expect(r.evaluation!.totals.retainedLiquid).toBeCloseTo(20/3,8);
    expect(r.evaluation!.totals.solvent).toBeCloseTo(50,8);
    expect(r.evaluation!.lines.find(l=>l.lineId===dmf.id)!.mass).toBeCloseTo(130/3,8);
  });
  it('preserves legacy solvent behavior and allows the same library water record to remain in a hydrogel',()=>{
    const f=newFormulation('Water','none');
    const water=chem('Water',{category:'solvent',volatile:true});
    f.lines=[newLine(water),newLine(chem('Polymer',{category:'polymer'}),'polymer')];
    f.constraints=f.lines.map(l=>C.fixedMass(l.id,5));
    const legacy=calculate(f).evaluation!;
    expect(legacy.totals.solvent).toBe(5);
    expect(legacy.totals.retained).toBe(5);
    f.lines[0].processingFate='retained_liquid';
    const gel=calculate(f).evaluation!;
    expect(gel.totals.solvent).toBe(0);
    expect(gel.totals.retained).toBe(10);
    expect(gel.totals.solids).toBe(5);
    expect(water.volatile).toBe(true);
  });
  it('retains explicit fate in database backup and rejects malformed fate',()=>{
    const {f}=fixture();
    const db=emptyDatabase();
    db.formulations=[f];
    const parsed=validateDatabase(JSON.parse(JSON.stringify(db)));
    expect(parsed.ok).toBe(true);
    if(parsed.ok)expect(parsed.db.formulations[0].lines[1].processingFate).toBe('retained_liquid');
    const invalid=JSON.parse(JSON.stringify(db));
    invalid.formulations[0].lines[1].processingFate='unknown-fate';
    expect(validateDatabase(invalid).ok).toBe(false);
  });
  it('separates retained stock carrier from matrix in an explicitly configured gel line',()=>{
    const {f,medium}=fixture();
    medium.stock={basis:'wt_percent',value:50,solventVolatile:false};
    const r=calculate(f);
    expect(r.solve.status).toBe('solved');
    expect(r.evaluation!.totals.retainedLiquid).toBeCloseTo(20/3,8);
    expect(r.evaluation!.totals.solids).toBeCloseTo(10,8);
    expect(r.evaluation!.totals.solvent).toBeCloseTo(50,8);
  });
  it('rejects a percentage with zero actual final mass even when the linear system has full rank',()=>{
    const {f,matrix,medium,dmf}=fixture();
    f.constraints=[C.fixedMass(matrix.id,0),buildSpec('retainedwt',medium.id,{value:40}).c!,C.fixedMass(dmf.id,10)];
    const r=calculate(f);
    expect(r.solve.status).toBe('invalid');
    expect(r.diagnostics.some(d=>d.code==='zero-retained-reference')).toBe(true);
  });
  it('does not silently classify reactive materials as gel medium',()=>{
    const {f}=fixture();
    f.lines[1].role='reactive';
    const r=calculate(f);
    expect(r.solve.status).toBe('invalid');
    expect(r.diagnostics.some(d=>d.code==='invalid-material-fate')).toBe(true);
  });
});
