// Tries out Google Fonts on the title, as a plugin. The server fetches them, so the page still loads nothing from other
// sites (its security policy forbids that) and Google sees this server, not who opens the page.
import { send, type Plugin } from '../../../server/plugin.ts';
import { TITLE } from '../../../lib/titleLook.ts';
import { readFonts, type Font } from '../lib/fonts.ts';

const LIST = 'https://fonts.google.com/metadata/fonts';
const STYLES = 'https://fonts.googleapis.com/css2';
const FILES = 'https://fonts.gstatic.com/';
const LIST_MS = 24 * 3600_000;
const FONT_MAX = 4 * 1024 * 1024;

const get = async (url: string) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000), redirect: 'error' });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return res;
};

/** The font file with only the letters of the title in it: about 2 KB instead of up to several MB. */
const fetchFont = async (name: string, weight: number): Promise<Buffer> => {
  const query = `family=${encodeURIComponent(name)}:wght@${weight}&text=${encodeURIComponent(TITLE)}`;
  const css = await (await get(`${STYLES}?${query}`)).text();
  const url = /url\((https:[^)]+)\)/.exec(css)?.[1];
  if (!url?.startsWith(FILES)) throw new Error('Google Fonts sent no font');
  const res = await get(url);
  if (Number(res.headers.get('content-length')) > FONT_MAX) throw new Error('That font is too large');
  return Buffer.from(await res.arrayBuffer());
};

export const pluginFromEnv = (): Plugin => ({
  id: 'title-font',
  name: 'Title font',
  create: () => {
    let list: { at: number; fonts: Promise<Font[]> } | undefined;
    const fonts = () => {
      if (!list || Date.now() - list.at > LIST_MS) {
        const asked = { at: Date.now(), fonts: get(LIST).then(async (res) => readFonts(await res.json())) };
        list = asked;
        asked.fonts.catch(() => {
          if (list === asked) list = undefined; // ask again next time
        });
      }
      return list.fonts;
    };

    return {
      handle: async (req, res, path) => {
        if (req.method !== 'GET' || (path !== '/api/title-font/fonts' && path !== '/api/title-font/file')) return false;
        try {
          const known = await fonts();
          if (path.endsWith('/fonts')) {
            send(res, 200, { fonts: known });
            return true;
          }
          const query = new URL(req.url!, 'http://localhost').searchParams;
          const weight = Number(query.get('weight'));
          const font = known.find((f) => f.name === query.get('name'));
          // Only what is on the list is asked for, so nobody can have this server fetch anything else.
          if (!font?.weights.includes(weight)) {
            send(res, 404, { error: 'Google Fonts has no such font' });
            return true;
          }
          const file = await fetchFont(font.name, weight);
          res.writeHead(200, {
            'Content-Type': 'font/ttf',
            'Content-Length': file.length,
            'Cache-Control': 'private, max-age=86400',
            'X-Content-Type-Options': 'nosniff',
          });
          res.end(file);
        } catch (e) {
          console.error('Title font:', (e as Error).message);
          send(res, 502, { error: 'Google Fonts could not be reached' });
        }
        return true;
      },
    };
  },
});
