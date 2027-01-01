/**
 * The few DOM calls robot models and field builders make (canvas textures for bumper numbers, AprilTags, labels) get a
 * stand-in in the simulation worker. Nothing there is rendered; the textures only need to exist. Not an OffscreenCanvas:
 * looking up a font for one waits for the page's thread, which is busy building its own copy of the match (2-4 s a load).
 * Imported first by worker.ts, before any module that touches `document` at load time.
 */
const nothing = () => undefined;
/** Takes every drawing call and setting, and draws nothing. */
const pen = (canvas: object) => new Proxy({ canvas } as Record<string | symbol, unknown>, {
  get: (known, key) => key in known ? known[key]
    : key === 'measureText' ? (text: string) => ({ width: text.length * 120, actualBoundingBoxLeft: 0, actualBoundingBoxRight: text.length * 120, actualBoundingBoxAscent: 140, actualBoundingBoxDescent: 2 })
      : /^create.*(Gradient|Pattern)$/.test(String(key)) ? () => ({ addColorStop: nothing, setTransform: nothing }) : nothing,
});
const g = globalThis as unknown as Record<string, unknown>;
if (typeof g.document === 'undefined') {
  const make = (tag: string) => {
    if (tag.toLowerCase() === 'canvas') {
      const c: Record<string, unknown> = { width: 300, height: 150, style: {}, addEventListener: nothing, removeEventListener: nothing };
      const context = pen(c);
      c.getContext = () => context;
      return c;
    }
    return { style: {}, setAttribute() {}, appendChild() {}, addEventListener() {}, removeEventListener() {} };
  };
  g.document = {
    createElement: make,
    createElementNS: (_ns: string, tag: string) => make(tag),
    addEventListener() {},
    removeEventListener() {},
    body: { appendChild() {} },
  };
}
if (typeof g.window === 'undefined') g.window = globalThis;
if (typeof g.localStorage === 'undefined') {
  const store = new Map<string, string>();
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
}
export {};
