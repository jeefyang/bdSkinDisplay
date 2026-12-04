import JSZip from 'jszip';
import { classifyFile, decodeText, isTextKind, mimeOf, normalizeEntryPath } from './codec';
import { createSkin, getFile, getRenderRow, getSkin, getVariantFiles, replaceAll } from './db';
import { iniToJson } from './ini';
import { detectLayout } from './layout';
import { basename, fileSafeName, normalizeNameKey, sanitizeName } from './paths';
import type { FileKind, IniDoc, ManifestEntry, SkinFileRecord, SkinMeta, Variant } from './types';

export interface ParsedEntry {
    path: string;
    kind: 'text' | 'binary';
    fileKind: FileKind;
    blob: Blob;
    text: string | null;
    encoding: 'utf-8' | 'gb18030';
    eol: '\n' | '\r\n';
    bom: boolean;
    size: number;
}

export interface ParsedArchive {
    entries: ParsedEntry[];
    docs: Record<string, IniDoc>;
    manifest: ManifestEntry[];
    name: string;
    sourceName: string;
    warnings: string[];
}

export interface ImportOptions {
    name?: string;
    overwriteId?: string;
}

function newId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `skin-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function shouldSkip(path: string): boolean {
    const lower = path.toLowerCase();
    if (lower.startsWith('__macosx/') || lower.includes('/__macosx/')) {
        return true;
    }
    if (lower.endsWith('.ds_store') || lower.endsWith('thumbs.db') || lower.endsWith('desktop.ini')) {
        return true;
    }
    return path.split('/').some(part => part.startsWith('.'));
}

export async function parseArchive(
    file: File,
    onProgress?: (percent: number) => void,
): Promise<ParsedArchive> {
    const zip = await JSZip.loadAsync(file, {
        onUpdate: (metadata: { percent: number }) => onProgress?.(metadata.percent),
    } as unknown as Parameters<typeof JSZip.loadAsync>[1]);
    const warnings: string[] = [];
    const entries: ParsedEntry[] = [];
    const byLower = new Map<string, number>();

    for (const rawName of Object.keys(zip.files)) {
        const packed = zip.files[rawName];
        if (!packed || packed.dir) {
            continue;
        }
        const path = normalizeEntryPath(rawName);
        if (!path || shouldSkip(path)) {
            continue;
        }
        const bytes = await packed.async('arraybuffer');
        const fileKind = classifyFile(path);
        const kind = isTextKind(fileKind) ? 'text' : 'binary';
        let text: string | null = null;
        let encoding: 'utf-8' | 'gb18030' = 'utf-8';
        let eol: '\n' | '\r\n' = '\n';
        let bom = false;
        if (kind === 'text') {
            const decoded = decodeText(bytes);
            text = decoded.text;
            encoding = decoded.encoding;
            eol = decoded.eol;
            bom = decoded.bom;
        }
        const blob = new Blob([bytes], {
            type: kind === 'text' ? 'text/plain;charset=utf-8' : mimeOf(path),
        });
        const entry: ParsedEntry = {
            path,
            kind,
            fileKind,
            blob,
            text,
            encoding,
            eol,
            bom,
            size: blob.size,
        };
        const key = path.toLowerCase();
        const existing = byLower.get(key);
        if (existing != null) {
            warnings.push(`重复路径 ${path}，已使用最后一个`);
            entries[existing] = entry;
        } else {
            byLower.set(key, entries.length);
            entries.push(entry);
        }
    }

    entries.sort((a, b) => a.path.localeCompare(b.path));
    const docs: Record<string, IniDoc> = {};
    for (const entry of entries) {
        if (entry.fileKind === 'ini' && entry.text != null) {
            docs[entry.path] = iniToJson(entry.text);
        }
    }
    const manifest: ManifestEntry[] = entries.map(entry => ({
        path: entry.path,
        kind: entry.kind,
        size: entry.size,
    }));

    const info = entries
        .filter(entry => /(^|\/)info\.txt$/i.test(entry.path) && entry.text != null)
        .sort((a, b) => a.path.split('/').length - b.path.split('/').length)[0];
    let name = '';
    if (info?.text) {
        const match = info.text.match(/^\s*Name\s*=\s*(.+?)\s*$/im);
        if (match) {
            name = match[1].trim();
        }
    }
    if (!name) {
        name = file.name.replace(/\.(bds|zip)$/i, '');
    }

    return {
        entries,
        docs,
        manifest,
        name: sanitizeName(name) || '皮肤包',
        sourceName: file.name,
        warnings,
    };
}

export async function importArchive(
    parsed: ParsedArchive,
    options: ImportOptions = {},
): Promise<SkinMeta> {
    const layout = detectLayout(parsed.manifest, parsed.docs);
    const existing = options.overwriteId ? await getSkin(options.overwriteId) : null;
    const now = Date.now();
    const name = sanitizeName(options.name || existing?.name || parsed.name) || '皮肤包';
    const id = options.overwriteId || newId();
    const meta: SkinMeta = {
        id,
        name,
        nameKey: normalizeNameKey(name),
        sourceName: parsed.sourceName,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        topPrefix: layout.topPrefix,
        boardPath: layout.defaultBoard,
        assetRevision: (existing?.assetRevision ?? 0) + 1,
        manifest: parsed.manifest.map(item => ({ path: item.path, kind: item.kind, size: item.size })),
    };
    const rows: SkinFileRecord[] = parsed.entries.map(entry => ({
        skinId: id,
        variant: 'original',
        path: entry.path,
        kind: entry.kind,
        blob: entry.blob,
        text: entry.text,
        encoding: entry.encoding,
        eol: entry.eol,
        bom: entry.bom,
        size: entry.size,
    }));
    if (existing) {
        await replaceAll(id, meta, rows);
    } else {
        await createSkin(meta, rows);
    }
    return meta;
}

export async function exportSkin(
    id: string,
    variant: Variant,
): Promise<{ blob: Blob; name: string }> {
    const meta = await getSkin(id);
    if (!meta) {
        throw new Error('皮肤不存在');
    }
    const zip = new JSZip();
    if (variant === 'original') {
        const rows = await getVariantFiles(id, 'original');
        const byPath = new Map(rows.map(row => [row.path, row]));
        for (const entry of meta.manifest) {
            const row = byPath.get(entry.path);
            if (row) {
                zip.file(row.path, row.blob);
            }
        }
    } else {
        const rows = await Promise.all(meta.manifest.map(entry => getRenderRow(id, entry.path)));
        rows.forEach((row, index) => {
            if (row) {
                zip.file(meta.manifest[index].path, row.blob);
            }
        });
    }
    const blob = await zip.generateAsync({
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
    });
    const suffix = variant === 'original' ? '原始' : '修改';
    return { blob, name: `${fileSafeName(meta.name)}-${suffix}.bds` };
}

export async function exportFile(
    id: string,
    path: string,
    variant: Variant,
): Promise<{ blob: Blob; name: string } | null> {
    const row = variant === 'original' ? await getFile(id, 'original', path) : await getRenderRow(id, path);
    if (!row) {
        return null;
    }
    return { blob: row.blob, name: basename(path) };
}
