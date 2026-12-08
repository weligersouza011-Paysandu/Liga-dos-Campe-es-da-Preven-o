/** Guarda a música escolhida no IndexedDB deste navegador (nada vai ao servidor). */
const DB_NAME = 'liga.musica';
const STORE = 'faixa';
const KEY = 'atual';

function run(mode, action) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(STORE, mode);
      const request = action(tx.objectStore(STORE));
      tx.oncomplete = () => {
        db.close();
        resolve(request.result);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}

export const loadTrack = () => run('readonly', (store) => store.get(KEY));
export const saveTrack = (file) => run('readwrite', (store) => store.put({ blob: file, name: file.name }, KEY));
export const clearTrack = () => run('readwrite', (store) => store.delete(KEY));
