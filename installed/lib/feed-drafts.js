// Text, selected game and poll can be saved immediately on every keystroke.
// Image files use IndexedDB so they never enter a URL or the text storage quota.
const memory = new Map();
const imageCache = new Map();
const key = (who) => 'ad2l:feed-draft:' + who;
let database;
function openMedia() {
  return database ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('ad2l-feed-drafts', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('images');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
}
async function media(account, method, value) {
  const db = await openMedia();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('images', method === 'get' ? 'readonly' : 'readwrite');
    const store = tx.objectStore('images');
    const req = method === 'put' ? store.put(value, key(account)) : store[method](key(account));
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () => reject(tx.error);
  });
}

export function draftFor(account) {
  const id = key(account);
  const read = () => {
    if (memory.has(id)) return memory.get(id);
    try { return JSON.parse(localStorage.getItem(id)) ?? {}; } catch { return {}; }
  };
  return {
    read,
    write(value) {
      memory.set(id, value);
      try { localStorage.setItem(id, JSON.stringify(value)); return true; }
      catch { return false; }
    },
    async images() {
      const draft = read();
      if (!draft.imageCount) return [];
      const stored = imageCache.get(id) ?? await media(account, 'get');
      if (stored?.version !== draft.imageVersion || stored?.blobs?.length !== draft.imageCount) throw new Error('Attach your images again.');
      return stored.blobs;
    },
    saveImages(blobs, version) {
      const data = { blobs, version };
      imageCache.set(id, data);
      return blobs.length ? media(account, 'put', data) : media(account, 'delete');
    },
    clear() {
      const hasImages = read().imageCount;
      memory.delete(id);
      imageCache.delete(id);
      try { localStorage.removeItem(id); } catch { /* blocked storage */ }
      if (hasImages) media(account, 'delete').catch(() => {});
    },
  };
}
