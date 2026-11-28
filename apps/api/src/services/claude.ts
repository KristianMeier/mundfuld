import Anthropic from '@anthropic-ai/sdk';
import {
  AI_UNITS,
  type Meal,
  ParseToolInput,
  RecipeToolInput,
  type RecipeToolItem,
  REFINE_OPS,
  type RefineCurrentItem,
  RefineToolInput,
} from '@mundfuld/shared';
import { PARSE_FOOD_SYSTEM_PROMPT_DA } from '../prompts/parse-food.da.js';
import { PARSE_RECIPE_SYSTEM_PROMPT_DA } from '../prompts/parse-recipe.da.js';
import { REFINE_FOOD_SYSTEM_PROMPT_DA } from '../prompts/refine-food.da.js';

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
  /** Beta "multiMeal" (TODO 8.5): ask for date_offset and meal per item. */
  multiMeal?: boolean;
  /** Beta "canteen" (TODO 8.8): the photo is from a canteen/buffet. Ignored without an image. */
  canteen?: boolean;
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

/** Beta "refine" (TODO 8.2): the current review list plus the user's correction. */
export type RefineMessageInput = {
  items: RefineCurrentItem[];
  correction: string;
  /** 'voice' when the correction is a transcript. */
  type: 'text' | 'voice';
  localTime: string;
  meal: Meal;
  mealChosenByUser: boolean;
};

export type RefineCallResult = Omit<ParseCallResult, 'output'> & { output: RefineToolInput };

/** Beta "recipes" (TODO 8.7): a pasted recipe. */
export type RecipeMessageInput = { text: string };

export type RecipeCallResult = Omit<ParseCallResult, 'output'> & { output: RecipeToolInput };

/** Anything that can parse food text/images. Injected so tests never call the real API. */
export interface FoodParser {
  readonly model: string;
  parse(input: ParseMessageInput): Promise<ParseCallResult>;
  /** Beta "refine": an edit list for the review list. Optional so simple fakes can omit it. */
  refine?(input: RefineMessageInput): Promise<RefineCallResult>;
  /** Beta "recipes": ingredients, amounts and servings of a recipe. Optional like refine. */
  parseRecipe?(input: RecipeMessageInput): Promise<RecipeCallResult>;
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

const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;

/**
 * Beta "multiMeal": the same schema plus date_offset and meal per item. Only sent when the
 * user has the beta switch on, so the normal schema (and its compiled-grammar cache) is
 * unchanged for everybody else.
 */
export const REPORT_FOOD_ITEMS_MULTI_SCHEMA = {
  ...REPORT_FOOD_ITEMS_SCHEMA,
  properties: {
    ...REPORT_FOOD_ITEMS_SCHEMA.properties,
    items: {
      ...REPORT_FOOD_ITEMS_SCHEMA.properties.items,
      items: {
        ...REPORT_FOOD_ITEMS_SCHEMA.properties.items.items,
        properties: {
          ...REPORT_FOOD_ITEMS_SCHEMA.properties.items.items.properties,
          date_offset: {
            type: 'integer',
            description:
              'Kun hvis brugeren siger hvornår: 0 = i dag, -1 = i går, -2 = i forgårs osv. Udelad ellers.',
          },
          meal: {
            type: 'string',
            enum: [...MEALS],
            description:
              'Kun hvis brugeren nævner måltidet for varen: breakfast = morgenmad, lunch = frokost, dinner = aftensmad, snack = mellemmåltid. Udelad ellers.',
          },
        },
      },
    },
  },
} as const;

/** Extra instruction for beta "multiMeal" (in the user message, so the system prompt stays cached). */
export const MULTI_MEAL_INSTRUCTION =
  "Tidspunkter: Hvis brugeren siger, hvornår noget blev spist ('i går aftes', 'til morgenmad', 'i frokost', 'i forgårs', 'i mandags'), så sæt date_offset og meal for de varer, det gælder. Regn dagen ud fra lokal tid i konteksten (0 = i dag, -1 = i går). 'I aftes' er i går, hvis klokken er før middag. Gælder en tidsangivelse flere varer ('i går aftes fik jeg lasagne og salat'), så sæt den på dem alle. Varer uden tidsangivelse: udelad date_offset og meal. Sæt aldrig en dag i fremtiden.";

/**
 * Extra instruction for beta "canteen" (TODO 8.8). Like MULTI_MEAL_INSTRUCTION it goes in the
 * user message, so the cached system prompt stays the same for everyone else. Names and
 * amounts only – no nutrition.
 */
export const CANTEEN_INSTRUCTION =
  'Kantine/buffet: Billedet er fra en dansk kantine eller buffet, hvor brugeren selv har øset op. Typiske retter: dagens varme ret (fx frikadeller, kylling i karry, boller i karry, lasagne, gryderet, fiskefilet, kartofler, ris, pasta), salatbar (blandet salat, pastasalat, kartoffelsalat, rå grøntsager, bønner, kerner, dressing), rugbrød og brød med pålæg, smørrebrød, kage og frugt. Skøn portionen ud fra tallerkenen eller skålen (kantinetallerkener er ofte 24–27 cm) – buffetportioner er tit større end en hjemmeportion, og der ligger ofte flere små portioner salat og tilbehør ved siden af hinanden. Medtag hver ret og hver salat som sin egen vare. Gæt ikke på dressing eller sovs, der ikke kan ses – nævn det i note i stedet.';

/**
 * The report_refinements schema (beta "refine"): a flat edit object per change, so it stays
 * within what structured outputs supports (no numeric constraints; checked by Zod and the
 * server instead).
 */
export const REPORT_REFINEMENTS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['edits'],
  properties: {
    edits: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['op'],
        properties: {
          op: { type: 'string', enum: [...REFINE_OPS] },
          index: {
            type: 'integer',
            description:
              'Nummeret på varen i den nuværende liste (update_quantity, replace_item, remove_item).',
          },
          name_da: {
            type: 'string',
            description: 'replace_item/add_item: generisk dansk navn i ental, uden mængde.',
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
            description: 'Den nye samlede mængde i gram (ml regnes som gram for drikke).',
          },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
        },
      },
    },
    note: {
      type: 'string',
      description: 'Kort dansk besked til brugeren, hvis noget var uklart. Udelad ellers.',
    },
  },
} as const;

/**
 * The report_recipe schema (beta "recipes"): the report_food_items item shape (amounts for the
 * whole recipe) plus servings and title. No nutrition fields; numbers are checked by Zod and
 * the server (structured outputs does not support minimum/maximum).
 */
export const REPORT_RECIPE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['items'],
  properties: {
    title: { type: 'string', description: 'Opskriftens navn, hvis teksten har et.' },
    servings: {
      type: 'integer',
      description: 'Antal portioner/personer opskriften er til. Udelad hvis det ikke står.',
    },
    items: {
      type: 'array',
      items: {
        ...REPORT_FOOD_ITEMS_SCHEMA.properties.items.items,
        properties: {
          ...REPORT_FOOD_ITEMS_SCHEMA.properties.items.items.properties,
          grams: {
            type: 'number',
            description: 'Samlet mængde i hele opskriften i gram (ml regnes som gram).',
          },
        },
      },
    },
    note: {
      type: 'string',
      description: 'Kort dansk besked til brugeren om antagelser. Udelad hvis ingen.',
    },
    no_recipe_reason: {
      type: 'string',
      description: 'Udfyld kun hvis teksten ikke er en opskrift med ingredienser.',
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
  return text
    .replace(/<\/?\s*(brugerinput|kontekst|instruktion|nuvaerende_liste|opskrift)\s*>/gi, '')
    .trim();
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
  const extra = [
    EXTRA_INSTRUCTION[input.type],
    input.canteen && hasImage ? CANTEEN_INSTRUCTION : null,
    input.multiMeal ? MULTI_MEAL_INSTRUCTION : null,
  ]
    .filter(Boolean)
    .join('\n');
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

/** "[0] Rugbrød, fuldkorn – 2 skive, 90 g" – one line per review row (data, not instructions). */
export function formatRefineItem(item: RefineCurrentItem, index: number): string {
  const unit = item.unit && item.unitCount ? `${item.unitCount} ${item.unit}, ` : '';
  return `[${index}] ${sanitizeUserText(item.name)} – ${unit}${Math.round(item.grams * 10) / 10} g`;
}

/** Builds the refine user message: current list, the correction, the context block last. */
export function buildRefineMessage(input: RefineMessageInput): Anthropic.ContentBlockParam[] {
  const list = input.items.length
    ? input.items.map(formatRefineItem).join('\n')
    : '(listen er tom)';
  const blocks: Anthropic.ContentBlockParam[] = [
    { type: 'text', text: `<nuvaerende_liste>\n${list}\n</nuvaerende_liste>` },
    {
      type: 'text',
      text: `<brugerinput>\n${sanitizeUserText(input.correction)}\n</brugerinput>`,
    },
  ];
  if (input.type === 'voice') {
    blocks.push({
      type: 'text',
      text: `<instruktion>\n${EXTRA_INSTRUCTION.voice}\n</instruktion>`,
    });
  }
  blocks.push({
    type: 'text',
    text: [
      '<kontekst>',
      `inputtype: rettelse (${INPUT_TYPE_DA[input.type]})`,
      `lokal tid: ${formatLocalTime(input.localTime)}`,
      `måltid: ${MEAL_DA[input.meal]} (${input.mealChosenByUser ? 'valgt af brugeren' : 'gættet ud fra tid'})`,
      '</kontekst>',
    ].join('\n'),
  });
  return blocks;
}

/** The recipe user message: the pasted text as data. */
export function buildRecipeMessage(input: RecipeMessageInput): Anthropic.ContentBlockParam[] {
  return [{ type: 'text', text: `<opskrift>\n${sanitizeUserText(input.text)}\n</opskrift>` }];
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

type Schema<T> = { safeParse(v: unknown): { success: true; data: T } | { success: false } };

/** Extracts the JSON answer and validates it with the schema. Returns null on invalid output. */
function readJsonOutput<T>(message: Anthropic.Message, schema: Schema<T>): T | null {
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
  const parsed = schema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

/** Extracts and validates the JSON answer. Returns null on invalid output. */
export function readParseOutput(message: Anthropic.Message): ParseToolInput | null {
  return readJsonOutput(message, ParseToolInput);
}

/** The same for a recipe answer (beta "recipes"). */
export function readRecipeOutput(message: Anthropic.Message): RecipeToolInput | null {
  return readJsonOutput(message, RecipeToolInput);
}

/** The same for a refine answer (beta "refine"). */
export function readRefineOutput(message: Anthropic.Message): RefineToolInput | null {
  return readJsonOutput(message, RefineToolInput);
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

  type ClaudeRequest = {
    system: string;
    content: Anthropic.ContentBlockParam[];
    schema: Record<string, unknown>;
  };

  async function call(req: ClaudeRequest, budgetMs: number): Promise<Anthropic.Message> {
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
                text: req.system,
                cache_control: { type: 'ephemeral' },
              },
            ],
            messages: [{ role: 'user', content: req.content }],
            output_config: {
              effort: 'low',
              format: { type: 'json_schema', schema: req.schema },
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

  /** One call plus at most one retry on invalid output, within timeoutMs in total. */
  async function run<T>(
    req: ClaudeRequest,
    read: (m: Anthropic.Message) => T | null,
  ): Promise<Omit<ParseCallResult, 'output'> & { output: T }> {
    const started = Date.now();
    const usage = { inputTokens: 0, outputTokens: 0 };
    const inputDetail = { uncached: 0, cacheWrite: 0, cacheRead: 0 };
    for (let attempt = 0; attempt < 2; attempt++) {
      const remaining = timeoutMs - (Date.now() - started);
      let message: Anthropic.Message;
      try {
        message = await call(req, remaining);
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
      const output = read(message);
      if (output) return { output, model: message.model ?? opts.model, ...usage, inputDetail };
      if (timeoutMs - (Date.now() - started) < MIN_RETRY_MS) break;
    }
    throw new AiError('AI_BAD_OUTPUT', 'Claude returned invalid output twice', usage);
  }

  return {
    model: opts.model,
    parse: (input) =>
      run(
        {
          system: PARSE_FOOD_SYSTEM_PROMPT_DA,
          content: buildParseMessage(input),
          schema: input.multiMeal ? REPORT_FOOD_ITEMS_MULTI_SCHEMA : REPORT_FOOD_ITEMS_SCHEMA,
        },
        readParseOutput,
      ),
    refine: (input) =>
      run(
        {
          system: REFINE_FOOD_SYSTEM_PROMPT_DA,
          content: buildRefineMessage(input),
          schema: REPORT_REFINEMENTS_SCHEMA,
        },
        readRefineOutput,
      ),
    parseRecipe: (input) =>
      run(
        {
          system: PARSE_RECIPE_SYSTEM_PROMPT_DA,
          content: buildRecipeMessage(input),
          schema: REPORT_RECIPE_SCHEMA,
        },
        readRecipeOutput,
      ),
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
/** Beta "multiMeal" in test mode: a leading "i går (aftes)" / "til morgenmad" etc. per chunk. */
const MOCK_TIME_WORDS: { re: RegExp; dateOffset?: number; meal?: Meal }[] = [
  { re: /^i går aftes\s+/, dateOffset: -1, meal: 'dinner' },
  { re: /^i forgårs\s+/, dateOffset: -2 },
  { re: /^i går\s+/, dateOffset: -1 },
  { re: /^til morgenmad\s+/, meal: 'breakfast' },
  { re: /^til frokost\s+/, meal: 'lunch' },
  { re: /^til aftensmad\s+/, meal: 'dinner' },
];

export function mockParse(text: string, multiMeal = false): ParseToolInput {
  const chunks = text
    .toLowerCase()
    .split(/,|\bog\b|\bmed\b|\bsamt\b/)
    .map((c) => c.trim())
    .filter(Boolean);
  const items = chunks.flatMap((chunk) => {
    let when: { date_offset?: number; meal?: Meal } = {};
    for (const t of multiMeal ? MOCK_TIME_WORDS : []) {
      if (t.re.test(chunk)) {
        chunk = chunk.replace(t.re, '');
        when = {
          ...(t.dateOffset !== undefined ? { date_offset: t.dateOffset } : {}),
          ...(t.meal ? { meal: t.meal } : {}),
        };
        break;
      }
    }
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
        ...when,
      },
    ];
  });
  return items.length
    ? { items, note: 'Testtilstand: mængderne er gættet.' }
    : { items: [], no_food_reason: 'Testtilstand: ingen mad fundet.' };
}

/**
 * Deterministic refine for MOCK_AI: "fjern <ord>" removes the rows whose name contains the word,
 * "tilføj <tekst>" adds what mockParse finds, "det var <navn>" replaces the last row.
 */
export function mockRefine(items: RefineCurrentItem[], correction: string): RefineToolInput {
  const text = correction.toLowerCase().trim();
  const remove = /^fjern\s+(.+)$/.exec(text);
  if (remove?.[1]) {
    const word = remove[1].replace(/(en|et|ne)$/, '');
    const edits = items.flatMap((item, index) =>
      item.name.toLowerCase().includes(word) ? [{ op: 'remove_item' as const, index }] : [],
    );
    return { edits };
  }
  const add = /^tilføj\s+(.+)$/.exec(text);
  if (add?.[1]) {
    return {
      edits: mockParse(add[1]).items.map((i) => ({ op: 'add_item' as const, ...i })),
    };
  }
  const replace = /^(?:nej,?\s*)?det var\s+(.+)$/.exec(text);
  const last = items.length - 1;
  if (replace?.[1] && last >= 0) {
    const grams = items[last]?.grams ?? 100;
    return {
      edits: [
        { op: 'replace_item', index: last, name_da: replace[1], grams, confidence: 'medium' },
      ],
    };
  }
  return { edits: [], note: 'Testtilstand: rettelsen blev ikke forstået.' };
}

/**
 * Deterministic recipe for MOCK_AI: "til N personer"/"N portioner" sets servings, "200 g ost"
 * is 200 g, every other non-empty line is parsed like mockParse ("2 skiver rugbrød").
 */
export function mockRecipe(text: string): RecipeToolInput {
  const lines = text
    .split('\n')
    .map((l) => l.trim().toLowerCase())
    .filter(Boolean);
  let servings: number | null = null;
  const items = lines.flatMap((line): RecipeToolItem[] => {
    const s = /(\d+)\s*(?:personer|pers\.?|portioner)(?:\s|$)/.exec(line);
    if (s?.[1]) {
      servings = Number(s[1]);
      return [];
    }
    const grams = /^(\d+(?:[.,]\d+)?)\s*(?:g|gram|ml)\s+(.+)$/.exec(line);
    if (grams?.[1] && grams[2]) {
      const g = Number(grams[1].replace(',', '.'));
      return [{ name_da: grams[2], grams: g, confidence: 'high' as const }];
    }
    return mockParse(line).items.map((i) => ({
      name_da: i.name_da,
      grams: i.grams,
      unit: i.unit ?? null,
      unit_count: i.unit_count ?? null,
      confidence: i.confidence,
    }));
  });
  return items.length
    ? { servings, items, note: 'Testtilstand: mængderne er gættet.' }
    : { servings, items: [], no_recipe_reason: 'Testtilstand: ingen ingredienser fundet.' };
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
          : mockParse(input.text ?? '', input.multiMeal === true);
      return {
        output,
        model: 'mock',
        inputTokens: 0,
        outputTokens: 0,
      };
    },
    async refine(input) {
      return {
        output: mockRefine(input.items, input.correction),
        model: 'mock',
        inputTokens: 0,
        outputTokens: 0,
      };
    },
    async parseRecipe(input) {
      return { output: mockRecipe(input.text), model: 'mock', inputTokens: 0, outputTokens: 0 };
    },
  };
}

/** The parser for this environment: MOCK_AI=true → fake, else the real Claude client. */
export function parserFromEnv(env: NodeJS.ProcessEnv = process.env): FoodParser {
  if (env['MOCK_AI'] === 'true') return createMockParser();
  const client = new Anthropic({ apiKey: env['ANTHROPIC_API_KEY'], maxRetries: 0 });
  return createClaudeParser({ client, model: env['CLAUDE_MODEL'] || 'claude-sonnet-5-5' });
}
