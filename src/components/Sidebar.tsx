import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Activity,
  BarChart3,
  Briefcase,
  Building2,
  Calendar,
  FileText,
  Globe,
  KanbanSquare,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react';
import { CandidateProfile } from '../types';

export type NavSection =
  | 'feed'
  | 'germany-market'
  | 'portals'
  | 'tailor'
  | 'agentops'
  | 'tracker'
  | 'analytics'
  | 'calendar'
  | 'profile';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  profile: CandidateProfile;
  user: User | null;
  cvFileName?: string | null;
  onOpenCvMatch: () => void;
  counts: {
    jobs: number;
    germanyCompanies?: number;
    portals: number;
    agentOpsRuns?: number;
    applications: number;
    upcomingEvents: number;
  };
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  countKey?: 'jobs' | 'germanyCompanies' | 'portals' | 'agentOpsRuns' | 'applications' | 'upcomingEvents';
}> = [
  { id: 'feed', label: 'Job Feed', icon: Briefcase, countKey: 'jobs' },
  { id: 'germany-market', label: 'Germany Market', icon: Building2, countKey: 'germanyCompanies' },
  { id: 'portals', label: 'Portals & Scraper', icon: Globe, countKey: 'portals' },
  { id: 'tailor', label: 'AI Tailor Studio', icon: FileText },
  { id: 'agentops', label: 'AgentOps Studio', icon: Activity, countKey: 'agentOpsRuns' },
  { id: 'tracker', label: 'Applications', icon: KanbanSquare, countKey: 'applications' },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'calendar', label: 'Calendar Sync', icon: Calendar, countKey: 'upcomingEvents' },
  { id: 'profile', label: 'Profile & Alerts', icon: SlidersHorizontal },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  profile,
  user,
  cvFileName,
  onOpenCvMatch,
  counts,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const [avatarError, setAvatarError] = useState(false);

  const displayName = user && !cvFileName ? user.displayName || profile.fullName : profile.fullName;
  const avatarSrc = user?.photoURL || profile.avatarUrl;
  const initials = displayName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const content = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200 w-[248px]">
      <div className="flex items-center justify-between h-16 px-5 border-b border-slate-200">
        <button
          type="button"
          onClick={() => {
            onSelectSection('feed');
            onCloseMobile();
          }}
          className="text-left font-semibold text-lg tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-700 rounded"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          KarriereFlow
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-2 -mr-2 text-slate-500 hover:text-slate-900 rounded-md focus-visible:outline-2 focus-visible:outline-blue-700"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav aria-label="Primary navigation" className="flex-1 px-3 py-5 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          const badgeCount = item.countKey ? counts[item.countKey] : undefined;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                onCloseMobile();
              }}
              aria-current={active ? 'page' : undefined}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-700 ${
                active
                  ? 'bg-blue-50 text-blue-800'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${active ? 'text-blue-700' : 'text-slate-400'}`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof badgeCount === 'number' && (
                <span
                  className={`text-xs font-mono tabular-nums shrink-0 ${
                    active ? 'text-blue-700 font-semibold' : 'text-slate-400'
                  }`}
                >
                  {badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 space-y-2.5">
        <button
          type="button"
          onClick={() => {
            onOpenCvMatch();
            onCloseMobile();
          }}
          data-testid="sidebar-cv-auth-btn"
          className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-slate-100 hover:bg-blue-50 text-slate-800 hover:text-blue-800 transition-colors focus-visible:outline-2 focus-visible:outline-blue-700"
        >
          <Upload className="w-3.5 h-3.5 text-blue-700 shrink-0" />
          <span className="truncate">
            {user ? (cvFileName ? 'Manage Private CV' : 'Upload Private CV') : 'Google Sign-In · Upload CV'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onSelectSection('profile');
            onCloseMobile();
          }}
          className="w-full flex items-center gap-3 text-left p-2 -m-2 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-2 focus-visible:outline-blue-700"
        >
          {avatarSrc && !avatarError ? (
            <img
              src={avatarSrc}
              alt={displayName}
              referrerPolicy="no-referrer"
              onError={() => setAvatarError(true)}
              className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-full bg-slate-900 text-white text-xs font-semibold flex items-center justify-center shrink-0">
              {initials}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-slate-900 truncate">{displayName}</div>
            <div className="text-xs text-slate-500 truncate">
              {user
                ? cvFileName
                  ? `Private CV · ${profile.germanLevel}`
                  : `Google Signed In · ${profile.germanLevel}`
                : `Guest Sample · ${profile.germanLevel}`}
            </div>
          </div>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 h-screen sticky top-0">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
