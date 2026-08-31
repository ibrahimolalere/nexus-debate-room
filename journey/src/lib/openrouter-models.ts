export type ModelCategory = 'text' | 'image' | 'audio' | 'video';

export type OpenRouterArchitecture = {
  input_modalities?: string[];
  output_modalities?: string[];
  modality?: string;
};

export type OpenRouterModel = {
  id: string;
  name: string;
  description?: string;
  context_length?: number;
  supported_parameters?: string[];
  pricing?: {
    prompt?: string;
    completion?: string;
    image?: string;
  };
  architecture?: OpenRouterArchitecture;
  top_provider?: {
    context_length?: number;
    max_completion_tokens?: number;
    is_moderated?: boolean;
  };
  /** Unix timestamp when the model was added to OpenRouter */
  created?: number;
};

export type ParsedModel = {
  id: string;
  name: string;
  fullName: string;
  provider: string;
  providerId: string;
  desc: string;
  type: 'free' | 'paid';
  region: string;
  flag: string;
  colorClass: string;
  category: ModelCategory;
  inputModalities: string[];
  outputModalities: string[];
  supportedParameters: string[];
  supportsReasoning: boolean;
  supportsVision: boolean;
  supportsTools: boolean;
  created?: number;
};

export type ModelFeatureFilter = 'all' | 'reasoning' | 'vision';

export function modelSupportsReasoning(supportedParameters?: string[], modelId?: string): boolean {
  if (supportedParameters?.length) {
    if (supportedParameters.includes('reasoning') || supportedParameters.includes('include_reasoning')) {
      return true;
    }
  }
  if (modelId) return inferReasoningFromId(modelId);
  return false;
}

const REASONING_ID_PATTERNS = [
  /reasoner/i,
  /deepseek-r1/i,
  /\bo1[-/]/i,
  /\bo3[-/]/i,
  /\bo4[-/]/i,
  /thinking/i,
  /qwq/i,
  /gemini.*thinking/i,
  /kimi/i,
];

export function inferReasoningFromId(modelId: string): boolean {
  return REASONING_ID_PATTERNS.some((pattern) => pattern.test(modelId));
}

export function modelSupportsVision(inputModalities?: string[]): boolean {
  return inputModalities?.includes('image') ?? false;
}

export function modelSupportsTools(supportedParameters?: string[]): boolean {
  if (!supportedParameters?.length) return true;
  return supportedParameters.includes('tools');
}

export type ModelCapabilities = {
  supportsTools: boolean;
  supportsReasoning: boolean;
};

export function getModelCapabilities(
  modelMeta: Pick<OpenRouterModel, 'supported_parameters'> | null | undefined,
  modelId: string
): ModelCapabilities {
  const supportedParameters = modelMeta?.supported_parameters ?? [];
  return {
    supportsTools: modelSupportsTools(supportedParameters),
    supportsReasoning: modelSupportsReasoning(supportedParameters, modelId),
  };
}

export function buildOpenRouterClientConfig(
  apiKey: string,
  capabilities: ModelCapabilities,
  options?: { exposeReasoning?: boolean }
) {
  const exposeReasoning = options?.exposeReasoning ?? false;
  return {
    apiKey,
    headers: {
      'HTTP-Referer': 'https://gulliver-ai.test',
      'X-Title': 'GMX AI',
    },
    ...(capabilities.supportsReasoning && exposeReasoning
      ? { extraBody: { include_reasoning: true } }
      : {}),
  };
}

export function buildOpenRouterStreamProviderOptions(
  capabilities: ModelCapabilities,
  options?: { exposeReasoning?: boolean }
) {
  if (!capabilities.supportsReasoning) return undefined;
  const exposeReasoning = options?.exposeReasoning ?? false;
  return {
    openrouter: {
      reasoning: exposeReasoning
        ? { exclude: false, effort: 'medium' as const }
        : { exclude: true, effort: 'low' as const },
    },
  };
}

export function parseOpenRouterModel(
  m: OpenRouterModel & { desc?: string; type?: string },
  getProviderInfo: (id: string) => { name: string; region: string; flag: string; colorClass: string },
  cleanModelName: (name: string, providerName: string) => string
): ParsedModel {
  const providerId = m.id.split('/')[0]?.toLowerCase() || '';
  const providerInfo = getProviderInfo(m.id);
  const isFree =
    m.id.endsWith(':free') ||
    (m.pricing &&
      parseFloat(m.pricing.prompt || '0') === 0 &&
      parseFloat(m.pricing.completion || '0') === 0) ||
    m.type === 'free';
  const category = getModelCategory(m);
  const inputModalities = m.architecture?.input_modalities ?? ['text'];
  const outputModalities = m.architecture?.output_modalities ?? ['text'];
  const supportedParameters = m.supported_parameters ?? [];

  return {
    id: m.id,
    name: cleanModelName(m.name, providerInfo.name),
    fullName: m.name,
    provider: providerInfo.name,
    providerId,
    desc: m.description || m.desc || 'Keine Beschreibung verfügbar.',
    type: isFree ? 'free' : 'paid',
    region: providerInfo.region,
    flag: providerInfo.flag,
    colorClass: providerInfo.colorClass,
    category,
    inputModalities,
    outputModalities,
    supportedParameters,
    supportsReasoning: modelSupportsReasoning(supportedParameters, m.id),
    supportsVision: modelSupportsVision(inputModalities),
    supportsTools: modelSupportsTools(supportedParameters),
    created: typeof m.created === 'number' ? m.created : undefined,
  };
}

/** Newest models first (by OpenRouter `created` timestamp). */
export function getNewestModels(models: ParsedModel[], limit = 8): ParsedModel[] {
  return [...models]
    .filter((m) => m.created != null)
    .sort((a, b) => (b.created ?? 0) - (a.created ?? 0))
    .slice(0, limit);
}

import { resolveOpenRouterImageModel } from '@/lib/openrouter-constants';

/** Wählt ein Bildgenerierungs-Modell aus der verfügbaren Liste. */
export function pickDefaultImageModel(models: ParsedModel[]): ParsedModel | null {
  const configuredId = resolveOpenRouterImageModel();
  const configured = models.find((m) => m.id === configuredId);
  if (configured) return configured;

  const imageModels = models.filter((m) => m.category === 'image');
  if (imageModels.length === 0) return null;

  const ranked = imageModels.some((m) => m.created != null)
    ? getNewestModels(imageModels, 20)
    : imageModels;

  const preferredHints = ['flux.2-klein', 'flux', 'gemini', 'dall-e', 'gpt-image', 'stable-diffusion', 'image'];
  for (const hint of preferredHints) {
    const match = ranked.find((m) => m.id.toLowerCase().includes(hint));
    if (match) return match;
  }

  return ranked[0] ?? imageModels[0];
}

export function getModelContextLength(model: OpenRouterModel | null | undefined): number {
  return model?.top_provider?.context_length ?? model?.context_length ?? 128_000;
}

export function getModelMaxOutputTokens(model: OpenRouterModel | null | undefined): number {
  return model?.top_provider?.max_completion_tokens ?? 8192;
}

export function getModelCategory(model: Pick<OpenRouterModel, 'architecture'>): ModelCategory {
  const output = model.architecture?.output_modalities ?? ['text'];

  if (output.includes('video')) return 'video';
  if (output.includes('audio')) return 'audio';
  if (output.includes('image')) return 'image';
  return 'text';
}

export function getImageModalities(model: Pick<OpenRouterModel, 'architecture'>): string[] {
  const output = model.architecture?.output_modalities ?? ['text'];
  return output.includes('text') ? ['image', 'text'] : ['image'];
}

export function getAudioModalities(): string[] {
  return ['text', 'audio'];
}

export const MODEL_CATEGORY_LABELS: Record<ModelCategory, string> = {
  text: 'Text',
  image: 'Bild',
  audio: 'Audio',
  video: 'Video',
};

export const MODEL_CATEGORY_ICONS: Record<ModelCategory, string> = {
  text: '💬',
  image: '🎨',
  audio: '🔊',
  video: '🎬',
};

export function getInputPlaceholder(category: ModelCategory, hasAttachment = false): string {
  switch (category) {
    case 'image':
      return hasAttachment
        ? 'Beschreibe, wie das Bild verändert werden soll…'
        : 'Bild beschreiben — optional Referenzbild über + anhängen…';
    case 'audio':
      return 'Text zum Vorlesen oder Musik-Prompt eingeben…';
    case 'video':
      return hasAttachment
        ? 'Beschreibe das Video basierend auf dem Referenzbild…'
        : 'Video beschreiben — optional Bild über + anhängen…';
    default:
      return hasAttachment
        ? 'Frage zu deinem Anhang stellen…'
        : 'GMX AI fragen';
  }
}

const EMPTY_STATE_HINTS_MOBILE: Record<ModelCategory, string[]> = {
  text: [
    'Hallo {name}',
    'Hallo',
    'Wie kann ich helfen?',
    'Was kann ich tun?',
    'Frag mich alles.',
    'Ich bin da, {name}.',
    'Bereit.',
    'Was steht an?',
    'Was brauchst du, {name}?',
  ],
  image: [
    'Bild-Idee?',
    'Was generieren?',
    'Beschreib dein Bild.',
    'Hallo {name}',
  ],
  audio: [
    'Text zum Vorlesen?',
    'Audio-Idee?',
    'Hallo {name}',
  ],
  video: [
    'Video-Idee?',
    'Was soll passieren?',
    'Hallo {name}',
  ],
};

const EMPTY_STATE_HINTS: Record<ModelCategory, string[]> = {
  text: [
    '{name}, wie kann ich dir helfen?',
    'Wie kann ich dir helfen?',
    '{name}, was steht heute an?',
    'Was steht heute an?',
    'Womit kann ich dich unterstützen, {name}?',
    'Womit kann ich dich unterstützen?',
    '{name}, bereit — frag mich alles.',
    'Bereit — frag mich alles.',
    'Was möchtest du erledigen, {name}?',
    'Lass uns loslegen, {name}.',
    'Ich bin da, {name}. Was brauchst du?',
    'Schreib mir deine Idee, {name}.',
    '{name}, worüber sollen wir sprechen?',
    'Was kann ich für dich tun, {name}?',
    'Hast du eine Frage oder eine Aufgabe, {name}?',
    '{name}, erzähl — wobei soll ich mitdenken?',
  ],
  image: [
    '{name}, beschreib ein Bild oder lade ein Referenzbild hoch.',
    'Beschreibe ein Bild oder lade ein Referenzbild hoch.',
    'Was soll ich für dich generieren, {name}?',
    'Male mir deine Idee — optional mit Referenzbild.',
    '{name}, welches Bild hast du im Kopf?',
    'Zeig mir ein Referenzbild oder beschreib deine Vision.',
  ],
  audio: [
    '{name}, gib Text ein — ich lese ihn vor oder erstelle Audio.',
    'Gib Text ein — ich lese ihn vor oder erstelle Audio.',
    'Was soll gesprochen oder vertont werden, {name}?',
    'Schreib den Text für dein Audio.',
    '{name}, welche Stimme oder welches Audio brauchst du?',
  ],
  video: [
    '{name}, beschreib dein Video — optional mit Referenzbild.',
    'Beschreibe dein Video — optional mit Referenzbild.',
    'Welche Szene soll ich erzeugen, {name}?',
    'Erzähl mir deine Video-Idee.',
    '{name}, was soll in deinem Clip passieren?',
  ],
};

export function extractFirstName(name?: string | null): string | null {
  const trimmed = name?.trim();
  if (!trimmed) return null;
  const first = trimmed.split(/\s+/)[0];
  return first || null;
}

function formatEmptyStateHint(template: string, firstName: string | null): string {
  if (firstName) {
    return template.replace(/\{name\}/g, firstName);
  }
  return template
    .replace(/\{name\},?\s*/g, '')
    .replace(/,\s*\{name\}/g, '')
    .replace(/\s+\{name\}/g, '')
    .replace(/\{name\}/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function pickEmptyStateHint(
  category: ModelCategory,
  firstName?: string | null,
  mobile = false,
): string {
  const hints = mobile ? EMPTY_STATE_HINTS_MOBILE[category] : EMPTY_STATE_HINTS[category];
  const resolved = firstName
    ? hints.map((h) => formatEmptyStateHint(h, firstName))
    : hints.filter((h) => !h.includes('{name}')).map((h) => formatEmptyStateHint(h, null));

  const pool = resolved.length > 0 ? resolved : hints.map((h) => formatEmptyStateHint(h, firstName ?? null));
  return pool[Math.floor(Math.random() * pool.length)];
}

/** @deprecated Use pickEmptyStateHint for varied greetings */
export function getEmptyStateHint(category: ModelCategory): string {
  return EMPTY_STATE_HINTS[category][0];
}

export type MessageMedia = {
  type: 'image' | 'audio' | 'video';
  url: string;
  mimeType?: string;
};

export type GeneratedDocument = {
  fileId: string;
  filename: string;
  format: string;
  downloadUrl: string;
  status?: 'pending' | 'rendering' | 'ready' | 'failed';
};

export type ContextFileAttachment = {
  name: string;
  size?: number;
  content?: string | null;
};

export type WebSource = {
  title: string;
  url: string;
  domain: string;
  imageUrl?: string;
};

export type MessageMetadata = {
  media?: MessageMedia[];
  documents?: GeneratedDocument[];
  webSources?: WebSource[];
  videoJob?: {
    jobId: string;
    status: string;
    error?: string;
  };
  inputImage?: string;
  contextFiles?: ContextFileAttachment[];
  reasoning?: string;
  /** HTML-Briefing aus dem Visual-Briefing-Modus */
  visualBriefing?: boolean;
  /** GMX-Produktempfehlung mit Rabattcode & Werbebanner */
  gmxOffer?: {
    offerId: string;
    offerName: string;
    url: string;
    discountCode?: string;
  };
  /** Personalisierte Werbeanzeige (kontextbezogen) */
  personalizedAd?: {
    adId: string;
    title: string;
    imageUrl: string;
    clickUrl: string;
    sponsor: string;
  };
  /** Themenbezogene GMX-Magazin-Artikel */
  relatedArticles?: Array<{
    id: string;
    slug: string;
    title: string;
    teaser: string;
    summary: string;
    imageUrl: string;
    sourceUrl: string;
    category: string;
    audioUrl?: string | null;
    radioScript?: string | null;
    relevanceScore?: number;
    featured?: boolean;
  }>;
  /** Nachrichten-Übersicht (Grid statt horizontaler Artikel-Leiste) */
  newsOverview?: boolean;
  /** Klickbare Anschlussfragen im Artikel-Chat */
  articleSuggestions?: string[];
  /** Klickbare Quellenmarkierungen im Artikel-Chat */
  articleCitations?: Array<{ term: string; sourceSentence: string }>;
  /** Artikel-Slug für Artikel-Chat-Konversationen */
  articleSlug?: string;
  /** Teaser-Bild des Artikels im Artikel-Chat */
  articleImageUrl?: string;
  /** Off-Topic-Hinweis: Nutzer kann in neuer Konversation weitermachen */
  articleOffTopic?: {
    userQuestion: string;
  };
};

export function parseMessageMetadata(raw: string | null | undefined): MessageMetadata | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as MessageMetadata;
  } catch {
    return null;
  }
}
