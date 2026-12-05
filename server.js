const express = require('express');
const path = require('path');
const { GoogleGenAI, Type } = require('@google/genai');

const app = express();
const PORT = process.env.PORT || 8080;
const MODEL_NAME = 'gemini-3.5-flash-lite';

app.use(express.json({ limit: '20mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const ALLOWED_CATEGORIES = [
  'Road & Footpath',
  'Waterlogging',
  'Accessibility',
  'Public Notice',
  'Metro & Transit',
  'Sanitation',
];

const ALLOWED_URGENCY = ['High', 'Medium', 'Low'];

const ALLOWED_AUTHORITIES = ['PMC', 'PCMC', 'Pune Metro (MahaMetro)'];

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    issue_title: {
      type: Type.STRING,
      description: 'Concise, clear title summarizing the civic notice, hazard, or commuter complaint.',
    },
    summaries: {
      type: Type.OBJECT,
      description: 'Plain, jargon-free explanation of the issue/notice in English, Marathi, and Hindi.',
      properties: {
        english: {
          type: Type.STRING,
          description: 'Plain, citizen-friendly summary in English.',
        },
        marathi: {
          type: Type.STRING,
          description: 'Plain, citizen-friendly summary in Marathi (मराठी, Devanagari script).',
        },
        hindi: {
          type: Type.STRING,
          description: 'Plain, citizen-friendly summary in Hindi (हिंदी, Devanagari script).',
        },
      },
      required: ['english', 'marathi', 'hindi'],
    },
    category: {
      type: Type.STRING,
      enum: ALLOWED_CATEGORIES,
      description: 'Best matching civic category.',
    },
    urgency: {
      type: Type.STRING,
      enum: ALLOWED_URGENCY,
      description: 'Urgency level based on safety, accessibility risk, and immediacy.',
    },
    accessibility_impact_score: {
      type: Type.INTEGER,
      description: 'Integer 1 to 10 indicating impact on wheelchair users, visually impaired citizens, elderly commuters, or pedestrians (10 = severe barrier/danger).',
    },
    target_authority: {
      type: Type.STRING,
      enum: ALLOWED_AUTHORITIES,
      description: 'Primary Pune civic or transit authority responsible.',
    },
    department: {
      type: Type.STRING,
      description: 'Specific department name (e.g., "PMC Road Maintenance Dept", "PMC Water Supply Dept", "MahaMetro Accessibility Desk", "PCMC Drainage & Stormwater Dept").',
    },
    action_steps: {
      type: Type.ARRAY,
      description: 'Exactly 3 concise, practical action steps for the citizen.',
      items: {
        type: Type.STRING,
      },
    },
    grievance_draft: {
      type: Type.STRING,
      description: 'Formal, ready-to-submit complaint letter or acknowledgment/escalation draft addressed to the target authority and department, with today date and Pune location/station filled in.',
    },
  },
  required: [
    'issue_title',
    'summaries',
    'category',
    'urgency',
    'accessibility_impact_score',
    'target_authority',
    'department',
    'action_steps',
    'grievance_draft',
  ],
};

function stripDataUrlPrefix(base64OrDataUrl) {
  if (!base64OrDataUrl || typeof base64OrDataUrl !== 'string') return '';
  const commaIdx = base64OrDataUrl.indexOf(',');
  if (base64OrDataUrl.startsWith('data:') && commaIdx !== -1) {
    return base64OrDataUrl.slice(commaIdx + 1);
  }
  return base64OrDataUrl;
}

function normalizeAnalysis(raw) {
  const score = Number.parseInt(raw.accessibility_impact_score, 10);
  const clampedScore = Number.isFinite(score) ? Math.min(10, Math.max(1, score)) : 5;

  const steps = Array.isArray(raw.action_steps)
    ? raw.action_steps.map((s) => String(s).trim()).filter(Boolean).slice(0, 3)
    : [];
  while (steps.length < 3) {
    steps.push('Contact the designated Pune civic helpline or submit the drafted grievance below.');
  }

  return {
    issue_title: String(raw.issue_title || 'Pune Civic Issue Report').trim(),
    summaries: {
      english: String(raw.summaries?.english || '').trim(),
      marathi: String(raw.summaries?.marathi || '').trim(),
      hindi: String(raw.summaries?.hindi || '').trim(),
    },
    category: ALLOWED_CATEGORIES.includes(raw.category) ? raw.category : 'Public Notice',
    urgency: ALLOWED_URGENCY.includes(raw.urgency) ? raw.urgency : 'Medium',
    accessibility_impact_score: clampedScore,
    target_authority: ALLOWED_AUTHORITIES.includes(raw.target_authority)
      ? raw.target_authority
      : 'PMC',
    department: String(raw.department || 'Citizen Grievance Redressal Cell').trim(),
    action_steps: steps,
    grievance_draft: String(raw.grievance_draft || '').trim(),
  };
}

app.get('/healthz', (req, res) => {
  res.json({
    status: 'ok',
    service: 'civiclens-pune',
    model: MODEL_NAME,
  });
});

app.get('/api/config', (req, res) => {
  res.json({
    hasServerKey: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()),
    model: MODEL_NAME,
  });
});

app.post('/api/analyze', async (req, res) => {
  try {
    const headerKey = req.get('x-gemini-api-key');
    const apiKey = (headerKey && headerKey.trim()) || (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());

    if (!apiKey) {
      return res.status(400).json({
        error: 'Gemini API key is missing. Set GEMINI_API_KEY on the server or enter a temporary key in the top-right "API Key" drawer.',
      });
    }

    const { text, station, image, audio } = req.body || {};
    const trimmedText = typeof text === 'string' ? text.trim() : '';
    const trimmedStation = typeof station === 'string' ? station.trim() : '';

    const hasImage = Boolean(image && image.data && image.mimeType);
    const hasAudio = Boolean(audio && audio.data && audio.mimeType);

    if (!trimmedText && !hasImage && !hasAudio) {
      return res.status(400).json({
        error: 'Please provide a photo, voice recording, or complaint text to analyze.',
      });
    }

    const todayStr = new Date().toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });

    const systemPrompt = [
      'You are CivicLens Pune, an expert multilingual civic accessibility & municipal notice assistant for Pune and Pimpri-Chinchwad (Maharashtra, India).',
      'Your mission: decode Marathi, Hindi, or English municipal notices, roadside signs, and citizen accessibility/infrastructure complaints into clear, empathetic, actionable civic intelligence.',
      `Current date in Pune (IST): ${todayStr}.`,
      trimmedStation
        ? `User-selected Pune Area / Metro Station: ${trimmedStation}.`
        : 'No specific Pune Area / Metro Station was pre-selected; infer location from the image/text if mentioned, or state "Pune (location as observed)".',
      'Routing guidance:',
      '- Use "PMC" for Pune Municipal Corporation areas (Shivajinagar, Civil Court, Deccan, Kothrud, JM Road, FC Road, Swargate, Baner, Viman Nagar, Hadapsar, etc.).',
      '- Use "PCMC" for Pimpri-Chinchwad Municipal Corporation areas (PCMC, Nigdi, Akurdi, Bhosari, Wakad, Pimpri, Chinchwad).',
      '- Use "Pune Metro (MahaMetro)" for Metro stations, lifts, escalators, tactile paths inside/immediately outside Metro gates, Aqua Line, Purple Line, or Pink Line (Line 3 Hinjewadi–Shivajinagar).',
      'Output rules:',
      '- Provide plain, jargon-free summaries in ALL 3 languages: English, Marathi (natural Devanagari), and Hindi (natural Devanagari).',
      '- Score accessibility_impact_score (1-10) objectively: 8-10 for blocked tactile paths, broken footpaths with open pits, out-of-order station lifts/ramps, or severe waterlogging; 4-7 for diversions, water cuts, or moderate obstacles; 1-3 for minor informational notices.',
      '- Provide exactly 3 concise, practical action_steps for the citizen.',
      '- Write grievance_draft as a formal, ready-to-submit letter/email addressed to the target authority and specific department, with today’s date and the Pune location/station already filled in (use [Citizen Name / Contact] only for personal sender signature). If the input is an informational public notice (like a scheduled water cut), frame the draft either as a formal request for vulnerable-citizen support/tanker/signage clarity or compliance inquiry as appropriate.',
    ].join('\n');

    const parts = [{ text: systemPrompt }];

    if (hasImage) {
      const cleanImageData = stripDataUrlPrefix(image.data);
      if (cleanImageData) {
        parts.push({
          inlineData: {
            mimeType: image.mimeType,
            data: cleanImageData,
          },
        });
      }
    }

    if (hasAudio) {
      const cleanAudioData = stripDataUrlPrefix(audio.data);
      if (cleanAudioData) {
        parts.push({
          inlineData: {
            mimeType: audio.mimeType,
            data: cleanAudioData,
          },
        });
      }
    }

    if (trimmedText) {
      parts.push({
        text: `Citizen input / complaint / caption:\n${trimmedText}`,
      });
    } else if (hasImage && !hasAudio) {
      parts.push({
        text: 'Analyze the attached image carefully. Read all visible Marathi, Hindi, or English text and inspect any civic/accessibility hazards.',
      });
    } else if (hasAudio) {
      parts.push({
        text: 'Listen to the attached citizen voice recording (which may be in Marathi, Hindi, or English) and analyze the civic/accessibility issue.',
      });
    }

    const ai = new GoogleGenAI({ apiKey });

    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: [{ role: 'user', parts }],
      config: {
        temperature: 0.2,
        responseMimeType: 'application/json',
        responseSchema: RESPONSE_SCHEMA,
      },
    });

    const rawText = response.text;
    if (!rawText) {
      return res.status(502).json({
        error: 'Gemini returned an empty response. Please try again.',
      });
    }

    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (parseErr) {
      return res.status(502).json({
        error: 'Failed to parse structured JSON from Gemini.',
        raw: rawText,
      });
    }

    const analysis = normalizeAnalysis(parsed);

    return res.json({
      analysis,
      model: MODEL_NAME,
      analyzedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Error in /api/analyze:', err);
    const status = err?.status || err?.statusCode || 500;
    const message =
      err?.message ||
      'An unexpected error occurred while calling Gemini.';
    return res.status(status >= 400 && status < 600 ? status : 500).json({
      error: message,
    });
  }
});

app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`CivicLens Pune listening on http://0.0.0.0:${PORT} (model: ${MODEL_NAME})`);
});
