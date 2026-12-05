import { loadJson } from './storage';
import type { AppOptions, DocName, IniDoc, SkinDocs } from './types';

const STORAGE_KEY = 'phoneUI';
const LEGACY_KEY = 'phoneOP';

export function defaultOptions(): AppOptions {
    return {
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
        syncLayouts: false,
        dragKeys: false,
        deviceFrame: true,
        deviceW: 375,
        deviceH: 800,
        deviceLand: false,
        theme: 'auto',
    };
}

export function migrateOptions(raw: Record<string, unknown>): AppOptions {
    const op = defaultOptions();
    for (const key of Object.keys(op) as (keyof AppOptions)[]) {
        if (key in raw) {
            (op as unknown as Record<string, unknown>)[key] = raw[key];
        }
    }
    if (!op.selectedKey && typeof raw.selectSingleKey === 'string') {
        op.selectedKey = raw.selectSingleKey;
    }
    if (!op.selectedIcon && raw.selectSingleType === 'icon' && typeof raw.selectSingleKey === 'string') {
        op.selectedIcon = raw.selectSingleKey;
    }
    if ((!Array.isArray(op.multiKeys) || !op.multiKeys.length) && Array.isArray(raw.selectMultiKeyList)) {
        op.multiKeys = raw.selectMultiKeyList.filter((value): value is string => typeof value === 'string');
    }
    if (typeof raw.selecthlKeyColor === 'string' && !raw.highlightColor) {
        const color = raw.selecthlKeyColor.trim();
        op.highlightColor = color.startsWith('#') ? color : `#${color}`;
    }
    if (typeof raw.multiAdd === 'string' && !raw.multiDelta) {
        op.multiDelta = raw.multiAdd;
    }
    const legacyMode = String(raw.opSwitchKey ?? '');
    if (legacyMode === 'multiKey') {
        op.mode = 'multi';
    } else if (legacyMode === 'key') {
        op.mode = raw.selectSingleType === 'icon' ? 'icon' : 'key';
    } else if (legacyMode === 'list' || legacyMode === 'cand') {
        op.mode = legacyMode;
    }
    if (!['list', 'cand', 'key', 'icon', 'multi'].includes(op.mode)) {
        op.mode = 'key';
    }
    if (!Array.isArray(op.multiKeys)) {
        op.multiKeys = [];
    }
    op.curStatus = String(op.curStatus || 'S4');
    op.selectedKey = String(op.selectedKey ?? '');
    op.selectedIcon = String(op.selectedIcon ?? '');
    op.highlightColor = String(op.highlightColor || '#22d3a6');
    op.multiDelta = String(op.multiDelta || '1,1,1,1');
    op.zoom = Number.isFinite(op.zoom) && op.zoom >= 0 ? op.zoom : 0;
    op.isStatus = !!op.isStatus;
    op.isPersist = !!op.isPersist;
    op.syncLayouts = !!op.syncLayouts;
    op.dragKeys = !!op.dragKeys;
    op.deviceFrame = !!op.deviceFrame;
    op.deviceW = clampDevice(op.deviceW, 375);
    op.deviceH = clampDevice(op.deviceH, 800);
    op.deviceLand = !!op.deviceLand;
    if (!['dark', 'light', 'auto'].includes(op.theme)) {
        op.theme = 'auto';
    }
    return op;
}

function clampDevice(value: unknown, fallback: number): number {
    const number = Number(value);
    if (!Number.isFinite(number)) {
        return fallback;
    }
    return Math.max(320, Math.min(7680, Math.round(number)));
}

export function loadOptions(): AppOptions {
    const cached =
        loadJson<Record<string, unknown>>(STORAGE_KEY) ??
        loadJson<Record<string, unknown>>(LEGACY_KEY) ??
        {};
    return migrateOptions(cached);
}

export function optionsStorageKey(): string {
    return STORAGE_KEY;
}

/**
 * 把 gen.ini 的 PANEL/INPUT/CAND/HINT/MORE/LIST 作为默认值合并进键盘表。
 * 返回新对象，不修改传入的 board，避免把默认值写回原文件。
 */
export function mergeGenDefaults(board: IniDoc, gen: IniDoc): IniDoc {
    const out: IniDoc = {};
    for (const section of Object.keys(board ?? {})) {
        out[section] = { ...board[section] };
    }
    const sections = ['PANEL', 'INPUT', 'CAND', 'HINT', 'MORE', 'LIST'];
    for (const section of sections) {
        const defaults = gen?.[section];
        if (!defaults) {
            continue;
        }
        if (!out[section]) {
            out[section] = {};
        }
        for (const key of Object.keys(defaults)) {
            if (out[section][key] == null) {
                out[section][key] = defaults[key];
            }
        }
    }
    return out;
}

/** 预览用的状态集合，`S4|S14` 中靠前的优先级更高。 */
export function parseStatuses(value: string): string[] {
    return String(value ?? '')
        .split('|')
        .map(part => part.split('_')[0].trim())
        .filter(Boolean);
}

export function getFinalKey(
    key: string,
    kind: 'key' | 'icon',
    op: AppOptions,
    docs: SkinDocs,
): string {
    if (!op.isStatus) {
        return key;
    }
    const statuses = parseStatuses(op.curStatus);
    if (!statuses.length) {
        return key;
    }
    const doc = kind === 'key' ? docs.board : docs.cand;
    const section = doc[key];
    if (!section?.STAT_STYLE) {
        return key;
    }
    const parts = section.STAT_STYLE.split('|')
        .map(part => part.trim())
        .filter(Boolean);
    for (const status of statuses) {
        for (const part of parts) {
            const [state, tipIndex] = part.split('_');
            if (!state || !tipIndex || state.trim() !== status) {
                continue;
            }
            const next = `TIP${tipIndex}`;
            if (doc[next]) {
                return next;
            }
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
