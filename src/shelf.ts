/** Remembers the last game opened, in this browser only, so a reload carries on instead of asking for the file again. */
function ask<T>(mode: IDBTransactionMode, use: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((done, fail) => {
    const opening = indexedDB.open('rom-lab-shelf', 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore('games');
    opening.onerror = () => fail(opening.error);
    opening.onsuccess = () => {
      const db = opening.result, work = db.transaction('games', mode), request = use(work.objectStore('games'));
      work.oncomplete = () => { db.close(); done(request.result); };
      work.onerror = work.onabort = () => { db.close(); fail(work.error); };
    };
  });
}

export async function shelve(file: File): Promise<void> { await ask('readwrite', (s) => s.put(file, 'last')); }

export async function lastGame(): Promise<File | null> {
  const found: unknown = await ask('readonly', (s) => s.get('last'));
  return found instanceof File ? found : null;
}

/** Only one tab may carry on by itself, because two playing at once overwrite each other's saved place. */
export function claimTab(): Promise<boolean> {
  return new Promise((done) => {
    void navigator.locks.request('rom-lab-playing', { ifAvailable: true }, (lock) => { done(lock !== null); return lock ? new Promise(() => {}) : undefined; });
  });
}
