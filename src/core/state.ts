import JSZip from 'jszip';
import { reactive } from 'vue';
import { jsonToIni } from './ini';
import { clearImageCache } from './images';
import { baseName, copyText, downloadBlob, downloadText, timestampName } from './exporter';
import {
    buildUrls,
    defaultOptions,
    getFinalKey,
    loadOptions,
    loadSkin,
    optionsStorageKey,
} from './skin';
import { buildView } from './render';
import { cachedKeys, loadJson, migrateLegacyCache, onStorageError, removeJson, saveJson } from './storage';
import type {
    AppOptions,
    DocName,
    HistoryItem,
    IniDoc,
    Mode,
    PickerState,
    RenderModel,
    SkinDocs,
    SkinUrls,
} from './types';

interface ToastState {
    text: string;
    kind: 'info' | 'success' | 'error';
}

const emptyDocs = (): SkinDocs => ({ css: {}, board: {}, gen: {}, cand: {}, hint: {} });

export const state = reactive({
    op: defaultOptions() as AppOptions,
    docs: emptyDocs(),
    urls: buildUrls(defaultOptions()) as SkinUrls,
    view: null as RenderModel | null,
    ready: false,
    building: false,
    error: '',
    history: [] as HistoryItem[],
    toast: null as ToastState | null,
    picker: null as PickerState | null,
    ui: {
        left: true,
        right: true,
    },
});

let toastTimer: number | undefined;
let busy = 0;
let buildToken = 0;

export function notify(text: string, kind: ToastState['kind'] = 'info') {
    state.toast = { text, kind };
    if (toastTimer) {
        window.clearTimeout(toastTimer);
    }
    toastTimer = window.setTimeout(() => {
        state.toast = null;
    }, kind === 'error' ? 4200 : 2400);
}

function startBusy() {
    if (busy++ === 0) {
        state.building = true;
    }
}

function endBusy() {
    if (--busy <= 0) {
        busy = 0;
        state.building = false;
    }
}

export function saveOp() {
    saveJson(optionsStorageKey(), state.op);
}

export async function rebuildView() {
    const token = ++buildToken;
    startBusy();
    try {
        const view = await buildView(state.docs, state.op);
        if (token === buildToken) {
            state.view = view;
            state.error = '';
        }
    } catch (err) {
        if (token === buildToken) {
            const message = err instanceof Error ? err.message : String(err);
            state.error = message;
            notify(message, 'error');
        }
    } finally {
        endBusy();
    }
}

function validateSelection() {
    const op = state.op;
    if (op.selectedKey && !state.docs.board[op.selectedKey]) {
        op.selectedKey = '';
    }
    if (op.selectedIcon && !state.docs.cand[op.selectedIcon]) {
        op.selectedIcon = '';
    }
    if (op.selectedKey && !op.selectedKey.startsWith('KEY')) {
        op.selectedKey = '';
    }
    if (op.selectedIcon && !op.selectedIcon.startsWith('ICON')) {
        op.selectedIcon = '';
    }
    op.multiKeys = op.multiKeys.filter(name => !!state.docs.board[name]);
}

export async function reloadAll(ignoreCache = false) {
    startBusy();
    try {
        if (ignoreCache) {
            clearImageCache();
        }
        const { docs, urls } = await loadSkin(state.op, ignoreCache);
        state.docs = docs;
        state.urls = urls;
        validateSelection();
        await rebuildView();
        state.error = '';
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        state.error = message;
        state.view = null;
        notify(message, 'error');
    } finally {
        endBusy();
    }
}

export async function init() {
    onStorageError(message => notify(message, 'error'));
    migrateLegacyCache();
    state.op = loadOptions();
    state.urls = buildUrls(state.op);
    await reloadAll(false);
    state.ready = true;
}

export function persistDoc(docName: DocName) {
    const doc = state.docs[docName];
    if (!doc || !Object.keys(doc).length) {
        return;
    }
    const url = state.urls[docName];
    if (!url) {
        return;
    }
    if (!saveJson(url, doc)) {
        return;
    }
}

export function setField(docName: DocName, section: string, key: string, value: string) {
    const doc = state.docs[docName];
    if (!doc) {
        return;
    }
    if (!doc[section]) {
        doc[section] = {};
    }
    doc[section][key] = value;
    persistDoc(docName);
    void rebuildView();
}

export function getSection(docName: DocName, section: string) {
    return state.docs[docName][section] ?? {};
}

export function currentFinalKey(kind: 'key' | 'icon'): string {
    const name = kind === 'key' ? state.op.selectedKey : state.op.selectedIcon;
    if (!name) {
        return '';
    }
    return getFinalKey(name, kind, state.op, state.docs);
}

export function setMode(mode: Mode) {
    state.op.mode = mode;
    saveOp();
}

export function addHistory(key: string, type: 'key' | 'icon') {
    state.history = state.history.filter(item => !(item.key === key && item.type === type));
    state.history.push({ key, type });
    if (state.history.length > 24) {
        state.history.shift();
    }
}

export function clearHistory() {
    state.history = [];
}

export function selectKey(name: string) {
    addHistory(name, 'key');
    if (state.op.mode === 'multi') {
        const index = state.op.multiKeys.indexOf(name);
        if (index >= 0) {
            state.op.multiKeys.splice(index, 1);
        } else {
            state.op.multiKeys.push(name);
        }
    } else if (state.op.mode === 'key') {
        state.op.selectedKey = name;
        state.op.selectedIcon = '';
    }
    saveOp();
}

export function selectIcon(name: string) {
    addHistory(name, 'icon');
    if (state.op.mode === 'icon') {
        state.op.selectedIcon = name;
        state.op.selectedKey = '';
    }
    saveOp();
}

export function openPicker(stateValue: PickerState) {
    state.picker = stateValue;
}

export function closePicker() {
    state.picker = null;
}

export async function ensureStyle(styleId: string): Promise<boolean> {
    const name = `STYLE${styleId}`;
    if (state.docs.css[name]) {
        return true;
    }
    if (!window.confirm(`样式 ${name} 不存在，要创建吗？`)) {
        return false;
    }
    state.docs.css[name] = {};
    const global = state.docs.css.GLOBAL ?? (state.docs.css.GLOBAL = {});
    global.STYLE_NUM = String((Number(global.STYLE_NUM) || 0) + 1);
    persistDoc('css');
    await rebuildView();
    return true;
}

export async function ensureOffset(offsetId: string): Promise<boolean> {
    const name = `OFFSET${offsetId}`;
    if (state.docs.gen[name]) {
        return true;
    }
    if (!window.confirm(`偏移 ${name} 不存在，要创建吗？`)) {
        return false;
    }
    state.docs.gen[name] = {};
    const panel = state.docs.gen.PANEL ?? (state.docs.gen.PANEL = {});
    panel.OFFSET_NUM = String((Number(panel.OFFSET_NUM) || 0) + 1);
    persistDoc('gen');
    await rebuildView();
    return true;
}

export async function copyStyle(fromId: string, toId: string) {
    const doc = state.docs.css;
    const from = `STYLE${fromId}`;
    const to = `STYLE${toId}`;
    if (!doc[from]) {
        notify(`样式 ${from} 不存在`, 'error');
        return;
    }
    if (!doc[to]) {
        doc[to] = {};
        const global = doc.GLOBAL ?? (doc.GLOBAL = {});
        global.STYLE_NUM = String((Number(global.STYLE_NUM) || 0) + 1);
    }
    doc[to] = JSON.parse(JSON.stringify(doc[from]));
    persistDoc('css');
    await rebuildView();
    notify(`已用 ${from} 覆盖 ${to}`, 'success');
}

export async function forceSaveAll() {
    (['css', 'board', 'gen', 'cand', 'hint'] as DocName[]).forEach(persistDoc);
    saveOp();
    notify('已保存到本地缓存', 'success');
}

export async function clearEverything() {
    if (!window.confirm('确定清空所有本地缓存？未导出的修改会丢失。')) {
        return;
    }
    try {
        localStorage.clear();
    } catch {
        // 忽略
    }
    state.op = defaultOptions();
    state.history = [];
    state.picker = null;
    clearImageCache();
    state.urls = buildUrls(state.op);
    await reloadAll(true);
    notify('缓存已清空，已从磁盘重新加载', 'success');
}

export async function applyPaths(patch: Partial<AppOptions>, ignoreCache = false) {
    Object.assign(state.op, patch);
    saveOp();
    await reloadAll(ignoreCache);
}

export function downloadDoc(docName: DocName) {
    const url = state.urls[docName];
    const doc = state.docs[docName];
    if (!url) {
        notify('当前没有该文件的路径', 'error');
        return;
    }
    if (!doc || !Object.keys(doc).length) {
        notify('没有可下载的数据', 'error');
        return;
    }
    downloadText(baseName(url), jsonToIni(doc));
    notify(`已下载 ${baseName(url)}`, 'success');
}

export async function copyDoc(docName: DocName) {
    const doc = state.docs[docName];
    if (!doc || !Object.keys(doc).length) {
        notify('没有可复制的数据', 'error');
        return;
    }
    const ok = await copyText(jsonToIni(doc));
    notify(ok ? '已复制 INI 文本' : '复制失败，请检查浏览器权限', ok ? 'success' : 'error');
}

export async function deleteDocCache(docName: DocName) {
    const url = state.urls[docName];
    if (!url) {
        return;
    }
    removeJson(url);
    clearImageCache();
    await reloadAll(false);
    notify(`已清除 ${baseName(url)} 的缓存并重新读取`, 'success');
}

export async function exportZip() {
    const zip = new JSZip();
    const prefix = state.urls.base ? `${state.urls.base}/` : '';
    let count = 0;
    for (const key of cachedKeys()) {
        if (key === optionsStorageKey()) {
            continue;
        }
        if (prefix && !key.startsWith(prefix)) {
            continue;
        }
        if (!/\.(ini|cnd|pop|css)$/i.test(key)) {
            continue;
        }
        const doc = loadJson<IniDoc>(key);
        if (!doc) {
            continue;
        }
        const path = key.replace(/^\.?\/*/, '');
        zip.file(path, jsonToIni(doc));
        count++;
    }
    if (!count) {
        notify('没有找到属于当前皮肤目录的缓存文件', 'error');
        return;
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    downloadBlob(blob, `${timestampName()}.zip`);
    notify(`已导出 ${count} 个文本文件（图片素材不包含在内）`, 'success');
}

export function nudgeSelected(axis: number) {
    const delta = state.op.multiDelta.split(',').map(v => Number(v) || 0);
    const value = delta[axis] || 0;
    if (!value) {
        return;
    }
    for (const name of state.op.multiKeys) {
        const key = state.docs.board[name];
        if (!key?.VIEW_RECT) {
            continue;
        }
        const rect = key.VIEW_RECT.split(',').map(v => Number(v) || 0);
        if (rect.length < 4) {
            continue;
        }
        rect[axis] += value;
        key.VIEW_RECT = rect.join(',');
    }
    persistDoc('board');
    saveOp();
    void rebuildView();
}

export function setMultiDelta(value: string) {
    state.op.multiDelta = value;
    saveOp();
}

export function clearMultiSelection() {
    state.op.multiKeys = [];
    saveOp();
}
