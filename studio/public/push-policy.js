// Event IDs and local enable flag only; never tokens, authentication or private payloads.
const DATABASE = "pp-studio-push-receipts";
function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("receipts");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function transaction(operation) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("receipts", "readwrite");
      const store = tx.objectStore("receipts");
      let result;
      operation(store, (value) => {
        result = value;
      });
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
export const pushReceipts = {
  async enabled() {
    return transaction((store, done) => {
      const request = store.get("enabled");
      request.onsuccess = () => done(request.result !== false);
    });
  },
  async setEnabled(value) {
    return transaction((store, done) => {
      store.put(value, "enabled");
      done(true);
    });
  },
  async claim(eventId) {
    return transaction((store, done) => {
      const key = "event:" + eventId;
      const request = store.get(key);
      request.onsuccess = () => {
        if (request.result > Date.now()) {
          done(false);
          return;
        }
        store.put(Date.now() + 30 * 86400000, key);
        done(true);
      };
      // Bounded by 30-day retention; prune expired IDs during each transaction.
      const cursor = store.openCursor();
      cursor.onsuccess = () => {
        const row = cursor.result;
        if (!row) return;
        if (String(row.key).startsWith("event:") && row.value <= Date.now())
          row.delete();
        row.continue();
      };
    });
  },
  async release(eventId) {
    return transaction((store, done) => {
      store.delete("event:" + eventId);
      done(true);
    });
  },
};
/**
 * @param {string} eventId
 * @param {() => Promise<unknown>} show
 * @param {{enabled(): Promise<boolean>, claim(id: string): Promise<boolean>, release(id: string): Promise<unknown>}} receipts
 */
export async function displayPushOnce(eventId, show, receipts = pushReceipts) {
  if (!(await receipts.enabled()) || !(await receipts.claim(eventId)))
    return false;
  try {
    await show();
    return true;
  } catch (error) {
    await receipts.release(eventId);
    throw error;
  }
}
