// The app was called Download Commander, then Housecast. What a browser stored under those names moves to the new one.
const NEW = 'houseparty-';
const OLD = ['housecast-', 'dl-commander-'];
/** From before #164: `lib/settings.ts` reads or removes these itself. */
const LEFT = ['dl-commander-config', 'dl-commander-os', 'dl-commander-terminal', 'dl-commander-api-key'];

/** Moves each stored item once. An item that is already there under the new name is never written over. */
export const renameStoredKeys = (given?: Storage): void => {
  try {
    const store = given ?? window.localStorage;
    const keys = Array.from({ length: store.length }, (_, i) => store.key(i)).filter((k) => k !== null);
    for (const prefix of OLD) {
      for (const key of keys) {
        if (!key.startsWith(prefix) || LEFT.includes(key)) continue;
        const name = NEW + key.slice(prefix.length);
        const value = store.getItem(key);
        if (value === null || store.getItem(name) !== null) continue;
        store.removeItem(key); // first: a full storage has no room for both
        try {
          store.setItem(name, value);
        } catch {
          store.setItem(key, value);
        }
      }
    }
  } catch {
    // Storage is off: there is nothing to move.
  }
};
