import React, { useState } from 'react';
import { ExternalLink, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { PortalSource, PortalStrategy, ScanResultSummary } from '../types';

interface PortalsViewProps {
  portals: PortalSource[];
  isScanning: boolean;
  scanningPortalId: string | null;
  lastScan: ScanResultSummary | null;
  onAddPortal: (input: {
    name: string;
    urlPattern: string;
    region: string;
    strategy: PortalStrategy;
    scanIntervalMinutes: number;
  }) => Promise<void>;
  onTogglePortal: (id: string, enabled: boolean) => void;
  onDeletePortal: (id: string) => void;
  onScanPortal: (portalId?: string) => void;
}

const STRATEGY_LABEL: Record<PortalStrategy, string> = {
  'live-api': 'Direct JSON API',
  'html-jsonld': 'HTML & JSON-LD Scraper',
  'ai-search-grounding': 'Search-Grounded Discovery',
};

export function PortalsView({
  portals,
  isScanning,
  scanningPortalId,
  lastScan,
  onAddPortal,
  onTogglePortal,
  onDeletePortal,
  onScanPortal,
}: PortalsViewProps) {
  const [name, setName] = useState('');
  const [urlPattern, setUrlPattern] = useState('');
  const [region, setRegion] = useState('Germany & EU');
  const [strategy, setStrategy] = useState<PortalStrategy>('html-jsonld');
  const [intervalMinutes, setIntervalMinutes] = useState(60);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const enabledCount = portals.filter((p) => p.enabled).length;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!urlPattern.trim()) {
      setFormError('Enter a portal URL or URL pattern (e.g., https://www.honeypot.io/en/jobs).');
      return;
    }
    setSubmitting(true);
    try {
      await onAddPortal({
        name: name.trim(),
        urlPattern: urlPattern.trim(),
        region: region.trim() || 'Germany & EU',
        strategy,
        scanIntervalMinutes: intervalMinutes,
      });
      setName('');
      setUrlPattern('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to add portal.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Architecture Explainer & Summary */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-1.5 max-w-3xl">
          <h2 className="text-lg font-semibold text-slate-900">
            Automated Multi-Portal Aggregator ({portals.length} Configured · {enabledCount} Active)
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            KarriereFlow comes pre-configured with 12 leading German and European portals—including Arbeitnow, Make it in Germany, EURES, StepStone, LinkedIn, Indeed DE/IN, XING, Landing.jobs, WeAreDevelopers, GermanTechJobs, and Remotive. Add any custom URL pattern below with optional{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded text-slate-800">
              {'{role}'}
            </code>{' '}
            and{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded text-slate-800">
              {'{city}'}
            </code>{' '}
            placeholders. Open APIs and Schema.org HTML boards are scraped directly; protected boards use Search-Grounded discovery automatically.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onScanPortal(undefined)}
          disabled={isScanning}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${isScanning ? 'animate-spin' : ''}`} />
          {isScanning ? 'Scanning Active Portals…' : 'Run Multi-Portal Scan'}
        </button>
      </section>

      {/* Add Custom Portal URL Pattern Form */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <h3 className="text-base font-semibold text-slate-900">Add Custom Job Portal or URL Pattern</h3>
        <form onSubmit={handleSubmit} className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-4">
            <label htmlFor="portal-url-input" className="block text-xs font-medium text-slate-700 mb-1.5">
              Portal URL or Pattern *
            </label>
            <input
              id="portal-url-input"
              type="text"
              value={urlPattern}
              onChange={(e) => setUrlPattern(e.target.value)}
              placeholder="https://www.honeypot.io/en/jobs/{role}"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="portal-name-input" className="block text-xs font-medium text-slate-700 mb-1.5">
              Display Name
            </label>
            <input
              id="portal-name-input"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Honeypot EU"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="portal-region-input" className="block text-xs font-medium text-slate-700 mb-1.5">
              Region
            </label>
            <input
              id="portal-region-input"
              type="text"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="portal-strategy-select" className="block text-xs font-medium text-slate-700 mb-1.5">
              Extraction Method
            </label>
            <select
              id="portal-strategy-select"
              value={strategy}
              onChange={(e) => setStrategy(e.target.value as PortalStrategy)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-blue-600"
            >
              <option value="html-jsonld">HTML / JSON-LD</option>
              <option value="ai-search-grounding">Search-Grounded</option>
              <option value="live-api">Direct API</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              {submitting ? 'Adding…' : 'Add Portal'}
            </button>
          </div>

          <div className="md:col-span-12 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              Scan interval:{' '}
              <label htmlFor="portal-interval-select" className="sr-only">
                Scan interval minutes
              </label>
              <select
                id="portal-interval-select"
                value={intervalMinutes}
                onChange={(e) => setIntervalMinutes(Number(e.target.value))}
                className="ml-1 bg-transparent font-medium text-slate-800 border-b border-slate-300 focus:outline-none"
              >
                <option value={15}>Every 15 min</option>
                <option value={30}>Every 30 min</option>
                <option value={60}>Every 60 min</option>
                <option value={180}>Every 3 hours</option>
              </select>
            </span>
            <span>All custom URLs are validated for public HTTPS domains before server-side scanning.</span>
          </div>
        </form>

        {formError && (
          <p role="alert" className="mt-3 text-sm text-red-700 font-medium">
            {formError}
          </p>
        )}
      </section>

      {/* Latest Scan Execution Report */}
      {lastScan && lastScan.portalReports.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-semibold text-slate-900">Latest Scan Report</h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {new Date(lastScan.completedAt).toLocaleTimeString()}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 text-xs">
            {lastScan.portalReports.map((rep) => (
              <div
                key={rep.portalId}
                className="border border-slate-200 rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 truncate">{rep.portalName}</div>
                  <div className="text-slate-500 truncate">{rep.method}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono tabular-nums font-semibold text-blue-700">
                    {rep.found} found
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Configured Portals Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Active</th>
                <th className="py-3 px-4">Portal &amp; URL Pattern</th>
                <th className="py-3 px-4">Region</th>
                <th className="py-3 px-4">Method</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Last Found</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {portals.map((portal) => {
                const isThisScanning = scanningPortalId === portal.id;
                return (
                  <tr key={portal.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4">
                      <input
                        type="checkbox"
                        checked={portal.enabled}
                        onChange={(e) => onTogglePortal(portal.id, e.target.checked)}
                        aria-label={`Enable scanning for ${portal.name}`}
                        className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 cursor-pointer"
                      />
                    </td>
                    <td className="py-3.5 px-4 max-w-[340px]">
                      <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                        <span className="truncate">{portal.name}</span>
                        <a
                          href={portal.urlPattern.replace(/\{[^}]+\}/g, 'engineer')}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open ${portal.name} in new tab`}
                          className="text-slate-400 hover:text-blue-700 shrink-0"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                      <div className="text-xs font-mono text-slate-500 truncate mt-0.5">
                        {portal.urlPattern}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {portal.region}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {STRATEGY_LABEL[portal.strategy]}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                      <div className="font-semibold text-slate-900">{portal.lastJobsFound} roles</div>
                      <div className="text-slate-400">
                        {portal.lastScannedAt
                          ? new Date(portal.lastScannedAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : 'Never'}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isScanning || isThisScanning}
                          onClick={() => onScanPortal(portal.id)}
                          aria-label={`Scan ${portal.name} now`}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-md transition-colors"
                        >
                          {isThisScanning ? 'Scanning…' : 'Scan Now'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeletePortal(portal.id)}
                          aria-label={`Remove ${portal.name}`}
                          className="p-1.5 text-slate-400 hover:text-red-700 rounded-md hover:bg-red-50 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
