// The rules as the form holds them, everything as typed, and back to a definition. The server checks what is made of it.
import {
  COUNT_FIELDS,
  DATE_FIELDS,
  DATE_OPS,
  LIMIT_DEFAULT,
  NUMBER_FIELDS,
  NUMBER_OPS,
  PLAYLIST_OPS,
  TEXT_FIELDS,
  TEXT_OPS,
  type Definition,
} from './rules.ts';

export type Field = keyof typeof TEXT_FIELDS | keyof typeof NUMBER_FIELDS | keyof typeof DATE_FIELDS | 'playlist';
export type Kind = 'text' | 'number' | 'date' | 'playlist';

export interface DraftRule {
  field: Field;
  op: string;
  value: string;
  /** The upper end of "between". */
  to: string;
}

export interface Draft extends Omit<Definition, 'rules' | 'limit'> {
  rules: DraftRule[];
  limit: string;
}

export const kindOf = (field: Field): Kind =>
  field === 'playlist' ? 'playlist' : Object.hasOwn(NUMBER_FIELDS, field) ? 'number' : Object.hasOwn(DATE_FIELDS, field) ? 'date' : 'text';

export const OPS: Record<Kind, readonly string[]> = { text: TEXT_OPS, number: NUMBER_OPS, date: DATE_OPS, playlist: PLAYLIST_OPS };

/** The comparisons a field has: a count is never empty. */
export const opsOf = (field: Field): readonly string[] =>
  COUNT_FIELDS.includes(field) ? OPS[kindOf(field)].filter((op) => op !== 'empty') : OPS[kindOf(field)];

/** Whether the comparison has something to type. */
export const takesValue = (op: string): boolean => op !== 'empty' && op !== 'notEmpty';

/** A new rule, or what is left of one when its field changes. */
export const draftRule = (field: Field, from?: DraftRule): DraftRule => {
  const kind = kindOf(field);
  // "3" days and "3" BPM are not the same thing; text stays text.
  if (from && kindOf(from.field) === kind && opsOf(field).includes(from.op)) return { ...from, field };
  return { field, op: kind === 'text' ? 'contains' : OPS[kind][0], value: '', to: '' };
};

/** Newest first for what is new; A to Z and shortest first otherwise. */
export const newDraft = (seed: number): Draft => ({
  rules: [draftRule('genre')],
  match: 'all',
  kind: 'audio',
  order: 'added',
  desc: true,
  limit: String(LIMIT_DEFAULT),
  seed,
});

/** Seconds as minutes and seconds, as the form takes a length. */
export const asLength = (seconds: number): string => {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

/** "3:30" or plain minutes, as seconds; -1 (which no rule accepts) for anything else. */
export const secondsOf = (text: string): number => {
  const clock = /^\s*(\d+):([0-5]?\d)\s*$/.exec(text);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  const minutes = text.trim() ? Number(text) : Number.NaN;
  return minutes >= 0 ? Math.round(minutes * 60) : -1;
};

export const toDraft = ({ rules, limit, ...rest }: Definition): Draft => ({
  ...rest,
  limit: String(limit),
  rules: rules.map((rule) => {
    const value = 'value' in rule ? rule.value : '';
    const show = (v: unknown) => (rule.field === 'length' && typeof v === 'number' ? asLength(v) : String(v));
    const [from, to] = Array.isArray(value) ? value : [value, ''];
    return { field: rule.field, op: rule.op, value: show(from), to: to === '' ? '' : show(to) };
  }),
});

const numberOf = (field: Field, text: string): number => {
  if (field === 'length') return secondsOf(text);
  return text.trim() ? Number(text.replace(',', '.')) : -1;
};

const valueOf = ({ field, op, value, to }: DraftRule): unknown => {
  const kind = kindOf(field);
  if (kind === 'number') return op === 'between' ? [numberOf(field, value), numberOf(field, to)] : numberOf(field, value);
  if (kind === 'date' && (op === 'inLast' || op === 'notInLast')) return Number(value);
  return value;
};

/** As sent to the server, which says what is wrong with it. */
export const toDefinition = ({ rules, limit, ...rest }: Draft) => ({
  ...rest,
  limit: Number(limit),
  rules: rules.map((rule) => ({ field: rule.field, op: rule.op, ...(takesValue(rule.op) && { value: valueOf(rule) }) })),
});
