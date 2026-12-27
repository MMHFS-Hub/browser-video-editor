import anton from "@fontsource/anton/files/anton-latin-400-normal.woff2?url";
import barlow from "@fontsource/barlow-condensed/files/barlow-condensed-latin-600-normal.woff2?url";
import caveat from "@fontsource/caveat/files/caveat-latin-700-normal.woff2?url";
import serif from "@fontsource/dm-serif-display/files/dm-serif-display-latin-400-normal.woff2?url";
import urdu from "@fontsource/noto-nastaliq-urdu/files/noto-nastaliq-urdu-arabic-500-normal.woff2?url";

export const FONTS = ["Barlow Condensed", "Anton", "DM Serif Display", "Caveat"] as const;

const FILES: Record<string, string> = {
  "Barlow Condensed": barlow,
  Anton: anton,
  "DM Serif Display": serif,
  Caveat: caveat,
  "Noto Nastaliq Urdu": urdu,
};

const loading = new Map<string, Promise<unknown>>();

/** Loads a font for a title, here or in a worker. */
export function loadFont(name: string) {
  let ready = loading.get(name);
  if (!ready && FILES[name]) {
    const font = new FontFace(name, `url(${FILES[name]})`);
    const set = (globalThis as unknown as { fonts: FontFaceSet }).fonts;
    ready = font.load().then(
      () => set.add(font),
      () => loading.delete(name),
    );
    loading.set(name, ready);
  }
  return ready;
}
