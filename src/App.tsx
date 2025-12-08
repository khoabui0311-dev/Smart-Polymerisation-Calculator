
import React, { useState, useEffect, useMemo } from 'react';
import { 
  Plus, Trash2, FlaskConical, Calculator, History, 
  Save, BarChart3, ChevronRight, Beaker, BrainCircuit, Atom, Scale, TestTube2, AlertCircle,
  LayoutGrid, Table as TableIcon, Filter, Search, Edit3, Factory, Microscope, Layers, TestTube,
  Settings, ArrowRightLeft, ArrowDown, Zap, Star, X, AlertTriangle, Tag, RefreshCw, RotateCcw,
  CheckCircle2, Box, Beaker as BeakerIcon
} from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, Label } from 'recharts';
import { Material, FunctionalGroupType, ReactionFamily, MaterialInput, CalculationResult, FunctionalGroup, IndustrialStandards, MixingMode, GelationModel, AdditiveMode, MaterialCategory, ReactionModelConfig } from './types';
import { lookupChemical } from './services/geminiService';
import { runFormulation, REACTION_MAP, detectReactionFamily, autoAssignRole, getReactionConfig, REACTION_CONFIGS } from './utils/chemistry';

// --- Types & Interfaces ---

interface CalculatorState {
  selectedMaterials: MaterialInput[];
  targetR: number;
  targetMass: number;
  gelModel: GelationModel;
  correctionFactor: number;
  manualFamilyId?: string; // ID of the model (Enum string or Custom UUID)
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
            if (filter === 'FAVORITE') matchesType = !!m.isFavorite;
            else if (filter === 'AMINE') matchesType = m.groups.some(g => g.type === FunctionalGroupType.AMINE_PRIMARY || g.type === FunctionalGroupType.AMINE_SECONDARY);
            else if (filter === 'CATALYST') {
                 if (m.category === 'catalyst' || m.category === 'additive') matchesType = true;
                 else matchesType = !m.groups.some(g => [FunctionalGroupType.EPOXY, FunctionalGroupType.AMINE_PRIMARY, FunctionalGroupType.AMINE_SECONDARY].includes(g.type)) || m.name.toLowerCase().includes('catalyst');
            } else matchesType = m.groups.some(g => g.type === filter);
        }
        return matchesSearch && matchesType;
    });

    return (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center backdrop-blur-sm p-4">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg max-h-[80vh] flex flex-col">
                <div className="p-4 border-b flex justify-between items-center bg-slate-50 rounded-t-xl">
                    <h3 className="font-bold text-slate-700">Add to {targetRole}</h3>
                    <button onClick={onClose}><X size={20} className="text-slate-400 hover:text-slate-600"/></button>
                </div>
                <div className="p-4 border-b space-y-3">
                     <div className="flex gap-2 overflow-x-auto pb-2 no-scrollbar">
                        {categories.map(c => (
                            <button key={c.id} onClick={() => setFilter(c.id)} className={`px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap transition-colors flex items-center gap-1 ${filter === c.id ? 'bg-teal-100 text-teal-800' : 'bg-slate-100 text-slate-500'}`}>
                                {c.id === 'FAVORITE' && <Star size={10} fill={filter === 'FAVORITE' ? "currentColor" : "none"} />} {c.label}
                            </button>
                        ))}
                     </div>
                     <input className="w-full border rounded-lg px-4 py-2 text-sm" placeholder="Search..." value={search} onChange={e => setSearch(e.target.value)} autoFocus />
                </div>
                <div className="flex-1 overflow-y-auto p-2">
                    <div className="grid gap-2">
                        {filtered.map(m => (
                            <button key={m.id} onClick={() => onSelect(m)} className="text-left p-3 rounded-lg border border-slate-100 hover:border-teal-300 hover:bg-teal-50 transition-all">
                                <div className="font-bold text-slate-800 text-sm">{m.name}</div>
                                <div className="text-xs text-slate-500">{m.supplier} • {m.groups.map(g => g.type.replace('_',' ')).join(', ')}</div>
                            </button>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
};

// --- Create Custom Model Modal ---
const CreateModelModal = ({ isOpen, onClose, onSave }: { isOpen: boolean, onClose: () => void, onSave: (m: ReactionModelConfig) => void }) => {
    const [name, setName] = useState('');
    const [groupsA, setGroupsA] = useState<FunctionalGroupType[]>([]);
    const [groupsB, setGroupsB] = useState<FunctionalGroupType[]>([]);
    const [behavior, setBehavior] = useState<'step'|'chain'>('step');
    const [amineSites, setAmineSites] = useState<1|2>(2);

    if (!isOpen) return null;

    const toggleGroup = (list: FunctionalGroupType[], setList: any, type: FunctionalGroupType) => {
        if (list.includes(type)) setList(list.filter(t => t !== type));
        else setList([...list, type]);
    };

    const handleSave = () => {
        if (!name || groupsA.length === 0 || groupsB.length === 0) return;
        const newModel: ReactionModelConfig = {
            id: crypto.randomUUID(),
            name,
            activeGroups: { A: groupsA, B: groupsB },
            primaryAmineSites: amineSites,
            anhydrideSites: 1, // Defaulting for simplicity in custom models
            isChainGrowth: behavior === 'chain',
            isCustom: true
        };
        onSave(newModel);
        onClose();
        setName(''); setGroupsA([]); setGroupsB([]);
    };

    const groupOptions = Object.values(FunctionalGroupType).filter(t => t !== FunctionalGroupType.OTHER);

    return (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
            <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full p-6 max-h-[90vh] overflow-y-auto">
                <div className="flex justify-between items-center mb-4">
                    <h3 className="text-xl font-bold text-slate-800">Create Custom Reaction Model</h3>
                    <button onClick={onClose}><X className="text-slate-400 hover:text-slate-600"/></button>
                </div>
                
                <div className="space-y-6">
                    <div>
                        <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Model Name</label>
                        <input className="w-full border border-slate-300 p-2 rounded-lg" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. My Custom Chemistry"/>
                    </div>
                    
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                             <label className="block text-xs font-bold uppercase text-teal-600 mb-1">Side A (Reagents)</label>
                             <div className="h-32 overflow-y-auto border border-slate-200 rounded-lg p-2 text-xs space-y-1 bg-slate-50">
                                {groupOptions.map(g => (
                                    <label key={g} className="flex items-center gap-2 cursor-pointer hover:bg-slate-100 p-1 rounded">
                                        <input type="checkbox" checked={groupsA.includes(g)} onChange={() => toggleGroup(groupsA, setGroupsA, g)} className="accent-teal-600"/>
                                        {g.replace('_', ' ')}
                                    </label>
                                ))}
                             </div>
                        </div>
                        <div>
                             <label className="block text-xs font-bold uppercase text-blue-600 mb-1">Side B (Reagents)</label>
                             <div className="h-32 overflow-y-auto border border-slate-200 rounded-lg p-2 text-xs space-y-1 bg-slate-50">
                                {groupOptions.map(g => (
                                    <label key={g} className="flex items-center gap-2 cursor-pointer hover:bg-slate-100 p-1 rounded">
                                        <input type="checkbox" checked={groupsB.includes(g)} onChange={() => toggleGroup(groupsB, setGroupsB, g)} className="accent-blue-600"/>
                                        {g.replace('_', ' ')}
                                    </label>
                                ))}
                             </div>
                        </div>
                    </div>

                    <div className="space-y-3 bg-slate-50 p-4 rounded-lg border border-slate-200">
                        <label className="block text-xs font-bold uppercase text-slate-500">Reaction Physics</label>
                        <div className="flex gap-4">
                            <label className="flex items-center gap-2 text-sm cursor-pointer">
                                <input type="radio" name="behavior" checked={behavior === 'step'} onChange={() => setBehavior('step')} className="accent-teal-600"/>
                                <span>Step-Growth (Standard)</span>
                            </label>
                            <label className="flex items-center gap-2 text-sm cursor-pointer">
                                <input type="radio" name="behavior" checked={behavior === 'chain'} onChange={() => setBehavior('chain')} className="accent-teal-600"/>
                                <span>Chain-Growth / Radical</span>
                            </label>
                        </div>
                    </div>

                    <div className="space-y-3 bg-slate-50 p-4 rounded-lg border border-slate-200">
                        <label className="block text-xs font-bold uppercase text-slate-500">Amine Rules</label>
                        <div className="flex gap-4">
                            <label className="flex items-center gap-2 text-sm cursor-pointer">
                                <input type="radio" name="amine" checked={amineSites === 2} onChange={() => setAmineSites(2)} className="accent-teal-600"/>
                                <span>Primary Amine = 2 Sites (Epoxy)</span>
                            </label>
                            <label className="flex items-center gap-2 text-sm cursor-pointer">
                                <input type="radio" name="amine" checked={amineSites === 1} onChange={() => setAmineSites(1)} className="accent-teal-600"/>
                                <span>Primary Amine = 1 Site (Urea)</span>
                            </label>
                        </div>
                    </div>

                    <button 
                        onClick={handleSave} 
                        disabled={!name || groupsA.length === 0 || groupsB.length === 0}
                        className="w-full bg-teal-600 hover:bg-teal-700 disabled:opacity-50 disabled:cursor-not-allowed text-white py-2 rounded-lg font-bold shadow-sm"
                    >
                        Create Model
                    </button>
                </div>
            </div>
        </div>
    );
};

// --- Materials View ---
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
    id: '', name: '', batch: '', supplier: '', mw: 0, density: 1, purity_percent: 99, cost_per_kg: 0,
    groups: [{ type: FunctionalGroupType.EPOXY, count: 2 }], created_at: new Date().toISOString(), isFavorite: false, category: 'monomer'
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
    setInputMode('scientific'); 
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
    
    if (indType === 'eew') { calculatedMw = indValue * indFunc; groupType = FunctionalGroupType.EPOXY; } 
    else if (indType === 'ahew') { calculatedMw = indValue * indFunc; groupType = FunctionalGroupType.AMINE_PRIMARY; } 
    else if (indType === 'acid') { if (indValue > 0) calculatedMw = (56100 * indFunc) / indValue; groupType = FunctionalGroupType.CARBOXYL; } 
    else if (indType === 'oh') { if (indValue > 0) calculatedMw = (56100 * indFunc) / indValue; groupType = FunctionalGroupType.HYDROXYL; } 
    else if (indType === 'nco') { if (indValue > 0) calculatedMw = (4200 * indFunc) / indValue; groupType = FunctionalGroupType.ISOCYANATE; }

    setFormData({
      ...formData,
      mw: parseFloat(calculatedMw.toFixed(2)),
      groups: [{ type: groupType, count: groupType === FunctionalGroupType.AMINE_PRIMARY ? indFunc / 2 : indFunc }],
      industrial_standards: {
        ...formData.industrial_standards,
        [indType === 'eew' ? 'eew' : indType === 'ahew' ? 'ahew' : indType === 'acid' ? 'acid_value' : indType === 'oh' ? 'oh_value' : 'isocyanate_percent']: indValue
      }
    });
    setInputMode('scientific');
  };

  const addGroup = () => setFormData({ ...formData, groups: [...formData.groups, { type: FunctionalGroupType.OTHER, count: 1 }] });
  const removeGroup = (idx: number) => setFormData({ ...formData, groups: formData.groups.filter((_, i) => i !== idx) });

  const formatGroupLabel = (g: FunctionalGroup) => {
    const typeName = g.type.replace('_', ' ');
    if (g.type === FunctionalGroupType.AMINE_PRIMARY) {
        return <span className="flex items-center gap-1">{typeName} <span className="bg-indigo-100 text-indigo-700 px-1.5 rounded text-[10px] font-bold border border-indigo-200" title="Active Hydrogens">{g.count} grp / {g.count * 2} H</span></span>;
    }
    if (g.type === FunctionalGroupType.AMINE_SECONDARY) {
         return <span className="flex items-center gap-1">{typeName} <span className="bg-indigo-50 text-indigo-600 px-1.5 rounded text-[10px] font-bold border border-indigo-100" title="Active Hydrogens">{g.count} H</span></span>;
    }
    return <span className="flex items-center gap-1">{typeName} <span className="bg-slate-100 text-slate-600 px-1.5 rounded text-[10px] font-bold border border-slate-200">{g.count}</span></span>;
  };

  const filteredMaterials = materials.filter(m => {
    const matchesSearch = m.name.toLowerCase().includes(searchQuery.toLowerCase()) || m.supplier.toLowerCase().includes(searchQuery.toLowerCase());
    let matchesType = true;
    if (filterType !== 'ALL') {
      if (filterType === 'FAVORITE') matchesType = !!m.isFavorite;
      else if (filterType === 'AMINE') matchesType = m.groups.some(g => g.type === FunctionalGroupType.AMINE_PRIMARY || g.type === FunctionalGroupType.AMINE_SECONDARY);
      else if (filterType === 'CATALYST') {
        if (m.category === 'catalyst' || m.category === 'additive') matchesType = true;
        else matchesType = !m.groups.some(g => [FunctionalGroupType.EPOXY, FunctionalGroupType.AMINE_PRIMARY, FunctionalGroupType.AMINE_SECONDARY].includes(g.type)) || m.name.toLowerCase().includes('catalyst');
      } else matchesType = m.groups.some(g => g.type === filterType);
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
              {['ALL', 'FAVORITE', FunctionalGroupType.EPOXY, 'AMINE', FunctionalGroupType.ACRYLATE, 'CATALYST'].map(id => (
                <button key={id} onClick={() => setFilterType(id)} className={`whitespace-nowrap px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${filterType === id ? 'bg-teal-50 text-teal-700 border-teal-200' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'}`}>
                  {id.replace('_',' ')}
                  {id === 'FAVORITE' && <Star size={12} className="inline ml-1 -mt-0.5" fill={filterType === 'FAVORITE' ? "currentColor" : "none"}/>}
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
                  <div className="bg-slate-50 p-4 rounded-lg border border-slate-200">
                    <div className="flex justify-between items-center mb-3">
                        <label className="block text-xs font-bold text-slate-500 uppercase">Functional Groups</label>
                        <button onClick={addGroup} className="text-xs flex items-center gap-1 text-teal-600 font-bold hover:text-teal-700 hover:bg-teal-50 px-2 py-1 rounded transition-colors"><Plus size={14} /> Add Group</button>
                    </div>
                    {formData.groups.map((g, idx) => (
                        <div key={idx} className="grid grid-cols-[1fr_80px_40px] gap-3 items-center mb-2">
                            <select className="w-full border border-slate-300 rounded-md p-2 text-sm bg-white" value={g.type} onChange={e => { const newGroups = [...formData.groups]; newGroups[idx].type = e.target.value as FunctionalGroupType; setFormData({...formData, groups: newGroups}); }}>
                                {Object.values(FunctionalGroupType).map(t => <option key={t} value={t}>{t.replace('_', ' ')}</option>)}
                            </select>
                            <input type="number" step="0.1" className="w-full border border-slate-300 rounded-md p-2 text-sm" value={g.count} onChange={e => { const newGroups = [...formData.groups]; newGroups[idx].count = parseFloat(e.target.value); setFormData({...formData, groups: newGroups}); }} />
                            <button onClick={() => removeGroup(idx)} className="text-slate-400 hover:text-red-500 p-1.5 rounded-full hover:bg-red-50"><Trash2 size={16} /></button>
                        </div>
                    ))}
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
                    <td className="px-6 py-3 text-center"><button onClick={(e) => toggleFavorite(m.id, e)} className="text-yellow-400 hover:text-yellow-500"><Star size={18} fill={m.isFavorite ? "currentColor" : "none"} /></button></td>
                    <td className="px-6 py-3 font-medium text-slate-800">{m.name}</td>
                    <td className="px-6 py-3">
                         {m.category === 'catalyst' && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-yellow-100 text-yellow-800 uppercase"><Zap size={10}/> Catalyst</span>}
                         {m.category === 'additive' && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600 uppercase"><Layers size={10}/> Additive</span>}
                         {(!m.category || m.category === 'monomer') && <span className="text-xs text-slate-500">Monomer</span>}
                    </td>
                    <td className="px-6 py-3 text-right font-mono text-slate-600">{m.mw}</td>
                    <td className="px-6 py-3"><div className="flex flex-wrap gap-1">{m.groups.map((g, i) => <span key={i} className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-teal-50 text-teal-700 border border-teal-100 flex items-center gap-1">{formatGroupLabel(g)}</span>)}</div></td>
                    <td className="px-6 py-3 text-center"><button onClick={() => { setFormData(m); setIsEditing(true); }} className="text-blue-500 hover:underline mr-2 font-medium">Edit</button></td>
                  </tr>
                ))}
              </tbody>
           </table>
         ) : (
           <div className="p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
             {filteredMaterials.map(m => (
               <div key={m.id} className="border border-slate-200 rounded-xl p-4 hover:border-teal-400 hover:shadow-md transition-all bg-white relative group">
                  <div className="flex justify-between items-start mb-2"><h3 className="font-bold text-slate-800 truncate pr-8">{m.name}</h3><div className="flex gap-2"><button onClick={(e) => toggleFavorite(m.id, e)} className="text-yellow-400"><Star size={16} fill={m.isFavorite ? "currentColor" : "none"} /></button><button onClick={() => { setFormData(m); setIsEditing(true); }} className="text-slate-400 hover:text-teal-600"><Edit3 size={16}/></button></div></div>
                  <div className="text-xs text-slate-500 mb-4 flex items-center gap-2"><span>{m.supplier} • {m.batch}</span></div>
                  <div className="flex flex-wrap gap-1">{m.groups.map((g, i) => <span key={i} className="px-2 py-1 rounded-md text-xs bg-slate-100 text-slate-600 border border-slate-200">{formatGroupLabel(g)}</span>)}</div>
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
    setCalcState,
    customModels,
    onCreateModel
}: { 
    materials: Material[], 
    saveCalculation: (c: CalculationResult) => void,
    calcState: CalculatorState,
    setCalcState: React.Dispatch<React.SetStateAction<CalculatorState>>,
    customModels: ReactionModelConfig[],
    onCreateModel: () => void
}) => {
  const { selectedMaterials, targetR, targetMass, gelModel, correctionFactor, manualFamilyId } = calcState;
  
  const [modalOpen, setModalOpen] = useState(false);
  const [addRole, setAddRole] = useState<'A' | 'B' | 'Additive' | 'Catalyst'>('A');

  const updateState = (updates: Partial<CalculatorState>) => setCalcState(prev => ({ ...prev, ...updates }));

  // 1. DETERMINE CONFIG (Derived)
  const currentConfig = useMemo(() => {
     if (manualFamilyId) {
         return getReactionConfig(manualFamilyId, customModels);
     }
     if (selectedMaterials.length === 0) return REACTION_CONFIGS[ReactionFamily.AMINE_EPOXY];
     const detectedEnum = detectReactionFamily(selectedMaterials);
     return REACTION_CONFIGS[detectedEnum];
  }, [selectedMaterials, manualFamilyId, customModels]);

  // 2. CALCULATE (Derived)
  const result = useMemo(() => {
     if (selectedMaterials.length === 0) return null;
     try {
       return runFormulation(
          currentConfig, 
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
  }, [currentConfig, selectedMaterials, targetR, targetMass, gelModel, correctionFactor]);

  // 3. AUTO-ASSIGN ROLES
  useEffect(() => {
    if (selectedMaterials.length > 0) {
      let hasChanges = false;
      const updatedMaterials = selectedMaterials.map(m => {
        if (m.manual_role_override) return m; 
        const bestGuessRole = autoAssignRole(m, currentConfig);
        if (m.role !== bestGuessRole) {
            hasChanges = true;
            return { ...m, role: bestGuessRole };
        }
        return m;
      });
      if (hasChanges) updateState({ selectedMaterials: updatedMaterials });
    }
  }, [selectedMaterials.length, currentConfig.id]); 

  const addToCalc = (m: Material, targetRole?: 'A' | 'B' | 'Additive' | 'Catalyst') => {
    const role = targetRole || autoAssignRole(m, currentConfig);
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

  const activeGroups = currentConfig.activeGroups;

  const renderMaterialCard = (m: MaterialInput, idx: number) => {
    const calcMatch = result?.results.find(r => r.instanceId === m.instanceId);
    const contribution = calcMatch?.contribution_percent || 0;
    const hasIndData = !!m.industrial_standards && Object.keys(m.industrial_standards).length > 0;
    const isFOverridden = m.functionality_override !== undefined && m.functionality_override >= 0;

    return (
      <div key={m.instanceId} className="border border-slate-200 rounded-lg p-3 bg-white hover:border-teal-300 relative group">
         <button onClick={() => removeFromCalc(idx)} className="absolute top-2 right-2 text-slate-300 hover:text-red-500 z-10"><Trash2 size={14}/></button>
         <div className="pr-6 mb-2">
            <div className="font-bold text-slate-800 text-sm truncate">{m.name}</div>
            <div className="text-[10px] font-mono text-slate-500">{m.batch}</div>
         </div>
         
         <div className="flex bg-slate-100 p-0.5 rounded mb-2">
             <button onClick={() => updateItem(idx, { calculation_basis: 'scientific' })} className={`flex-1 text-[9px] py-0.5 rounded ${m.calculation_basis === 'scientific' ? 'bg-white shadow text-teal-700' : 'text-slate-400'}`}>Scientific</button>
             <button onClick={() => updateItem(idx, { calculation_basis: 'industrial' })} disabled={!hasIndData} className={`flex-1 text-[9px] py-0.5 rounded ${m.calculation_basis === 'industrial' ? 'bg-white shadow text-orange-700' : 'text-slate-400'}`}>Industrial</button>
         </div>
         
         <div className="grid grid-cols-3 gap-2 text-xs text-slate-600 bg-slate-50 p-2 rounded mb-2 items-center">
            <div><span className="block text-slate-400 text-[9px] uppercase">Mw</span>{m.mw}</div>
            <div><span className="block text-slate-400 text-[9px] uppercase">Eq Wt</span>{calcMatch?.calculated_eew?.toFixed(1) || '-'}</div>
            <div className="relative">
                <span className="block text-slate-400 text-[9px] uppercase">f (eff)</span>
                <input 
                    type="number" step="0.1"
                    className={`w-full bg-transparent border-b border-dashed font-mono text-center outline-none ${isFOverridden ? 'text-orange-600 font-bold border-orange-300' : 'border-slate-300'}`}
                    value={isFOverridden ? m.functionality_override : (calcMatch?.calculated_f?.toFixed(1) || '')}
                    onChange={(e) => { const val = parseFloat(e.target.value); updateItem(idx, { functionality_override: isNaN(val) ? undefined : val }); }}
                />
            </div>
         </div>
         
         <div className="flex items-center gap-2 text-xs mb-2 relative">
            <input type="number" className="flex-1 border rounded p-1 text-center font-mono font-bold text-teal-700 bg-teal-50" value={m.mix_ratio} onChange={(e) => updateItem(idx, { mix_ratio: parseFloat(e.target.value) })}/>
            <select className="w-24 border rounded p-1 bg-white text-[10px]" value={m.mixing_mode} onChange={(e) => updateItem(idx, { mixing_mode: e.target.value as MixingMode })}><option value="mass_ratio">Mass</option><option value="molar_ratio">Moles</option><option value="equivalent_percent">Func %</option></select>
         </div>

         <div className="w-full h-1 bg-slate-100 rounded-full overflow-hidden flex"><div className="h-full bg-teal-400" style={{ width: `${contribution}%` }}></div></div>
         
         <div className="flex gap-1 pt-2 border-t border-slate-50 opacity-0 group-hover:opacity-100 transition-opacity">
            <button onClick={() => toggleRole(idx, 'A')} className="flex-1 text-[10px] py-1 bg-slate-100 hover:bg-blue-100 rounded">A</button>
            <button onClick={() => toggleRole(idx, 'B')} className="flex-1 text-[10px] py-1 bg-slate-100 hover:bg-teal-100 rounded">B</button>
            <button onClick={() => toggleRole(idx, 'Catalyst')} className="flex-1 text-[10px] py-1 bg-slate-100 hover:bg-yellow-100 rounded">Cat</button>
         </div>
      </div>
    );
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-8">
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
         <div className="bg-slate-50 px-6 py-4 border-b border-slate-200 flex justify-between items-center">
            <div><h2 className="text-lg font-bold text-slate-800 flex items-center gap-2"><Atom className="text-teal-600"/> Reaction System</h2></div>
            <div className="text-right flex items-center gap-2">
                <div className="text-xs font-bold text-slate-400 uppercase hidden sm:block">Reaction Model</div>
                <div className="flex items-center gap-2">
                    <div className="relative group">
                      <select
                         className="appearance-none bg-teal-50 pl-3 pr-8 py-1 rounded-full border border-teal-100 text-teal-700 font-bold text-xs cursor-pointer focus:ring-2 focus:ring-teal-500 outline-none"
                         value={manualFamilyId || ''}
                         onChange={(e) => {
                             if(e.target.value === 'CREATE_NEW') onCreateModel();
                             else updateState({ manualFamilyId: e.target.value || undefined });
                         }}
                      >
                         <option value="">✨ Auto-Detect</option>
                         <optgroup label="Standard Models">
                            {Object.values(REACTION_CONFIGS).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                         </optgroup>
                         {customModels.length > 0 && (
                             <optgroup label="Custom Models">
                                 {customModels.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                             </optgroup>
                         )}
                         <option value="CREATE_NEW">+ Create Custom Model...</option>
                      </select>
                      <ChevronRight size={14} className="absolute right-2 top-1.5 text-teal-600 rotate-90 pointer-events-none"/>
                    </div>
                    <button 
                        onClick={onCreateModel}
                        className="bg-white border border-slate-200 text-slate-500 hover:text-teal-600 hover:border-teal-300 p-1.5 rounded-lg transition-all shadow-sm"
                        title="Create New Reaction Model"
                    >
                        <Plus size={16} />
                    </button>
                </div>
            </div>
         </div>
         
         <div className="p-6">
            <MaterialPickerModal isOpen={modalOpen} onClose={() => setModalOpen(false)} materials={materials} targetRole={addRole} onSelect={(m) => addToCalc(m, addRole)} />
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
               <div className="space-y-3 bg-slate-50/50 p-4 rounded-xl border border-slate-100">
                  <div className="flex justify-between items-center border-b pb-2 mb-2"><h3 className="text-xs font-bold text-slate-500 uppercase">Side A ({activeGroups.A.join(', ').replace(/_/g,' ')})</h3><button onClick={() => { setAddRole('A'); setModalOpen(true); }} className="bg-blue-100 text-blue-800 text-xs px-2 py-1 rounded font-bold">+ Add</button></div>
                  {selectedMaterials.map((m, i) => m.role === 'A' ? renderMaterialCard(m, i) : null)}
               </div>
               <div className="space-y-3 bg-slate-50/50 p-4 rounded-xl border border-slate-100">
                  <div className="flex justify-between items-center border-b pb-2 mb-2"><h3 className="text-xs font-bold text-slate-500 uppercase">Side B ({activeGroups.B.join(', ').replace(/_/g,' ')})</h3><button onClick={() => { setAddRole('B'); setModalOpen(true); }} className="bg-teal-100 text-teal-800 text-xs px-2 py-1 rounded font-bold">+ Add</button></div>
                  {selectedMaterials.map((m, i) => m.role === 'B' ? renderMaterialCard(m, i) : null)}
               </div>
               <div className="space-y-3 bg-slate-50/50 p-4 rounded-xl border border-slate-100">
                  <div className="flex justify-between items-center border-b pb-2 mb-2"><h3 className="text-xs font-bold text-slate-500 uppercase">Additives/Catalysts</h3><button onClick={() => { setAddRole('Catalyst'); setModalOpen(true); }} className="bg-yellow-100 text-yellow-800 text-xs px-2 py-1 rounded font-bold">+ Add</button></div>
                  {selectedMaterials.map((m, i) => (m.role === 'Catalyst' || m.role === 'Additive') ? renderMaterialCard(m, i) : null)}
               </div>
            </div>
         </div>
      </div>

      {result && (
         <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
            <h2 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2"><Scale className="text-teal-600"/> Conditions & Results</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 mb-6">
               <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Target Stoichiometry (r)</label>
                  <input type="number" step="0.05" value={targetR} onChange={(e) => updateState({ targetR: parseFloat(e.target.value) })} className="w-20 border rounded p-2 text-center font-mono font-bold"/>
               </div>
               <div className="bg-teal-50 p-4 rounded border border-teal-100">
                   <div className="text-sm font-bold text-teal-900">Critical Gel Point (Pc)</div>
                   <div className="text-3xl font-mono font-bold text-teal-700">{result.summary.gel_point ? result.summary.gel_point.toFixed(3) : 'No Gel'}</div>
               </div>
            </div>
            {/* Chart */}
            <div className="h-64 w-full">
               <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={result.chartData}>
                      <CartesianGrid strokeDasharray="3 3"/>
                      <XAxis dataKey="r" label={{ value: 'r', position: 'insideBottom', offset: -5 }}/>
                      <YAxis domain={[0, 1]}/>
                      <Tooltip/>
                      <ReferenceLine x={targetR} stroke="orange"/>
                      <Line type="monotone" dataKey="pc" stroke="#0d9488" strokeWidth={3} dot={false}/>
                  </LineChart>
               </ResponsiveContainer>
            </div>
            <div className="mt-6 flex justify-end">
                <button 
                    onClick={() => {
                        const calc: CalculationResult = {
                          id: crypto.randomUUID(),
                          name: `${currentConfig.name} (r=${targetR})`,
                          reaction_family: currentConfig.id,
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
                    className="bg-slate-900 text-white px-6 py-2 rounded-lg font-bold hover:bg-slate-800 flex items-center gap-2"
                >
                    <Save size={18}/> Log Experiment
                </button>
            </div>
         </div>
      )}
    </div>
  );
};

// 3. LOGBOOK (Simplified for brevity)
const LogbookView = ({ savedCalculations, deleteCalculation, loadCalculation }: any) => {
    return (
        <div className="p-6 max-w-7xl mx-auto h-[calc(100vh-80px)]">
            <h2 className="text-2xl font-bold mb-4">Logbook</h2>
            <div className="grid grid-cols-3 gap-4">
                {savedCalculations.map((c:CalculationResult) => (
                    <div key={c.id} className="bg-white p-4 rounded shadow border">
                        <div className="font-bold">{c.name}</div>
                        <div className="text-xs text-slate-500">{new Date(c.created_at).toLocaleString()}</div>
                        <div className="mt-2 flex gap-2"><button onClick={()=>loadCalculation(c)} className="bg-teal-100 text-teal-800 px-2 py-1 rounded text-xs">Load</button><button onClick={()=>deleteCalculation(c.id)} className="text-red-500"><Trash2 size={16}/></button></div>
                    </div>
                ))}
            </div>
        </div>
    )
};

// --- Main App ---
const initialMaterials: Material[] = [
  { id: '1', name: 'DGEBA (Epoxy)', batch: 'B001', supplier: 'Sigma', mw: 340.42, density: 1.16, purity_percent: 100, cost_per_kg: 25, groups: [{ type: FunctionalGroupType.EPOXY, count: 2 }], created_at: new Date().toISOString(), category: 'monomer', industrial_standards: { eew: 188 } },
  { id: '2', name: 'Jeffamine D-230', batch: 'J23', supplier: 'Huntsman', mw: 230, density: 0.948, purity_percent: 100, cost_per_kg: 40, groups: [{ type: FunctionalGroupType.AMINE_PRIMARY, count: 2 }], created_at: new Date().toISOString(), category: 'monomer', industrial_standards: { ahew: 60 } }
];

export default function App() {
  const [activeTab, setActiveTab] = useState('calc');
  const [materials, setMaterials] = useState<Material[]>(() => {
    const saved = localStorage.getItem('materials');
    return saved ? JSON.parse(saved) : initialMaterials;
  });
  const [savedCalculations, setSavedCalculations] = useState<CalculationResult[]>(() => {
    const saved = localStorage.getItem('calculations');
    return saved ? JSON.parse(saved) : [];
  });
  const [customModels, setCustomModels] = useState<ReactionModelConfig[]>(() => {
      const saved = localStorage.getItem('customModels');
      return saved ? JSON.parse(saved) : [];
  });
  const [calcState, setCalcState] = useState<CalculatorState>(() => {
    const saved = localStorage.getItem('calcState');
    return saved ? JSON.parse(saved) : { selectedMaterials: [], targetR: 1.0, targetMass: 100, gelModel: GelationModel.FLORY_STOCKMAYER, correctionFactor: 1.0 };
  });
  const [isModelModalOpen, setIsModelModalOpen] = useState(false);

  useEffect(() => localStorage.setItem('materials', JSON.stringify(materials)), [materials]);
  useEffect(() => localStorage.setItem('calculations', JSON.stringify(savedCalculations)), [savedCalculations]);
  useEffect(() => localStorage.setItem('customModels', JSON.stringify(customModels)), [customModels]);
  useEffect(() => localStorage.setItem('calcState', JSON.stringify(calcState)), [calcState]);

  const saveCalculation = (calc: CalculationResult) => { setSavedCalculations([calc, ...savedCalculations]); setActiveTab('log'); };
  const deleteCalculation = (id: string) => setSavedCalculations(savedCalculations.filter(c => c.id !== id));
  const loadCalculation = (calc: CalculationResult) => {
    setCalcState({
        selectedMaterials: calc.materials_snapshot,
        targetR: calc.target_r,
        targetMass: calc.target_mass,
        gelModel: calc.gelation_model,
        correctionFactor: calc.model_correction_factor || 1.0,
        manualFamilyId: calc.reaction_family
    });
    setActiveTab('calc');
  };
  const handleSaveModel = (m: ReactionModelConfig) => {
      setCustomModels([...customModels, m]);
      setCalcState(prev => ({ ...prev, manualFamilyId: m.id })); // Auto-select new model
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
                customModels={customModels}
                onCreateModel={() => setIsModelModalOpen(true)}
            />
        )}
        {activeTab === 'log' && <LogbookView savedCalculations={savedCalculations} deleteCalculation={deleteCalculation} loadCalculation={loadCalculation} />}
      </main>
      <CreateModelModal isOpen={isModelModalOpen} onClose={() => setIsModelModalOpen(false)} onSave={handleSaveModel} />
    </div>
  );
}
