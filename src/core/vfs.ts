import { getFile } from './db';
import { iniToJson } from './ini';
import type { DocName, IniDoc, RolePaths, SkinDocs, SkinFileRecord, SkinMeta, Variant } from './types';

let active: SkinMeta | null = null;
let variant: Variant = 'working';
const objectUrls = new Map<string, string>();

export function setActiveSkin(meta: SkinMeta | null) {
    active = meta;
    releaseAssets();
}

export function getActiveSkin(): SkinMeta | null {
    return active;
}

export function setVariant(next: Variant) {
    variant = next;
    releaseAssets();
}

export function getVariant(): Variant {
    return variant;
}

export function assetCacheKey(v: Variant = variant): string {
    return active ? `${active.id}:${v}:${active.assetRevision}` : '';
}

async function readRow(path: string, v: Variant): Promise<SkinFileRecord | null> {
    if (!active || !path) {
        return null;
    }
    const row = await getFile(active.id, v, path);
    if (row) {
        return row;
    }
    if (v === 'working') {
        return getFile(active.id, 'original', path);
    }
    return null;
}

export async function readText(path: string, v: Variant = variant): Promise<string | null> {
    const row = await readRow(path, v);
    return row?.text ?? null;
}

export async function readBlob(path: string, v: Variant = variant): Promise<Blob | null> {
    const row = await readRow(path, v);
    return row?.blob ?? null;
}

export async function assetUrl(path: string, v: Variant = variant): Promise<string | null> {
    const key = `${assetCacheKey(v)}:${path}`;
    const cached = objectUrls.get(key);
    if (cached) {
        return cached;
    }
    const blob = await readBlob(path, v);
    if (!blob) {
        return null;
    }
    const url = URL.createObjectURL(blob);
    objectUrls.set(key, url);
    return url;
}

export function releaseAssets() {
    for (const url of objectUrls.values()) {
        URL.revokeObjectURL(url);
    }
    objectUrls.clear();
}

export async function loadDocs(
    paths: string[],
    v: Variant = variant,
): Promise<Record<string, IniDoc>> {
    const docs: Record<string, IniDoc> = {};
    await Promise.all(
        paths.map(async path => {
            const text = await readText(path, v);
            if (text != null) {
                docs[path] = iniToJson(text);
            }
        }),
    );
    return docs;
}

export async function loadRoleDocs(
    roles: RolePaths,
    v: Variant = variant,
): Promise<{
    docs: SkinDocs;
    docPaths: Record<DocName, string>;
}> {
    const names: DocName[] = ['css', 'board', 'gen', 'cand', 'hint'];
    const docs: SkinDocs = { css: {}, board: {}, gen: {}, cand: {}, hint: {} };
    const docPaths = { css: '', board: '', gen: '', cand: '', hint: '' } as Record<DocName, string>;
    await Promise.all(
        names.map(async name => {
            const path = roles[name] ?? '';
            docPaths[name] = path;
            if (!path) {
                return;
            }
            const text = await readText(path, v);
            if (text != null) {
                docs[name] = iniToJson(text);
            }
        }),
    );
    return { docs, docPaths };
}
