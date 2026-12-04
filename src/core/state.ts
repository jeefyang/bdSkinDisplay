import { reactive, toRaw } from 'vue';
import {
    exportFile as exportOneFile,
    exportSkin as exportPackage,
    importArchive as importSkinArchive,
    parseArchive as parseSkinArchive,
    type ParsedArchive,
} from './archive';
import { encodeText } from './codec';
import {
    deleteSkin as dbDeleteSkin,
    getFile,
    getRenderRow,
    getSkin,
    getWorkingPaths,
    listSkins,
    openDb,
    putSkin,
    putWorkingBatch,
    readSetting,
    renameSkin as dbRenameSkin,
    restorePaths,
    promotePaths,
    writeSetting,
} from './db';
import { copyText, downloadBlob } from './exporter';
import { clearImageCache } from './images';
import { iniToJson, jsonToIni } from './ini';
import { detectLayout, rolePaths } from './layout';
import { normalizeNameKey, sanitizeName, uniqueName } from './paths';
import { buildView } from './render';
import { defaultOptions, getFinalKey, loadOptions, optionsStorageKey } from './skin';
import { onStorageError, saveJson } from './storage';
import { buildFileTree, type TreeNode } from './tree';
import * as vfs from './vfs';
import type {
    AppOptions,
    DocName,
    HistoryItem,
    IniDoc,
    LayoutInfo,
    Mode,
    PickerState,
    RenderModel,
    RolePaths,
    SkinDocs,
    SkinFileMeta,
    SkinFileRecord,
    SkinMeta,
    Variant,
} from './types';

interface ToastState {
    text: string;
    kind: 'info' | 'success' | 'error';
}

export interface ImportConflict {
    parsed: ParsedArchive;
    existing: SkinMeta;
    suggestion: string;
}

const DOC_NAMES: DocName[] = ['css', 'board', 'gen', 'cand', 'hint'];

const emptyDocs = (): SkinDocs => ({ css: {}, board: {}, gen: {}, cand: {}, hint: {} });

export const state = reactive({
    op: defaultOptions() as AppOptions,
    library: [] as SkinMeta[],
    activeId: '',
    meta: null as SkinMeta | null,
    layout: null as LayoutInfo | null,
    roles: null as RolePaths | null,
    docPaths: { css: '', board: '', gen: '', cand: '', hint: '' } as Record<DocName, string>,
    files: [] as SkinFileMeta[],
    dirtyPaths: {} as Record<string, true>,
    tree: [] as TreeNode[],
    workingDocs: emptyDocs(),
    originalDocs: emptyDocs(),
    docs: emptyDocs() as SkinDocs,
    docsByPath: {} as Record<string, IniDoc>,
    originalTexts: {} as Record<string, string | null>,
    rawTexts: {} as Record<string, string | undefined>,
    activePath: '',
    activeDoc: null as IniDoc | null,
    selectionKind: 'mode' as 'mode' | 'file',
    variant: 'working' as Variant,
    view: null as RenderModel | null,
    ready: false,
    building: false,
    error: '',
    dbError: '',
    history: [] as HistoryItem[],
    toast: null as ToastState | null,
    picker: null as PickerState | null,
    importing: false,
    importProgress: 0,
    importConflict: null as ImportConflict | null,
    storageUsage: null as { usage: number; quota: number } | null,
    ui: {
        left: true,
        right: true,
    },
});

let toastTimer: number | undefined;
let busy = 0;
let buildToken = 0;
let rebuildTimer: number | undefined;
const flushTimers = new Map<string, number>();
const warnedEncoding = new Set<string>();
const importQueue: File[] = [];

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

export async function updateStorageUsage() {
    try {
        const estimate = await navigator.storage?.estimate?.();
        if (estimate) {
            state.storageUsage = {
                usage: estimate.usage ?? 0,
                quota: estimate.quota ?? 0,
            };
        }
    } catch {
        state.storageUsage = null;
    }
}

function updateFileDirty(path: string, dirty: boolean) {
    const file = state.files.find(item => item.path === path);
    if (file) {
        file.dirty = dirty;
    }
    if (dirty) {
        state.dirtyPaths[path] = true;
    } else {
        delete state.dirtyPaths[path];
    }
}

function validateSelection() {
    const op = state.op;
    const board = state.docs.board ?? {};
    const cand = state.docs.cand ?? {};
    if (op.selectedKey && !board[op.selectedKey]) {
        op.selectedKey = '';
    }
    if (op.selectedIcon && !cand[op.selectedIcon]) {
        op.selectedIcon = '';
    }
    if (op.selectedKey && !op.selectedKey.startsWith('KEY')) {
        op.selectedKey = '';
    }
    if (op.selectedIcon && !op.selectedIcon.startsWith('ICON')) {
        op.selectedIcon = '';
    }
    op.multiKeys = op.multiKeys.filter(name => !!board[name]);
}

function rebuildSoon() {
    if (rebuildTimer) {
        return;
    }
    rebuildTimer = window.setTimeout(() => {
        rebuildTimer = undefined;
        void rebuildView();
    }, 120);
}

export async function rebuildView() {
    const token = ++buildToken;
    if (!state.roles?.board) {
        state.view = null;
        state.error = state.meta ? '请在文件树里选择键盘布局文件' : '';
        return;
    }
    startBusy();
    try {
        const source = {
            cacheKey: vfs.assetCacheKey(state.variant),
            readText: (path: string) => vfs.readText(path, state.variant),
            readBlob: (path: string) => vfs.readBlob(path, state.variant),
        };
        const view = await buildView(state.docs, state.op, { source, resDir: state.roles.resDir });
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

async function loadIniDocs(
    manifest: { path: string; kind: 'text' | 'binary' }[],
    variant: Variant = 'working',
): Promise<Record<string, IniDoc>> {
    const paths = manifest.filter(item => item.kind === 'text' && /\.ini$/i.test(item.path)).map(item => item.path);
    return vfs.loadDocs(paths, variant);
}

async function loadOriginalRoleDocs(roles: RolePaths): Promise<SkinDocs> {
    const docs = emptyDocs();
    await Promise.all(
        DOC_NAMES.map(async name => {
            const path = roles[name];
            if (!path) {
                return;
            }
            const text = await vfs.readText(path, 'original');
            if (text != null) {
                docs[name] = iniToJson(text);
            }
        }),
    );
    return docs;
}

function syncRoleDocsToPathMap() {
    const source = state.variant === 'original' ? state.originalDocs : state.workingDocs;
    for (const name of DOC_NAMES) {
        const path = state.docPaths[name];
        if (path) {
            state.docsByPath[path] = source[name];
        }
    }
    if (state.activePath) {
        state.activeDoc = state.docsByPath[state.activePath] ?? null;
    }
}

async function reloadPathDoc(path: string) {
    const text = await vfs.readText(path, 'working');
    if (text == null) {
        delete state.docsByPath[path];
        return;
    }
    const doc = iniToJson(text);
    state.docsByPath[path] = doc;
    for (const name of DOC_NAMES) {
        if (state.docPaths[name] === path) {
            state.workingDocs[name] = doc;
            if (state.variant === 'working') {
                state.docs[name] = doc;
            }
        }
    }
    if (state.activePath === path) {
        state.activeDoc = doc;
    }
}

async function reloadAllRoleDocs() {
    const meta = state.meta;
    if (!meta || !state.roles) {
        return;
    }
    const allDocs = await loadIniDocs(meta.manifest);
    state.docsByPath = { ...allDocs };
    const { docs, docPaths } = await vfs.loadRoleDocs(state.roles, 'working');
    state.workingDocs = docs;
    state.docPaths = docPaths;
    for (const name of DOC_NAMES) {
        if (docPaths[name]) {
            state.docsByPath[docPaths[name]] = docs[name];
        }
    }
    if (state.variant === 'original') {
        state.originalDocs = await loadOriginalRoleDocs(state.roles);
        state.docs = state.originalDocs;
    } else {
        state.docs = docs;
    }
    syncRoleDocsToPathMap();
}

export async function init() {
    onStorageError(message => notify(message, 'error'));
    state.op = loadOptions();
    window.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
            void flushPending();
        }
    });
    try {
        await openDb();
        state.library = await listSkins();
        const last = await readSetting<string>('activeSkinId');
        const id = last && state.library.some(item => item.id === last) ? last : (state.library[0]?.id ?? '');
        if (id) {
            await activateSkin(id);
        }
        await updateStorageUsage();
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        state.dbError = message;
        state.error = message;
        notify(`无法使用 IndexedDB：${message}`, 'error');
    } finally {
        state.ready = true;
    }
}

function resetActiveState() {
    state.activeId = '';
    state.meta = null;
    state.layout = null;
    state.roles = null;
    state.docPaths = { css: '', board: '', gen: '', cand: '', hint: '' };
    state.files = [];
    state.dirtyPaths = {};
    state.tree = [];
    state.workingDocs = emptyDocs();
    state.originalDocs = emptyDocs();
    state.docs = emptyDocs();
    state.docsByPath = {};
    state.originalTexts = {};
    state.rawTexts = {};
    state.activePath = '';
    state.activeDoc = null;
    state.view = null;
    state.error = '';
    vfs.setActiveSkin(null);
    clearImageCache();
}

export async function activateSkin(id: string) {
    await flushPending();
    const meta = await getSkin(id);
    if (!meta) {
        notify('皮肤不存在，可能已被删除', 'error');
        return;
    }
    state.meta = meta;
    state.activeId = id;
    state.variant = 'working';
    vfs.setActiveSkin(meta);
    vfs.setVariant('working');
    state.originalTexts = {};
    state.rawTexts = {};
    const allDocs = await loadIniDocs(meta.manifest, 'working');
    state.docsByPath = { ...allDocs };
    const layout = detectLayout(meta.manifest, allDocs);
    state.layout = layout;
    let boardPath = layout.defaultBoard;
    if (meta.boardPath && meta.manifest.some(item => item.path === meta.boardPath)) {
        boardPath = meta.boardPath;
    }
    const roles = rolePaths(boardPath, allDocs, meta.manifest);
    state.roles = roles;
    if (roles.board && !state.docsByPath[roles.board]) {
        const text = await vfs.readText(roles.board, 'working');
        if (text != null) {
            state.docsByPath[roles.board] = iniToJson(text);
        }
    }
    const { docs, docPaths } = await vfs.loadRoleDocs(roles, 'working');
    state.workingDocs = docs;
    state.docPaths = docPaths;
    for (const name of DOC_NAMES) {
        if (docPaths[name]) {
            state.docsByPath[docPaths[name]] = docs[name];
        }
    }
    state.originalDocs = emptyDocs();
    state.docs = docs;
    state.activePath = roles.board;
    state.selectionKind = 'mode';
    state.activeDoc = roles.board ? (state.docsByPath[roles.board] ?? null) : null;
    const dirty = await getWorkingPaths(id);
    state.dirtyPaths = {};
    for (const path of dirty) {
        state.dirtyPaths[path] = true;
    }
    state.files = meta.manifest.map(item => ({
        ...item,
        dirty: !!state.dirtyPaths[item.path],
    }));
    state.tree = buildFileTree(meta.manifest, state.dirtyPaths);
    validateSelection();
    clearImageCache();
    state.error = '';
    if (boardPath && meta.boardPath !== boardPath) {
        meta.boardPath = boardPath;
        await putSkin(meta);
    }
    await rebuildView();
    await writeSetting('activeSkinId', id);
    await updateStorageUsage();
}

export async function selectSkin(id: string) {
    if (id === state.activeId) {
        return;
    }
    await activateSkin(id);
}

export async function selectBoard(path: string) {
    const meta = state.meta;
    if (!meta) {
        return;
    }
    await flushPending();
    const roles = rolePaths(path, state.docsByPath, meta.manifest);
    state.roles = roles;
    const raw = toRaw(meta);
    raw.boardPath = roles.board;
    raw.updatedAt = Date.now();
    await putSkin(raw);
    const { docs, docPaths } = await vfs.loadRoleDocs(roles, 'working');
    state.workingDocs = docs;
    state.docPaths = docPaths;
    for (const name of DOC_NAMES) {
        if (docPaths[name]) {
            state.docsByPath[docPaths[name]] = docs[name];
        }
    }
    if (state.variant === 'original') {
        state.originalDocs = await loadOriginalRoleDocs(roles);
        state.docs = state.originalDocs;
    } else {
        state.docs = docs;
    }
    state.activePath = roles.board;
    state.activeDoc = state.docsByPath[roles.board] ?? null;
    validateSelection();
    clearImageCache();
    await rebuildView();
}

export async function selectFile(path: string) {
    state.selectionKind = 'file';
    state.activePath = path;
    const text = await vfs.readText(path, state.variant);
    const doc = text != null ? iniToJson(text) : null;
    state.activeDoc = doc;
    if (doc) {
        state.docsByPath[path] = doc;
    }
    if (state.layout?.boards.some(board => board.path === path)) {
        await selectBoard(path);
        state.selectionKind = 'file';
        state.activePath = path;
        state.activeDoc = state.docsByPath[path] ?? null;
    }
    if (path === state.roles?.cand && state.op.mode !== 'icon') {
        state.op.mode = 'icon';
        state.op.selectedKey = '';
        saveOp();
    } else if (path === state.roles?.board && !['key', 'list', 'multi'].includes(state.op.mode)) {
        state.op.mode = 'key';
        state.op.selectedIcon = '';
        saveOp();
    }
}

/* ---------------------------- 保存与恢复 ---------------------------- */

export function scheduleFlush(path: string) {
    if (!path || !state.activeId) {
        return;
    }
    const existing = flushTimers.get(path);
    if (existing) {
        window.clearTimeout(existing);
    }
    const timer = window.setTimeout(() => {
        flushTimers.delete(path);
        void flushPath(path);
    }, 300);
    flushTimers.set(path, timer);
}

export async function flushPath(path: string) {
    const doc = state.docsByPath[path];
    if (!doc || !state.activeId) {
        return;
    }
    const original = await getFile(state.activeId, 'original', path);
    if (!original) {
        return;
    }
    const raw = state.rawTexts[path];
    const text = raw ?? jsonToIni(doc);
    const originalText = original.text ?? '';
    if (text === originalText) {
        await restorePaths(state.activeId, [path]);
        updateFileDirty(path, false);
        delete state.rawTexts[path];
        return;
    }
    const blob = encodeText(text, { eol: original.eol, bom: original.bom });
    const record: SkinFileRecord = {
        skinId: state.activeId,
        variant: 'working',
        path,
        kind: 'text',
        blob,
        text,
        encoding: original.encoding,
        eol: original.eol,
        bom: original.bom,
        size: blob.size,
    };
    await putWorkingBatch(state.activeId, { records: [record], deletes: [] });
    updateFileDirty(path, true);
    if (original.encoding !== 'utf-8' && !warnedEncoding.has(path)) {
        warnedEncoding.add(path);
        notify('该文件原始编码不是 UTF-8，修改后会以 UTF-8 保存', 'info');
    }
}

export async function flushPending() {
    const entries = [...flushTimers.entries()];
    flushTimers.clear();
    for (const [, timer] of entries) {
        window.clearTimeout(timer);
    }
    await Promise.all(entries.map(([path]) => flushPath(path)));
    if (rebuildTimer) {
        window.clearTimeout(rebuildTimer);
        rebuildTimer = undefined;
    }
}

export async function setVariant(next: Variant) {
    if (next === state.variant) {
        return;
    }
    await flushPending();
    if (next === 'original' && state.roles) {
        state.originalDocs = await loadOriginalRoleDocs(state.roles);
    }
    state.variant = next;
    vfs.setVariant(next);
    state.docs = next === 'original' ? state.originalDocs : state.workingDocs;
    syncRoleDocsToPathMap();
    if (state.activePath) {
        const text = await vfs.readText(state.activePath, next);
        if (text != null) {
            state.docsByPath[state.activePath] = iniToJson(text);
            state.activeDoc = state.docsByPath[state.activePath];
        } else {
            state.activeDoc = null;
        }
    }
    clearImageCache();
    await rebuildView();
}

export async function restoreFile(path: string) {
    if (!path || !state.activeId) {
        return;
    }
    await flushPending();
    await restorePaths(state.activeId, [path]);
    delete state.rawTexts[path];
    delete state.originalTexts[path];
    updateFileDirty(path, false);
    await reloadPathDoc(path);
    await bumpAssetRevision();
    await rebuildView();
    notify('已恢复该文件的原始内容', 'success');
}

export async function restoreAll() {
    if (!state.activeId) {
        return;
    }
    const paths = Object.keys(state.dirtyPaths);
    if (!paths.length) {
        notify('当前没有修改', 'info');
        return;
    }
    if (!window.confirm(`把 ${paths.length} 个文件恢复为原始内容？`)) {
        return;
    }
    await flushPending();
    await restorePaths(state.activeId, paths);
    state.rawTexts = {};
    state.originalTexts = {};
    state.dirtyPaths = {};
    state.files = state.files.map(file => ({ ...file, dirty: false }));
    await reloadAllRoleDocs();
    await bumpAssetRevision();
    await rebuildView();
    notify('已恢复全部原始内容', 'success');
}

export async function overwriteOriginal(path?: string) {
    if (!state.activeId) {
        return;
    }
    const paths = path ? [path] : Object.keys(state.dirtyPaths);
    if (!paths.length) {
        notify('没有需要覆盖的修改', 'info');
        return;
    }
    const label = path ? '这个文件' : `${paths.length} 个文件`;
    if (!window.confirm(`用修改后的内容覆盖${label}的原始快照？覆盖后旧原始内容将无法恢复。`)) {
        return;
    }
    await flushPending();
    await promotePaths(state.activeId, paths);
    for (const item of paths) {
        delete state.rawTexts[item];
        delete state.originalTexts[item];
        updateFileDirty(item, false);
    }
    await bumpAssetRevision();
    await reloadAllRoleDocs();
    await rebuildView();
    notify('已覆盖原始内容', 'success');
}

async function bumpAssetRevision() {
    const meta = state.meta;
    if (!meta) {
        return;
    }
    const raw = toRaw(meta);
    raw.assetRevision += 1;
    raw.updatedAt = Date.now();
    await putSkin(raw);
    vfs.setActiveSkin(raw);
    clearImageCache();
}

/* ---------------------------- 编辑 ---------------------------- */

export async function setField(docName: DocName, section: string, key: string, value: string) {
    if (state.variant === 'original') {
        await setVariant('working');
    }
    const doc = state.workingDocs[docName];
    if (!doc) {
        return;
    }
    if (!doc[section]) {
        doc[section] = {};
    }
    doc[section][key] = value;
    const path = state.docPaths[docName] || state.roles?.[docName] || '';
    if (!path) {
        return;
    }
    delete state.rawTexts[path];
    state.docsByPath[path] = doc;
    updateFileDirty(path, true);
    scheduleFlush(path);
    rebuildSoon();
}

export async function setFieldAtPath(path: string, section: string, key: string, value: string) {
    if (state.variant === 'original') {
        await setVariant('working');
        await reloadPathDoc(path);
    }
    let doc = state.docsByPath[path];
    if (!doc) {
        const text = await vfs.readText(path, 'working');
        doc = iniToJson(text ?? '');
        state.docsByPath[path] = doc;
    }
    if (!doc[section]) {
        doc[section] = {};
    }
    doc[section][key] = value;
    delete state.rawTexts[path];
    for (const name of DOC_NAMES) {
        if (state.docPaths[name] === path) {
            state.workingDocs[name] = doc;
            if (state.variant === 'working') {
                state.docs[name] = doc;
            }
        }
    }
    if (state.activePath === path) {
        state.activeDoc = doc;
    }
    updateFileDirty(path, true);
    scheduleFlush(path);
    rebuildSoon();
}

export async function removeKeyAtPath(path: string, section: string, key: string) {
    if (state.variant === 'original') {
        await setVariant('working');
        await reloadPathDoc(path);
    }
    const doc = state.docsByPath[path];
    if (!doc?.[section]) {
        return;
    }
    delete doc[section][key];
    if (!Object.keys(doc[section]).length) {
        delete doc[section];
    }
    delete state.rawTexts[path];
    updateFileDirty(path, true);
    scheduleFlush(path);
    rebuildSoon();
}

export async function addSectionAtPath(path: string, section: string) {
    const name = String(section ?? '').trim().replace(/^\[/, '').replace(/\]$/, '');
    if (!name) {
        return;
    }
    if (state.variant === 'original') {
        await setVariant('working');
        await reloadPathDoc(path);
    }
    const doc = state.docsByPath[path] ?? (state.docsByPath[path] = {});
    if (!doc[name]) {
        doc[name] = {};
    }
    updateFileDirty(path, true);
    scheduleFlush(path);
}

export async function setRawText(path: string, text: string) {
    if (state.variant === 'original') {
        await setVariant('working');
    }
    state.rawTexts[path] = text;
    state.docsByPath[path] = iniToJson(text);
    updateFileDirty(path, true);
    scheduleFlush(path);
    if (state.activePath === path) {
        state.activeDoc = state.docsByPath[path];
    }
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
    const board = state.roles?.board;
    if (board) {
        state.selectionKind = 'mode';
        state.activePath = board;
        state.activeDoc = state.docsByPath[board] ?? state.docs.board;
    }
}

export function selectIcon(name: string) {
    addHistory(name, 'icon');
    if (state.op.mode === 'icon') {
        state.op.selectedIcon = name;
        state.op.selectedKey = '';
    }
    saveOp();
    const cand = state.roles?.cand;
    if (cand) {
        state.selectionKind = 'mode';
        state.activePath = cand;
        state.activeDoc = state.docsByPath[cand] ?? state.docs.cand;
    }
}

export function openPicker(stateValue: PickerState) {
    state.picker = stateValue;
}

export function closePicker() {
    state.picker = null;
}

export async function ensureKeySection(name: string): Promise<boolean> {
    if (!name) {
        return false;
    }
    if (state.variant === 'original') {
        await setVariant('working');
    }
    if (state.workingDocs.board[name]) {
        return true;
    }
    if (!window.confirm(`${name} 不存在，要创建吗？`)) {
        return false;
    }
    state.workingDocs.board[name] = {};
    const panel = state.workingDocs.board.PANEL ?? (state.workingDocs.board.PANEL = {});
    panel.KEY_NUM = String((Number(panel.KEY_NUM) || 0) + 1);
    const path = state.docPaths.board || state.roles?.board || '';
    if (path) {
        state.docsByPath[path] = state.workingDocs.board;
        updateFileDirty(path, true);
        scheduleFlush(path);
    }
    return true;
}

export async function ensureIconSection(name: string): Promise<boolean> {
    if (!name) {
        return false;
    }
    if (state.variant === 'original') {
        await setVariant('working');
    }
    if (state.workingDocs.cand[name]) {
        return true;
    }
    if (!window.confirm(`${name} 不存在，要创建吗？`)) {
        return false;
    }
    state.workingDocs.cand[name] = {};
    const cand = state.workingDocs.cand.CAND ?? (state.workingDocs.cand.CAND = {});
    cand.ICON_NUM = String((Number(cand.ICON_NUM) || 0) + 1);
    const path = state.docPaths.cand || state.roles?.cand || '';
    if (path) {
        state.docsByPath[path] = state.workingDocs.cand;
        updateFileDirty(path, true);
        scheduleFlush(path);
    }
    return true;
}

export async function createListSection(): Promise<void> {
    if (state.variant === 'original') {
        await setVariant('working');
    }
    state.workingDocs.board.LIST = {
        CELL_STYLE: '',
        CELL_SIZE: '144,102',
        POS: '0,0',
        TYPE: '0',
        LIST_NUM: '5',
        LIST_ORDER: '0',
        NAMES: '， 。 ？ ！',
        PADDING: '0,0,0,0',
    };
    const path = state.docPaths.board || state.roles?.board || '';
    if (path) {
        state.docsByPath[path] = state.workingDocs.board;
        updateFileDirty(path, true);
        scheduleFlush(path);
    }
    await rebuildView();
}

export async function ensureStyle(styleId: string): Promise<boolean> {
    const name = `STYLE${styleId}`;
    if (state.workingDocs.css[name]) {
        return true;
    }
    if (!state.docPaths.css && !state.roles?.css) {
        notify('当前皮肤没有样式表文件', 'error');
        return false;
    }
    if (!window.confirm(`样式 ${name} 不存在，要创建吗？`)) {
        return false;
    }
    if (state.variant === 'original') {
        await setVariant('working');
    }
    state.workingDocs.css[name] = {};
    const global = state.workingDocs.css.GLOBAL ?? (state.workingDocs.css.GLOBAL = {});
    global.STYLE_NUM = String((Number(global.STYLE_NUM) || 0) + 1);
    const path = state.docPaths.css || state.roles?.css || '';
    if (path) {
        state.docsByPath[path] = state.workingDocs.css;
        updateFileDirty(path, true);
        scheduleFlush(path);
    }
    await rebuildView();
    return true;
}

export async function ensureOffset(offsetId: string): Promise<boolean> {
    const name = `OFFSET${offsetId}`;
    if (state.workingDocs.gen[name]) {
        return true;
    }
    if (!state.docPaths.gen && !state.roles?.gen) {
        notify('当前皮肤没有 gen.ini', 'error');
        return false;
    }
    if (!window.confirm(`偏移 ${name} 不存在，要创建吗？`)) {
        return false;
    }
    if (state.variant === 'original') {
        await setVariant('working');
    }
    state.workingDocs.gen[name] = {};
    const panel = state.workingDocs.gen.PANEL ?? (state.workingDocs.gen.PANEL = {});
    panel.OFFSET_NUM = String((Number(panel.OFFSET_NUM) || 0) + 1);
    const path = state.docPaths.gen || state.roles?.gen || '';
    if (path) {
        state.docsByPath[path] = state.workingDocs.gen;
        updateFileDirty(path, true);
        scheduleFlush(path);
    }
    await rebuildView();
    return true;
}

export async function copyStyle(fromId: string, toId: string) {
    if (state.variant === 'original') {
        await setVariant('working');
    }
    const doc = state.workingDocs.css;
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
    const path = state.docPaths.css || state.roles?.css || '';
    if (path) {
        state.docsByPath[path] = doc;
        updateFileDirty(path, true);
        scheduleFlush(path);
    }
    await rebuildView();
    notify(`已用 ${from} 覆盖 ${to}`, 'success');
}

export async function forceSaveAll() {
    await flushPending();
    saveOp();
    await updateStorageUsage();
    notify('已保存到本地数据库', 'success');
}

export async function clearLibrary() {
    if (!window.confirm('确定删除所有皮肤包？此操作不可恢复。')) {
        return;
    }
    await flushPending();
    for (const item of state.library) {
        await dbDeleteSkin(item.id);
    }
    state.library = [];
    resetActiveState();
    await writeSetting('activeSkinId', '');
    await updateStorageUsage();
    notify('所有皮肤已删除', 'success');
}

export const clearEverything = clearLibrary;

export async function renameSkin(id: string, name: string): Promise<boolean> {
    const clean = sanitizeName(name);
    if (!clean) {
        notify('名称不能为空', 'error');
        return false;
    }
    const key = normalizeNameKey(clean);
    if (state.library.some(item => item.id !== id && item.nameKey === key)) {
        notify('这个名称已经存在', 'error');
        return false;
    }
    await dbRenameSkin(id, clean, key);
    state.library = await listSkins();
    if (state.meta?.id === id) {
        state.meta = state.library.find(item => item.id === id) ?? state.meta;
    }
    return true;
}

export async function deleteSkin(id: string) {
    const meta = state.library.find(item => item.id === id);
    if (!meta) {
        return;
    }
    if (!window.confirm(`删除皮肤「${meta.name}」？此操作不可恢复。`)) {
        return;
    }
    await flushPending();
    await dbDeleteSkin(id);
    state.library = await listSkins();
    if (state.activeId === id) {
        const next = state.library[0];
        if (next) {
            await activateSkin(next.id);
        } else {
            resetActiveState();
            await writeSetting('activeSkinId', '');
        }
    }
    await updateStorageUsage();
}

/* ---------------------------- 导入与导出 ---------------------------- */

export async function importFiles(files: FileList | File[]) {
    if (state.dbError) {
        notify('IndexedDB 不可用，无法导入皮肤包', 'error');
        return;
    }
    const list = Array.from(files).filter(file => /\.(bds|zip)$/i.test(file.name));
    if (!list.length) {
        notify('请拖入 .bds 或 .zip 文件', 'error');
        return;
    }
    importQueue.push(...list);
    await processImportQueue();
}

async function processImportQueue() {
    if (state.importing) {
        return;
    }
    state.importing = true;
    try {
        while (importQueue.length && !state.importConflict) {
            const file = importQueue.shift() as File;
            state.importProgress = 0;
            const parsed = await parseSkinArchive(file, percent => {
                state.importProgress = percent;
            });
            const existing = state.library.find(item => item.nameKey === normalizeNameKey(parsed.name));
            if (existing) {
                state.importConflict = {
                    parsed,
                    existing,
                    suggestion: uniqueName(parsed.name, new Set(state.library.map(item => item.nameKey))),
                };
                return;
            }
            await commitImport(parsed, {});
        }
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        notify(`导入失败：${message}`, 'error');
    } finally {
        state.importing = false;
        state.importProgress = 0;
    }
}

async function commitImport(parsed: ParsedArchive, options: { name?: string; overwriteId?: string }) {
    const meta = await importSkinArchive(parsed, options);
    state.library = await listSkins();
    await activateSkin(meta.id);
    try {
        await navigator.storage?.persist?.();
    } catch {
        // 忽略
    }
    if (parsed.warnings.length) {
        notify(parsed.warnings[0], 'info');
    }
    notify(`已导入「${meta.name}」`, 'success');
}

export async function resolveImportOverwrite() {
    const conflict = state.importConflict;
    if (!conflict) {
        return;
    }
    state.importConflict = null;
    // 冲突对象存在 reactive state 里，直接写入 IDB 会因代理对象而 DataCloneError。
    await commitImport(toRaw(conflict.parsed), {
        overwriteId: conflict.existing.id,
        name: conflict.existing.name,
    });
    await processImportQueue();
}

export async function resolveImportRename(name: string) {
    const conflict = state.importConflict;
    if (!conflict) {
        return;
    }
    const clean = sanitizeName(name);
    if (!clean) {
        notify('名称不能为空', 'error');
        return;
    }
    const key = normalizeNameKey(clean);
    if (state.library.some(item => item.nameKey === key)) {
        notify('这个名称已经存在', 'error');
        return;
    }
    state.importConflict = null;
    await commitImport(toRaw(conflict.parsed), { name: clean });
    await processImportQueue();
}

export function cancelImport() {
    state.importConflict = null;
    void processImportQueue();
}

export async function exportVariant(variant: Variant) {
    if (!state.activeId) {
        return;
    }
    await flushPending();
    try {
        const result = await exportPackage(state.activeId, variant);
        downloadBlob(result.blob, result.name);
        notify(`已导出${variant === 'original' ? '原始' : '修改'}包`, 'success');
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        notify(`导出失败：${message}`, 'error');
    }
}

export async function exportCurrentFile() {
    if (!state.activeId || !state.activePath) {
        return;
    }
    await flushPending();
    try {
        const result = await exportOneFile(state.activeId, state.activePath, state.variant);
        if (!result) {
            notify('找不到该文件', 'error');
            return;
        }
        downloadBlob(result.blob, result.name);
        notify('已导出当前文件', 'success');
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        notify(`导出失败：${message}`, 'error');
    }
}

export async function downloadPath(path: string, variant: Variant = state.variant) {
    if (!state.activeId) {
        return;
    }
    await flushPending();
    const result = await exportOneFile(state.activeId, path, variant);
    if (!result) {
        notify('找不到该文件', 'error');
        return;
    }
    downloadBlob(result.blob, result.name);
}

export async function copyPathText(path: string, variant: Variant = state.variant) {
    if (!state.activeId) {
        return;
    }
    const row = variant === 'original' ? await getFile(state.activeId, 'original', path) : await getRenderRow(state.activeId, path);
    if (row?.text == null) {
        notify('该文件不是文本文件', 'error');
        return;
    }
    const ok = await copyText(row.text);
    notify(ok ? '已复制文件内容' : '复制失败，请检查浏览器权限', ok ? 'success' : 'error');
}

export async function nudgeSelected(axis: number) {
    const delta = state.op.multiDelta.split(',').map(value => Number(value) || 0);
    const value = delta[axis] || 0;
    if (!value) {
        return;
    }
    if (state.variant === 'original') {
        await setVariant('working');
    }
    for (const name of state.op.multiKeys) {
        const key = state.workingDocs.board[name];
        if (!key?.VIEW_RECT) {
            continue;
        }
        const rect = key.VIEW_RECT.split(',').map(item => Number(item) || 0);
        if (rect.length < 4) {
            continue;
        }
        rect[axis] += value;
        key.VIEW_RECT = rect.join(',');
    }
    const path = state.docPaths.board || state.roles?.board || '';
    if (path) {
        state.docsByPath[path] = state.workingDocs.board;
        updateFileDirty(path, true);
        scheduleFlush(path);
    }
    saveOp();
    rebuildSoon();
}

export function setMultiDelta(value: string) {
    state.op.multiDelta = value;
    saveOp();
}

export function clearMultiSelection() {
    state.op.multiKeys = [];
    saveOp();
}
