const DB_NAME = 'roadtrace-v1';
const DB_VERSION = 1;
let pending;
export function database() {
  if (!pending) pending = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('IndexedDB is unavailable.'));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('tracks')) db.createObjectStore('tracks', {keyPath: 'id'});
      if (!db.objectStoreNames.contains('drafts')) db.createObjectStore('drafts', {keyPath: 'id'});
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return pending;
}
async function request(store, method, data) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, method === 'get' || method === 'getAll' ? 'readonly' : 'readwrite');
    const s = tx.objectStore(store);
    const r = method === 'getAll' ? s.getAll() : s[method](data);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    tx.onerror = () => reject(tx.error);
  });
}
export const getTracks = () => request('tracks', 'getAll');
export const getTrack = id => request('tracks', 'get', id);
export const saveTrack = track => request('tracks', 'put', track);
export const deleteTrack = id => request('tracks', 'delete', id);
export const getDraft = () => request('drafts', 'get', 'live');
export const saveDraft = track => request('drafts', 'put', {...track, id:'live', checkpointAt:Date.now()});
export const clearDraft = () => request('drafts', 'delete', 'live');
