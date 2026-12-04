type StorageErrorHandler = (message: string) => void;

let errorHandler: StorageErrorHandler | null = null;

export function onStorageError(handler: StorageErrorHandler) {
    errorHandler = handler;
}

export function loadJson<T>(key: string): T | null {
    try {
        const raw = localStorage.getItem(key);
        return raw ? (JSON.parse(raw) as T) : null;
    } catch {
        return null;
    }
}

export function saveJson(key: string, data: unknown): boolean {
    if (!key) {
        return false;
    }
    try {
        localStorage.setItem(key, JSON.stringify(data));
        return true;
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        errorHandler?.(`本地缓存写入失败：${message}`);
        return false;
    }
}

export function removeJson(key: string) {
    try {
        localStorage.removeItem(key);
    } catch {
        // 忽略
    }
}

export function cachedKeys(): string[] {
    const keys: string[] = [];
    try {
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key) {
                keys.push(key);
            }
        }
    } catch {
        // 忽略
    }
    return keys;
}

/** 旧版把 URL 存成 ./public/...，迁移到 public 作为 Vite 静态目录后的键。 */
export function migrateLegacyCache() {
    const prefixes = ['./public/', 'public/'];
    for (const key of cachedKeys()) {
        const prefix = prefixes.find(p => key.startsWith(p));
        if (!prefix) {
            continue;
        }
        const next = key.slice(prefix.length);
        try {
            const value = localStorage.getItem(key);
            if (value != null && localStorage.getItem(next) == null) {
                localStorage.setItem(next, value);
            }
        } catch {
            // 忽略
        }
    }
}
