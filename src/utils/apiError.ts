/**
 * The error the screens get when the server answers with an error status (P49, erros por código). Its `message` is always
 * a text of the app, in the language in effect, picked by the error code; the server's sentence (English, a log text)
 * stays in `serverMessage`/`serverDetails` for the console and is never shown. No axios and no React here, so
 * tests/t186_erros_por_codigo.mts runs it under tsx (API_ERROR_MODULE points it at a mutated copy).
 *
 * How `message` is picked:
 * 1. no answer at all: NetworkError of utils/api.ts with the texts of utils/networkMessages.ts (not built here);
 * 2. VALIDATION_ERROR: "Confira estes campos: Valor, Data." from the field paths, else "Confira os dados e tente de novo.";
 * 3. a code with a text in utils/errorTexts.ts (the generic codes included): that text, with `params` filled in;
 * 4. an unknown code in the format: "Não foi possível concluir. (código X)";
 * 5. no code, or one out of the format: "Não foi possível concluir." (5xx keeps the server error text of networkMessages).
 */
import { errorText, errorTextKey } from './errorTexts';
import { httpErrorMessage } from './networkMessages';

/** The format of a code the screen may show: upper case, digits and underscores, at most 60 characters. */
const CODE_FORMAT = /^[A-Z][A-Z0-9_]+$/;
const MAX_CODE_LENGTH = 60;
/** At most this many field names in the validation sentence. */
const MAX_FIELDS = 4;

export function isShowableCode(code: unknown): code is string {
  return typeof code === 'string' && code.length <= MAX_CODE_LENGTH && CODE_FORMAT.test(code);
}

export type ApiErrorParams = Record<string, string | number>;

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly params?: ApiErrorParams;
  /** The field paths of a VALIDATION_ERROR (only the keys the server named). */
  readonly fields: string[];
  /** True when `message` says the reason (a code with a text, a validation with a named field); false for the generic sentence. */
  readonly specific: boolean;
  /** The server's sentence and details, for the console only. A screen never reads them (the guard of t186 enforces it). */
  readonly serverMessage?: string;
  readonly serverDetails?: unknown;

  constructor(init: {
    message: string; status: number; code?: string; params?: ApiErrorParams; fields?: string[]; specific: boolean;
    serverMessage?: string; serverDetails?: unknown;
  }) {
    super(init.message);
    this.name = 'ApiError';
    this.status = init.status;
    this.code = init.code;
    this.params = init.params;
    this.fields = init.fields ?? [];
    this.specific = init.specific;
    this.serverMessage = init.serverMessage;
    this.serverDetails = init.serverDetails;
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

function paramsOf(value: unknown): ApiErrorParams | undefined {
  if (!isObject(value)) return undefined;
  const out: ApiErrorParams = {};
  for (const [k, v] of Object.entries(value)) if (typeof v === 'string' || typeof v === 'number') out[k] = v;
  return Object.keys(out).length ? out : undefined;
}

/** "splits.0.amount" -> "amount": the last part of the path that is not an index. */
const fieldOf = (path: string): string => path.split('.').filter((p) => p && !/^\d+$/.test(p)).pop() ?? '';

/** The translated names of the fields, in the order they came, without repeating, at most four. */
function fieldNames(paths: string[]): string[] {
  const names: string[] = [];
  for (const path of paths) {
    const key = errorTextKey(`errField_${fieldOf(path)}`);
    if (!key) continue;
    const name = errorText(key);
    if (!names.includes(name)) names.push(name);
    if (names.length === MAX_FIELDS) break;
  }
  return names;
}

/** "<sentence> (código X)", with the sentence closed by a period. */
function withCode(sentence: string, code: string): string {
  const closed = /[.!?…]$/.test(sentence.trim()) ? sentence.trim() : `${sentence.trim()}.`;
  return errorText('errWithCode', { text: closed, code });
}

/** The error of an answer with an error status, from the status and the body the server sent. */
export function toApiError(status: number, data: unknown): ApiError {
  const body = isObject(data) ? data : undefined;
  const inner = body?.error;
  const errorObj = isObject(inner) ? inner : undefined;
  const code = text(errorObj?.code);
  const params = paramsOf(errorObj?.params);
  const serverMessage = text(errorObj?.message) ?? text(body?.message) ?? text(inner);
  const serverDetails = errorObj?.details;
  const base = { status, code, params, serverMessage, serverDetails };

  if (code === 'VALIDATION_ERROR') {
    const fields = isObject(serverDetails) ? Object.keys(serverDetails) : [];
    const names = fieldNames(fields);
    return names.length
      ? new ApiError({ ...base, fields, specific: true, message: errorText('errCheckFields', { fields: names.join(', ') }) })
      : new ApiError({ ...base, fields, specific: false, message: errorText('errCheckData') });
  }
  if (isShowableCode(code)) {
    const key = errorTextKey(`err_${code}`);
    if (key) return new ApiError({ ...base, specific: true, message: errorText(key, params) });
    return new ApiError({ ...base, specific: false, message: withCode(errorText('errGeneric'), code) });
  }
  const message = status >= 500 ? httpErrorMessage(status) : errorText('errGeneric');
  return new ApiError({ ...base, specific: false, message });
}

const isApiError = (err: unknown): err is ApiError =>
  err instanceof ApiError || (err instanceof Error && err.name === 'ApiError' && typeof (err as ApiError).specific === 'boolean');

/**
 * The text a screen shows for a failure. An ApiError that says the reason gives its `message`; a generic one gives the
 * screen's own sentence (`fallback`), with the code when the app does not know it yet ("Não foi possível carregar a
 * revisão. (código X)"). Any other Error (no connection, a check of the app) keeps its message.
 */
export function getErrorMessage(err: unknown, fallback: string): string {
  if (isApiError(err)) {
    if (err.specific) return err.message;
    return isShowableCode(err.code) && !errorTextKey(`err_${err.code}`) && err.code !== 'VALIDATION_ERROR'
      ? withCode(fallback, err.code)
      : fallback;
  }
  return err instanceof Error && err.message ? err.message : fallback;
}
