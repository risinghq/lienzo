// The canvas keeps its frames in the browser. Here they last as long as the
// page, so that each playground opens on its own scene and leaves nothing.
const held = new Map<string, string>();

const storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> = {
  getItem: (key) => held.get(key) ?? null,
  setItem: (key, text) => void held.set(key, text),
  removeItem: (key) => void held.delete(key),
};

Object.defineProperty(window, "localStorage", { value: storage });
