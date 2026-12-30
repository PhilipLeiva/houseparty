// The page's client for the plugin's part of the container API (../server), and the loading of a font into the page.
import type { TitleFont } from '../../../lib/pagePlugin';
import type { Choice, Font } from '../lib/fonts';

const get = async (url: string): Promise<Response> => {
  const res = await fetch(url);
  if (res.ok) return res;
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  throw new Error(data?.error ?? `The server did not answer (${res.status})`);
};

export const getFonts = async (): Promise<Font[]> => ((await (await get('/api/title-font/fonts')).json()) as { fonts: Font[] }).fonts;

const loaded = new Map<string, Promise<TitleFont>>();

/** Each font once for as long as the page is open. It gets a name of its own, so it never stands in for an installed font. */
export const loadFont = ({ name, weight }: Choice): Promise<TitleFont> => {
  const family = `title ${name} ${weight}`;
  const known = loaded.get(family);
  if (known) return known;
  const loading = (async () => {
    const file = await get(`/api/title-font/file?${new URLSearchParams({ name, weight: String(weight) })}`);
    // From its bytes: the page's security policy allows no font from an address.
    const face = new FontFace(family, await file.arrayBuffer(), { weight: String(weight) });
    document.fonts.add(await face.load());
    return { family: `"${family}"`, weight };
  })();
  loaded.set(family, loading);
  loading.catch(() => loaded.delete(family));
  return loading;
};

export const message = (e: unknown) => (e instanceof Error ? e.message : 'Could not reach the server');
