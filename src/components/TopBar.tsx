import React from 'react';
import type { User } from 'firebase/auth';
import { Bell, CheckCircle2, Menu, RefreshCw, Sparkles, Upload } from 'lucide-react';
import { NavSection } from './Sidebar';

interface TopBarProps {
  activeSection: NavSection;
  unreadNotifications: number;
  isScanning: boolean;
  user: User | null;
  hasUploadedCv: boolean;
  onScanAll: () => void;
  onOpenCvMatch: () => void;
  onOpenManualApplied: () => void;
  onOpenNotifications: () => void;
  onOpenMobileMenu: () => void;
}

const SECTION_TITLES: Record<NavSection, string> = {
  feed: 'Aggregated Job Feed',
  'germany-market': 'Germany Engineering Market',
  portals: 'Portals & URL Scraper',
  tailor: 'AI Resume & Anschreiben Studio',
  agentops: 'AgentOps Control Plane',
  tracker: 'Application Tracker',
  analytics: 'Search Analytics',
  calendar: 'Calendar & Reminders',
  profile: 'Profile & Alert Criteria',
};

export function TopBar({
  activeSection,
  unreadNotifications,
  isScanning,
  user,
  hasUploadedCv,
  onScanAll,
  onOpenCvMatch,
  onOpenManualApplied,
  onOpenNotifications,
  onOpenMobileMenu,
}: TopBarProps) {
  const firstName = user?.displayName?.split(' ')[0] || null;

  return (
    <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 no-print">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg focus-visible:outline-2 focus-visible:outline-blue-700"
        >
          <Menu className="w-5 h-5" />
        </button>

        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
          <span className="text-slate-400 hidden sm:inline whitespace-nowrap">Germany &amp; EU</span>
          <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
            /
          </span>
          <h1 className="font-semibold text-slate-900 truncate text-sm sm:text-base">
            {SECTION_TITLES[activeSection]}
          </h1>
        </nav>
      </div>

      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onOpenCvMatch}
          data-testid="topbar-cv-auth-btn"
          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-700 ${
            user && hasUploadedCv
              ? 'text-blue-800 bg-blue-50 border-blue-200 hover:bg-blue-100'
              : 'text-slate-800 bg-white border-slate-300 hover:bg-slate-50'
          }`}
        >
          {user && hasUploadedCv ? (
            <Sparkles className="w-4 h-4 text-blue-700 shrink-0" />
          ) : (
            <Upload className="w-4 h-4 text-blue-700 shrink-0" />
          )}
          <span className="hidden md:inline">
            {user
              ? hasUploadedCv
                ? `${firstName ? `${firstName}'s` : 'My'} CV Matches`
                : 'Upload CV'
              : 'Sign in & Upload CV'}
          </span>
          <span className="md:hidden">{user ? 'My CV' : 'Sign In'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenManualApplied}
          data-testid="global-manual-applied-btn"
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-emerald-800 bg-white border border-emerald-300 hover:bg-emerald-50 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-700"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span className="hidden sm:inline">Manual Applied</span>
          <span className="sm:hidden">Applied</span>
        </button>

        <button
          type="button"
          onClick={onOpenNotifications}
          aria-label={
            unreadNotifications > 0
              ? `Open job alerts (${unreadNotifications} unread)`
              : 'Open job alerts'
          }
          className="relative inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-700"
        >
          <Bell className="w-4 h-4" />
          <span className="hidden sm:inline">Alerts</span>
          {unreadNotifications > 0 && (
            <span className="font-mono tabular-nums text-xs font-semibold text-blue-700">
              ({unreadNotifications})
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onScanAll}
          disabled={isScanning}
          className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        >
          <RefreshCw className={`w-4 h-4 ${isScanning ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">{isScanning ? 'Scanning…' : 'Scan Portals'}</span>
          <span className="sm:hidden">{isScanning ? 'Scanning' : 'Scan'}</span>
        </button>
      </div>
    </header>
  );
}
