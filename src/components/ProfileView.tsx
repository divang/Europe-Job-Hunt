import React, { useState } from 'react';
import { Check, Save } from 'lucide-react';
import {
  AlertCriteria,
  CandidateProfile,
  CultureDimension,
  GermanLevel,
  WorkMode,
} from '../types';

interface ProfileViewProps {
  profile: CandidateProfile;
  alertCriteria: AlertCriteria;
  onSaveProfileAndAlerts: (
    profile: CandidateProfile,
    alertCriteria: AlertCriteria,
  ) => Promise<void>;
}

const CULTURE_LABELS: Array<{ key: CultureDimension; label: string; desc: string }> = [
  { key: 'workLifeBalance', label: 'Work-Life Balance & 30-Day Urlaub', desc: 'Respect for hours, IG Metall / family-friendly norms' },
  { key: 'englishCulture', label: 'English-First Engineering Culture', desc: 'English used daily across docs, standups, and leadership' },
  { key: 'visaRelocationSupport', label: 'EU Blue Card & Relocation Support', desc: 'Visa legal processing, housing concierge, relocation bonus' },
  { key: 'engineeringExcellence', label: 'Engineering Autonomy & Craft', desc: 'Modern TypeScript/Cloud stacks, strong CI/CD & architecture' },
  { key: 'remoteFlexibility', label: 'Hybrid / Remote EU Flexibility', desc: 'Work-from-home days and EU workation policies' },
  { key: 'flatHierarchy', label: 'Flat Hierarchy & Ownership', desc: 'Low bureaucracy and direct access to engineering leadership' },
];

export function ProfileView({
  profile,
  alertCriteria,
  onSaveProfileAndAlerts,
}: ProfileViewProps) {
  const [draftProfile, setDraftProfile] = useState<CandidateProfile>(profile);
  const [draftAlerts, setDraftAlerts] = useState<AlertCriteria>(alertCriteria);
  const [skillsText, setSkillsText] = useState(profile.skills.join(', '));
  const [citiesText, setCitiesText] = useState(profile.targetCities.join(', '));
  const [rolesText, setRolesText] = useState(profile.targetRoles.join(', '));
  const [alertKeywordsText, setAlertKeywordsText] = useState(alertCriteria.keywords.join(', '));
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    try {
      const nextProfile: CandidateProfile = {
        ...draftProfile,
        skills: skillsText.split(',').map((s) => s.trim()).filter(Boolean),
        targetCities: citiesText.split(',').map((s) => s.trim()).filter(Boolean),
        targetRoles: rolesText.split(',').map((s) => s.trim()).filter(Boolean),
      };
      const nextAlerts: AlertCriteria = {
        ...draftAlerts,
        keywords: alertKeywordsText.split(',').map((s) => s.trim()).filter(Boolean),
        preferredCities: nextProfile.targetCities,
      };
      await onSaveProfileAndAlerts(nextProfile, nextAlerts);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } finally {
      setSaving(false);
    }
  }

  function toggleWorkMode(mode: WorkMode) {
    setDraftProfile((prev) => {
      const exists = prev.preferredWorkModes.includes(mode);
      const next = exists
        ? prev.preferredWorkModes.filter((m) => m !== mode)
        : [...prev.preferredWorkModes, mode];
      return { ...prev, preferredWorkModes: next.length > 0 ? next : [mode] };
    });
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {/* Top Save Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Matching Profile, Culture Weights &amp; Real-Time Alert Criteria
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Changes immediately re-rank all aggregated European &amp; German jobs and update live notification triggers.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {savedNotice && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
              <Check className="w-4 h-4" />
              Saved &amp; feed re-ranked
            </span>
          )}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving…' : 'Save Preferences'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Core Profile & German Market Relocation */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <h3 className="text-sm font-semibold text-slate-900">Candidate &amp; Relocation Profile</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prof-name" className="block text-xs font-medium text-slate-700 mb-1">
                Full Name
              </label>
              <input
                id="prof-name"
                type="text"
                value={draftProfile.fullName}
                onChange={(e) => setDraftProfile({ ...draftProfile, fullName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="prof-headline" className="block text-xs font-medium text-slate-700 mb-1">
                Professional Headline
              </label>
              <input
                id="prof-headline"
                type="text"
                value={draftProfile.headline}
                onChange={(e) => setDraftProfile({ ...draftProfile, headline: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="prof-german" className="block text-xs font-medium text-slate-700 mb-1">
                German Language Level
              </label>
              <select
                id="prof-german"
                value={draftProfile.germanLevel}
                onChange={(e) =>
                  setDraftProfile({ ...draftProfile, germanLevel: e.target.value as GermanLevel })
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              >
                <option value="None (English Only)">None (English Only)</option>
                <option value="A2">A2 (Elementary)</option>
                <option value="B1">B1 (Intermediate — Goethe)</option>
                <option value="B2">B2 (Upper Intermediate)</option>
                <option value="C1">C1 (Business Fluent)</option>
                <option value="Native">Native</option>
              </select>
            </div>

            <div>
              <label htmlFor="prof-salary" className="block text-xs font-medium text-slate-700 mb-1">
                Minimum Annual Salary (EUR)
              </label>
              <input
                id="prof-salary"
                type="number"
                step={2000}
                value={draftProfile.minSalaryEur}
                onChange={(e) =>
                  setDraftProfile({ ...draftProfile, minSalaryEur: Number(e.target.value) || 0 })
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={draftProfile.needsVisaSponsorship}
                onChange={(e) =>
                  setDraftProfile({ ...draftProfile, needsVisaSponsorship: e.target.checked })
                }
                className="w-4 h-4 rounded border-slate-300 text-blue-700"
              />
              Prioritize EU Blue Card / Visa Sponsorship roles
            </label>

            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-600">Work modes:</span>
              {(['Hybrid', 'Remote', 'On-site'] as WorkMode[]).map((mode) => {
                const active = draftProfile.preferredWorkModes.includes(mode);
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => toggleWorkMode(mode)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                      active
                        ? 'bg-blue-50 border-blue-200 text-blue-800'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {mode}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="prof-roles" className="block text-xs font-medium text-slate-700 mb-1">
              Target Job Titles (comma-separated)
            </label>
            <input
              id="prof-roles"
              type="text"
              value={rolesText}
              onChange={(e) => setRolesText(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label htmlFor="prof-skills" className="block text-xs font-medium text-slate-700 mb-1">
              Core Technical Skills (comma-separated)
            </label>
            <input
              id="prof-skills"
              type="text"
              value={skillsText}
              onChange={(e) => setSkillsText(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label htmlFor="prof-cities" className="block text-xs font-medium text-slate-700 mb-1">
              Preferred German &amp; European Cities (comma-separated)
            </label>
            <input
              id="prof-cities"
              type="text"
              value={citiesText}
              onChange={(e) => setCitiesText(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label htmlFor="prof-master-cv" className="block text-xs font-medium text-slate-700">
                Master Resume (Base for AI Tailoring)
              </label>
              {draftProfile.resumePdfUrl && (
                <a
                  href={draftProfile.resumePdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                >
                  Open Uploaded CV (PDF)
                </a>
              )}
            </div>
            <textarea
              id="prof-master-cv"
              rows={14}
              value={draftProfile.masterResume}
              onChange={(e) => setDraftProfile({ ...draftProfile, masterResume: e.target.value })}
              className="w-full font-mono text-xs leading-relaxed border border-slate-200 rounded-lg p-3.5 bg-slate-50/50 focus:outline-none focus:border-blue-600"
            />
          </div>
        </section>

        {/* Right: Culture Priorities & Real-Time Notification Rules */}
        <div className="xl:col-span-5 space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Company Culture Weighting</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Rate importance from 1 (low) to 5 (critical) to prioritize employers that match your culture
              </p>
            </div>

            <div className="space-y-4">
              {CULTURE_LABELS.map((item) => {
                const value = draftProfile.cultureWeights[item.key] ?? 3;
                return (
                  <div key={item.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor={`culture-${item.key}`} className="font-medium text-slate-800">
                        {item.label}
                      </label>
                      <span className="font-mono tabular-nums font-semibold text-blue-700">
                        {value}/5
                      </span>
                    </div>
                    <input
                      id={`culture-${item.key}`}
                      type="range"
                      min={1}
                      max={5}
                      value={value}
                      onChange={(e) =>
                        setDraftProfile({
                          ...draftProfile,
                          cultureWeights: {
                            ...draftProfile.cultureWeights,
                            [item.key]: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full accent-blue-700 cursor-pointer"
                    />
                    <p className="text-[11px] text-slate-500">{item.desc}</p>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Real-Time Notification Rules</h3>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftAlerts.enabled}
                  onChange={(e) => setDraftAlerts({ ...draftAlerts, enabled: e.target.checked })}
                  className="w-4 h-4 rounded border-slate-300 text-blue-700"
                />
                Active
              </label>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="alert-min-score" className="font-medium text-slate-700">
                  Minimum Overall Match Score
                </label>
                <span className="font-mono tabular-nums font-semibold text-blue-700">
                  {draftAlerts.minOverallScore}%
                </span>
              </div>
              <input
                id="alert-min-score"
                type="range"
                min={60}
                max={95}
                value={draftAlerts.minOverallScore}
                onChange={(e) =>
                  setDraftAlerts({ ...draftAlerts, minOverallScore: Number(e.target.value) })
                }
                className="w-full accent-blue-700 cursor-pointer"
              />
            </div>

            <div className="space-y-2">
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftAlerts.requireVisaSponsorship}
                  onChange={(e) =>
                    setDraftAlerts({ ...draftAlerts, requireVisaSponsorship: e.target.checked })
                  }
                  className="w-4 h-4 rounded border-slate-300 text-blue-700"
                />
                Only notify for roles offering visa sponsorship
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftAlerts.englishOnlyOk}
                  onChange={(e) =>
                    setDraftAlerts({ ...draftAlerts, englishOnlyOk: e.target.checked })
                  }
                  className="w-4 h-4 rounded border-slate-300 text-blue-700"
                />
                Exclude roles requiring B2/C1 German
              </label>
            </div>

            <div>
              <label htmlFor="alert-keywords" className="block text-xs font-medium text-slate-700 mb-1">
                Trigger Keywords (comma-separated)
              </label>
              <input
                id="alert-keywords"
                type="text"
                value={alertKeywordsText}
                onChange={(e) => setAlertKeywordsText(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
          </section>
        </div>
      </div>
    </form>
  );
}
