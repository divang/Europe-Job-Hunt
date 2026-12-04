import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { CandidateProfile, JobListing, PortalSource, TailoredDocuments } from '../src/types/index.ts';

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function generateTailoredApplication(params: {
  profile: CandidateProfile;
  job: JobListing;
  language: 'EN' | 'DE';
  tone: 'German Formal' | 'Modern Tech' | 'Executive Concise';
}): Promise<TailoredDocuments> {
  const ai = createGeminiClient();
  if (!ai) {
    throw new Error(
      'GEMINI_API_KEY is not configured in Settings > Secrets. Please attach a Gemini API key to run AI tailoring.',
    );
  }

  const { profile, job, language, tone } = params;

  const languageDirective =
    language === 'DE'
      ? 'Write the Cover Letter (Anschreiben) in polished, natural German following German DIN 5008 business letter etiquette (Sehr geehrte Damen und Herren, clear structure, Mit freundlichen Grüßen), while keeping technical terms in standard industry English/German. Keep the tailored resume in clean English or bilingual headings suitable for German tech recruiters.'
      : 'Write both the tailored resume and cover letter in crisp European business English tailored for German hiring managers (explicitly noting EU Blue Card eligibility / relocation readiness if relevant).';

  const prompt = `You are a senior European & German technical career strategist.
Tailor the candidate's master resume and write a bespoke cover letter (Anschreiben) for this exact job opening.

TARGET JOB:
- Role: ${job.title}
- Company: ${job.company}
- Location: ${job.location} (${job.workMode})
- Portal: ${job.portalName}
- Visa Sponsorship: ${job.visaSponsorship ? 'Yes' : 'Not explicitly stated'}
- German Level Required: ${job.germanRequired}
- Core Skills Requested: ${job.skills.join(', ')}
- Culture Highlights: ${job.culture.highlights.join('; ')}
- Description: ${job.description}

CANDIDATE PROFILE:
- Name: ${profile.fullName}
- Headline: ${profile.headline}
- Years of Experience: ${profile.yearsExperience}
- German Level: ${profile.germanLevel}
- Needs Visa Sponsorship: ${profile.needsVisaSponsorship ? 'Yes (EU Blue Card eligible)' : 'No'}
- Core Skills: ${profile.skills.join(', ')}

MASTER RESUME:
${profile.masterResume}

REQUIREMENTS:
- Tone: ${tone}
- ${languageDirective}
- Never fabricate employers, degrees, or credentials that are not in the Master Resume. Rephrase, re-prioritize, and align genuine achievements to match the job's ATS keywords and company culture.
- Return valid JSON matching the schema.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          tailoredSummary: {
            type: Type.STRING,
            description: '2-3 sentence targeted executive summary aligned to the job.',
          },
          tailoredResume: {
            type: Type.STRING,
            description: 'Complete ATS-optimized tailored resume text in clean plain-text formatting.',
          },
          coverLetter: {
            type: Type.STRING,
            description: 'Complete bespoke cover letter / German Anschreiben ready to send.',
          },
          atsKeywordsAdded: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Up to 8 ATS keywords woven naturally into the resume.',
          },
          keyChanges: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '3 to 5 concise bullet notes explaining what was tailored.',
          },
          estimatedAtsScore: {
            type: Type.INTEGER,
            description: 'Realistic ATS keyword alignment percentage between 75 and 99.',
          },
        },
        required: [
          'tailoredSummary',
          'tailoredResume',
          'coverLetter',
          'atsKeywordsAdded',
          'keyChanges',
          'estimatedAtsScore',
        ],
      },
    },
  });

  const raw = (response.text ?? '').trim();
  if (!raw) {
    throw new Error('Gemini returned an empty response while tailoring documents.');
  }

  const parsed = JSON.parse(raw) as Omit<TailoredDocuments, 'jobId' | 'language' | 'tone' | 'generatedAt'>;

  return {
    jobId: job.id,
    language,
    tone,
    tailoredSummary: parsed.tailoredSummary,
    tailoredResume: parsed.tailoredResume,
    coverLetter: parsed.coverLetter,
    atsKeywordsAdded: Array.isArray(parsed.atsKeywordsAdded) ? parsed.atsKeywordsAdded.slice(0, 10) : [],
    keyChanges: Array.isArray(parsed.keyChanges) ? parsed.keyChanges.slice(0, 6) : [],
    estimatedAtsScore: Math.max(70, Math.min(99, Number(parsed.estimatedAtsScore) || 88)),
    generatedAt: new Date().toISOString(),
  };
}

export interface DiscoveredPortalJob {
  title: string;
  company: string;
  location: string;
  country: string;
  workMode: 'Remote' | 'Hybrid' | 'On-site';
  visaSponsorship: boolean;
  germanRequired: 'None (English Only)' | 'A2' | 'B1' | 'B2' | 'C1' | 'Native';
  sourceUrl: string;
  applyUrl?: string;
  companyCareersUrl?: string;
  skills: string[];
  description: string;
  salaryMinEur?: number;
  salaryMaxEur?: number;
}

/**
 * Uses Gemini Google Search grounding to discover fresh European/German job listings
 * with EXACT individual job-detail URLs from portals that block direct HTML scraping
 * (e.g., LinkedIn, StepStone, Indeed, Xing, EURES, Make it in Germany).
 */
export async function discoverJobsViaSearchGrounding(
  portal: PortalSource,
  profile: CandidateProfile,
): Promise<{ jobs: DiscoveredPortalJob[]; groundedUrls: string[] }> {
  const ai = createGeminiClient();
  if (!ai) {
    return { jobs: [], groundedUrls: [] };
  }

  const targetRole = profile.targetRoles[0] || 'Principal Software Engineer';
  const topSkills = profile.skills.slice(0, 6).join(', ');
  const targetCities = profile.targetCities.slice(0, 4).join(', ') || 'Berlin, Munich, Amsterdam';

  const prompt = `Search for 3 real, currently open job postings on site:${portal.domain} OR on direct company ATS boards (greenhouse.io, lever.co, ashbyhq.com, myworkdayjobs.com) matching "${targetRole}" (skills: ${topSkills}) in ${targetCities} (Germany / Europe) suitable for English-speaking senior/staff/principal engineers${profile.needsVisaSponsorship ? ' with visa sponsorship or EU Blue Card relocation' : ''}.

CRITICAL URL RULE:
- "sourceUrl" MUST be an exact individual job-detail page URL from your search results (for example: linkedin.com/jobs/view/..., stepstone.de/stellenangebote--..., job-boards.greenhouse.io/.../jobs/..., jobs.ashbyhq.com/..., arbeitnow.com/jobs/companies/...).
- NEVER return a generic homepage, category page, or search results URL if a specific job posting URL is available in search results.
- Include "applyUrl" if a direct ATS application URL exists, and "companyCareersUrl" for the employer's official careers page.

Return ONLY a JSON array (no markdown fences) of up to 3 objects with keys:
- title (string)
- company (string)
- location (string, e.g. "Berlin, Germany")
- country (string, e.g. "Germany")
- workMode ("Remote" | "Hybrid" | "On-site")
- visaSponsorship (boolean)
- germanRequired ("None (English Only)" | "A2" | "B1" | "B2" | "C1")
- sourceUrl (exact https URL of the specific job posting)
- applyUrl (optional direct https ATS/application URL)
- companyCareersUrl (optional official employer careers URL)
- skills (string array of 4-6 tech skills)
- description (2-3 sentence summary of the role)
- salaryMinEur (optional number)
- salaryMaxEur (optional number)`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      tools: [{ googleSearch: {} }],
    },
  });

  const groundingChunks =
    response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const groundedUrls = groundingChunks
    .map((c) => c.web?.uri)
    .filter((u): u is string => typeof u === 'string' && /^https?:\/\//i.test(u));

  const text = (response.text ?? '').trim();
  const jsonMatch = text.match(/\[[\s\S]*\]/);
  if (!jsonMatch) {
    return { jobs: [], groundedUrls };
  }

  try {
    const arr = JSON.parse(jsonMatch[0]) as DiscoveredPortalJob[];
    if (!Array.isArray(arr)) return { jobs: [], groundedUrls };
    const sanitized = arr
      .filter((item) => item && typeof item.title === 'string' && typeof item.company === 'string')
      .slice(0, 3)
      .map((item, idx) => {
        const resolvedSource =
          typeof item.sourceUrl === 'string' && /^https?:\/\//i.test(item.sourceUrl)
            ? item.sourceUrl.trim()
            : groundedUrls[idx] || portal.urlPattern.replace(/\{[^}]+\}/g, 'engineer');
        const resolvedApply =
          typeof item.applyUrl === 'string' && /^https?:\/\//i.test(item.applyUrl)
            ? item.applyUrl.trim()
            : resolvedSource;
        const resolvedCareers =
          typeof item.companyCareersUrl === 'string' && /^https?:\/\//i.test(item.companyCareersUrl)
            ? item.companyCareersUrl.trim()
            : undefined;

        return {
          title: item.title.trim(),
          company: item.company.trim(),
          location: (item.location || 'Berlin, Germany').trim(),
          country: (item.country || 'Germany').trim(),
          workMode: (['Remote', 'Hybrid', 'On-site'].includes(item.workMode)
            ? item.workMode
            : 'Hybrid') as 'Remote' | 'Hybrid' | 'On-site',
          visaSponsorship: Boolean(item.visaSponsorship),
          germanRequired: (['None (English Only)', 'A2', 'B1', 'B2', 'C1', 'Native'].includes(
            item.germanRequired,
          )
            ? item.germanRequired
            : 'None (English Only)') as DiscoveredPortalJob['germanRequired'],
          sourceUrl: resolvedSource,
          applyUrl: resolvedApply,
          companyCareersUrl: resolvedCareers,
          skills:
            Array.isArray(item.skills) && item.skills.length > 0
              ? item.skills.slice(0, 6).map(String)
              : ['Java', 'Distributed Systems', 'Cloud'],
          description: (item.description || `Role discovered on ${portal.name}.`).trim(),
          salaryMinEur: typeof item.salaryMinEur === 'number' ? item.salaryMinEur : undefined,
          salaryMaxEur: typeof item.salaryMaxEur === 'number' ? item.salaryMaxEur : undefined,
        };
      });
    return { jobs: sanitized, groundedUrls };
  } catch {
    return { jobs: [], groundedUrls };
  }
}

export interface ParsedCvProfileResult {
  fullName: string;
  headline: string;
  email: string;
  phone: string;
  currentLocation: string;
  linkedinUrl: string;
  yearsExperience: number;
  germanLevel: CandidateProfile['germanLevel'];
  needsVisaSponsorship: boolean;
  skills: string[];
  targetRoles: string[];
  targetCities: string[];
  masterResume: string;
}

/**
 * Parses an uploaded PDF or plain-text CV in memory via Gemini 4 Hydrogen
 * into structured CandidateProfile fields for instant job-fitment matching.
 * Never persists any user CV to server disk.
 */
export async function parseCvWithGemini(input: {
  fileName: string;
  mimeType: string;
  base64Data?: string;
  textContent?: string;
}): Promise<ParsedCvProfileResult> {
  const ai = createGeminiClient();
  if (!ai) {
    throw new Error(
      'GEMINI_API_KEY is not configured in Settings > Secrets. Please attach a Gemini API key to parse uploaded CVs.',
    );
  }

  const instructions = `You are a technical recruiting parser for European & German software engineering roles.
Extract the candidate's real profile strictly from the provided CV without inventing employers, skills, or credentials.

Guidelines:
- "skills": extract up to 30 canonical technical skills present in the CV (e.g., Java, Python, TypeScript, Go, Rust, Kubernetes, AWS, Azure, Apache Kafka, Apache Spark, PostgreSQL, React, Docker, Terraform, LLM / GenAI, RAG, System Design).
- "germanLevel": classify strictly as one of "None (English Only)", "A2", "B1", "B2", "C1", or "Native" based on languages listed in the CV (default to "None (English Only)" if German is not mentioned).
- "needsVisaSponsorship": true if the candidate appears located outside the EU/EEA (e.g., India, US, etc.) without EU citizenship/work permit stated, otherwise false.
- "targetRoles": infer 3 to 5 suitable engineering titles matching their seniority (e.g., Senior Software Engineer, Staff Software Engineer, Principal Engineer, Solutions Architect).
- "targetCities": list preferred European/German cities if mentioned, otherwise ["Berlin", "Munich", "Hamburg", "Frankfurt", "Remote"].
- "masterResume": produce a clean, structured plain-text version of the candidate's CV (summary, skills, experience highlights, education) suitable for matching and cover-letter tailoring.`;

  const parts: Array<
    | { text: string }
    | { inlineData: { mimeType: string; data: string } }
  > = [];

  if (input.mimeType === 'application/pdf' && input.base64Data) {
    parts.push({
      inlineData: {
        mimeType: 'application/pdf',
        data: input.base64Data,
      },
    });
    parts.push({ text: instructions });
  } else {
    parts.push({
      text: `${instructions}\n\nCV TEXT (${input.fileName}):\n${(input.textContent || '').slice(0, 50000)}`,
    });
  }

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: { parts },
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          fullName: { type: Type.STRING },
          headline: { type: Type.STRING },
          email: { type: Type.STRING },
          phone: { type: Type.STRING },
          currentLocation: { type: Type.STRING },
          linkedinUrl: { type: Type.STRING },
          yearsExperience: { type: Type.INTEGER },
          germanLevel: {
            type: Type.STRING,
            enum: ['None (English Only)', 'A2', 'B1', 'B2', 'C1', 'Native'],
          },
          needsVisaSponsorship: { type: Type.BOOLEAN },
          skills: { type: Type.ARRAY, items: { type: Type.STRING } },
          targetRoles: { type: Type.ARRAY, items: { type: Type.STRING } },
          targetCities: { type: Type.ARRAY, items: { type: Type.STRING } },
          masterResume: { type: Type.STRING },
        },
        required: [
          'fullName',
          'headline',
          'yearsExperience',
          'germanLevel',
          'needsVisaSponsorship',
          'skills',
          'targetRoles',
          'targetCities',
          'masterResume',
        ],
      },
    },
  });

  const raw = (response.text ?? '').trim();
  if (!raw) {
    throw new Error('Gemini returned an empty response while parsing the CV.');
  }

  const parsed = JSON.parse(raw) as Partial<ParsedCvProfileResult>;
  const validLevels: CandidateProfile['germanLevel'][] = [
    'None (English Only)',
    'A2',
    'B1',
    'B2',
    'C1',
    'Native',
  ];

  return {
    fullName: (parsed.fullName || 'Candidate').trim().slice(0, 120),
    headline: (parsed.headline || 'Software Engineer').trim().slice(0, 200),
    email: (parsed.email || '').trim().slice(0, 160),
    phone: (parsed.phone || '').trim().slice(0, 40),
    currentLocation: (parsed.currentLocation || '').trim().slice(0, 140),
    linkedinUrl: (parsed.linkedinUrl || '').trim().slice(0, 300),
    yearsExperience: Math.max(0, Math.min(60, Math.round(Number(parsed.yearsExperience) || 5))),
    germanLevel: validLevels.includes(parsed.germanLevel as CandidateProfile['germanLevel'])
      ? (parsed.germanLevel as CandidateProfile['germanLevel'])
      : 'None (English Only)',
    needsVisaSponsorship: Boolean(parsed.needsVisaSponsorship),
    skills: Array.isArray(parsed.skills)
      ? parsed.skills.map((s) => String(s).trim()).filter(Boolean).slice(0, 40)
      : [],
    targetRoles: Array.isArray(parsed.targetRoles)
      ? parsed.targetRoles.map((s) => String(s).trim()).filter(Boolean).slice(0, 10)
      : ['Senior Software Engineer'],
    targetCities: Array.isArray(parsed.targetCities) && parsed.targetCities.length > 0
      ? parsed.targetCities.map((s) => String(s).trim()).filter(Boolean).slice(0, 10)
      : ['Berlin', 'Munich', 'Hamburg', 'Frankfurt', 'Remote'],
    masterResume: (parsed.masterResume || input.textContent || '').trim().slice(0, 45000),
  };
}

