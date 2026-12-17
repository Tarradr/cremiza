/*
  files.js — مخزن المرفقات على الجهاز (IndexedDB).

  الصور والـPDF مش بتتحط في localStorage لأنه صغير (حوالي ٥ ميجا).
  بنحطها في IndexedDB، والوصف بس (الاسم والحجم ونوع المستند) بيتحفظ في بيانات النظام.
  كل حاجة على الجهاز: مفيش رفع لأي سيرفر.
*/

window.CremizaFiles = (function () {
  const DB_NAME = 'cremiza-files';
  const STORE = 'attachments';
  let opening = null;

  function open() {
    if (opening) return opening;
    opening = new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(new Error('المتصفح ده مش بيدعم تخزين الملفات'));
        return;
      }
      const request = window.indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('مش قادر أفتح مخزن الملفات'));
    });
    return opening;
  }

  function write(id, blob, meta) {
    return open().then(db => new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ id: String(id), blob: blob, meta: meta || {} });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    }));
  }

  function read(id) {
    return open().then(db => new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const request = tx.objectStore(STORE).get(String(id));
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    }));
  }

  function remove(id) {
    return open().then(db => new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(String(id));
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    }));
  }

  function readAll() {
    return open().then(db => new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const request = tx.objectStore(STORE).getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    }));
  }

  async function usage() {
    let rows = [];
    try { rows = await readAll(); } catch (error) { rows = []; }

    let bytes = 0;
    for (const row of rows) bytes += (row.blob && row.blob.size) || 0;

    let quota = null;
    let used = null;
    try {
      if (navigator.storage && navigator.storage.estimate) {
        const estimate = await navigator.storage.estimate();
        quota = estimate.quota || null;
        used = estimate.usage || null;
      }
    } catch (error) {}

    return { count: rows.length, bytes: bytes, quota: quota, used: used };
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const text = String(reader.result || '');
        resolve(text.slice(text.indexOf(',') + 1));
      };
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  function base64ToBlob(base64, mime) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime || 'application/octet-stream' });
  }

  // نسخة المرفقات كلها في ملف JSON واحد (base64) عشان تتحفظ مع النسخة الاحتياطية
  async function exportAll() {
    const rows = await readAll();
    const files = [];
    for (const row of rows) {
      files.push({
        id: row.id,
        meta: row.meta || {},
        mime: (row.blob && row.blob.type) || '',
        size: (row.blob && row.blob.size) || 0,
        data: row.blob ? await blobToBase64(row.blob) : '',
      });
    }
    return files;
  }

  async function importAll(files) {
    let added = 0;
    for (const row of files || []) {
      if (!row || !row.id || !row.data) continue;
      const blob = base64ToBlob(row.data, row.mime);
      await write(row.id, blob, row.meta || {});
      added += 1;
    }
    return added;
  }

  async function clearAll() {
    const rows = await readAll();
    for (const row of rows) await remove(row.id);
    return rows.length;
  }

  return {
    put: write,
    get: read,
    remove: remove,
    list: readAll,
    usage: usage,
    exportAll: exportAll,
    importAll: importAll,
    clearAll: clearAll,
  };
})();
