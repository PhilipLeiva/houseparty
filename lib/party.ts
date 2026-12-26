// What listeners of the live stream can do together: nicknames, a short chat and song requests.
// Types and checks shared by the server (server/party.ts) and the Party tab; no DOM and no Node here.

export const NAME_MAX = 24;
export const MESSAGE_MAX = 280;

export interface PartyMessage {
  id: number;
  /** ms since epoch */
  at: number;
  from: string;
  text: string;
  /** `note` is written by the server itself, such as "Added: ..."; `rating` is a like or dislike, for the host only. */
  kind: 'person' | 'host' | 'note' | 'rating';
  /** Who chose what, for a `rating`. */
  detail?: string;
}

export type RequestState = 'waiting' | 'added' | 'declined';

export interface SongRequest {
  id: number;
  at: number;
  /** Who asked: the first, and how many others after them. */
  from: string;
  /** The title of the track. */
  text: string;
  state: RequestState;
  /** The track in the playlist, for its cover. Only the host is told. */
  item: string;
}

export interface PartySettings {
  chat: boolean;
  requests: boolean;
  /** Show listeners what plays next. */
  upNext: boolean;
  /** Listeners can like and dislike tracks. */
  ratings: boolean;
}

/** What the host sees. Listeners get the same without the requests of others. */
export interface PartyStatus {
  /** Nicknames of those with the page open now. */
  people: string[];
  /** How many more have it open without a nickname. */
  guests: number;
  messages: PartyMessage[];
  requests: SongRequest[];
  settings: PartySettings;
}

export type PartyCommand =
  | { action: 'say'; text: string }
  | { action: 'delete' | 'approve' | 'decline'; id: number }
  | { action: 'settings'; settings: PartySettings };

/** One line of plain text: no control characters, and none of the marks that reorder or hide the text around them. */
export const cleanLine = (raw: unknown, max: number): string =>
  typeof raw === 'string'
    ? [
        ...raw
          .normalize('NFC')
          .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ')
          .replace(/[\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
          .replace(/(\p{M}{3})\p{M}+/gu, '$1')
          .trim()
          .replace(/\s+/g, ' '),
      ]
        .slice(0, max)
        .join('')
        .trim()
    : '';

/** Seconds of crossfade a host can choose; 0 is off. */
export const CROSSFADES = [0, 3, 6, 9];
export const isCrossfade = (n: unknown): n is number => CROSSFADES.includes(n as number);
