import React from 'react';
import { AnalyticsDashboardData } from '../utils/analytics';

interface AnalyticsViewProps {
  analytics: AnalyticsDashboardData;
}

export function AnalyticsView({ analytics }: AnalyticsViewProps) {
  const maxWeekly = Math.max(
    1,
    ...analytics.weeklyVelocity.map((w) => Math.max(w.applied, w.interviews)),
  );
  const maxSkillDemand = Math.max(1, ...analytics.topSkills.map((s) => s.demandCount));

  return (
    <div className="space-y-6">
      {/* Top KPI Row */}
      <section className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Applications Sent</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1.5">
            {analytics.totalApplications}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {analytics.offersCount} written offer{analytics.offersCount === 1 ? '' : 's'} received
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Interview Conversion Rate</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-blue-700 mt-1.5">
            {analytics.interviewRatePct}%
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {analytics.activeInterviews} currently in interview stages
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Average Profile Match</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1.5">
            {analytics.avgMatchScore}%
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Avg culture fit: <span className="font-mono tabular-nums">{analytics.avgCultureScore}%</span>
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Visa-Sponsored Pipeline</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-emerald-700 mt-1.5">
            {analytics.visaSponsoredJobs}/{analytics.totalJobs}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {analytics.totalJobs > 0
              ? `${Math.round((analytics.visaSponsoredJobs / analytics.totalJobs) * 100)}% of aggregated roles`
              : '0%'}
          </div>
        </div>
      </section>

      {/* Conversion Funnel + Weekly Activity Velocity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Application Conversion Funnel</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Cumulative progression across German and European hiring rounds
            </p>
          </div>

          <div className="space-y-3.5">
            {analytics.funnel.map((step) => (
              <div key={step.stage} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800">{step.stage}</span>
                  <span className="font-mono tabular-nums text-slate-600">
                    <strong className="text-slate-900">{step.count}</strong> · {step.conversionPct}%
                  </span>
                </div>
                <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-700 rounded-full transition-all"
                    style={{ width: `${Math.max(step.conversionPct, step.count > 0 ? 6 : 0)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Weekly Search Velocity</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Applications submitted vs. interviews conducted per week
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600 shrink-0">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-blue-700 inline-block" aria-hidden="true" />
                Applied
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" aria-hidden="true" />
                Interviews
              </span>
            </div>
          </div>

          <svg
            viewBox="0 0 420 185"
            role="img"
            aria-label="Weekly applications and interviews bar chart"
            className="w-full h-48"
          >
            {[0, 1, 2, 3].map((row) => {
              const y = 20 + row * 40;
              return (
                <line
                  key={row}
                  x1="28"
                  y1={y}
                  x2="404"
                  y2={y}
                  stroke="#E2E8F0"
                  strokeDasharray="3 3"
                />
              );
            })}

            {analytics.weeklyVelocity.map((point, idx) => {
              const groupX = 56 + idx * 92;
              const appliedH = Math.round((point.applied / maxWeekly) * 116);
              const ivH = Math.round((point.interviews / maxWeekly) * 116);
              const baseY = 148;
              return (
                <g key={point.weekLabel}>
                  <rect
                    x={groupX}
                    y={baseY - appliedH}
                    width="24"
                    height={Math.max(appliedH, 2)}
                    rx="3"
                    fill="#1D4ED8"
                  />
                  <text
                    x={groupX + 12}
                    y={baseY - appliedH - 6}
                    textAnchor="middle"
                    fontSize="11"
                    fill="#0F172A"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {point.applied}
                  </text>

                  <rect
                    x={groupX + 30}
                    y={baseY - ivH}
                    width="24"
                    height={Math.max(ivH, 2)}
                    rx="3"
                    fill="#16A34A"
                  />
                  <text
                    x={groupX + 42}
                    y={baseY - ivH - 6}
                    textAnchor="middle"
                    fontSize="11"
                    fill="#0F172A"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {point.interviews}
                  </text>

                  <text
                    x={groupX + 27}
                    y="170"
                    textAnchor="middle"
                    fontSize="11"
                    fill="#64748B"
                  >
                    {point.weekLabel}
                  </text>
                </g>
              );
            })}
          </svg>
        </section>
      </div>

      {/* Portal Performance ROI & Market Skill Demand */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">Job Portal ROI &amp; Match Quality</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Which German and European job boards deliver the highest profile match and interview callbacks
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Portal</th>
                  <th className="py-2.5 px-4 text-right">Roles</th>
                  <th className="py-2.5 px-4 text-right">Avg Match</th>
                  <th className="py-2.5 px-4 text-right">Visa %</th>
                  <th className="py-2.5 px-4 text-right">Applied</th>
                  <th className="py-2.5 px-4 text-right">Callbacks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {analytics.portalRoi.map((row) => (
                  <tr key={row.portalName} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-medium text-slate-900">{row.portalName}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {row.jobsCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-blue-700">
                      {row.avgMatchScore}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                      {row.visaRatioPct}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {row.applicationsCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {row.interviewsCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">German Market Skill Demand</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Most requested technologies across your aggregated roles vs. your master profile
            </p>
          </div>
          <div className="space-y-3">
            {analytics.topSkills.map((item) => (
              <div key={item.skill} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800">{item.skill}</span>
                  <span className="font-mono tabular-nums text-slate-500">
                    {item.demandCount} roles ·{' '}
                    <span className={item.hasSkill ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                      {item.hasSkill ? 'In Profile' : 'Gap'}
                    </span>
                  </span>
                </div>
                <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${item.hasSkill ? 'bg-blue-700' : 'bg-amber-500'}`}
                    style={{ width: `${Math.round((item.demandCount / maxSkillDemand) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
