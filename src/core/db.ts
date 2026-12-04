import type { ManifestEntry, SkinFileRecord, SkinMeta, Variant } from './types';

const DB_NAME = 'bd-skin-display';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;
let available = true;

export function isDbAvailable(): boolean {
    return available;
}

export function openDb(): Promise<IDBDatabase> {
    if (dbPromise) {
        return dbPromise;
    }
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
        if (typeof indexedDB === 'undefined') {
            available = false;
            reject(new Error('当前浏览器不支持 IndexedDB'));
            return;
        }
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains('skins')) {
                const skins = db.createObjectStore('skins', { keyPath: 'id' });
                skins.createIndex('nameKey', 'nameKey', { unique: true });
                skins.createIndex('updatedAt', 'updatedAt');
            }
            if (!db.objectStoreNames.contains('files')) {
                const files = db.createObjectStore('files', { keyPath: ['skinId', 'variant', 'path'] });
                files.createIndex('bySkin', 'skinId');
                files.createIndex('bySkinVariant', ['skinId', 'variant']);
            }
            if (!db.objectStoreNames.contains('settings')) {
                db.createObjectStore('settings', { keyPath: 'key' });
            }
        };
        request.onsuccess = () => {
            available = true;
            resolve(request.result);
        };
        request.onerror = () => {
            available = false;
            reject(request.error ?? new Error('无法打开 IndexedDB'));
        };
        request.onblocked = () => {
            console.warn('IndexedDB 被其他页面占用，正在等待…');
        };
    });
    dbPromise.catch(() => {
        dbPromise = null;
    });
    return dbPromise;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('IndexedDB 请求失败'));
    });
}

function txDone(tx: IDBTransaction): Promise<void> {
    return new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('IndexedDB 事务失败'));
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB 事务中止'));
    });
}

export async function listSkins(): Promise<SkinMeta[]> {
    const db = await openDb();
    const tx = db.transaction('skins', 'readonly');
    const done = txDone(tx);
    const rows = await requestToPromise(tx.objectStore('skins').getAll());
    await done;
    return (rows as SkinMeta[]).sort((a, b) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name));
}

export async function getSkin(id: string): Promise<SkinMeta | null> {
    const db = await openDb();
    const tx = db.transaction('skins', 'readonly');
    const done = txDone(tx);
    const row = await requestToPromise(tx.objectStore('skins').get(id));
    await done;
    return (row as SkinMeta | undefined) ?? null;
}

export async function putSkin(meta: SkinMeta): Promise<void> {
    const db = await openDb();
    const tx = db.transaction('skins', 'readwrite');
    tx.objectStore('skins').put(meta);
    await txDone(tx);
}

export async function createSkin(meta: SkinMeta, rows: SkinFileRecord[]): Promise<void> {
    const db = await openDb();
    const tx = db.transaction(['skins', 'files'], 'readwrite');
    tx.objectStore('skins').add(meta);
    const files = tx.objectStore('files');
    for (const row of rows) {
        files.add(row);
    }
    await txDone(tx);
}

export async function replaceAll(id: string, meta: SkinMeta, rows: SkinFileRecord[]): Promise<void> {
    const db = await openDb();
    const tx = db.transaction(['skins', 'files'], 'readwrite');
    const files = tx.objectStore('files');
    const skins = tx.objectStore('skins');
    const index = files.index('bySkin');
    const cursor = index.openKeyCursor(IDBKeyRange.only(id));
    cursor.onsuccess = () => {
        const current = cursor.result;
        if (current) {
            files.delete(current.primaryKey);
            current.continue();
            return;
        }
        for (const row of rows) {
            files.put(row);
        }
        skins.put(meta);
    };
    await txDone(tx);
}

export async function renameSkin(id: string, name: string, nameKey: string): Promise<void> {
    const db = await openDb();
    const tx = db.transaction('skins', 'readwrite');
    const store = tx.objectStore('skins');
    const request = store.get(id);
    request.onsuccess = () => {
        const meta = request.result as SkinMeta | undefined;
        if (!meta) {
            return;
        }
        meta.name = name;
        meta.nameKey = nameKey;
        meta.updatedAt = Date.now();
        store.put(meta);
    };
    await txDone(tx);
}

export async function deleteSkin(id: string): Promise<void> {
    const db = await openDb();
    const tx = db.transaction(['skins', 'files'], 'readwrite');
    const files = tx.objectStore('files');
    const skins = tx.objectStore('skins');
    const index = files.index('bySkin');
    const cursor = index.openKeyCursor(IDBKeyRange.only(id));
    cursor.onsuccess = () => {
        const current = cursor.result;
        if (current) {
            files.delete(current.primaryKey);
            current.continue();
            return;
        }
        skins.delete(id);
    };
    await txDone(tx);
}

export async function getFile(id: string, variant: Variant, path: string): Promise<SkinFileRecord | null> {
    const db = await openDb();
    const tx = db.transaction('files', 'readonly');
    const done = txDone(tx);
    const row = await requestToPromise(tx.objectStore('files').get([id, variant, path]));
    await done;
    return (row as SkinFileRecord | undefined) ?? null;
}

export async function getRenderRow(id: string, path: string): Promise<SkinFileRecord | null> {
    const working = await getFile(id, 'working', path);
    if (working) {
        return working;
    }
    return getFile(id, 'original', path);
}

export async function getWorkingPaths(id: string): Promise<string[]> {
    const db = await openDb();
    const tx = db.transaction('files', 'readonly');
    const done = txDone(tx);
    const index = tx.objectStore('files').index('bySkinVariant');
    const request = index.openKeyCursor(IDBKeyRange.only([id, 'working']));
    const paths: string[] = [];
    request.onsuccess = () => {
        const cursor = request.result;
        if (cursor) {
            paths.push(String(cursor.primaryKey[2]));
            cursor.continue();
        }
    };
    await done;
    return paths;
}

export async function getVariantFiles(id: string, variant: Variant): Promise<SkinFileRecord[]> {
    const db = await openDb();
    const tx = db.transaction('files', 'readonly');
    const done = txDone(tx);
    const index = tx.objectStore('files').index('bySkinVariant');
    const rows = await requestToPromise(index.getAll(IDBKeyRange.only([id, variant])));
    await done;
    return rows as SkinFileRecord[];
}

export interface WorkingWrite {
    records: SkinFileRecord[];
    deletes: string[];
}

export async function putWorkingBatch(id: string, write: WorkingWrite): Promise<void> {
    const db = await openDb();
    const tx = db.transaction(['files', 'skins'], 'readwrite');
    const files = tx.objectStore('files');
    const skins = tx.objectStore('skins');
    for (const record of write.records) {
        files.put(record);
    }
    for (const path of write.deletes) {
        files.delete([id, 'working', path]);
    }
    const request = skins.get(id);
    request.onsuccess = () => {
        const meta = request.result as SkinMeta | undefined;
        if (meta) {
            meta.updatedAt = Date.now();
            skins.put(meta);
        }
    };
    await txDone(tx);
}

export async function restorePaths(id: string, paths: string[]): Promise<void> {
    const db = await openDb();
    const tx = db.transaction('files', 'readwrite');
    const files = tx.objectStore('files');
    for (const path of paths) {
        files.delete([id, 'working', path]);
    }
    await txDone(tx);
}

export async function promotePaths(id: string, paths: string[]): Promise<void> {
    const db = await openDb();
    const tx = db.transaction('files', 'readwrite');
    const files = tx.objectStore('files');
    for (const path of paths) {
        const request = files.get([id, 'working', path]);
        request.onsuccess = () => {
            const row = request.result as SkinFileRecord | undefined;
            if (!row) {
                return;
            }
            const { variant: _variant, ...rest } = row;
            files.put({ ...rest, variant: 'original' });
            files.delete([id, 'working', path]);
        };
    }
    await txDone(tx);
}

export async function readSetting<T>(key: string): Promise<T | null> {
    const db = await openDb();
    const tx = db.transaction('settings', 'readonly');
    const done = txDone(tx);
    const row = await requestToPromise(tx.objectStore('settings').get(key));
    await done;
    return row ? ((row as { value: T }).value ?? null) : null;
}

export async function writeSetting(key: string, value: unknown): Promise<void> {
    const db = await openDb();
    const tx = db.transaction('settings', 'readwrite');
    tx.objectStore('settings').put({ key, value });
    await txDone(tx);
}

export function manifestFrom(records: SkinFileRecord[]): ManifestEntry[] {
    return records
        .map(record => ({ path: record.path, kind: record.kind, size: record.size }))
        .sort((a, b) => a.path.localeCompare(b.path));
}
