import Anthropic from '@anthropic-ai/sdk';
import { AI_UNITS, type Meal, ParseToolInput } from '@mundfuld/shared';
import { PARSE_FOOD_SYSTEM_PROMPT_DA } from '../prompts/parse-food.da.js';

/**
 * One Claude call per logging (SPEC.md 9.2 / 9.2.1). Claude returns names and amounts only;
 * the output is validated with Zod and anything else (nutrition values included) is dropped.
 *
 * Deviation from SPEC.md 9.2.1 (verified against the SDK docs, Nov 2026): the current models
 * (claude-sonnet-5-5, claude-opus-5-5) reject forced tool_choice and non-default temperature
 * with a 400. We therefore use structured outputs (output_config.format, a JSON schema equal to
 * the report_food_items tool schema) and low effort instead – SPEC.md 9.2 allows structured
 * outputs where available.
 */

export type InputType = 'text' | 'voice' | 'photo' | 'photo_voice';

export type ParseMessageInput = {
  type: InputType;
  /** The user's text or the speech transcript. */
  text?: string;
  /** Base64 image (M6). */
  image?: { mediaType: 'image/jpeg' | 'image/png' | 'image/webp'; base64: string };
  /** Local wall-clock time "YYYY-MM-DDTHH:mm". */
  localTime: string;
  meal: Meal;
  mealChosenByUser: boolean;
};

export type ParseCallResult = {
  output: ParseToolInput;
  model: string;
  inputTokens: number;
  outputTokens: number;
  /**
   * How `inputTokens` splits for billing (uncached / cache write / cache read). Only the evals
   * use it, to compute the real cost; `ai_requests` stores the sum.
   */
  inputDetail?: { uncached: number; cacheWrite: number; cacheRead: number };
};

export type AiErrorCode = 'AI_TIMEOUT' | 'AI_FAILED' | 'AI_BAD_OUTPUT';

export class AiError extends Error {
  constructor(
    readonly code: AiErrorCode,
    message: string,
    readonly usage: { inputTokens: number; outputTokens: number } = {
      inputTokens: 0,
      outputTokens: 0,
    },
  ) {
    super(message);
  }
}

/** Anything that can parse food text/images. Injected so tests never call the real API. */
export interface FoodParser {
  readonly model: string;
  parse(input: ParseMessageInput): Promise<ParseCallResult>;
}

/** The subset of the Anthropic client we use (so tests can pass a fake). */
export type MessagesClient = {
  messages: {
    create(
      body: Anthropic.MessageCreateParamsNonStreaming,
      options?: Anthropic.RequestOptions,
    ): PromiseLike<Anthropic.Message>;
  };
};

/** The report_food_items schema from SPEC.md 9.2, as a strict JSON schema. */
export const REPORT_FOOD_ITEMS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['items'],
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name_da', 'grams', 'confidence'],
        properties: {
          name_da: {
            type: 'string',
            description:
              "Generisk dansk navn, ental, uden mængde. Fx 'rugbrød', 'leverpostej', 'kaffe, sort', 'mælk, let'.",
          },
          search_terms: {
            type: 'array',
            items: { type: 'string' },
            description: '2–4 alternative danske søgeord til databasen.',
          },
          brand: { type: 'string' },
          unit: { type: 'string', enum: [...AI_UNITS] },
          unit_count: { type: 'number' },
          grams: {
            type: 'number',
            description: 'Bedste skøn i gram (ml regnes som gram for drikke).',
          },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
        },
      },
    },
    note: {
      type: 'string',
      description: 'Kort dansk besked til brugeren om antagelser. Udelad hvis ingen.',
    },
    no_food_reason: {
      type: 'string',
      description: 'Udfyld kun hvis der ikke er noget mad at logge.',
    },
  },
} as const;

const INPUT_TYPE_DA: Record<InputType, string> = {
  text: 'tekst',
  voice: 'tale',
  photo: 'billede',
  photo_voice: 'billede+tale',
};

const MEAL_DA: Record<Meal, string> = {
  breakfast: 'morgenmad',
  lunch: 'frokost',
  dinner: 'aftensmad',
  snack: 'mellemmåltid',
};

const WEEKDAYS_DA = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];

const EXTRA_INSTRUCTION: Record<InputType, string | null> = {
  text: null,
  voice:
    "Teksten er en automatisk transskription af tale. Ret åbenlyse høre-fejl ud fra sammenhængen (fx 'rug brød' → rugbrød, 'lever post ej' → leverpostej) og ignorér fyldord ('øh', 'altså', 'og så').",
  photo:
    'Skøn mængden ud fra tallerkenens/emballagens størrelse (en almindelig middagstallerken er ca. 26 cm). Medtag kun mad, der tydeligt er på billedet. Gæt ikke på skjulte ingredienser (smør under pålæg, olie i stegning) – nævn dem i note i stedet. Pynt, man normalt ikke spiser (citronbåd, persillekvist, krydderurter), medtages ikke. Læs mærke/produktnavn fra emballage, hvis det kan ses, og sæt brand. Mængder fra et billede er skøn: højst confidence=medium, medmindre emballagen viser vægten.',
  photo_voice:
    "Brug billedet til at finde varerne og skønne portionen. Brug talen til at rette: hvad varen er ('det er havremælk'), hvor meget der blev spist ('kun halvdelen', 'jeg tog to'), og varer der ikke kan ses ('plus en cola'). Ved uenighed vinder talen. 'Halvdelen' ganger skønnet fra billedet med 0,5; 'jeg spiste ikke X' eller 'den spiser man ikke' fjerner varen; et antal i talen overskriver antallet på billedet (ved selvrettelser som 'tre, nej to' gælder det sidste); varer, der kun nævnes i talen, får standardportion. Pynt, man normalt ikke spiser (citronbåd, persillekvist), medtages ikke. Mængder, der kun er skønnet fra billedet, får højst confidence=medium. Skriv kort i note, hvad talen ændrede.",
};

/** "2026-11-26T12:40" → "2026-11-26 12:40 (torsdag)". */
export function formatLocalTime(localTime: string): string {
  const date = localTime.slice(0, 10);
  const time = localTime.slice(11, 16);
  const weekday = WEEKDAYS_DA[new Date(`${date}T00:00:00Z`).getUTCDay()] ?? '';
  return `${date} ${time} (${weekday})`;
}

/** User text can never close the tag it is wrapped in (prompt injection, SPEC.md 11). */
function sanitizeUserText(text: string): string {
  return text.replace(/<\/?\s*(brugerinput|kontekst|instruktion)\s*>/gi, '').trim();
}

/**
 * Builds the user message for every input type (SPEC.md 9.2.1): optional image block,
 * <brugerinput>, optional extra instruction, and the context block last.
 */
export function buildParseMessage(input: ParseMessageInput): Anthropic.ContentBlockParam[] {
  const blocks: Anthropic.ContentBlockParam[] = [];
  const hasImage = input.type === 'photo' || input.type === 'photo_voice';
  if (hasImage) {
    if (!input.image) throw new Error(`Input type ${input.type} needs an image`);
    blocks.push({
      type: 'image',
      source: { type: 'base64', media_type: input.image.mediaType, data: input.image.base64 },
    });
  }
  const userText =
    input.type === 'photo'
      ? '(intet tekstinput – vurdér kun billedet)'
      : sanitizeUserText(input.text ?? '');
  blocks.push({ type: 'text', text: `<brugerinput>\n${userText}\n</brugerinput>` });
  const extra = EXTRA_INSTRUCTION[input.type];
  if (extra) blocks.push({ type: 'text', text: `<instruktion>\n${extra}\n</instruktion>` });
  blocks.push({
    type: 'text',
    text: [
      '<kontekst>',
      `inputtype: ${INPUT_TYPE_DA[input.type]}`,
      `lokal tid: ${formatLocalTime(input.localTime)}`,
      `måltid: ${MEAL_DA[input.meal]} (${input.mealChosenByUser ? 'valgt af brugeren' : 'gættet ud fra tid'})`,
      '</kontekst>',
    ].join('\n'),
  });
  return blocks;
}

export const CLAUDE_TIMEOUT_MS = 30_000;
/** Don't start the single retry (SPEC.md 9.2.1) with less time than this left. */
const MIN_RETRY_MS = 8_000;

class TimeoutSignal extends Error {}

function isTimeout(err: unknown): boolean {
  return (
    err instanceof TimeoutSignal ||
    err instanceof Anthropic.APIConnectionTimeoutError ||
    err instanceof Anthropic.APIUserAbortError ||
    (err instanceof Error && err.name === 'AbortError')
  );
}

/** Extracts and validates the JSON answer. Returns null on invalid output. */
export function readParseOutput(message: Anthropic.Message): ParseToolInput | null {
  const text = message.content
    .filter((b): b is Anthropic.TextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('');
  if (!text) return null;
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  const parsed = ParseToolInput.safeParse(json);
  return parsed.success ? parsed.data : null;
}

/**
 * All input tokens of a call. With prompt caching, `input_tokens` only counts the uncached
 * part; the system prompt is in `cache_creation_input_tokens` (first call, billed 1.25×) or
 * `cache_read_input_tokens` (later calls, billed 0.1×). We store the sum in
 * ai_requests.input_tokens, so it shows the real volume (not the cost-weighted amount).
 */
export function inputTokensOf(usage: Anthropic.Usage): number {
  return (
    (usage.input_tokens ?? 0) +
    (usage.cache_creation_input_tokens ?? 0) +
    (usage.cache_read_input_tokens ?? 0)
  );
}

export function createClaudeParser(opts: {
  client: MessagesClient;
  model: string;
  timeoutMs?: number;
}): FoodParser {
  const timeoutMs = opts.timeoutMs ?? CLAUDE_TIMEOUT_MS;

  async function call(input: ParseMessageInput, budgetMs: number): Promise<Anthropic.Message> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new TimeoutSignal());
      }, budgetMs);
    });
    try {
      return await Promise.race([
        opts.client.messages.create(
          {
            model: opts.model,
            max_tokens: 2048,
            system: [
              {
                type: 'text',
                text: PARSE_FOOD_SYSTEM_PROMPT_DA,
                cache_control: { type: 'ephemeral' },
              },
            ],
            messages: [{ role: 'user', content: buildParseMessage(input) }],
            output_config: {
              effort: 'low',
              format: { type: 'json_schema', schema: REPORT_FOOD_ITEMS_SCHEMA },
            },
          },
          { timeout: budgetMs, maxRetries: 0, signal: controller.signal },
        ),
        deadline,
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    model: opts.model,
    async parse(input) {
      const started = Date.now();
      const usage = { inputTokens: 0, outputTokens: 0 };
      const inputDetail = { uncached: 0, cacheWrite: 0, cacheRead: 0 };
      for (let attempt = 0; attempt < 2; attempt++) {
        const remaining = timeoutMs - (Date.now() - started);
        let message: Anthropic.Message;
        try {
          message = await call(input, remaining);
        } catch (err) {
          if (isTimeout(err)) throw new AiError('AI_TIMEOUT', 'Claude timed out', usage);
          // Never log the request: it contains the user's health data.
          console.error(
            'Claude call failed:',
            err instanceof Anthropic.APIError ? `${err.status} ${err.name}` : String(err),
          );
          throw new AiError('AI_FAILED', 'Claude call failed', usage);
        }
        usage.inputTokens += inputTokensOf(message.usage);
        usage.outputTokens += message.usage.output_tokens ?? 0;
        inputDetail.uncached += message.usage.input_tokens ?? 0;
        inputDetail.cacheWrite += message.usage.cache_creation_input_tokens ?? 0;
        inputDetail.cacheRead += message.usage.cache_read_input_tokens ?? 0;
        if (message.stop_reason === 'refusal') {
          throw new AiError('AI_FAILED', 'Claude declined the request', usage);
        }
        const output = readParseOutput(message);
        if (output) return { output, model: message.model ?? opts.model, ...usage, inputDetail };
        if (timeoutMs - (Date.now() - started) < MIN_RETRY_MS) break;
      }
      throw new AiError('AI_BAD_OUTPUT', 'Claude returned invalid output twice', usage);
    },
  };
}

// ---------------------------------------------------------------------------
// MOCK_AI=true: deterministic fake for e2e tests and local work without an API key.
// ---------------------------------------------------------------------------

const NUMBER_WORDS: Record<string, number> = {
  en: 1,
  et: 1,
  ét: 1,
  to: 2,
  tre: 3,
  fire: 4,
  fem: 5,
  halv: 0.5,
};
const MOCK_UNIT_GRAMS: Record<string, number> = { skive: 45, skiver: 45, kop: 250, glas: 200 };
const MOCK_UNIT_NAME: Record<string, 'skive' | 'kop' | 'glas'> = {
  skive: 'skive',
  skiver: 'skive',
  kop: 'kop',
  glas: 'glas',
};

/** Splits "2 rugbrød med leverpostej og en kop kaffe" into simple items. Never calls Claude. */
export function mockParse(text: string): ParseToolInput {
  const chunks = text
    .toLowerCase()
    .split(/,|\bog\b|\bmed\b|\bsamt\b/)
    .map((c) => c.trim())
    .filter(Boolean);
  const items = chunks.flatMap((chunk) => {
    const words = chunk.split(/\s+/);
    let count: number | null = null;
    const first = words[0] ?? '';
    if (/^\d+([.,]\d+)?$/.test(first)) count = Number(first.replace(',', '.'));
    else if (first in NUMBER_WORDS) count = NUMBER_WORDS[first] ?? null;
    if (count !== null) words.shift();
    let unit: 'skive' | 'kop' | 'glas' | null = null;
    const maybeUnit = words[0] ?? '';
    if (maybeUnit in MOCK_UNIT_NAME) {
      unit = MOCK_UNIT_NAME[maybeUnit] ?? null;
      words.shift();
    }
    const name = words.join(' ').trim();
    if (!name) return [];
    const n = count ?? 1;
    const grams = unit ? n * (MOCK_UNIT_GRAMS[unit] ?? 100) : n * 50;
    return [
      {
        name_da: name,
        grams,
        unit: unit ?? (count !== null ? ('stk' as const) : null),
        unit_count: count,
        confidence: 'medium' as const,
      },
    ];
  });
  return items.length
    ? { items, note: 'Testtilstand: mængderne er gættet.' }
    : { items: [], no_food_reason: 'Testtilstand: ingen mad fundet.' };
}

export function createMockParser(): FoodParser {
  return {
    model: 'mock',
    async parse(input) {
      // A photo is never looked at in test mode: it always "shows" one boiled potato.
      const output =
        input.type === 'photo'
          ? {
              items: [{ name_da: 'kartoffel, kogt', grams: 150, confidence: 'medium' as const }],
              note: 'Testtilstand: billedet er ikke analyseret.',
            }
          : mockParse(input.text ?? '');
      return {
        output,
        model: 'mock',
        inputTokens: 0,
        outputTokens: 0,
      };
    },
  };
}

/** The parser for this environment: MOCK_AI=true → fake, else the real Claude client. */
export function parserFromEnv(env: NodeJS.ProcessEnv = process.env): FoodParser {
  if (env['MOCK_AI'] === 'true') return createMockParser();
  const client = new Anthropic({ apiKey: env['ANTHROPIC_API_KEY'], maxRetries: 0 });
  return createClaudeParser({ client, model: env['CLAUDE_MODEL'] || 'claude-sonnet-5-5' });
}
