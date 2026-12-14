import React, { useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Layers,
  Pencil,
  Power,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { usePlayerStore } from '../../../store/playerStore';
import { BUILTIN_GLOBAL_PRESETS } from '../../../audio/globalPresets';
import type { GlobalPreset } from '../../../types/presets';
import { SectionLabel } from './EffectUi';
import { MasterOutput } from './MasterOutput';

const downloadJson = (text: string, filename: string) => {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const PresetCard: React.FC<{
  preset: GlobalPreset;
  active: boolean;
  editing: boolean;
  editingName: string;
  onEditingName: (value: string) => void;
  onStartRename: () => void;
  onCommitRename: () => void;
  onCancelRename: () => void;
  onLoad: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onExport: () => void;
}> = ({
  preset,
  active,
  editing,
  editingName,
  onEditingName,
  onStartRename,
  onCommitRename,
  onCancelRename,
  onLoad,
  onDuplicate,
  onDelete,
  onExport,
}) => (
  <div
    className={`rounded-2xl border p-3 space-y-2 transition-all ${
      active
        ? 'border-cyan-400/40 bg-cyan-500/[0.07]'
        : 'border-white/[0.06] bg-white/[0.025] hover:border-white/15'
    }`}
  >
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0 flex-1">
        {editing ? (
          <div className="flex items-center gap-1.5">
            <input
              autoFocus
              value={editingName}
              maxLength={48}
              onChange={(event) => onEditingName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') onCommitRename();
                if (event.key === 'Escape') onCancelRename();
              }}
              className="input-field !py-1 !text-xs min-w-0 flex-1"
            />
            <button
              type="button"
              onClick={onCommitRename}
              className="p-1.5 rounded-lg text-emerald-300 hover:bg-emerald-500/10"
              aria-label="Save name"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onCancelRename}
              className="p-1.5 rounded-lg text-slate-400 hover:bg-white/[0.06]"
              aria-label="Cancel rename"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <p className="text-xs font-semibold text-white truncate flex items-center gap-1.5">
            {preset.name}
            {active && <span className="w-1.5 h-1.5 rounded-full bg-cyan-300" />}
          </p>
        )}
        <p className="text-[11px] text-slate-500 leading-snug mt-0.5 line-clamp-2">
          {preset.description}
        </p>
      </div>
      <span
        className={`text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded flex-shrink-0 ${
          preset.builtIn
            ? 'bg-violet-500/10 text-violet-300'
            : 'bg-emerald-500/10 text-emerald-300'
        }`}
      >
        {preset.builtIn ? 'factory' : 'user'}
      </span>
    </div>

    <div className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        onClick={onLoad}
        className={`px-2 py-1 rounded-lg text-[10px] font-medium border transition-all ${
          active
            ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-100'
            : 'border-white/[0.08] bg-white/[0.03] text-slate-300 hover:text-white'
        }`}
      >
        {active ? 'Loaded' : 'Load'}
      </button>
      <button
        type="button"
        onClick={onDuplicate}
        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-all"
        title="Duplicate preset"
      >
        <Copy className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={onExport}
        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-all"
        title="Export preset"
      >
        <Download className="w-3.5 h-3.5" />
      </button>
      {!preset.builtIn && (
        <>
          <button
            type="button"
            onClick={onStartRename}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-all"
            title="Rename preset"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-300 hover:bg-rose-500/10 transition-all ml-auto"
            title="Delete preset"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </>
      )}
    </div>
  </div>
);

export const GlobalPresets: React.FC = () => {
  const {
    globalPresets,
    activeGlobalPresetId,
    saveGlobalPreset,
    loadGlobalPreset,
    renameGlobalPreset,
    deleteGlobalPreset,
    duplicateGlobalPreset,
    exportGlobalPresetText,
    importGlobalPresetText,
    restoreDefaults,
    effects,
    toggleGlobalBypass,
  } = usePlayerStore();

  const [name, setName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const all = [...BUILTIN_GLOBAL_PRESETS, ...globalPresets];
  const activePreset = all.find((preset) => preset.id === activeGlobalPresetId);

  const save = () => {
    const id = saveGlobalPreset(name);
    const saved = usePlayerStore.getState().globalPresets.find((preset) => preset.id === id);
    setName('');
    toast.success(`Saved “${saved?.name ?? 'sonic preset'}”`);
  };

  const exportOne = (preset: GlobalPreset) => {
    try {
      downloadJson(
        exportGlobalPresetText(preset.id),
        `${preset.name.replace(/[^a-z0-9-_]+/gi, '-').toLowerCase()}.pulsevault.json`,
      );
      toast.success(`Exported “${preset.name}”`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not export the preset');
    }
  };

  const exportAll = () => {
    if (!globalPresets.length) {
      toast.error('Save at least one user preset before exporting.');
      return;
    }
    try {
      downloadJson(exportGlobalPresetText(), 'pulsevault-sonic-presets.json');
      toast.success(`Exported ${globalPresets.length} user preset${globalPresets.length === 1 ? '' : 's'}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not export presets');
    }
  };

  const importFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const count = importGlobalPresetText(text);
      toast.success(`Imported ${count} preset${count === 1 ? '' : 's'}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not import that file');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center border bg-indigo-500/15 border-indigo-400/30 text-indigo-300 flex-shrink-0">
            <Layers className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white">Global Presets</p>
            <p className="text-[11px] text-slate-500 truncate">
              {activePreset ? `Loaded: ${activePreset.name}` : 'Custom chain'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={toggleGlobalBypass}
          className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium border transition-all ${
            effects.master.globalBypass
              ? 'bg-amber-500/15 border-amber-400/35 text-amber-200'
              : 'bg-white/[0.03] border-white/[0.06] text-slate-400 hover:text-white'
          }`}
        >
          <Power className="w-4 h-4" />
          {effects.master.globalBypass ? 'Global bypass ON' : 'Global bypass'}
        </button>
      </div>

      <div className="space-y-2">
        <SectionLabel right={<span className="text-[11px] text-slate-500">Save the entire chain</span>}>
          Save current sound
        </SectionLabel>
        <div className="flex items-center gap-2">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') save();
            }}
            maxLength={48}
            placeholder="Name this full-chain preset…"
            className="input-field !py-2 !text-xs flex-1 min-w-0"
          />
          <button
            type="button"
            onClick={save}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-cyan-400/30 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20 transition-all"
          >
            <Save className="w-3.5 h-3.5" />
            Save
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportAll}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-white/[0.08] bg-white/[0.03] text-slate-300 hover:text-white transition-all"
          >
            <Download className="w-3.5 h-3.5" />
            Export user presets
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-white/[0.08] bg-white/[0.03] text-slate-300 hover:text-white transition-all"
          >
            <Upload className="w-3.5 h-3.5" />
            Import preset file
          </button>
          <button
            type="button"
            onClick={() => {
              if (window.confirm('Restore every engine to its defaults? Your saved presets are kept.')) {
                restoreDefaults();
                toast.success('Restored all Sonic Balance defaults');
              }
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-white/[0.08] bg-white/[0.03] text-slate-300 hover:text-white transition-all"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restore defaults
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={importFile}
          />
        </div>
      </div>

      <div className="space-y-2">
        <SectionLabel right={<span className="text-[11px] text-slate-500">Locked factory sounds</span>}>
          Built-in presets
        </SectionLabel>
        <div className="grid gap-2 sm:grid-cols-2">
          {BUILTIN_GLOBAL_PRESETS.map((preset) => (
            <PresetCard
              key={preset.id}
              preset={preset}
              active={activeGlobalPresetId === preset.id}
              editing={false}
              editingName=""
              onEditingName={() => {}}
              onStartRename={() => {}}
              onCommitRename={() => {}}
              onCancelRename={() => {}}
              onLoad={() => {
                loadGlobalPreset(preset.id);
                toast.success(`Loaded “${preset.name}”`);
              }}
              onDuplicate={() => {
                const id = duplicateGlobalPreset(preset.id);
                if (id) toast.success('Duplicated into your presets');
              }}
              onDelete={() => {}}
              onExport={() => exportOne(preset)}
            />
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <SectionLabel right={<span className="text-[11px] text-slate-500">Stored on this device</span>}>
          Your presets
        </SectionLabel>
        {globalPresets.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/[0.1] bg-white/[0.02] px-3 py-6 text-center text-[11px] text-slate-500">
            No saved presets yet. Name the current chain above and press Save.
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {globalPresets.map((preset) => (
              <PresetCard
                key={preset.id}
                preset={preset}
                active={activeGlobalPresetId === preset.id}
                editing={editingId === preset.id}
                editingName={editingName}
                onEditingName={setEditingName}
                onStartRename={() => {
                  setEditingId(preset.id);
                  setEditingName(preset.name);
                }}
                onCommitRename={() => {
                  renameGlobalPreset(preset.id, editingName);
                  setEditingId(null);
                  setEditingName('');
                  toast.success('Preset renamed');
                }}
                onCancelRename={() => {
                  setEditingId(null);
                  setEditingName('');
                }}
                onLoad={() => {
                  loadGlobalPreset(preset.id);
                  toast.success(`Loaded “${preset.name}”`);
                }}
                onDuplicate={() => {
                  const id = duplicateGlobalPreset(preset.id);
                  if (id) toast.success('Preset duplicated');
                }}
                onDelete={() => {
                  deleteGlobalPreset(preset.id);
                  toast.success(`Deleted “${preset.name}”`);
                }}
                onExport={() => exportOne(preset)}
              />
            ))}
          </div>
        )}
      </div>

      <div className="border-t border-white/[0.06] pt-4">
        <MasterOutput />
      </div>
    </div>
  );
};
