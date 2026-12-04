import { iniToJson } from './ini';
import { loadJson } from './storage';
import type { AppOptions, DocName, IniDoc, SkinDocs, SkinUrls } from './types';

const STORAGE_KEY = 'phoneOP';

export function defaultOptions(): AppOptions {
    return {
        dirBase: '20251217',
        resDir: 'res',
        cssDir: 'res',
        cssName: 'default.css',
        boardDir: 'port',
        boardName: 'py_9.ini',
        genName: 'gen.ini',
        isPersist: false,
        isStatus: false,
        curStatus: 'S4',
        mode: 'key',
        selectedKey: '',
        selectedIcon: '',
        multiKeys: [],
        multiDelta: '1,1,1,1',
        highlightColor: '#22d3a6',
        zoom: 0,
    };
}

function cleanPart(part: string | undefined | null): string {
    return String(part ?? '')
        .trim()
        .replace(/^\.\//, '')
        .replace(/^\/+/, '')
        .replace(/\/+$/, '');
}

export function normalizeBase(base: string): string {
    return cleanPart(base);
}

export function joinPath(...parts: (string | undefined | null)[]): string {
    return parts.map(cleanPart).filter(Boolean).join('/');
}

export function buildUrls(op: AppOptions): SkinUrls {
    const base = normalizeBase(op.dirBase);
    const res = joinPath(base, op.resDir);
    const boardDir = joinPath(base, op.boardDir);
    return {
        base,
        res,
        boardDir,
        css: joinPath(base, op.cssDir, op.cssName),
        board: joinPath(boardDir, op.boardName),
        gen: joinPath(boardDir, op.genName),
        cand: '',
        hint: '',
    };
}

function migrateOptions(raw: Partial<AppOptions> & Record<string, unknown>): AppOptions {
    const op: AppOptions = { ...defaultOptions(), ...raw } as AppOptions;
    const legacy = raw as Record<string, unknown>;
    const legacyBase = String(raw.dirBase ?? '');
    if (legacyBase.includes('public')) {
        const stripped = legacyBase.replace(/^\.?\/*public\/?/, '').replace(/^\/+/, '');
        op.dirBase = stripped || '20251217';
    }
    if (!op.dirBase) {
        op.dirBase = defaultOptions().dirBase;
    }
    if (!op.selectedKey && typeof legacy.selectSingleKey === 'string') {
        op.selectedKey = legacy.selectSingleKey;
    }
    if (!op.selectedIcon && legacy.selectSingleType === 'icon' && typeof legacy.selectSingleKey === 'string') {
        op.selectedIcon = legacy.selectSingleKey;
    }
    if ((!Array.isArray(op.multiKeys) || !op.multiKeys.length) && Array.isArray(legacy.selectMultiKeyList)) {
        op.multiKeys = legacy.selectMultiKeyList.filter((v): v is string => typeof v === 'string');
    }
    if (typeof legacy.selecthlKeyColor === 'string' && !legacy.highlightColor) {
        const color = legacy.selecthlKeyColor.trim();
        op.highlightColor = color.startsWith('#') ? color : `#${color}`;
    }
    if (typeof legacy.multiAdd === 'string' && !legacy.multiDelta) {
        op.multiDelta = legacy.multiAdd;
    }
    const legacyMode = String(legacy.opSwitchKey ?? '');
    if (legacyMode === 'multiKey') {
        op.mode = 'multi';
    } else if (legacyMode === 'key') {
        op.mode = legacy.selectSingleType === 'icon' ? 'icon' : 'key';
    } else if (legacyMode === 'list' || legacyMode === 'cand') {
        op.mode = legacyMode;
    }
    if (!['list', 'cand', 'key', 'icon', 'multi'].includes(op.mode)) {
        op.mode = 'key';
    }
    if (!Array.isArray(op.multiKeys)) {
        op.multiKeys = [];
    }
    if (!op.curStatus) {
        op.curStatus = 'S4';
    }
    if (!Number.isFinite(op.zoom) || op.zoom < 0) {
        op.zoom = 0;
    }
    op.selectedKey = String(op.selectedKey ?? '');
    op.selectedIcon = String(op.selectedIcon ?? '');
    op.highlightColor = String(op.highlightColor || '#22d3a6');
    op.multiDelta = String(op.multiDelta || '1,1,1,1');
    return op;
}

export function loadOptions(): AppOptions {
    const cached = loadJson<Record<string, unknown>>(STORAGE_KEY);
    return migrateOptions((cached ?? {}) as Partial<AppOptions>);
}

export function optionsStorageKey() {
    return STORAGE_KEY;
}

async function loadDoc(url: string, ignoreCache: boolean): Promise<IniDoc> {
    if (!ignoreCache) {
        const cached = loadJson<IniDoc>(url);
        if (cached && typeof cached === 'object') {
            return cached;
        }
    }
    const res = await fetch(url);
    if (!res.ok) {
        throw new Error(`无法加载 ${url}（HTTP ${res.status}）`);
    }
    return iniToJson(await res.text());
}

async function loadOptional(url: string, ignoreCache: boolean): Promise<IniDoc> {
    try {
        return await loadDoc(url, ignoreCache);
    } catch (err) {
        console.warn(err);
        return {};
    }
}

function mergeGenDefaults(board: IniDoc, gen: IniDoc) {
    const sections = ['PANEL', 'INPUT', 'CAND', 'HINT', 'MORE', 'LIST'];
    for (const section of sections) {
        if (!gen[section] || !board[section]) {
            continue;
        }
        for (const key of Object.keys(gen[section])) {
            if (board[section][key] == null) {
                board[section][key] = gen[section][key];
            }
        }
    }
}

export interface LoadedSkin {
    docs: SkinDocs;
    urls: SkinUrls;
}

export async function loadSkin(op: AppOptions, ignoreCache = false): Promise<LoadedSkin> {
    const urls = buildUrls(op);
    const [css, board, gen] = await Promise.all([
        loadDoc(urls.css, ignoreCache),
        loadDoc(urls.board, ignoreCache),
        loadDoc(urls.gen, ignoreCache),
    ]);
    mergeGenDefaults(board, gen);

    const candName = board.CAND?.LAYOUT_NAME;
    const hintName = board.HINT?.LAYOUT_NAME;
    urls.cand = candName ? joinPath(urls.boardDir, `${candName}.cnd`) : '';
    urls.hint = hintName ? joinPath(urls.boardDir, `${hintName}.pop`) : '';

    const [cand, hint] = await Promise.all([
        urls.cand ? loadOptional(urls.cand, ignoreCache) : Promise.resolve({}),
        urls.hint ? loadOptional(urls.hint, ignoreCache) : Promise.resolve({}),
    ]);

    return {
        docs: { css, board, gen, cand, hint },
        urls,
    };
}

export function getFinalKey(
    key: string,
    kind: 'key' | 'icon',
    op: AppOptions,
    docs: SkinDocs,
): string {
    if (!op.isStatus || !op.curStatus) {
        return key;
    }
    const doc = kind === 'key' ? docs.board : docs.cand;
    const section = doc[key];
    if (!section?.STAT_STYLE) {
        return key;
    }
    for (const part of section.STAT_STYLE.split('|')) {
        const [status, tipIndex] = part.split('_');
        if (!status || status.trim() !== op.curStatus.trim() || !tipIndex) {
            continue;
        }
        const next = `TIP${tipIndex}`;
        if (doc[next]) {
            return next;
        }
    }
    return key;
}

export function getDoc(docs: SkinDocs, name: DocName): IniDoc {
    return docs[name];
}

export function docDisplayName(name: DocName): string {
    return {
        css: '样式表',
        board: '键盘表',
        gen: '配置',
        cand: '候选框',
        hint: '冒泡',
    }[name];
}
