import React from 'react';
import { Dices, FilePlus2, Scissors } from 'lucide-react';
import { createBlankTemplate } from '../../data/presets';
import type {
  ClosureStyle,
  CollarStyle,
  GarmentCategory,
  GarmentDesignState,
  GarmentTailoring,
  PocketStyle,
} from '../../types/studio';

interface CreateClothingPanelProps {
  design: GarmentDesignState;
  onReplaceDesign: (next: GarmentDesignState) => void;
  onUpdateTailoring: (patch: Partial<GarmentTailoring>) => void;
  onRename: (name: string) => void;
}

const CREATE_CATEGORIES: { id: GarmentCategory; label: string }[] = [
  { id: 'hoodie', label: 'Hoodie' },
  { id: 'tshirt', label: 'T-Shirt' },
  { id: 'jacket', label: 'Jacket' },
  { id: 'pants', label: 'Pants' },
  { id: 'shorts', label: 'Shorts' },
  { id: 'shoes', label: 'Shoes' },
  { id: 'hat', label: 'Hat' },
  { id: 'gloves', label: 'Gloves' },
];

const COLLAR_STYLES: { id: CollarStyle; label: string }[] = [
  { id: 'hood', label: 'Hood' },
  { id: 'crew', label: 'Crew' },
  { id: 'vneck', label: 'V-Neck' },
  { id: 'stand', label: 'Stand' },
  { id: 'mock', label: 'Mock' },
  { id: 'open', label: 'Lapel' },
];

const POCKET_STYLES: { id: PocketStyle; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'kangaroo', label: 'Kangaroo' },
  { id: 'welt', label: 'Welt' },
  { id: 'chest', label: 'Chest Flap' },
  { id: 'cargo', label: 'Cargo' },
];

const CLOSURE_STYLES: { id: ClosureStyle; label: string }[] = [
  { id: 'none', label: 'Pullover' },
  { id: 'zipper', label: 'Full Zip' },
  { id: 'halfzip', label: 'Half Zip' },
  { id: 'snaps', label: 'Snaps' },
  { id: 'buttons', label: 'Buttons' },
];

const SliderRow: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  display?: string;
  onChange: (val: number) => void;
}> = ({ label, value, min, max, step = 0.01, display, onChange }) => (
  <div className="space-y-1.5">
    <div className="flex items-center justify-between text-xs">
      <span className="font-medium text-slate-300">{label}</span>
      <span className="font-mono-num text-[11px] text-[#C4B5FD]">
        {display ?? `${Math.round(value * 100)}%`}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="studio-slider w-full"
    />
  </div>
);

const ToggleRow: React.FC<{
  label: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}> = ({ label, checked, onChange }) => (
  <button
    type="button"
    onClick={() => onChange(!checked)}
    className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
      checked
        ? 'border-[#9B5CFF]/70 bg-[#782BFF]/18 text-white'
        : 'border-white/10 bg-[#181429] text-slate-400 hover:border-white/20 hover:text-slate-200'
    }`}
  >
    <span className="truncate">{label}</span>
    <span
      className={`ml-2 flex h-4 w-7 shrink-0 items-center rounded-full p-0.5 transition-colors ${
        checked ? 'bg-[#8E3DFF]' : 'bg-[#2C2645]'
      }`}
    >
      <span
        className={`h-3 w-3 rounded-full bg-white transition-transform ${
          checked ? 'translate-x-3' : 'translate-x-0'
        }`}
      />
    </span>
  </button>
);

export const CreateClothingPanel: React.FC<CreateClothingPanelProps> = ({
  design,
  onReplaceDesign,
  onUpdateTailoring,
  onRename,
}) => {
  const t = design.tailoring;
  const isUpper =
    design.category === 'hoodie' || design.category === 'tshirt' || design.category === 'jacket';
  const isLower = design.category === 'pants' || design.category === 'shorts';

  const handleRandomize = () => {
    const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
    onUpdateTailoring({
      width: Number((0.88 + Math.random() * 0.3).toFixed(2)),
      length: Number((0.86 + Math.random() * 0.28).toFixed(2)),
      sleeveLength: isUpper
        ? Number((design.category === 'tshirt' ? 0.28 + Math.random() * 0.4 : 0.72 + Math.random() * 0.4).toFixed(2))
        : t.sleeveLength,
      sleeveVolume: Number((0.85 + Math.random() * 0.36).toFixed(2)),
      collarStyle: isUpper ? pick(COLLAR_STYLES).id : t.collarStyle,
      pocketStyle: pick(POCKET_STYLES).id,
      closureStyle: isUpper ? pick(CLOSURE_STYLES).id : t.closureStyle,
      showButtons: Math.random() > 0.5,
      showStitching: Math.random() > 0.3,
      showStripes: Math.random() > 0.45,
      showDrawstrings: Math.random() > 0.45,
      showShoulderAccent: Math.random() > 0.55,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Scissors className="h-4 w-4 text-[#B77CFF]" />
          <h3 className="font-display text-sm font-bold text-white">Clothing Creator</h3>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onReplaceDesign(createBlankTemplate(design.category))}
            className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-[#1A162D] px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:border-[#A855F7]/60 hover:text-white"
          >
            <FilePlus2 className="h-3 w-3" />
            Blank
          </button>
          <button
            type="button"
            onClick={handleRandomize}
            className="inline-flex items-center gap-1 rounded-lg border border-[#782BFF]/40 bg-[#782BFF]/20 px-2.5 py-1 text-[11px] font-semibold text-[#DEC9FF] hover:bg-[#782BFF]/35 hover:text-white"
          >
            <Dices className="h-3 w-3" />
            Mix Fit
          </button>
        </div>
      </div>

      <div>
        <label className="mb-1 block text-[11px] font-semibold text-slate-400">Design Name</label>
        <input
          type="text"
          value={design.name}
          onChange={(e) => onRename(e.target.value)}
          className="w-full rounded-xl border border-white/12 bg-[#110E1F] px-3 py-2 text-xs font-medium text-white outline-none focus:border-[#A855F7]"
          placeholder="Untitled 3D Garment"
        />
      </div>

      <div>
        <span className="mb-1.5 block text-[11px] font-semibold text-slate-400">
          Base 3D Template
        </span>
        <div className="grid grid-cols-4 gap-1.5">
          {CREATE_CATEGORIES.map((cat) => {
            const active = design.category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onReplaceDesign(createBlankTemplate(cat.id))}
                className={`rounded-xl border px-2 py-2 text-[11px] font-semibold transition-all whitespace-nowrap ${
                  active
                    ? 'studio-btn-primary text-white'
                    : 'border-white/10 bg-[#181429] text-slate-300 hover:border-[#782BFF]/50 hover:text-white'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {design.category === 'tshirt' && (
        <div>
          <span className="mb-1.5 block text-[11px] font-semibold text-slate-400">
            T-Shirt Silhouette
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            {([
              { id: 'regular', label: 'Regular Fit' },
              { id: 'oversized', label: 'Oversized Boxy' },
            ] as const).map((ts) => (
              <button
                key={ts.id}
                type="button"
                onClick={() =>
                  onUpdateTailoring({
                    upperStyle: ts.id,
                    width: ts.id === 'regular' ? 0.94 : 1.1,
                    sleeveLength: ts.id === 'regular' ? 0.34 : 0.46,
                    sleeveVolume: ts.id === 'regular' ? 0.92 : 1.12,
                  })
                }
                className={`rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors ${
                  (t.upperStyle ?? (t.width >= 1.02 ? 'oversized' : 'regular')) === ts.id
                    ? 'border-[#A855F7] bg-[#782BFF]/25 text-white'
                    : 'border-white/10 bg-[#181429] text-slate-300 hover:border-white/25'
                }`}
              >
                {ts.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {design.category === 'jacket' && (
        <div>
          <span className="mb-1.5 block text-[11px] font-semibold text-slate-400">
            Jacket Construction
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {([
              { id: 'bomber', label: 'Bomber' },
              { id: 'denim', label: 'Denim' },
              { id: 'moto', label: 'Moto' },
            ] as const).map((js) => {
              const activeStyle =
                t.upperStyle ??
                (t.closureStyle === 'buttons' || t.pocketStyle === 'chest'
                  ? 'denim'
                  : t.collarStyle === 'open'
                    ? 'moto'
                    : 'bomber');
              return (
                <button
                  key={js.id}
                  type="button"
                  onClick={() =>
                    onUpdateTailoring({
                      upperStyle: js.id,
                      collarStyle: js.id === 'bomber' ? 'stand' : 'open',
                      pocketStyle: js.id === 'denim' ? 'chest' : 'welt',
                      closureStyle: js.id === 'denim' ? 'buttons' : 'zipper',
                      showButtons: js.id === 'denim',
                    })
                  }
                  className={`rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors ${
                    activeStyle === js.id
                      ? 'border-[#A855F7] bg-[#782BFF]/25 text-white'
                      : 'border-white/10 bg-[#181429] text-slate-300 hover:border-white/25'
                  }`}
                >
                  {js.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {design.category === 'pants' && (
        <div>
          <span className="mb-1.5 block text-[11px] font-semibold text-slate-400">Pants Cut</span>
          <div className="grid grid-cols-3 gap-1.5">
            {(['cargo', 'jeans', 'joggers'] as const).map((ps) => (
              <button
                key={ps}
                type="button"
                onClick={() =>
                  onUpdateTailoring({
                    pantsStyle: ps,
                    pocketStyle: ps === 'cargo' ? 'cargo' : 'none',
                  })
                }
                className={`rounded-xl border px-2.5 py-2 text-xs font-semibold capitalize transition-colors ${
                  (t.pantsStyle ?? 'cargo') === ps
                    ? 'border-[#A855F7] bg-[#782BFF]/25 text-white'
                    : 'border-white/10 bg-[#181429] text-slate-300 hover:border-white/25'
                }`}
              >
                {ps}
              </button>
            ))}
          </div>
        </div>
      )}

      {design.category === 'hat' && (
        <div>
          <span className="mb-1.5 block text-[11px] font-semibold text-slate-400">Hat Shape</span>
          <div className="grid grid-cols-3 gap-1.5">
            {(['cap', 'bucket', 'beanie'] as const).map((hs) => (
              <button
                key={hs}
                type="button"
                onClick={() => onUpdateTailoring({ hatStyle: hs })}
                className={`rounded-xl border px-2.5 py-2 text-xs font-semibold capitalize transition-colors ${
                  (t.hatStyle ?? 'cap') === hs
                    ? 'border-[#A855F7] bg-[#782BFF]/25 text-white'
                    : 'border-white/10 bg-[#181429] text-slate-300 hover:border-white/25'
                }`}
              >
                {hs}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-3 rounded-2xl border border-white/8 bg-[#120F21] p-3.5">
        <span className="block text-xs font-semibold text-white">Shape &amp; Proportions</span>
        <SliderRow
          label="Width / Fit"
          value={t.width}
          min={0.78}
          max={1.26}
          onChange={(v) => onUpdateTailoring({ width: v })}
        />
        <SliderRow
          label="Length / Crop"
          value={t.length}
          min={0.76}
          max={1.26}
          onChange={(v) => onUpdateTailoring({ length: v })}
        />
        {isUpper && (
          <>
            <SliderRow
              label="Sleeve Length"
              value={t.sleeveLength}
              min={0}
              max={1.22}
              display={
                t.sleeveLength < 0.1
                  ? 'Sleeveless'
                  : t.sleeveLength < 0.52
                    ? 'Short'
                    : t.sleeveLength < 0.85
                      ? '3/4'
                      : `${Math.round(t.sleeveLength * 100)}%`
              }
              onChange={(v) => onUpdateTailoring({ sleeveLength: v })}
            />
            <SliderRow
              label="Sleeve Volume"
              value={t.sleeveVolume}
              min={0.76}
              max={1.32}
              onChange={(v) => onUpdateTailoring({ sleeveVolume: v })}
            />
            <SliderRow
              label="Collar / Hood Scale"
              value={t.collarScale}
              min={0.75}
              max={1.3}
              onChange={(v) => onUpdateTailoring({ collarScale: v })}
            />
          </>
        )}
        {(isUpper || isLower) && (
          <SliderRow
            label="Ribbing / Cuff Thickness"
            value={t.ribThickness}
            min={0.65}
            max={1.45}
            onChange={(v) => onUpdateTailoring({ ribThickness: v })}
          />
        )}
      </div>

      {isUpper && (
        <div>
          <span className="mb-1.5 block text-[11px] font-semibold text-slate-400">
            Collar &amp; Hood
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {COLLAR_STYLES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onUpdateTailoring({ collarStyle: c.id })}
                className={`rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                  t.collarStyle === c.id
                    ? 'border-[#A855F7] bg-[#782BFF]/25 text-white'
                    : 'border-white/10 bg-[#181429] text-slate-300 hover:border-white/25'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {(isUpper || isLower) && (
        <div>
          <span className="mb-1.5 block text-[11px] font-semibold text-slate-400">Pockets</span>
          <div className="grid grid-cols-3 gap-1.5">
            {POCKET_STYLES.filter((p) => (isLower ? ['none', 'welt', 'cargo'].includes(p.id) : true)).map(
              (p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onUpdateTailoring({ pocketStyle: p.id })}
                  className={`rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                    t.pocketStyle === p.id
                      ? 'border-[#A855F7] bg-[#782BFF]/25 text-white'
                      : 'border-white/10 bg-[#181429] text-slate-300 hover:border-white/25'
                  }`}
                >
                  {p.label}
                </button>
              ),
            )}
          </div>
        </div>
      )}

      {isUpper && (
        <div>
          <span className="mb-1.5 block text-[11px] font-semibold text-slate-400">
            Zippers &amp; Closure
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {CLOSURE_STYLES.map((cl) => (
              <button
                key={cl.id}
                type="button"
                onClick={() =>
                  onUpdateTailoring({
                    closureStyle: cl.id,
                    showButtons: cl.id === 'snaps' || cl.id === 'buttons',
                  })
                }
                className={`rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                  t.closureStyle === cl.id
                    ? 'border-[#A855F7] bg-[#782BFF]/25 text-white'
                    : 'border-white/10 bg-[#181429] text-slate-300 hover:border-white/25'
                }`}
              >
                {cl.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div>
        <span className="mb-1.5 block text-[11px] font-semibold text-slate-400">
          Hardware &amp; Tailoring Details
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          <ToggleRow
            label="Buttons / Snaps"
            checked={t.showButtons}
            onChange={(v) => onUpdateTailoring({ showButtons: v })}
          />
          <ToggleRow
            label="Stitching Seams"
            checked={t.showStitching}
            onChange={(v) => onUpdateTailoring({ showStitching: v })}
          />
          <ToggleRow
            label="Ribbed Stripes"
            checked={t.showStripes}
            onChange={(v) => onUpdateTailoring({ showStripes: v })}
          />
          <ToggleRow
            label="Drawstrings / Laces"
            checked={t.showDrawstrings}
            onChange={(v) => onUpdateTailoring({ showDrawstrings: v })}
          />
          {design.category === 'jacket' && (
            <ToggleRow
              label="Open Inner Tee"
              checked={t.showInnerLayer}
              onChange={(v) => onUpdateTailoring({ showInnerLayer: v })}
            />
          )}
          {isUpper && (
            <ToggleRow
              label="Sleeve Stripes"
              checked={t.showShoulderAccent}
              onChange={(v) => onUpdateTailoring({ showShoulderAccent: v })}
            />
          )}
        </div>
      </div>
    </div>
  );
};
