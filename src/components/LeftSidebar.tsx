import React from 'react';
import {
  ChevronRight,
  Crown,
  Grid2x2,
  HardHat,
  Layers,
  Palette,
  Scissors,
  Shirt,
  Sparkles,
  Star,
} from 'lucide-react';
import type { LeftSidebarSection } from '../types/studio';

interface LeftSidebarProps {
  activeSection: LeftSidebarSection;
  onSelectSection: (section: LeftSidebarSection) => void;
  onOpenExport: () => void;
}

const SIDEBAR_ITEMS: {
  id: LeftSidebarSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'clothes', label: 'Clothes', icon: Shirt },
  { id: 'create', label: 'Create Clothing', icon: Scissors },
  { id: 'accessories', label: 'Accessories', icon: HardHat },
  { id: 'emblems', label: 'Emblems', icon: Star },
  { id: 'colors', label: 'Colors', icon: Palette },
  { id: 'textures', label: 'Textures', icon: Grid2x2 },
  { id: 'materials', label: 'Materials', icon: Layers },
  { id: 'effects', label: 'Effects', icon: Sparkles },
];

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  activeSection,
  onSelectSection,
  onOpenExport,
}) => {
  return (
    <aside className="z-20 flex w-full shrink-0 flex-row items-center gap-1.5 overflow-x-auto border-b border-[#782BFF]/18 bg-[#0E0B1B] px-3 py-2 lg:h-full lg:w-[208px] lg:flex-col lg:items-stretch lg:justify-between lg:overflow-y-auto lg:border-b-0 lg:border-r lg:px-3.5 lg:py-4">
      {/* Vertical Navigation Buttons matching reference silhouette */}
      <nav aria-label="Studio tools" className="flex flex-row gap-1.5 lg:flex-col lg:gap-1.5">
        {SIDEBAR_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = activeSection === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectSection(id)}
              className={`group flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left text-[13px] font-semibold transition-all duration-150 whitespace-nowrap shrink-0 lg:py-3 ${
                isActive
                  ? 'studio-sidebar-active text-white'
                  : 'border border-transparent text-slate-300 hover:border-[#782BFF]/25 hover:bg-[#19142E] hover:text-white'
              }`}
            >
              <Icon
                className={`h-[18px] w-[18px] shrink-0 transition-transform duration-150 group-hover:scale-105 ${
                  isActive ? 'text-white' : 'text-slate-400 group-hover:text-[#C4B5FD]'
                }`}
              />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Bottom Export 3D CTA Card (recreates the reference bottom-left dark bordered card with a real functional GLB/GLTF export action!) */}
      <div className="hidden lg:mt-4 lg:block">
        <div className="relative overflow-hidden rounded-2xl border border-[#782BFF]/35 bg-gradient-to-b from-[#1A1432] to-[#120E22] p-4 text-center shadow-lg">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-10 left-1/2 h-24 w-24 -translate-x-1/2 rounded-full bg-[#782BFF]/25 blur-2xl"
          />
          <div className="relative mx-auto mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400/12 text-amber-300">
            <Crown className="h-5 w-5" />
          </div>
          <h3 className="relative font-display text-sm font-bold text-white">Export 3D Asset</h3>
          <p className="relative mt-1 text-[11px] leading-relaxed text-slate-400">
            Download GLB &amp; GLTF with PBR textures
          </p>
          <button
            type="button"
            onClick={onOpenExport}
            className="studio-btn-primary relative mt-3.5 flex w-full items-center justify-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold text-white transition-transform duration-150 active:scale-[0.98]"
          >
            <span>Export Now</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );
};
