import React, { useEffect, useRef, useState } from 'react';
import {
  Boxes,
  ChevronDown,
  Download,
  FolderKanban,
  Gem,
  Layers,
  Lock,
  LogOut,
  Plus,
  Settings,
  Shield,
  Shirt,
  ShoppingCart,
  User,
} from 'lucide-react';
import type { TopNavPage, UserProfile } from '../types/studio';

interface TopNavBarProps {
  activePage: TopNavPage;
  onSelectPage: (page: TopNavPage) => void;
  profile: UserProfile;
  savedCount: number;
  assetsCount: number;
  isAdmin: boolean;
  onOpenExport: () => void;
  onAddGems: () => void;
  onOpenPrivateUpload: () => void;
  onOpenAdminAuth: () => void;
  onLogoutAdmin: () => void;
}

const NAV_ITEMS: { id: TopNavPage; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'assets', label: 'Assets', icon: Boxes },
  { id: 'editor', label: '3D Editor', icon: Shirt },
  { id: 'templates', label: 'Templates', icon: Layers },
  { id: 'designs', label: 'My Designs', icon: FolderKanban },
  { id: 'marketplace', label: 'Marketplace', icon: ShoppingCart },
  { id: 'profile', label: 'Profile', icon: User },
];

export const TopNavBar: React.FC<TopNavBarProps> = ({
  activePage,
  onSelectPage,
  profile,
  savedCount,
  assetsCount,
  isAdmin,
  onOpenExport,
  onAddGems,
  onOpenPrivateUpload,
  onOpenAdminAuth,
  onLogoutAdmin,
}) => {
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileMenuOpen(false);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileMenuOpen]);

  const initials = profile.displayName
    .split(' ')
    .map((s) => s[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'OS';

  return (
    <header className="relative z-30 flex h-[64px] shrink-0 items-center justify-between gap-4 border-b border-[#782BFF]/20 bg-[#0D0A1A] px-4 lg:px-6">
      {/* Zone 1: Brand mark matching reference glowing isometric 3D cube */}
      <button
        type="button"
        onClick={() => onSelectPage('assets')}
        className="flex shrink-0 items-center gap-3 text-left transition-opacity hover:opacity-95"
      >
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
          style={{
            background: 'linear-gradient(135deg, #782BFF 0%, #A855F7 100%)',
            boxShadow: '0 0 20px rgba(120, 43, 255, 0.52)',
          }}
        >
          <svg viewBox="0 0 32 32" className="h-6 w-6 text-white" fill="none">
            <path
              d="M16 3L27.5 9.6V22.4L16 29L4.5 22.4V9.6L16 3Z"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
            <path
              d="M16 15.8L27.2 9.8M16 15.8L4.8 9.8M16 15.8V28.4"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
              opacity="0.85"
            />
            <path
              d="M11.5 11.2L14 9.5H18L20.5 11.2L19 13.5L17.8 12.8V18.2H14.2V12.8L13 13.5L11.5 11.2Z"
              fill="currentColor"
            />
          </svg>
        </div>
        <div className="hidden flex-col leading-tight sm:flex">
          <span className="font-display text-[17px] font-bold tracking-tight text-white whitespace-nowrap">
            3D Outfit Studio
          </span>
          <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap">
            Assets · Customize · Export
          </span>
        </div>
      </button>

      {/* Zone 2: Center Primary Navigation */}
      <nav
        aria-label="Primary"
        className="flex items-center gap-1 overflow-x-auto sm:gap-1.5"
      >
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = activePage === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectPage(id)}
              className={`flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-[12.5px] font-semibold transition-all duration-150 whitespace-nowrap shrink-0 lg:px-3.5 ${
                isActive
                  ? 'studio-btn-primary text-white'
                  : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
              <span>{label}</span>
              {id === 'assets' && assetsCount > 0 && (
                <span className="font-mono-num text-[11px] text-white/75">
                  ({assetsCount})
                </span>
              )}
              {id === 'designs' && savedCount > 0 && (
                <span className="font-mono-num text-[11px] text-white/75">
                  ({savedCount})
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Right Controls (Admin Private Upload when signed in + Export + Gems + Profile Menu) */}
      <div className="flex shrink-0 items-center gap-2">
        {isAdmin && (
          <>
            <button
              type="button"
              onClick={onOpenPrivateUpload}
              title="Open Admin Panel & Private GLB Upload"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#A855F7]/60 bg-[#782BFF]/25 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#782BFF]/40 whitespace-nowrap shrink-0"
            >
              <Lock className="h-3.5 w-3.5 text-[#D8B4FE]" />
              <span className="hidden sm:inline">Private Upload</span>
            </button>
            <button
              type="button"
              onClick={onLogoutAdmin}
              title="Sign Out Administrator"
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/12 bg-[#171329] text-slate-300 transition-colors hover:border-rose-400/50 hover:text-rose-200"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </>
        )}

        <button
          type="button"
          onClick={onOpenExport}
          title="Export 3D model as GLB or GLTF"
          className="hidden items-center gap-1.5 rounded-xl border border-[#782BFF]/45 bg-[#1B1533] px-3 py-1.5 text-xs font-semibold text-[#DEC9FF] transition-colors hover:border-[#A855F7] hover:bg-[#261D47] hover:text-white xl:inline-flex whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" />
          Export GLB
        </button>

        {/* Reference-matched dark gem balance pill with working + top-up */}
        <div className="hidden items-center gap-2 rounded-full border border-[#782BFF]/30 bg-[#171329] py-1 pl-3 pr-1 md:flex">
          <Gem className="h-4 w-4 text-[#B77CFF]" />
          <span className="font-mono-num text-xs font-semibold text-white">
            {profile.gems.toLocaleString()}
          </span>
          <button
            type="button"
            onClick={onAddGems}
            title="Add 500 demo studio credits"
            className="flex h-6 w-6 items-center justify-center rounded-full bg-white/[0.08] text-slate-200 transition-colors hover:bg-[#782BFF] hover:text-white"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Profile Menu dropdown trigger */}
        <div ref={menuContainerRef} className="relative">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={profileMenuOpen}
            aria-label="Profile menu"
            onClick={() => setProfileMenuOpen((v) => !v)}
            title={`Profile Menu: ${profile.displayName}`}
            className="flex items-center gap-1.5 rounded-full border border-white/15 bg-[#19152B] p-0.5 pr-2 transition-colors hover:border-[#A855F7]/70"
          >
            <div
              className="flex h-8 w-8 items-center justify-center rounded-full font-display text-xs font-bold text-white"
              style={{
                background: 'linear-gradient(135deg, #4C1D95 0%, #9333EA 100%)',
              }}
            >
              {initials}
            </div>
            <ChevronDown
              className={`hidden h-3.5 w-3.5 text-slate-400 transition-transform sm:block ${
                profileMenuOpen ? 'rotate-180 text-white' : ''
              }`}
            />
          </button>

          {profileMenuOpen && (
            <div
              role="menu"
              aria-label="Profile options"
              className="absolute right-0 mt-2 w-60 overflow-hidden rounded-2xl border border-[#782BFF]/35 bg-[#120D22]/98 p-1.5 shadow-[0_20px_50px_rgba(4,2,12,0.85)] backdrop-blur-xl"
            >
              <div className="border-b border-white/[0.07] px-3 py-2.5">
                <p className="truncate font-display text-xs font-bold text-white">
                  {profile.displayName}
                </p>
                <p className="truncate text-[11px] text-slate-400">{profile.handle}</p>
              </div>

              <div className="py-1">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    onSelectPage('profile');
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-200 transition-colors hover:bg-white/[0.07] hover:text-white"
                >
                  <Settings className="h-3.5 w-3.5 text-slate-400" />
                  <span>Profile & Settings</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    onSelectPage('designs');
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-200 transition-colors hover:bg-white/[0.07] hover:text-white"
                >
                  <FolderKanban className="h-3.5 w-3.5 text-slate-400" />
                  <span>My Designs ({savedCount})</span>
                </button>
              </div>

              <div className="border-t border-white/[0.07] pt-1">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    if (isAdmin) {
                      onOpenPrivateUpload();
                    } else {
                      onOpenAdminAuth();
                    }
                  }}
                  className="flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#E9D5FF] transition-colors hover:bg-[#782BFF]/25 hover:text-white"
                >
                  <span className="flex items-center gap-2.5">
                    <Shield className="h-3.5 w-3.5 text-[#A855F7]" />
                    <span>Admin Panel</span>
                  </span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                      isAdmin
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-white/[0.08] text-slate-300'
                    }`}
                  >
                    {isAdmin ? 'Open' : 'Sign In'}
                  </span>
                </button>

                {isAdmin && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onLogoutAdmin();
                    }}
                    className="mt-0.5 flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-rose-300 transition-colors hover:bg-rose-500/15 hover:text-rose-200"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign Out Admin</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

