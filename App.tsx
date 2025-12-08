
import React, { useState, useEffect, useMemo } from 'react';
import { 
  Plus, Trash2, FlaskConical, Calculator, History, 
  Save, BarChart3, ChevronRight, Beaker, BrainCircuit, Atom, Scale, TestTube2, AlertCircle,
  LayoutGrid, Table as TableIcon, Filter, Search, Edit3, Factory, Microscope, Layers, TestTube,
  Settings, ArrowRightLeft, ArrowDown, Zap, Star, X, AlertTriangle, Tag, RefreshCw, RotateCcw
} from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, Label } from 'recharts';
import { Material, FunctionalGroupType, ReactionFamily, MaterialInput, CalculationResult, FunctionalGroup, IndustrialStandards, MixingMode, GelationModel, AdditiveMode, MaterialCategory } from './types';
import { lookupChemical } from './services/geminiService';
import { runFormulation, REACTION_MAP, detectReactionFamily, autoAssignRole } from './utils/chemistry';

// --- Types & Interfaces ---

interface CalculatorState {
  selectedMaterials: MaterialInput[];
  targetR: number;
  targetMass: number;
  gelModel: GelationModel;
  correctionFactor: number;
  manualFamily?: ReactionFamily; // Optional override for detected family
}

// --- Helper Components ---

const Header = ({ activeTab, setTab }: { activeTab: string, setTab: (t: string) => void }) => (
  <header className="bg-slate-900 text-white p-4 shadow-lg sticky top-0 z-50">
    <div className="max-w-7xl mx-auto flex items-center justify-between">
      <div className="flex items-center space-x-2">
        <FlaskConical className="h-6 w-6 text-teal-400" />
        <h1 className="text-xl font-bold tracking-tight">PolyLab<span className="text-teal-400">AI</span></h1>
      </div>
      <nav className="flex space-x-1 bg-slate-800 p-1 rounded-lg">
        {[
          { id: 'db', label: 'Materials', icon: Beaker },
          { id: 'calc', label: 'Worksheet', icon: Calculator },
          { id: 'log', label: 'Logbook', icon: History },
        ].map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={`flex items-center space-x-2 px-4 py-2 rounded-md transition-all ${
              activeTab === item.id 
                ? 'bg-teal-500 text-white shadow-md' 
                : 'text-slate-400 hover:text-white hover:bg-slate-700'
            }`}
          >
            <item.icon size={16} />
            <span className="hidden sm:inline text-sm font-medium">{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  </header>
);

// --- Modal Component for Material Selection ---
const MaterialPickerModal = ({ 
    isOpen, 
    onClose, 
    onSelect, 
    materials, 
    targetRole 
}: { 
    isOpen: boolean, 
    onClose: () => void, 
    onSelect: (m: Material) => void, 
    materials: Material[],
    targetRole: 'A' | 'B' | 'Additive' | 'Catalyst'
}) => {
    const [search, setSearch] = useState('');
    const [filter, setFilter] = useState('ALL');

    useEffect(() => {
        // Smart default filter based on role
        if (targetRole === 'A') setFilter('ALL'); 
        else if (targetRole === 'Catalyst') setFilter('CATALYST');
        else if (targetRole === 'Additive') setFilter('CATALYST');
        else setFilter('ALL');
    }, [targetRole, isOpen]);

    if (!isOpen) return null;

    const categories = [
        { id: 'ALL', label: 'All' },
        { id: 'FAVORITE', label: 'Favorites' },
        { id: FunctionalGroupType.EPOXY, label: 'Epoxy' },
        { id: 'AMINE', label: 'Amine' },
        { id: FunctionalGroupType.ACRYLATE, label: 'Acrylate' },
        { id: FunctionalGroupType.ANHYDRIDE, label: 'Anhydride' },
        { id: FunctionalGroupType.ISOCYANATE, label: 'Isocyanate' },
        { id: FunctionalGroupType.HYDROXYL, label: 'Polyol' },
        { id: FunctionalGroupType.CARBOXYL, label: 'Acid' },
        { id: 'CATALYST', label: 'Cat/Add' },
    ];

    const filtered = materials.filter(m => {
        const matchesSearch = m.name.toLowerCase().includes(search.toLowerCase());
        let matchesType = true;
        
        if (filter !== 'ALL') {
            if (filter === 'FAVORITE') {
                matchesType = !!m.isFavorite;
            } else if (filter === 'AMINE') {
                matchesType = m.groups.some(g => g.type === FunctionalGroupType.AMINE_PRIMARY || g.type === FunctionalGroupType.AMINE_SECONDARY);
            } else if (filter === 'CATALYST') {
                 // Check category field first
                 if (m.category === 'catalyst' || m.category === 'additive') {
                    matchesType = true;
                 } else {
                     // Fallback heuristic
                     const reactiveTypes = [
                       FunctionalGroupType.EPOXY, FunctionalGroupType.AMINE_PRIMARY, FunctionalGroupType.AMINE_SECONDARY,
                       FunctionalGroupType.ACRYLATE, FunctionalGroupType.ANHYDRIDE, FunctionalGroupType.ISOCYANATE, FunctionalGroupType.HYDROXYL,
                       FunctionalGroupType.THIOL, FunctionalGroupType.PHENOLIC, FunctionalGroupType.MALEIMIDE, FunctionalGroupType.CYANATE, FunctionalGroupType.SILANE,
                       FunctionalGroupType.CARBOXYL
                     ];
                     matchesType = !m.groups.some(g => reactiveTypes.includes(g.type)) || m.name.toLowerCase().includes('catalyst') || m.name.toLowerCase().includes('silica');
                 }
            } else {
                matchesType = m.groups.some(g => g.type === filter);
            }
        }
        return matchesSearch && matchesType;
    });

    return (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center backdrop-blur-sm p-4">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg max-h-[80vh] flex flex-col">
                <div className="p-4 border-b flex justify-between items-center bg-slate-50 rounded-t-xl">
                    <h3 className="font-bold text-slate-700">Add to {targetRole === 'A' ? 'Side A' : targetRole === 'B' ? 'Side B' : targetRole}</h3>
                    <button onClick={onClose}><X size={20} className="text-slate-400 hover:text-slate-600"/></button>
                </div>
                <div className="p-4 border-b space-y-3">
                     <div className="flex gap-2 overflow-x-auto pb-2 no-scrollbar">
                        {categories.map(c => (
                            <button 
                                key={c.id} 
                                onClick={() => setFilter(c.id)}
                                className={`px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap transition-colors flex items-center gap-1 ${filter === c.id ? 'bg-teal-100 text-teal-800' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
                            >
                                {c.id === 'FAVORITE' && <Star size={10} fill={filter === 'FAVORITE' ? "currentColor" : "none"} />}
                                {c.label}
                            </button>
                        ))}
                     </div>
                     <div className="relative">
                        <Search className="absolute left-3 top-2.5 text-slate-400" size={16}/>
                        <input 
                            className="w-full border rounded-lg pl-9 pr-4 py-2 text-sm focus:ring-2 focus:ring-teal-500 outline-none" 
                            placeholder="Search materials..."
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            autoFocus
                        />
                     </div>
                </div>
                <div className="flex-1 overflow-y-auto p-2">
                    {filtered.length === 0 ? (
                        <div className="text-center py-8 text-slate-400 italic text-sm">No materials found.</div>
                    ) : (
                        <div className="grid gap-2">
                            {filtered.map(m => (
                                <button 
                                    key={m.id}
                                    onClick={() => onSelect(m)}
                                    className="text-left p-3 rounded-lg border border-slate-100 hover:border-teal-300 hover:bg-teal-50 transition-all group flex justify-between items-center"
                                >
                                    <div>
                                        <div className="font-bold text-slate-800 text-sm group-hover:text-teal-700 flex items-center gap-1">
                                            {m.name}
                                            {m.isFavorite && <Star size={12} className="text-yellow-400" fill="currentColor"/>}
                                        </div>
                                        <div className="text-xs text-slate-500 flex items-center gap-1">
                                            {m.category === 'catalyst' && <span className="bg-yellow-100 text-yellow-800 px-1 rounded-[3px] font-bold text-[10px] uppercase">Cat</span>}
                                            {m.category === 'additive' && <span className="bg-slate-100 text-slate-600 px-1 rounded-[3px] font-bold text-[10px] uppercase">Add</span>}
                                            {m.supplier} • {m.groups.map(g => g.type.replace('_',' ')).join(', ')}
                                        </div>
                                    </div>
                                    {targetRole === 'A' || targetRole === 'B' ? (
                                       <div className="text-xs font-mono text-slate-400 bg-slate-50 px-2 py-1 rounded">
                                           {m.groups[0]?.count > 0 ? `f=${m.groups[0].count}` : ''}
                                       </div>
                                    ) : null}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

// --- Main Views ---

// 1. MATERIAL DATABASE VIEW
const MaterialsView = ({ materials, setMaterials }: { materials: Material[], setMaterials: React.Dispatch<React.SetStateAction<Material[]>> }) => {
  const [isEditing, setIsEditing] = useState(false);
  const [loadingAI, setLoadingAI] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('table');
  const [filterType, setFilterType] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  
  // Edit Modal State
  const [inputMode, setInputMode] = useState<'scientific' | 'industrial'>('scientific');
  const [indType, setIndType] = useState<'eew'|'ahew'|'acid'|'oh'|'nco'>('eew');
  const [indValue, setIndValue] = useState<number>(0);
  const [indFunc, setIndFunc] = useState<number>(2);

  const initialForm: Material = {
    id: '',
    name: '',
    batch: '',
    supplier: '',
    mw: 0,
    density: 1,
    purity_percent: 99,
    cost_per_kg: 0,
    groups: [{ type: FunctionalGroupType.EPOXY, count: 2 }],
    created_at: new Date().toISOString(),
    isFavorite: false,
    category: 'monomer'
  };
  const [formData, setFormData] = useState<Material>(initialForm);

  const handleSave = () => {
    const newMat = { ...formData, id: formData.id || crypto.randomUUID(), created_at: new Date().toISOString() };
    if (formData.id) {
      setMaterials(materials.map(m => m.id === formData.id ? newMat : m));
    } else {
      setMaterials([...materials, newMat]);
    }
    setIsEditing(false);
    setFormData(initialForm);
    setInputMode('scientific'); // reset
  };

  const toggleFavorite = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setMaterials(prev => prev.map(m => m.id === id ? { ...m, isFavorite: !m.isFavorite } : m));
  };

  const handleMagicFill = async () => {
    if (!formData.name) return;
    setLoadingAI(true);
    const aiData = await lookupChemical(formData.name);
    setLoadingAI(false);
    if (aiData) {
      setFormData(prev => ({ ...prev, ...aiData }));
    } else {
      alert("Could not retrieve data. Please enter manually.");
    }
  };

  const applyIndustrialParams = () => {
    let calculatedMw = 0;
    let groupType = FunctionalGroupType.OTHER;
    
    if (indType === 'eew') {
      calculatedMw = indValue * indFunc;
      groupType = FunctionalGroupType.EPOXY;
    } else if (indType === 'ahew') {
      calculatedMw = indValue * indFunc;
      groupType = FunctionalGroupType.AMINE_PRIMARY; 
    } else if (indType === 'acid') {
      if (indValue > 0) calculatedMw = (56100 * indFunc) / indValue;
      groupType = FunctionalGroupType.CARBOXYL;
    } else if (indType === 'oh') {
      if (indValue > 0) calculatedMw = (56100 * indFunc) / indValue;
      groupType = FunctionalGroupType.HYDROXYL;
    } else if (indType === 'nco') {
       if (indValue > 0) calculatedMw = (4200 * indFunc) / indValue;
       groupType = FunctionalGroupType.ISOCYANATE;
    }

    setFormData({
      ...formData,
      mw: parseFloat(calculatedMw.toFixed(2)),
      groups: [{ type: groupType, count: groupType === FunctionalGroupType.AMINE_PRIMARY ? indFunc / 2 : indFunc }],
      industrial_standards: {
        ...formData.industrial_standards,
        [indType === 'eew' ? 'eew' : 
         indType === 'ahew' ? 'ahew' : 
         indType === 'acid' ? 'acid_value' : 
         indType === 'oh' ? 'oh_value' : 'isocyanate_percent']: indValue
      }
    });
    setInputMode('scientific');
  };

  const addGroup = () => {
    setFormData({ ...formData, groups: [...formData.groups, { type: FunctionalGroupType.OTHER, count: 1 }] });
  };

  const removeGroup = (idx: number) => {
    setFormData({ ...formData, groups: formData.groups.filter((_, i) => i !== idx) });
  };

  // HELPER FOR GROUP DISPLAY
  const formatGroupLabel = (g: FunctionalGroup) => {
    const typeName = g.type.replace('_', ' ');
    if (g.type === FunctionalGroupType.AMINE_PRIMARY) {
        return (
            <span className="flex items-center gap-1">
                {typeName} 
                <span className="bg-indigo-100 text-indigo-700 px-1.5 rounded text-[10px] font-bold border border-indigo-200" title="Active Hydrogens">
                   {g.count} grp / {g.count * 2} H
                </span>
            </span>
        );
    }
    if (g.type === FunctionalGroupType.AMINE_SECONDARY) {
         return (
            <span className="flex items-center gap-1">
                {typeName} 
                <span className="bg-indigo-50 text-indigo-600 px-1.5 rounded text-[10px] font-bold border border-indigo-100" title="Active Hydrogens">
                   {g.count} H
                </span>
            </span>
        );
    }
    return (
        <span className="flex items-center gap-1">
            {typeName} 
            <span className="bg-slate-100 text-slate-600 px-1.5 rounded text-[10px] font-bold border border-slate-200">
               {g.count}
            </span>
        </span>
    );
  };

  const filterCategories = [
    { id: 'ALL', label: 'All' },
    { id: 'FAVORITE', label: 'Favorites' },
    { id: FunctionalGroupType.EPOXY, label: 'Epoxies' },
    { id: 'AMINE', label: 'Amines' },
    { id: FunctionalGroupType.ACRYLATE, label: 'Acrylates' },
    { id: FunctionalGroupType.ANHYDRIDE, label: 'Anhydrides' },
    { id: FunctionalGroupType.ISOCYANATE, label: 'Isocyanates' },
    { id: FunctionalGroupType.HYDROXYL, label: 'Polyols' },
    { id: FunctionalGroupType.CARBOXYL, label: 'Acids' },
    { id: 'CATALYST', label: 'Catalysts/Additives' },
  ];

  const filteredMaterials = materials.filter(m => {
    const matchesSearch = m.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          m.supplier.toLowerCase().includes(searchQuery.toLowerCase());
    let matchesType = true;
    if (filterType !== 'ALL') {
      if (filterType === 'FAVORITE') {
        matchesType = !!m.isFavorite;
      } else if (filterType === 'AMINE') {
        matchesType = m.groups.some(g => g.type === FunctionalGroupType.AMINE_PRIMARY || g.type === FunctionalGroupType.AMINE_SECONDARY);
      } else if (filterType === 'CATALYST') {
        if (m.category === 'catalyst' || m.category === 'additive') {
            matchesType = true;
        } else {
             // Fallback
             matchesType = !m.groups.some(g => [
                FunctionalGroupType.EPOXY, FunctionalGroupType.AMINE_PRIMARY, FunctionalGroupType.AMINE_SECONDARY,
                FunctionalGroupType.ACRYLATE, FunctionalGroupType.ANHYDRIDE, FunctionalGroupType.ISOCYANATE, FunctionalGroupType.HYDROXYL, FunctionalGroupType.CARBOXYL
             ].includes(g.type)) || m.name.toLowerCase().includes('catalyst') || m.name.toLowerCase().includes('silica');
        }
      } else {
        matchesType = m.groups.some(g => g.type === filterType);
      }
    }
    return matchesSearch && matchesType;
  });

  return (
    <div className="p-6 max-w-7xl mx-auto h-[calc(100vh-80px)] flex flex-col">
      <div className="flex flex-col gap-4 mb-6">
        <div className="flex justify-between items-center">
          <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-2">Chemical Inventory</h2>
          <div className="flex gap-2">
             <div className="bg-slate-100 p-1 rounded-lg flex border border-slate-200">
                <button onClick={() => setViewMode('table')} className={`p-2 rounded-md ${viewMode === 'table' ? 'bg-white text-teal-600 shadow-sm' : 'text-slate-400'}`}><TableIcon size={18} /></button>
                <button onClick={() => setViewMode('grid')} className={`p-2 rounded-md ${viewMode === 'grid' ? 'bg-white text-teal-600 shadow-sm' : 'text-slate-400'}`}><LayoutGrid size={18} /></button>
             </div>
             <button onClick={() => { setFormData(initialForm); setIsEditing(true); }} className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-lg flex items-center shadow-sm font-medium"><Plus size={18} className="mr-2" /> Add Reagent</button>
          </div>
        </div>
        <div className="flex flex-col md:flex-row justify-between items-center gap-4 bg-white p-3 rounded-xl border border-slate-200 shadow-sm">
           <div className="flex overflow-x-auto no-scrollbar gap-2 w-full md:w-auto pb-2 md:pb-0">
              {filterCategories.map(cat => (
                <button key={cat.id} onClick={() => setFilterType(cat.id)} className={`whitespace-nowrap px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${filterType === cat.id ? 'bg-teal-50 text-teal-700 border-teal-200' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'}`}>
                  {cat.label}
                  {cat.id === 'FAVORITE' && <Star size={12} className="inline ml-1 -mt-0.5" fill={filterType === 'FAVORITE' ? "currentColor" : "none"}/>}
                </button>
              ))}
           </div>
           <div className="relative w-full md:w-64">
              <Search className="absolute left-3 top-2.5 text-slate-400" size={16} />
              <input type="text" placeholder="Search reagents..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="pl-9 pr-4 py-2 w-full text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"/>
           </div>
        </div>
      </div>

      {isEditing && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto flex flex-col">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50">
              <h3 className="text-lg font-bold text-slate-800">{formData.id ? 'Edit' : 'New'} Material</h3>
              <button onClick={() => setIsEditing(false)} className="text-slate-400 hover:text-slate-600">X</button>
            </div>
            <div className="p-6 space-y-6 flex-1 overflow-y-auto">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="col-span-2 flex gap-2">
                  <div className="flex-1">
                    <label className="block text-xs font-semibold text-slate-500 uppercase mb-1">Name</label>
                    <input type="text" className="w-full border border-slate-300 rounded-md p-2 focus:ring-2 focus:ring-teal-500 outline-none" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} placeholder="e.g. Bisphenol A Diglycidyl Ether"/>
                  </div>
                  <div className="flex items-end">
                    <button onClick={handleMagicFill} disabled={loadingAI || !formData.name} className="bg-indigo-100 text-indigo-700 px-3 py-2 rounded-md hover:bg-indigo-200 disabled:opacity-50 flex items-center shadow-sm border border-indigo-200">
                      {loadingAI ? <span className="animate-spin mr-2">⏳</span> : <BrainCircuit size={18} className="mr-2" />} Magic Fill
                    </button>
                  </div>
                </div>
                <div><label className="block text-xs font-semibold text-slate-500 uppercase mb-1">Batch #</label><input type="text" className="w-full border border-slate-300 rounded-md p-2" value={formData.batch} onChange={e => setFormData({...formData, batch: e.target.value})} /></div>
                <div><label className="block text-xs font-semibold text-slate-500 uppercase mb-1">Supplier</label><input type="text" className="w-full border border-slate-300 rounded-md p-2" value={formData.supplier} onChange={e => setFormData({...formData, supplier: e.target.value})} /></div>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 uppercase mb-1">Classification</label>
                    <select 
                        className="w-full border border-slate-300 rounded-md p-2 bg-white"
                        value={formData.category || 'monomer'}
                        onChange={(e) => setFormData({...formData, category: e.target.value as MaterialCategory})}
                    >
                        <option value="monomer">Monomer / Reagent</option>
                        <option value="catalyst">Catalyst / Initiator</option>
                        <option value="additive">Additive / Filler</option>
                    </select>
                  </div>
              </div>

              <div className="flex bg-slate-100 p-1 rounded-lg border border-slate-200">
                <button onClick={() => setInputMode('scientific')} className={`flex-1 py-1.5 rounded-md text-sm font-semibold gap-2 flex items-center justify-center ${inputMode === 'scientific' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-500'}`}><Microscope size={16} /> Scientific Data (Mw)</button>
                <button onClick={() => setInputMode('industrial')} className={`flex-1 py-1.5 rounded-md text-sm font-semibold gap-2 flex items-center justify-center ${inputMode === 'industrial' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-500'}`}><Factory size={16} /> Industrial Params (EEW/Value)</button>
              </div>
              {inputMode === 'industrial' ? (
                <div className="bg-orange-50 border border-orange-100 rounded-lg p-4 space-y-4">
                   <div className="grid grid-cols-2 gap-4">
                      <div><label className="block text-xs font-semibold text-slate-500 uppercase mb-1">Type</label>
                        <select className="w-full border border-orange-200 rounded-md p-2 text-sm bg-white" value={indType} onChange={(e) => setIndType(e.target.value as any)}>
                          <option value="eew">Epoxy Eq Wt (EEW)</option><option value="ahew">Amine H Eq Wt (AHEW)</option><option value="acid">Acid Value</option><option value="oh">OH Value</option><option value="nco">NCO %</option>
                        </select>
                      </div>
                      <div><label className="block text-xs font-semibold text-slate-500 uppercase mb-1">Value</label><input type="number" className="w-full border border-orange-200 rounded-md p-2" value={indValue} onChange={(e) => setIndValue(parseFloat(e.target.value))} /></div>
                      <div><label className="block text-xs font-semibold text-slate-500 uppercase mb-1">Functionality (f)</label><input type="number" className="w-full border border-orange-200 rounded-md p-2" value={indFunc} onChange={(e) => setIndFunc(parseFloat(e.target.value))} /></div>
                      <div className="flex items-end"><button onClick={applyIndustrialParams} className="w-full bg-orange-500 hover:bg-orange-600 text-white font-bold py-2 rounded-md shadow-sm text-sm">Apply</button></div>
                   </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4 bg-slate-50 p-4 rounded-lg border border-slate-200">
                    <div><label className="block text-xs font-semibold text-slate-500 uppercase mb-1">Mw (g/mol)</label><input type="number" className="w-full border border-slate-300 rounded-md p-2" value={formData.mw} onChange={e => setFormData({...formData, mw: parseFloat(e.target.value)})} /></div>
                    <div><label className="block text-xs font-semibold text-slate-500 uppercase mb-1">Density</label><input type="number" step="0.01" className="w-full border border-slate-300 rounded-md p-2" value={formData.density} onChange={e => setFormData({...formData, density: parseFloat(e.target.value)})} /></div>
                    <div><label className="block text-xs font-semibold text-slate-500 uppercase mb-1">Purity (%)</label><input type="number" className="w-full border border-slate-300 rounded-md p-2" value={formData.purity_percent} onChange={e => setFormData({...formData, purity_percent: parseFloat(e.target.value)})} /></div>
                    <div><label className="block text-xs font-semibold text-slate-500 uppercase mb-1">Cost ($/kg)</label><input type="number" className="w-full border border-slate-300 rounded-md p-2" value={formData.cost_per_kg} onChange={e => setFormData({...formData, cost_per_kg: parseFloat(e.target.value)})} /></div>
                  </div>
                  
                  {/* Enhanced Functional Groups Input */}
                  <div className="bg-slate-50 p-4 rounded-lg border border-slate-200">
                    <div className="flex justify-between items-center mb-3">
                        <label className="block text-xs font-bold text-slate-500 uppercase">Functional Groups</label>
                        <button onClick={addGroup} className="text-xs flex items-center gap-1 text-teal-600 font-bold hover:text-teal-700 hover:bg-teal-50 px-2 py-1 rounded transition-colors">
                            <Plus size={14} /> Add Group
                        </button>
                    </div>
                    
                    {formData.groups.length > 0 && (
                        <div className="grid grid-cols-[1fr_80px_40px] gap-3 mb-2 px-1">
                            <div className="text-[10px] font-semibold text-slate-400 uppercase">Type</div>
                            <div className="text-[10px] font-semibold text-slate-400 uppercase">Count</div>
                            <div></div>
                        </div>
                    )}

                    {formData.groups.length === 0 && (
                        <div className="text-center py-4 text-slate-400 text-sm italic">
                            No functional groups defined.
                        </div>
                    )}

                    <div className="space-y-2">
                        {formData.groups.map((g, idx) => (
                            <div key={idx} className="grid grid-cols-[1fr_80px_40px] gap-3 items-center">
                                <select 
                                    className="w-full border border-slate-300 rounded-md p-2 text-sm bg-white focus:ring-2 focus:ring-teal-500 outline-none" 
                                    value={g.type} 
                                    onChange={e => { 
                                        const newGroups = [...formData.groups]; 
                                        newGroups[idx].type = e.target.value as FunctionalGroupType; 
                                        setFormData({...formData, groups: newGroups}); 
                                    }}
                                >
                                    {Object.values(FunctionalGroupType).map(t => (
                                        <option key={t} value={t}>{t.replace('_', ' ')}</option>
                                    ))}
                                </select>
                                <input 
                                    type="number" 
                                    step="0.1"
                                    className="w-full border border-slate-300 rounded-md p-2 text-sm focus:ring-2 focus:ring-teal-500 outline-none" 
                                    value={g.count} 
                                    onChange={e => { 
                                        const newGroups = [...formData.groups]; 
                                        newGroups[idx].count = parseFloat(e.target.value); 
                                        setFormData({...formData, groups: newGroups}); 
                                    }} 
                                />
                                <button 
                                    onClick={() => removeGroup(idx)} 
                                    className="text-slate-400 hover:text-red-500 p-1.5 rounded-full hover:bg-red-50 transition-colors flex justify-center"
                                >
                                    <Trash2 size={16} />
                                </button>
                            </div>
                        ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
            <div className="p-6 border-t border-slate-100 flex justify-end gap-3 bg-slate-50 rounded-b-xl">
              <button onClick={() => setIsEditing(false)} className="px-4 py-2 text-slate-600 hover:text-slate-800">Cancel</button>
              <button onClick={handleSave} className="px-6 py-2 bg-teal-600 text-white rounded-lg hover:bg-teal-700 shadow-sm font-medium">Save Material</button>
            </div>
          </div>
        </div>
      )}
      
      <div className="flex-1 overflow-y-auto bg-white rounded-xl shadow-sm border border-slate-200">
         {viewMode === 'table' ? (
           <table className="w-full text-sm text-left">
              <thead className="text-xs text-slate-500 uppercase bg-slate-50 sticky top-0 z-10">
                <tr><th className="px-6 py-3 border-b w-10"></th><th className="px-6 py-3 font-bold border-b">Name</th><th className="px-6 py-3 font-bold border-b">Category</th><th className="px-6 py-3 font-bold border-b text-right">Mw</th><th className="px-6 py-3 font-bold border-b">Active Groups</th><th className="px-6 py-3 font-bold border-b text-center">Actions</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMaterials.map(m => (
                  <tr key={m.id} className="hover:bg-slate-50 group">
                    <td className="px-6 py-3 text-center">
                        <button onClick={(e) => toggleFavorite(m.id, e)} className="text-yellow-400 hover:text-yellow-500 focus:outline-none">
                            <Star size={18} fill={m.isFavorite ? "currentColor" : "none"} />
                        </button>
                    </td>
                    <td className="px-6 py-3 font-medium text-slate-800">{m.name}</td>
                    <td className="px-6 py-3">
                         {m.category === 'catalyst' && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-yellow-100 text-yellow-800 uppercase"><Zap size={10}/> Catalyst</span>}
                         {m.category === 'additive' && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600 uppercase"><Layers size={10}/> Additive</span>}
                         {(!m.category || m.category === 'monomer') && <span className="text-xs text-slate-500">Monomer</span>}
                    </td>
                    <td className="px-6 py-3 text-right font-mono text-slate-600">{m.mw}</td>
                    <td className="px-6 py-3">
                        <div className="flex flex-wrap gap-1">
                            {m.groups.map((g, i) => (
                                <span key={i} className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-teal-50 text-teal-700 border border-teal-100 flex items-center gap-1">
                                    {formatGroupLabel(g)}
                                </span>
                            ))}
                        </div>
                    </td>
                    <td className="px-6 py-3 text-center"><button onClick={() => { setFormData(m); setIsEditing(true); }} className="text-blue-500 hover:underline mr-2 font-medium">Edit</button></td>
                  </tr>
                ))}
              </tbody>
           </table>
         ) : (
           <div className="p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
             {filteredMaterials.map(m => (
               <div key={m.id} className="border border-slate-200 rounded-xl p-4 hover:border-teal-400 hover:shadow-md transition-all bg-white relative group">
                  <div className="flex justify-between items-start mb-2">
                     <h3 className="font-bold text-slate-800 truncate pr-8" title={m.name}>{m.name}</h3>
                     <div className="flex gap-2">
                        <button onClick={(e) => toggleFavorite(m.id, e)} className="text-yellow-400 hover:text-yellow-500">
                           <Star size={16} fill={m.isFavorite ? "currentColor" : "none"} />
                        </button>
                        <button onClick={() => { setFormData(m); setIsEditing(true); }} className="text-slate-400 hover:text-teal-600"><Edit3 size={16}/></button>
                     </div>
                  </div>
                  <div className="text-xs text-slate-500 mb-4 flex items-center gap-2">
                    {m.category === 'catalyst' && <span className="bg-yellow-100 text-yellow-800 px-1.5 py-0.5 rounded font-bold text-[10px] uppercase">Cat</span>}
                    {m.category === 'additive' && <span className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-bold text-[10px] uppercase">Add</span>}
                    <span>{m.supplier} • {m.batch}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs mb-4">
                     <div className="bg-slate-50 p-2 rounded">
                        <div className="text-slate-400 uppercase text-[10px] font-bold">Mw</div>
                        <div className="font-mono">{m.mw}</div>
                     </div>
                     <div className="bg-slate-50 p-2 rounded">
                        <div className="text-slate-400 uppercase text-[10px] font-bold">Cost</div>
                        <div className="font-mono">${m.cost_per_kg}/kg</div>
                     </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                     {m.groups.map((g, i) => (
                       <span key={i} className="px-2 py-1 rounded-md text-xs bg-slate-100 text-slate-600 border border-slate-200">
                         {formatGroupLabel(g)}
                       </span>
                     ))}
                  </div>
               </div>
             ))}
           </div>
         )}
      </div>
    </div>
  );
};

// 2. CALCULATOR VIEW
const CalculatorView = ({ 
    materials, 
    saveCalculation,
    calcState,
    setCalcState
}: { 
    materials: Material[], 
    saveCalculation: (c: CalculationResult) => void,
    calcState: CalculatorState,
    setCalcState: React.Dispatch<React.SetStateAction<CalculatorState>>
}) => {
  const { selectedMaterials, targetR, targetMass, gelModel, correctionFactor, manualFamily } = calcState;
  
  // State for the new modal
  const [modalOpen, setModalOpen] = useState(false);
  const [addRole, setAddRole] = useState<'A' | 'B' | 'Additive' | 'Catalyst'>('A');

  const updateState = (updates: Partial<CalculatorState>) => setCalcState(prev => ({ ...prev, ...updates }));

  // 1. SYNCHRONOUS DERIVED STATE (No Effects)
  // Calculate family immediately based on current materials
  const detectedFamily = useMemo(() => {
     if (manualFamily) return manualFamily;
     if (selectedMaterials.length === 0) return ReactionFamily.AMINE_EPOXY;
     return detectReactionFamily(selectedMaterials);
  }, [selectedMaterials, manualFamily]);

  // 2. SYNCHRONOUS CALCULATION
  // Calculate result immediately based on current state
  const result = useMemo(() => {
     if (selectedMaterials.length === 0) return null;
     
     try {
       return runFormulation(
          detectedFamily, 
          selectedMaterials, 
          targetR, 
          targetMass, 
          gelModel, 
          correctionFactor
        );
     } catch (e) {
       console.error("Calculation Error:", e);
       return null;
     }
  }, [detectedFamily, selectedMaterials, targetR, targetMass, gelModel, correctionFactor]);

  // 3. ROLE AUTO-CORRECTION (Effect)
  // Ensures that if family changes (e.g. Epoxy -> Michael Addition), roles are updated if needed.
  // We use a check to prevent infinite loops.
  useEffect(() => {
    if (selectedMaterials.length > 0) {
      let hasChanges = false;
      const updatedMaterials = selectedMaterials.map(m => {
        if (m.manual_role_override) return m; // Respect user choices
        
        const bestGuessRole = autoAssignRole(m, detectedFamily);
        if (m.role !== bestGuessRole) {
            hasChanges = true;
            return { ...m, role: bestGuessRole };
        }
        return m;
      });
      
      if (hasChanges) {
        updateState({ selectedMaterials: updatedMaterials });
      }
    }
  }, [selectedMaterials.length, detectedFamily]); 
  // Note: We only trigger on length or family change to avoid fighting with the updateState call itself if properties change

  const addToCalc = (m: Material, targetRole?: 'A' | 'B' | 'Additive' | 'Catalyst') => {
    // Determine immediate role for the new item
    // If targetRole is set (from Add button), use it and set override=true.
    const tempAllMaterials = [...selectedMaterials, m]; 
    const nextFamily = manualFamily || detectReactionFamily(tempAllMaterials);
    
    const role = targetRole || autoAssignRole(m, nextFamily);
    
    const newItem: MaterialInput = { 
        ...m, 
        instanceId: crypto.randomUUID(), 
        role: role, 
        mix_ratio: 1, 
        manual_role_override: !!targetRole, 
        additive_mode: role === 'Catalyst' ? AdditiveMode.WEIGHT_PERCENT : AdditiveMode.PHR, 
        mixing_mode: 'mass_ratio',
        calculation_basis: 'scientific'
    };
    updateState({ selectedMaterials: [...selectedMaterials, newItem] });
    setModalOpen(false);
  };

  const removeFromCalc = (idx: number) => {
    updateState({ selectedMaterials: selectedMaterials.filter((_, i) => i !== idx) });
  };

  const updateItem = (idx: number, updates: Partial<MaterialInput>) => {
    const newItems = [...selectedMaterials];
    newItems[idx] = { ...newItems[idx], ...updates };
    updateState({ selectedMaterials: newItems });
  };

  const toggleRole = (idx: number, newRole: 'A' | 'B' | 'Additive' | 'Catalyst') => {
      updateItem(idx, { role: newRole, manual_role_override: true });
  };

  // Swap Batch logic
  const swapBatch = (idx: number, newBatchMaterial: Material) => {
      const current = selectedMaterials[idx];
      const updated: MaterialInput = {
          ...newBatchMaterial,
          instanceId: current.instanceId,
          role: current.role,
          manual_role_override: current.manual_role_override,
          mix_ratio: current.mix_ratio,
          mixing_mode: current.mixing_mode,
          additive_mode: current.additive_mode,
          calculation_basis: current.calculation_basis,
          functionality_override: current.functionality_override
      };
      
      const newItems = [...selectedMaterials];
      newItems[idx] = updated;
      updateState({ selectedMaterials: newItems });
  };

  const activeGroups = REACTION_MAP[detectedFamily];

  // Validation Checkers
  const isTargetMassInvalid = targetMass <= 0 || isNaN(targetMass);
  const isTargetRInvalid = targetR <= 0 || isNaN(targetR);

  const renderMaterialCard = (m: MaterialInput, idx: number) => {
    const currentMode = m.mixing_mode || 'mass_ratio';
    const isRatioInvalid = m.mix_ratio <= 0 || isNaN(m.mix_ratio);
    
    // Find result by instanceId
    const calcMatch = result?.results.find(r => r.instanceId === m.instanceId);
    const contribution = calcMatch?.contribution_percent || 0;

    // Check for other batches
    const siblingBatches = materials.filter(mat => mat.name === m.name && mat.id !== m.id);
    const hasBatches = siblingBatches.length > 0;
    
    // Check for industrial data
    const hasIndData = !!m.industrial_standards && Object.keys(m.industrial_standards).length > 0;
    const basis = m.calculation_basis || 'scientific';
    
    // Add visual warning if material contributes 0 functionality in its current role
    const isUseless = calcMatch && calcMatch.calculated_f === 0 && m.role !== 'Additive' && m.role !== 'Catalyst';
    
    const isFOverridden = m.functionality_override !== undefined && m.functionality_override >= 0;

    return (
      <div key={m.instanceId} className={`border rounded-lg p-3 transition-colors relative group ${isUseless ? 'border-red-300 bg-red-50' : 'border-slate-200 bg-white hover:border-teal-300'}`}>
         {isUseless && (
              <div className="absolute top-full left-0 right-0 z-20 bg-red-100 text-red-800 text-[10px] p-1 text-center font-bold shadow-sm rounded-b border-x border-b border-red-200">
                  ⚠️ 0 Active Groups in Side {m.role}
              </div>
          )}
         <button onClick={() => removeFromCalc(idx)} className="absolute top-2 right-2 text-slate-300 hover:text-red-500 z-10"><Trash2 size={14}/></button>
         
         <div className="pr-6 mb-2">
            <div className="font-bold text-slate-800 text-sm truncate" title={m.name}>{m.name}</div>
            
            {/* Batch Selector */}
            <div className="flex items-center gap-1 mt-0.5">
                <span className="text-[10px] text-slate-400">Batch:</span>
                {hasBatches ? (
                    <select 
                        className="text-[10px] border-none bg-slate-50 rounded px-1 py-0.5 text-slate-600 font-mono focus:ring-1 focus:ring-teal-500 cursor-pointer"
                        value={m.id}
                        onChange={(e) => {
                            const newMat = materials.find(mat => mat.id === e.target.value);
                            if (newMat) swapBatch(idx, newMat);
                        }}
                    >
                        <option value={m.id}>{m.batch}</option>
                        {siblingBatches.map(sib => (
                            <option key={sib.id} value={sib.id}>{sib.batch}</option>
                        ))}
                    </select>
                ) : (
                    <span className="text-[10px] font-mono text-slate-500">{m.batch}</span>
                )}
            </div>
         </div>
         
         {/* Basis Toggle */}
         <div className="flex bg-slate-100 p-0.5 rounded mb-2">
             <button 
                onClick={() => updateItem(idx, { calculation_basis: 'scientific' })}
                className={`flex-1 text-[9px] py-0.5 rounded text-center transition-colors ${basis === 'scientific' ? 'bg-white text-teal-700 font-bold shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}
             >
                Scientific (Mw)
             </button>
             <button 
                onClick={() => updateItem(idx, { calculation_basis: 'industrial' })}
                disabled={!hasIndData}
                className={`flex-1 text-[9px] py-0.5 rounded text-center transition-colors ${basis === 'industrial' ? 'bg-white text-orange-700 font-bold shadow-sm' : 'text-slate-400 hover:text-slate-600 disabled:opacity-50'}`}
                title={!hasIndData ? "No industrial params (EEW/AHEW) available" : "Use Titrated Values"}
             >
                Industrial
             </button>
         </div>
         
         {/* Properties Display */}
         <div className="grid grid-cols-3 gap-2 text-xs text-slate-600 bg-slate-50 p-2 rounded mb-2 items-center">
            <div><span className="block text-slate-400 text-[9px] uppercase">{basis === 'scientific' ? 'Mw' : 'Ref'}</span>{basis === 'scientific' ? m.mw : 'Titration'}</div>
            <div>
                <span className={`block text-[9px] uppercase ${basis === 'industrial' ? 'text-orange-600 font-bold' : 'text-slate-400'}`}>EEW/Eq</span>
                {calcMatch?.calculated_eew === Infinity ? '∞' : calcMatch?.calculated_eew?.toFixed(1) || '-'}
            </div>
            {/* Functionality Override Input */}
            <div className="relative">
                <span className="block text-slate-400 text-[9px] uppercase">f (eff)</span>
                <div className="flex items-center">
                    <input 
                        type="number"
                        step="0.1"
                        className={`w-full bg-transparent border-b border-dashed font-mono outline-none text-center ${isFOverridden ? 'text-orange-600 font-bold border-orange-300' : 'border-slate-300'}`}
                        value={isFOverridden ? m.functionality_override : (calcMatch?.calculated_f?.toFixed(1) || '')}
                        onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            updateItem(idx, { functionality_override: isNaN(val) ? undefined : val });
                        }}
                    />
                    {isFOverridden && (
                        <button 
                            onClick={() => updateItem(idx, { functionality_override: undefined })}
                            className="absolute -right-1 top-3 text-slate-400 hover:text-red-500"
                            title="Reset to calculated f"
                        >
                            <X size={10} />
                        </button>
                    )}
                </div>
            </div>
         </div>
         
         <div className="flex items-center gap-2 text-xs mb-2 relative">
            <span className="text-slate-500 font-semibold w-12 text-right">Ratio:</span>
            <input 
              type="number" 
              className={`flex-1 border rounded p-1 text-center font-mono font-bold text-teal-700 bg-teal-50/50 focus:bg-white focus:ring-1 outline-none ${isRatioInvalid ? 'border-red-500 ring-red-500 focus:ring-red-500' : 'border-slate-300 focus:ring-teal-500'}`}
              value={m.mix_ratio}
              onChange={(e) => updateItem(idx, { mix_ratio: parseFloat(e.target.value) })}
            />
            {isRatioInvalid && <div className="absolute top-full left-12 text-[9px] text-red-500 font-bold bg-white px-1 shadow-sm rounded z-20 mt-1 border border-red-100">Must be {'>'} 0</div>}
            <select 
               className="w-24 border rounded p-1 bg-white text-[10px] text-slate-600"
               value={currentMode}
               onChange={(e) => updateItem(idx, { mixing_mode: e.target.value as MixingMode })}
            >
               <option value="mass_ratio">Mass Parts</option>
               <option value="molar_ratio">Moles</option>
               <option value="volume_ratio">Vol Parts</option>
               <option value="equivalent_percent">Func. %</option>
            </select>
         </div>

         <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden flex">
            <div className="h-full bg-teal-400" style={{ width: `${contribution}%` }}></div>
         </div>
         <div className="flex justify-between text-[10px] text-slate-400 mt-1 mb-2">
            <span>Func. Contrib:</span>
            <span>{contribution.toFixed(1)}%</span>
         </div>

         <div className="flex gap-1 pt-2 border-t border-slate-50 opacity-100 transition-opacity">
            {m.role !== 'A' && (
                <button onClick={() => toggleRole(idx, 'A')} className="flex-1 text-[10px] py-1 bg-slate-100 hover:bg-blue-100 hover:text-blue-700 rounded text-slate-500 flex justify-center items-center gap-1" title="Move to Side A">
                    Move A
                </button>
            )}
            {m.role !== 'B' && (
                <button onClick={() => toggleRole(idx, 'B')} className="flex-1 text-[10px] py-1 bg-slate-100 hover:bg-teal-100 hover:text-teal-700 rounded text-slate-500 flex justify-center items-center gap-1" title="Move to Side B">
                     Move B
                </button>
            )}
            {m.role !== 'Additive' && (
                <button onClick={() => toggleRole(idx, 'Additive')} className="flex-1 text-[10px] py-1 bg-slate-100 hover:bg-slate-200 rounded text-slate-500 flex justify-center items-center gap-1" title="Move to Additives">
                     Addit.
                </button>
            )}
            {m.role !== 'Catalyst' && (
                <button onClick={() => toggleRole(idx, 'Catalyst')} className="flex-1 text-[10px] py-1 bg-slate-100 hover:bg-yellow-100 hover:text-yellow-700 rounded text-slate-500 flex justify-center items-center gap-1" title="Move to Catalysts">
                     Cat.
                </button>
            )}
         </div>
      </div>
    );
  };
  
  // New section render for Catalysts
  const renderCatalystSection = () => {
    const catalysts = selectedMaterials.filter(m => m.role === 'Catalyst');
    
    return (
       <div className="space-y-3 bg-slate-50/50 p-4 rounded-xl border border-slate-100 mt-4 md:mt-0 lg:col-span-3">
          <div className="flex justify-between items-center border-b pb-2 mb-2">
            <h3 className="text-xs font-bold text-slate-500 uppercase flex items-center gap-1">
                <Zap size={12} className="text-yellow-500"/> Catalysts / Initiators
            </h3>
            <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400 italic">Accelerators & Curing Agents</span>
                <button 
                  onClick={() => { setAddRole('Catalyst'); setModalOpen(true); }}
                  className="bg-yellow-100 hover:bg-yellow-200 text-yellow-800 text-xs px-2 py-1 rounded flex items-center gap-1 font-bold"
                >
                    <Plus size={12}/> Add
                </button>
            </div>
          </div>
          {catalysts.length === 0 && (
              <div className="text-center py-4 text-slate-400 text-xs italic">
                No catalysts added.
              </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
             {selectedMaterials.map((m, i) => {
                 if (m.role !== 'Catalyst') return null;
                 const isRatioInvalid = m.mix_ratio <= 0 || isNaN(m.mix_ratio);

                 return (
                     <div key={m.instanceId || m.id + i} className="border border-yellow-200 rounded-lg p-3 bg-yellow-50/30 relative">
                        <button onClick={() => removeFromCalc(i)} className="absolute top-2 right-2 text-slate-300 hover:text-red-500"><Trash2 size={14}/></button>
                        <div className="font-bold text-slate-800 text-sm mb-1">{m.name}</div>
                        <div className="flex flex-col gap-2">
                             <div className="flex items-center gap-2 text-xs relative">
                                <input 
                                    type="number" 
                                    className={`flex-1 border rounded p-1 text-center font-mono font-bold text-slate-700 outline-none ${isRatioInvalid ? 'border-red-500 ring-1 ring-red-500' : ''}`}
                                    value={m.mix_ratio}
                                    onChange={(e) => updateItem(i, { mix_ratio: parseFloat(e.target.value) })}
                                />
                                {isRatioInvalid && <div className="absolute top-full left-0 text-[9px] text-red-500 font-bold bg-white px-1 shadow-sm rounded z-20 mt-1 border border-red-100">Must be {'>'} 0</div>}
                                <select 
                                    className="w-32 border rounded p-1 bg-white text-[10px]"
                                    value={m.additive_mode || AdditiveMode.PHR}
                                    onChange={(e) => updateItem(i, { additive_mode: e.target.value as AdditiveMode })}
                                >
                                    <option value={AdditiveMode.PHR}>PHR (Mass)</option>
                                    <option value={AdditiveMode.WEIGHT_PERCENT}>Wt. %</option>
                                    <option value={AdditiveMode.MOL_PERCENT_GROUPS_TOTAL}>Mol % (vs Total Groups)</option>
                                    <option value={AdditiveMode.MOL_PERCENT_GROUPS_A}>Mol % (vs Side A Groups)</option>
                                    <option value={AdditiveMode.MOL_PERCENT_GROUPS_B}>Mol % (vs Side B Groups)</option>
                                    <option value={AdditiveMode.VOLUME_PERCENT}>Vol % (Total)</option>
                                </select>
                            </div>
                            <div className="flex gap-1 pt-1 border-t border-yellow-100">
                                <button onClick={() => toggleRole(i, 'A')} className="flex-1 text-[10px] py-1 bg-white hover:bg-slate-100 rounded text-slate-500">Set A</button>
                                <button onClick={() => toggleRole(i, 'B')} className="flex-1 text-[10px] py-1 bg-white hover:bg-slate-100 rounded text-slate-500">Set B</button>
                                <button onClick={() => toggleRole(i, 'Additive')} className="flex-1 text-[10px] py-1 bg-white hover:bg-slate-100 rounded text-slate-500">Addit.</button>
                            </div>
                        </div>
                     </div>
                 );
             })}
          </div>
       </div>
    );
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-8">
      
      {/* SECTION 1: THE REACTOR (Setup) */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
         <div className="bg-slate-50 px-6 py-4 border-b border-slate-200 flex justify-between items-center">
            <div>
              <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                <Atom className="text-teal-600"/> Reaction System Setup
              </h2>
              <p className="text-sm text-slate-500">Configure monomers and mix ratios.</p>
            </div>
            <div className="text-right flex items-center gap-2">
                <div className="text-xs font-bold text-slate-400 uppercase">Reaction Model</div>
                <div className="relative">
                  <select
                     className="appearance-none bg-teal-50 pl-3 pr-8 py-1 rounded-full border border-teal-100 text-teal-700 font-bold text-xs cursor-pointer focus:ring-2 focus:ring-teal-500 focus:outline-none"
                     value={manualFamily || ''}
                     onChange={(e) => updateState({ manualFamily: e.target.value ? e.target.value as ReactionFamily : undefined })}
                  >
                     <option value="">✨ Auto-Detect</option>
                     {Object.entries(REACTION_MAP).map(([key, val]) => (
                        <option key={key} value={key}>{val.name}</option>
                     ))}
                  </select>
                  <ChevronRight size={14} className="absolute right-2 top-1.5 text-teal-600 rotate-90 pointer-events-none"/>
                </div>
            </div>
         </div>
         
         {/* Warnings Display */}
         {result?.warnings && result.warnings.length > 0 && (
              <div className="bg-red-50 border-b border-red-100 text-red-700 px-6 py-3 flex items-start gap-3">
                  <AlertTriangle className="shrink-0 mt-0.5" size={18}/>
                  <div>
                      <h3 className="font-bold text-sm">Formulation Warning</h3>
                      <ul className="list-disc list-inside text-xs mt-1 space-y-0.5">
                          {result.warnings.map((w, i) => <li key={i}>{w}</li>)}
                      </ul>
                  </div>
              </div>
         )}

         <div className="p-6">
            <MaterialPickerModal 
                isOpen={modalOpen} 
                onClose={() => setModalOpen(false)} 
                materials={materials} 
                targetRole={addRole} 
                onSelect={(m) => addToCalc(m, addRole)} 
            />

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
               <div className="space-y-3 bg-slate-50/50 p-4 rounded-xl border border-slate-100">
                  <div className="flex justify-between items-center border-b pb-2 mb-2">
                    <h3 className="text-xs font-bold text-slate-500 uppercase">Side A ({activeGroups.A.map(g => g.replace('_',' ')).join(', ')})</h3>
                    <button 
                        onClick={() => { setAddRole('A'); setModalOpen(true); }}
                        className="bg-blue-100 hover:bg-blue-200 text-blue-800 text-xs px-2 py-1 rounded flex items-center gap-1 font-bold"
                    >
                        <Plus size={12}/> Add
                    </button>
                  </div>
                  {selectedMaterials.map((m, i) => m.role === 'A' ? renderMaterialCard(m, i) : null)}
                  {selectedMaterials.filter(m => m.role === 'A').length === 0 && <div className="text-center py-4 text-slate-300 text-xs italic">Empty</div>}
               </div>

               <div className="space-y-3 bg-slate-50/50 p-4 rounded-xl border border-slate-100">
                  <div className="flex justify-between items-center border-b pb-2 mb-2">
                    <h3 className="text-xs font-bold text-slate-500 uppercase">Side B ({activeGroups.B.map(g => g.replace('_',' ')).join(', ')})</h3>
                    <button 
                        onClick={() => { setAddRole('B'); setModalOpen(true); }}
                        className="bg-teal-100 hover:bg-teal-200 text-teal-800 text-xs px-2 py-1 rounded flex items-center gap-1 font-bold"
                    >
                        <Plus size={12}/> Add
                    </button>
                  </div>
                  {selectedMaterials.map((m, i) => m.role === 'B' ? renderMaterialCard(m, i) : null)}
                  {selectedMaterials.filter(m => m.role === 'B').length === 0 && <div className="text-center py-4 text-slate-300 text-xs italic">Empty</div>}
               </div>

               <div className="space-y-3 bg-slate-50/50 p-4 rounded-xl border border-slate-100">
                  <div className="flex justify-between items-center border-b pb-2 mb-2">
                    <div>
                        <h3 className="text-xs font-bold text-slate-500 uppercase">Additives</h3>
                        <span className="text-[10px] text-slate-400 italic block">Non-reactive</span>
                    </div>
                    <button 
                        onClick={() => { setAddRole('Additive'); setModalOpen(true); }}
                        className="bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs px-2 py-1 rounded flex items-center gap-1 font-bold"
                    >
                        <Plus size={12}/> Add
                    </button>
                  </div>
                  {selectedMaterials.map((m, i) => m.role === 'Additive' ? (
                     <div key={m.instanceId || m.id + i} className="border border-slate-200 rounded-lg p-3 bg-white relative">
                        <button onClick={() => removeFromCalc(i)} className="absolute top-2 right-2 text-slate-300 hover:text-red-500"><Trash2 size={14}/></button>
                        <div className="font-bold text-slate-800 text-sm mb-1">{m.name}</div>
                        <div className="flex items-center gap-2 text-xs mb-2 relative">
                          <input 
                            type="number" 
                            className={`flex-1 border rounded p-1 text-center font-mono font-bold text-slate-700 outline-none ${m.mix_ratio <= 0 || isNaN(m.mix_ratio) ? 'border-red-500 ring-1 ring-red-500' : ''}`}
                            value={m.mix_ratio}
                            onChange={(e) => updateItem(i, { mix_ratio: parseFloat(e.target.value) })}
                          />
                          {(m.mix_ratio <= 0 || isNaN(m.mix_ratio)) && <div className="absolute top-full left-0 text-[9px] text-red-500 font-bold bg-white px-1 shadow-sm rounded z-20 mt-1 border border-red-100">Must be {'>'} 0</div>}
                          <select 
                              className="w-20 border rounded p-1 bg-slate-50 text-[10px]"
                              value={m.additive_mode || AdditiveMode.PHR}
                              onChange={(e) => updateItem(i, { additive_mode: e.target.value as AdditiveMode })}
                          >
                              <option value={AdditiveMode.PHR}>PHR</option>
                              <option value={AdditiveMode.WEIGHT_PERCENT}>Wt. %</option>
                          </select>
                        </div>
                        <p className="text-[10px] text-slate-400 mb-2">
                            {m.additive_mode === AdditiveMode.WEIGHT_PERCENT 
                                ? "% of final total mass" 
                                : "Parts per Hundred Resin (A+B)"}
                        </p>
                        <div className="mt-2 pt-2 border-t border-slate-50 flex gap-1">
                           <button onClick={() => toggleRole(i, 'A')} className="flex-1 text-[10px] px-2 py-1 bg-slate-100 rounded hover:bg-slate-200">Set A</button>
                           <button onClick={() => toggleRole(i, 'B')} className="flex-1 text-[10px] px-2 py-1 bg-slate-100 rounded hover:bg-slate-200">Set B</button>
                           <button onClick={() => toggleRole(i, 'Catalyst')} className="flex-1 text-[10px] px-2 py-1 bg-slate-100 rounded hover:bg-yellow-100 hover:text-yellow-700">Set Cat.</button>
                        </div>
                     </div>
                  ) : null)}
                  {selectedMaterials.filter(m => m.role === 'Additive').length === 0 && (
                     <div className="text-center py-8 text-slate-400 text-xs italic">
                        No additives.
                     </div>
                  )}
               </div>

               {/* New Catalyst Section Rendered Here */}
               {renderCatalystSection()}
            </div>
         </div>
      </div>

      {/* SECTION 2: FORMULATION CONTROLS */}
      {selectedMaterials.length > 0 && (
         <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
            <h2 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
                <Scale className="text-teal-600"/> Conditions & Models
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 items-start">
               <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Target Stoichiometry (r)</label>
                  <div className="flex items-center gap-4">
                     <input 
                        type="range" min="0.5" max="1.5" step="0.01"
                        value={targetR}
                        onChange={(e) => updateState({ targetR: parseFloat(e.target.value) })}
                        className="flex-1 h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-teal-600"
                     />
                     <input 
                        type="number" 
                        value={targetR}
                        onChange={(e) => updateState({ targetR: parseFloat(e.target.value) })}
                        className={`w-20 border rounded p-2 text-center font-mono font-bold ${isTargetRInvalid ? 'border-red-500 ring-1 ring-red-500' : 'border-slate-300'}`}
                     />
                  </div>
                  {isTargetRInvalid && <p className="text-[10px] text-red-500 font-semibold mt-1 flex items-center gap-1"><AlertTriangle size={10}/> Stoichiometry must be positive</p>}
                  <p className="text-xs text-slate-500 mt-1">Ratio of Side A equivalents to Side B equivalents.</p>
               </div>
               
               <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Target Batch Mass (g)</label>
                  <input 
                    type="number" 
                    value={targetMass}
                    onChange={(e) => updateState({ targetMass: parseFloat(e.target.value) })}
                    className={`w-full border rounded p-2 font-mono ${isTargetMassInvalid ? 'border-red-500 ring-1 ring-red-500' : 'border-slate-300'}`}
                  />
                  {isTargetMassInvalid && <p className="text-[10px] text-red-500 font-semibold mt-1 flex items-center gap-1"><AlertTriangle size={10}/> Mass must be greater than 0</p>}
               </div>

               <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-2 flex items-center gap-1">
                     <Settings size={12}/> Gelation Model
                  </label>
                  <select 
                     value={gelModel} 
                     onChange={(e) => updateState({ gelModel: e.target.value as GelationModel })}
                     className="w-full border border-slate-300 rounded p-2 text-sm bg-white mb-2"
                  >
                     <option value={GelationModel.FLORY_STOCKMAYER}>Flory-Stockmayer (Statistical)</option>
                     <option value={GelationModel.CAROTHERS}>Carothers (Stoichiometric)</option>
                     <option value={GelationModel.CORRECTED}>Corrected (Steric/Chain-End)</option>
                  </select>
                  
                  {gelModel === GelationModel.CORRECTED && (
                    <div className="mt-2">
                        <div className="flex justify-between text-xs text-slate-500 mb-1">
                            <span>Non-ideality Factor</span>
                            <span className="font-mono font-bold">{correctionFactor}</span>
                        </div>
                        <input 
                           type="range" min="0.8" max="2.0" step="0.05"
                           value={correctionFactor}
                           onChange={(e) => updateState({ correctionFactor: parseFloat(e.target.value) })}
                           className="w-full h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-orange-500"
                        />
                        <p className="text-[10px] text-slate-400 mt-1">
                            {correctionFactor > 1 ? "Delaying gelation (Steric Hindrance)" : "Accelerating gelation (Side reactions)"}
                        </p>
                    </div>
                  )}
                  {gelModel === GelationModel.CAROTHERS && (
                      <p className="text-[10px] text-slate-400">
                         Upper-bound estimate assuming stoichiometric connectivity.
                      </p>
                  )}
               </div>
            </div>
         </div>
      )}

      {/* SECTION 3: WORKSHEET (Pedagogical View) */}
      {result && (
         <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="bg-slate-50 px-6 py-4 border-b border-slate-200">
               <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                 <TestTube2 className="text-teal-600"/> Formulation Worksheet
               </h2>
               <p className="text-xs text-slate-500">Calculated theoretical values based on target stoichiometry.</p>
            </div>
            <div className="overflow-x-auto">
               <table className="w-full text-sm text-left">
                  <thead className="bg-slate-100 text-slate-600 font-bold uppercase text-xs">
                     <tr>
                        <th className="px-6 py-3 border-b">Reagent</th>
                        <th className="px-6 py-3 border-b text-right">Mw (g/mol)</th>
                        <th className="px-6 py-3 border-b text-right">Target Mass (g)</th>
                        <th className="px-6 py-3 border-b text-right bg-blue-50/50">Mol Molecules</th>
                        <th className="px-6 py-3 border-b text-right bg-teal-50/50">Mol Groups</th>
                        <th className="px-6 py-3 border-b text-right">Vol (mL)</th>
                     </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                     {result.results.map((r, i) => (
                        <tr key={i} className="hover:bg-slate-50 transition-colors">
                           <td className="px-6 py-3 font-medium text-slate-800">
                              {r.name} <span className="text-xs text-slate-400 font-normal ml-1">({r.role})</span>
                           </td>
                           <td className="px-6 py-3 text-right text-slate-500">{r.mw}</td>
                           <td className="px-6 py-3 text-right font-mono font-bold text-slate-700 bg-slate-50">{r.calculated_mass?.toFixed(3)}</td>
                           <td className="px-6 py-3 text-right font-mono text-blue-600 bg-blue-50/30">{r.calculated_moles_molecules?.toFixed(4)}</td>
                           <td className="px-6 py-3 text-right font-mono text-teal-600 bg-teal-50/30">{r.calculated_moles_groups?.toFixed(4)}</td>
                           <td className="px-6 py-3 text-right text-slate-500">{r.calculated_vol?.toFixed(2)}</td>
                        </tr>
                     ))}
                     <tr className="bg-slate-50 font-bold border-t border-slate-200">
                        <td className="px-6 py-3">TOTAL</td>
                        <td className="px-6 py-3 text-right">-</td>
                        <td className="px-6 py-3 text-right">{result.summary.total_mass.toFixed(2)}</td>
                        <td className="px-6 py-3 text-right">-</td>
                        <td className="px-6 py-3 text-right">-</td>
                        <td className="px-6 py-3 text-right">-</td>
                     </tr>
                  </tbody>
               </table>
            </div>
         </div>
      )}

      {/* SECTION 4: NETWORK PHYSICS */}
      {result && result.summary.gel_point !== undefined && (
         <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
               <h2 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
                 <AlertCircle className="text-teal-600"/> Gelation Theory
               </h2>
               
               <div className="space-y-6">
                  <div className="flex items-center justify-between p-4 bg-teal-50 border border-teal-100 rounded-lg">
                     <div>
                        <div className="text-sm font-bold text-teal-900">Critical Gel Point (Pc)</div>
                        <div className="text-xs text-teal-600">Model: {gelModel === GelationModel.FLORY_STOCKMAYER ? 'Flory-Stockmayer' : gelModel === GelationModel.CAROTHERS ? 'Carothers' : 'Corrected'}</div>
                     </div>
                     <div className="text-3xl font-mono font-bold text-teal-700">
                        {result.summary.gel_point ? result.summary.gel_point.toFixed(3) : 'No Gel'}
                     </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                     <div className="p-4 border border-slate-100 rounded-lg">
                        <div className="text-xs text-slate-400 uppercase font-bold mb-1">Avg Functionality (A)</div>
                        <div className="text-2xl font-mono text-slate-700">{result.summary.avg_f_a.toFixed(2)}</div>
                        <div className="text-xs text-slate-400 mt-1">Weight Avg.</div>
                     </div>
                     <div className="p-4 border border-slate-100 rounded-lg">
                        <div className="text-xs text-slate-400 uppercase font-bold mb-1">Avg Functionality (B)</div>
                        <div className="text-2xl font-mono text-slate-700">{result.summary.avg_f_b.toFixed(2)}</div>
                        <div className="text-xs text-slate-400 mt-1">Weight Avg.</div>
                     </div>
                  </div>
                  
                  <button 
                    onClick={() => {
                        const calc: CalculationResult = {
                          id: crypto.randomUUID(),
                          name: `${detectedFamily} (r=${targetR})`,
                          reaction_family: detectedFamily,
                          target_r: targetR,
                          target_mass: targetMass,
                          total_cost: result.summary.total_cost,
                          gel_point: result.summary.gel_point,
                          gelation_model: gelModel,
                          model_correction_factor: correctionFactor,
                          avg_functionality_a: result.summary.avg_f_a,
                          avg_functionality_b: result.summary.avg_f_b,
                          materials_snapshot: result.results,
                          created_at: new Date().toISOString(),
                          chart_data: result.chartData
                        };
                        saveCalculation(calc);
                    }}
                    className="w-full bg-slate-900 text-white py-3 rounded-lg hover:bg-slate-800 flex justify-center items-center gap-2 transition-all"
                  >
                     <Save size={18}/> Log Experiment
                  </button>
               </div>
            </div>

            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6 flex flex-col">
               <h2 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
                 <BarChart3 className="text-teal-600"/> Sensitivity (Pc vs r)
               </h2>
               <div className="flex-1 min-h-[250px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={result.chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="r" label={{ value: 'Stoichiometric Ratio (r)', position: 'insideBottom', offset: -5, style: { fill: '#64748b' } }} tick={{fill: '#64748b'}}/>
                      <YAxis label={{ value: 'Gel Point (Pc)', angle: -90, position: 'insideLeft', style: { fill: '#64748b' } }} domain={[0, 1]} tick={{fill: '#64748b'}}/>
                      <Tooltip contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }} />
                      <ReferenceLine x={targetR} stroke="#f97316" strokeDasharray="3 3" />
                      <Line type="monotone" dataKey="pc" stroke="#0d9488" strokeWidth={3} dot={false} activeDot={{ r: 6 }} />
                    </LineChart>
                  </ResponsiveContainer>
               </div>
            </div>
         </div>
      )}
    </div>
  );
};

// 3. LOGBOOK VIEW
const LogbookView = ({ 
    savedCalculations, 
    deleteCalculation,
    loadCalculation
}: { 
    savedCalculations: CalculationResult[], 
    deleteCalculation: (id: string) => void,
    loadCalculation: (calc: CalculationResult) => void
}) => {
    return (
        <div className="p-6 max-w-7xl mx-auto h-[calc(100vh-80px)] flex flex-col">
            <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-2 mb-6">Experiment Log</h2>
            
            {savedCalculations.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-slate-400 bg-white rounded-xl border border-slate-200 border-dashed m-4">
                    <History size={48} className="mb-4 opacity-50"/>
                    <p className="text-lg font-medium">No experiments saved yet.</p>
                    <p className="text-sm">Run a formulation in the Worksheet tab and click "Log Experiment".</p>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 overflow-y-auto pb-4">
                    {savedCalculations.map((calc) => (
                        <div key={calc.id} className="bg-white rounded-xl shadow-sm border border-slate-200 p-5 hover:shadow-md transition-all group">
                            <div className="flex justify-between items-start mb-3">
                                <div>
                                    <h3 className="font-bold text-slate-800 text-lg">{calc.name}</h3>
                                    <div className="text-xs text-slate-400">{new Date(calc.created_at).toLocaleString()}</div>
                                </div>
                                <div className="bg-teal-50 text-teal-700 px-2 py-1 rounded text-xs font-bold uppercase tracking-wider border border-teal-100">
                                    {REACTION_MAP[calc.reaction_family]?.name || calc.reaction_family}
                                </div>
                            </div>
                            
                            <div className="grid grid-cols-2 gap-3 mb-4 text-sm">
                                <div className="bg-slate-50 p-2 rounded">
                                    <div className="text-[10px] text-slate-400 uppercase font-bold">Target r</div>
                                    <div className="font-mono font-bold text-slate-700">{calc.target_r}</div>
                                </div>
                                <div className="bg-slate-50 p-2 rounded">
                                    <div className="text-[10px] text-slate-400 uppercase font-bold">Gel Point</div>
                                    <div className="font-mono font-bold text-slate-700">{calc.gel_point ? calc.gel_point.toFixed(3) : 'No Gel'}</div>
                                </div>
                                <div className="bg-slate-50 p-2 rounded">
                                    <div className="text-[10px] text-slate-400 uppercase font-bold">Total Mass</div>
                                    <div className="font-mono font-bold text-slate-700">{calc.target_mass} g</div>
                                </div>
                                <div className="bg-slate-50 p-2 rounded">
                                    <div className="text-[10px] text-slate-400 uppercase font-bold">Cost</div>
                                    <div className="font-mono font-bold text-slate-700">${calc.total_cost.toFixed(2)}</div>
                                </div>
                            </div>
                            
                            <div className="flex flex-wrap gap-1 mb-4">
                                {calc.materials_snapshot.slice(0, 4).map((m, i) => (
                                    <span key={i} className="text-[10px] px-2 py-1 bg-slate-100 text-slate-500 rounded-full border border-slate-200">
                                        {m.name}
                                    </span>
                                ))}
                                {calc.materials_snapshot.length > 4 && (
                                    <span className="text-[10px] px-2 py-1 bg-slate-100 text-slate-400 rounded-full border border-slate-200">
                                        +{calc.materials_snapshot.length - 4} more
                                    </span>
                                )}
                            </div>
                            
                            <div className="flex gap-2 pt-3 border-t border-slate-50">
                                <button 
                                    onClick={() => loadCalculation(calc)}
                                    className="flex-1 bg-teal-600 hover:bg-teal-700 text-white py-2 rounded-lg text-sm font-bold flex items-center justify-center gap-2"
                                >
                                    <RotateCcw size={16}/> Load
                                </button>
                                <button 
                                    onClick={() => deleteCalculation(calc.id)}
                                    className="px-3 py-2 bg-red-50 text-red-600 hover:bg-red-100 rounded-lg transition-colors"
                                >
                                    <Trash2 size={18}/>
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

// --- Main App Component ---

const initialMaterials: Material[] = [
  { 
      id: '1', name: 'DGEBA (Epoxy)', batch: 'B001', supplier: 'Sigma', mw: 340.42, density: 1.16, purity_percent: 100, cost_per_kg: 25, 
      groups: [{ type: FunctionalGroupType.EPOXY, count: 2 }], created_at: new Date().toISOString(), category: 'monomer', industrial_standards: { eew: 188 } 
  },
  { 
      id: '2', name: 'Jeffamine D-230', batch: 'J23', supplier: 'Huntsman', mw: 230, density: 0.948, purity_percent: 100, cost_per_kg: 40, 
      groups: [{ type: FunctionalGroupType.AMINE_PRIMARY, count: 2 }], created_at: new Date().toISOString(), category: 'monomer', industrial_standards: { ahew: 60 } 
  },
  { 
      id: '3', name: 'IPDA', batch: 'IP-99', supplier: 'Evonik', mw: 170.3, density: 0.92, purity_percent: 99.5, cost_per_kg: 35, 
      groups: [{ type: FunctionalGroupType.AMINE_PRIMARY, count: 2 }], created_at: new Date().toISOString(), category: 'monomer', industrial_standards: { ahew: 42.6 } 
  },
  {
      id: '4', name: 'TMPTA (Acrylate)', batch: 'T-500', supplier: 'Sartomer', mw: 296.3, density: 1.1, purity_percent: 100, cost_per_kg: 18,
      groups: [{ type: FunctionalGroupType.ACRYLATE, count: 3 }], created_at: new Date().toISOString(), category: 'monomer'
  },
  {
      id: '5', name: 'HDDA (Acrylate)', batch: 'H-200', supplier: 'Allnex', mw: 226.3, density: 1.02, purity_percent: 98, cost_per_kg: 15,
      groups: [{ type: FunctionalGroupType.ACRYLATE, count: 2 }], created_at: new Date().toISOString(), category: 'monomer'
  },
  {
      id: '6', name: 'MHHPA (Anhydride)', batch: 'M-101', supplier: 'Dixie', mw: 168.19, density: 1.16, purity_percent: 99, cost_per_kg: 22,
      groups: [{ type: FunctionalGroupType.ANHYDRIDE, count: 1 }], created_at: new Date().toISOString(), category: 'monomer'
  },
  {
      id: '7', name: 'Adipic Acid', batch: 'AA-01', supplier: 'BASF', mw: 146.14, density: 1.36, purity_percent: 99.8, cost_per_kg: 5,
      groups: [{ type: FunctionalGroupType.CARBOXYL, count: 2 }], created_at: new Date().toISOString(), category: 'monomer', industrial_standards: { acid_value: 768 }
  },
  {
      id: 'cat1', name: '2-Ethyl-4-methylimidazole', batch: 'EMI-24', supplier: 'Shikoku', mw: 110.16, density: 0.98, purity_percent: 98, cost_per_kg: 85,
      groups: [], created_at: new Date().toISOString(), category: 'catalyst'
  },
  {
      id: 'cat2', name: 'DMP-30', batch: 'D30', supplier: 'Sigma', mw: 265.4, density: 0.97, purity_percent: 95, cost_per_kg: 60,
      groups: [], created_at: new Date().toISOString(), category: 'catalyst'
  },
  {
      id: 'add1', name: 'Fumed Silica', batch: 'FS-200', supplier: 'Cabot', mw: 60.08, density: 2.2, purity_percent: 99.8, cost_per_kg: 12,
      groups: [], created_at: new Date().toISOString(), category: 'additive'
  }
];

export default function App() {
  const [activeTab, setActiveTab] = useState('calc');
  
  // Persistent State
  const [materials, setMaterials] = useState<Material[]>(() => {
    const saved = localStorage.getItem('materials');
    return saved ? JSON.parse(saved) : initialMaterials;
  });

  const [savedCalculations, setSavedCalculations] = useState<CalculationResult[]>(() => {
    const saved = localStorage.getItem('calculations');
    return saved ? JSON.parse(saved) : [];
  });

  const [calcState, setCalcState] = useState<CalculatorState>(() => {
    const saved = localStorage.getItem('calcState');
    return saved ? JSON.parse(saved) : {
        selectedMaterials: [],
        targetR: 1.0,
        targetMass: 100,
        gelModel: GelationModel.FLORY_STOCKMAYER,
        correctionFactor: 1.0
    };
  });

  // Persistence Effects
  useEffect(() => localStorage.setItem('materials', JSON.stringify(materials)), [materials]);
  useEffect(() => localStorage.setItem('calculations', JSON.stringify(savedCalculations)), [savedCalculations]);
  useEffect(() => localStorage.setItem('calcState', JSON.stringify(calcState)), [calcState]);

  const saveCalculation = (calc: CalculationResult) => {
    setSavedCalculations([calc, ...savedCalculations]);
    setActiveTab('log');
  };

  const deleteCalculation = (id: string) => {
    setSavedCalculations(savedCalculations.filter(c => c.id !== id));
  };

  const loadCalculation = (calc: CalculationResult) => {
    setCalcState({
        selectedMaterials: calc.materials_snapshot,
        targetR: calc.target_r,
        targetMass: calc.target_mass,
        gelModel: calc.gelation_model,
        correctionFactor: calc.model_correction_factor || 1.0,
        manualFamily: calc.reaction_family // Load the family used in that calc
    });
    setActiveTab('calc');
  };

  return (
    <div className="min-h-screen flex flex-col font-sans text-slate-900 bg-slate-50/50">
      <Header activeTab={activeTab} setTab={setActiveTab} />
      
      <main className="flex-1 overflow-hidden">
        {activeTab === 'db' && <MaterialsView materials={materials} setMaterials={setMaterials} />}
        {activeTab === 'calc' && (
            <CalculatorView 
                materials={materials} 
                saveCalculation={saveCalculation}
                calcState={calcState}
                setCalcState={setCalcState}
            />
        )}
        {activeTab === 'log' && (
            <LogbookView 
                savedCalculations={savedCalculations} 
                deleteCalculation={deleteCalculation}
                loadCalculation={loadCalculation}
            />
        )}
      </main>
    </div>
  );
}
