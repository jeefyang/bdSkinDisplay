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
import { iniToJson, jsonToIni, toNumberList, hasNumbers } from './ini';
import { detectLayout, rolePaths } from './layout';
import { runLint } from './lint';
import { basename, dirname, normalizeNameKey, sanitizeName, uniqueName, joinPath } from './paths';
import { buildRefIndex, emptyRefIndex, type RefEntry, type RefIndex } from './refs';
import { buildView } from './render';
import { defaultOptions, getFinalKey, loadOptions, optionsStorageKey } from './skin';
import { onStorageError, saveJson } from './storage';
import { buildFileTree, type TreeNode } from './tree';
import * as vfs from './vfs';
import type {
    AppOptions,
    DocName,
    HealthState,
    HistoryItem,
    IniDoc,
    LayoutInfo,
    LintIssue,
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
    health: {
        open: false,
        running: false,
        issues: [],
        checkedAt: 0,
    } as HealthState,
    refs: emptyRefIndex() as RefIndex,
    navStack: [] as { path: string; section: string }[],
    activeStyleId: '',
    activeOffsetId: '',
    focusSlice: null as { name: string; index: string } | null,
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

let themeMedia: MediaQueryList | null = null;

function applyTheme() {
    const choice = state.op.theme;
    const resolved =
        choice === 'auto' ? (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : choice;
    document.documentElement.dataset.theme = resolved;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
        meta.setAttribute('content', resolved === 'light' ? '#f5f7fb' : '#0d0f14');
    }
}

export function setTheme(choice: 'dark' | 'light' | 'auto') {
    state.op.theme = choice;
    saveOp();
    applyTheme();
}

export async function updateStorageUsage() {    try {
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
    state.refs = buildRefIndex(state.docs);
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
    applyTheme();
    themeMedia = window.matchMedia('(prefers-color-scheme: light)');
    themeMedia.addEventListener('change', () => {
        if (state.op.theme === 'auto') {
            applyTheme();
        }
    });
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
    state.refs = emptyRefIndex();
    state.navStack = [];
    state.activeStyleId = '';
    state.activeOffsetId = '';
    state.focusSlice = null;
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
    resetHealth();
    state.navStack = [];
    state.activeStyleId = '';
    state.activeOffsetId = '';
    state.focusSlice = null;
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
    resetHealth();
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

/* ---------------------------- 引用跳转 ---------------------------- */

function pushNav(path: string, section = '') {
    if (!path) {
        return;
    }
    const last = state.navStack[state.navStack.length - 1];
    if (last && last.path === path && last.section === section) {
        return;
    }
    state.navStack.push({ path, section });
    if (state.navStack.length > 50) {
        state.navStack.shift();
    }
}

async function openPath(path: string) {
    if (!path || path === state.activePath) {
        return;
    }
    await selectFile(path);
}

function manifestPath(path: string): string {
    const lower = path.toLowerCase();
    return state.meta?.manifest.find(item => item.path.toLowerCase() === lower)?.path ?? '';
}

export async function seekStyle(id: string) {
    const path = state.docPaths.css || state.roles?.css || '';
    if (!path) {
        notify('当前皮肤没有样式表', 'error');
        return;
    }
    pushNav(state.activePath, state.op.selectedKey);
    await openPath(path);
    state.activeStyleId = String(id).replace(/^STYLE/i, '');
    state.selectionKind = 'file';
    state.activePath = path;
    state.activeDoc = state.docsByPath[path] ?? state.docs.css;
}

export async function seekOffset(id: string) {
    const path = state.docPaths.gen || state.roles?.gen || '';
    if (!path) {
        notify('当前皮肤没有 gen.ini', 'error');
        return;
    }
    pushNav(state.activePath, state.op.selectedKey);
    await openPath(path);
    state.activeOffsetId = String(id).replace(/^OFFSET/i, '');
    state.selectionKind = 'file';
    state.activePath = path;
    state.activeDoc = state.docsByPath[path] ?? state.docs.gen;
}

export async function seekImage(name: string, index: string) {
    const resDir = state.roles?.resDir || '';
    const actual = manifestPath(joinPath(resDir, `${name}.png`));
    if (!actual) {
        notify(`找不到素材 ${name}.png`, 'error');
        return;
    }
    pushNav(state.activePath, state.op.selectedKey);
    await openPath(actual);
    state.focusSlice = { name, index };
}

export async function navigateRef(entry: RefEntry) {
    const path = state.docPaths[entry.doc];
    if (!path) {
        return;
    }
    pushNav(state.activePath, entry.section);
    await openPath(path);
    if (entry.doc === 'board' && /^KEY\d+$/.test(entry.section)) {
        selectKey(entry.section);
    } else if (entry.doc === 'cand' && /^ICON\d+$/.test(entry.section)) {
        selectIcon(entry.section);
    } else if (entry.doc === 'css' && /^STYLE\d+$/.test(entry.section)) {
        state.activeStyleId = entry.section.replace(/^STYLE/, '');
    } else if (entry.doc === 'gen' && /^OFFSET\d+$/.test(entry.section)) {
        state.activeOffsetId = entry.section.replace(/^OFFSET/, '');
    }
}

export async function navBack() {
    const point = state.navStack.pop();
    if (!point) {
        return;
    }
    await openPath(point.path);
    if (/^KEY\d+$/.test(point.section)) {
        selectKey(point.section);
    } else if (/^ICON\d+$/.test(point.section)) {
        selectIcon(point.section);
    } else if (/^STYLE\d+$/.test(point.section)) {
        state.activeStyleId = point.section.replace(/^STYLE/, '');
    } else if (/^OFFSET\d+$/.test(point.section)) {
        state.activeOffsetId = point.section.replace(/^OFFSET/, '');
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
    resetHealth();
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
    syncCounts('board');
    markDocEdited('board');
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
    syncCounts('cand');
    markDocEdited('cand');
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
    syncCounts('css');
    markDocEdited('css');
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
    syncCounts('gen');
    markDocEdited('gen');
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
    }
    doc[to] = JSON.parse(JSON.stringify(doc[from]));
    syncCounts('css');
    markDocEdited('css');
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

/* ---------------------------- 皮肤体检 ---------------------------- */

export async function runHealthCheck() {
    if (!state.meta || !state.roles) {
        notify('先导入一个皮肤再体检', 'error');
        return;
    }
    if (state.health.running) {
        return;
    }
    await flushPending();
    state.health.running = true;
    try {
        const roles = state.roles;
        const issues = await runLint({
            docs: state.docs,
            docPaths: state.docPaths,
            roles,
            manifest: state.meta.manifest,
            readText: path => vfs.readText(path, state.variant),
            imageSize: async path => {
                const blob = await vfs.readBlob(path, state.variant);
                if (!blob) {
                    return null;
                }
                try {
                    const bitmap = await createImageBitmap(blob);
                    const size = { w: bitmap.width, h: bitmap.height };
                    bitmap.close();
                    return size;
                } catch {
                    return null;
                }
            },
        });
        state.health.issues = issues;
        state.health.checkedAt = Date.now();
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        notify(`体检失败：${message}`, 'error');
    } finally {
        state.health.running = false;
    }
}

export function openHealth() {
    state.health.open = true;
    void runHealthCheck();
}

/**
 * 只修复有唯一正确答案的体检项：目前是 .til 的 GLOBAL.TILE_NUM 与实际 [IMG*] 段数不一致。
 * 容量声明、水印、Token.txt、切片重叠都不动。
 */
export async function fixHealthSafe() {
    if (state.health.running) {
        return;
    }
    const paths = [
        ...new Set(
            state.health.issues
                .filter(
                    issue =>
                        issue.code === 'count.mismatch' &&
                        issue.section === 'GLOBAL' &&
                        issue.key === 'TILE_NUM' &&
                        /\.til$/i.test(issue.path),
                )
                .map(issue => issue.path),
        ),
    ];
    const fixes: { path: string; from: string; to: string; text: string }[] = [];
    for (const path of paths) {
        const text = await vfs.readText(path, state.variant);
        if (!text) {
            continue;
        }
        const til = iniToJson(text);
        const actual = Object.keys(til).filter(name => /^IMG\d+$/.test(name)).length;
        const line = text.match(/^([ \t]*TILE_NUM[ \t]*=[ \t]*)(\d+)/m);
        if (!line || actual <= 0) {
            continue;
        }
        if (Number(line[2]) === actual) {
            continue;
        }
        fixes.push({
            path,
            from: line[2],
            to: String(actual),
            text: text.replace(/^([ \t]*TILE_NUM[ \t]*=[ \t]*)\d+/m, `$1${actual}`),
        });
    }
    if (!fixes.length) {
        notify('没有可自动修复的安全项', 'info');
        return;
    }
    const detail = fixes.map(fix => `${fix.path}：TILE_NUM ${fix.from} → ${fix.to}`).join('\n');
    if (!window.confirm(`将修正以下 ${fixes.length} 个文件：\n\n${detail}\n\n只会改 TILE_NUM，其它检查项保持不变。`)) {
        return;
    }
    const keepOpen = state.health.open;
    for (const fix of fixes) {
        await setRawText(fix.path, fix.text);
    }
    await runHealthCheck();
    if (keepOpen) {
        state.health.open = true;
    }
    notify(`已修正 ${fixes.length} 个文件的 TILE_NUM`, 'success');
}

export function closeHealth() {
    state.health.open = false;
}

/** 皮肤、布局或版本变化后，旧的体检结果就不再对应当前上下文。 */
function resetHealth() {
    state.health.open = false;
    state.health.issues = [];
    state.health.checkedAt = 0;
}

export async function focusIssue(issue: LintIssue) {
    closeHealth();
    if (issue.path) {
        await selectFile(issue.path);
    }
    if (issue.section && /^KEY\d+$/.test(issue.section) && state.roles?.board) {
        state.op.mode = 'key';
        state.op.selectedKey = issue.section;
        state.op.selectedIcon = '';
        saveOp();
        state.selectionKind = 'mode';
        state.activePath = state.roles.board;
        state.activeDoc = state.docsByPath[state.roles.board] ?? state.docs.board;
    }
    notify(`${issue.section ? `${issue.section}${issue.key ? `.${issue.key}` : ''}：` : ''}${issue.message}`, 'info');
}

/* ---------------------------- 按键几何 ---------------------------- */

type Rect = [number, number, number, number];

function parseRect(value: string | undefined | null): Rect | null {
    if (!value) {
        return null;
    }
    const list = String(value).split(',').map(item => Number(item));
    if (list.length < 4 || list.some(item => !Number.isFinite(item))) {
        return null;
    }
    return [list[0], list[1], list[2], list[3]];
}

function formatRect(rect: Rect): string {
    return rect.map(value => Math.round(value)).join(',');
}

function panelSizeOf(path: string): { w: number; h: number } {
    const doc = state.docsByPath[path];
    const gen = state.docsByPath[joinPath(dirname(path), 'gen.ini')] ?? {};
    const size = toNumberList(doc?.PANEL?.SIZE ?? gen.PANEL?.SIZE ?? '');
    return hasNumbers(size) && size.length >= 2 ? { w: size[0], h: size[1] } : { w: 0, h: 0 };
}

/** 把当前按键的几何同步到同目录的其它布局，以及其它方向/分辨率下的同名布局。 */
function syncGeometry(name: string, rect: Rect, from: Rect | null) {
    if (!state.op.syncLayouts || state.variant !== 'working' || !from) {
        return;
    }
    const boardPath = state.docPaths.board || state.roles?.board || '';
    const source = state.docsByPath[boardPath];
    if (!boardPath || !source?.[name]) {
        return;
    }
    const current = panelSizeOf(boardPath);
    const boardDir = dirname(boardPath);
    const boardName = basename(boardPath).toLowerCase();
    for (const path of Object.keys(state.docsByPath)) {
        if (path === boardPath) {
            continue;
        }
        const doc = state.docsByPath[path];
        if (!doc?.[name] || (!doc.PANEL && !doc.KEY1)) {
            continue;
        }
        const sameDir = dirname(path).toLowerCase() === boardDir.toLowerCase();
        const sameName = basename(path).toLowerCase() === boardName;
        if (!sameDir && !sameName) {
            continue;
        }
        const size = panelSizeOf(path);
        const sx = current.w && size.w ? size.w / current.w : 1;
        const sy = current.h && size.h ? size.h / current.h : 1;
        const map = (value: Rect): Rect => [
            Math.round(value[0] * sx),
            Math.round(value[1] * sy),
            Math.max(1, Math.round(value[2] * sx)),
            Math.max(1, Math.round(value[3] * sy)),
        ];
        // 只同步“改动前与本键完全相同”的按键，避免误改本来就排布不同的布局。
        if (doc[name].VIEW_RECT !== formatRect(map(from))) {
            continue;
        }
        const targetOld = parseRect(doc[name].VIEW_RECT);
        const targetTouch = parseRect(doc[name].TOUCH_RECT);
        const next = map(rect);
        doc[name].VIEW_RECT = formatRect(next);
        if (targetOld && targetTouch) {
            doc[name].TOUCH_RECT = formatRect(scaleTouch(targetTouch, targetOld, next));
        }
        updateFileDirty(path, true);
        scheduleFlush(path);
    }
}

/** 当前要操作的按键：多选优先，否则单选的键。 */
export function targetKeyNames(): string[] {
    if (state.op.mode === 'multi') {
        return state.op.multiKeys.filter(name => !!state.workingDocs.board[name]);
    }
    const name = state.op.selectedKey;
    return name && state.workingDocs.board[name] ? [name] : [];
}

function markDocEdited(docName: DocName) {
    const path = state.docPaths[docName] || state.roles?.[docName] || '';
    if (!path) {
        return;
    }
    const doc = state.workingDocs[docName];
    state.docsByPath[path] = doc;
    if (state.variant === 'working') {
        state.docs[docName] = doc;
    }
    updateFileDirty(path, true);
    scheduleFlush(path);
}

function markBoardEdited() {
    markDocEdited('board');
    rebuildSoon();
}

const NUMBERED_SECTION = /^([A-Z]+)(\d+)$/;

function countFamily(doc: IniDoc, family: string): number {
    return Object.keys(doc ?? {}).filter(name => {
        const match = name.match(NUMBERED_SECTION);
        return !!match && match[1] === family;
    }).length;
}

function sortNumbered(list: string[]): string[] {
    return [...list].sort((a, b) => {
        const numberA = Number(a.match(NUMBERED_SECTION)?.[2] ?? 0);
        const numberB = Number(b.match(NUMBERED_SECTION)?.[2] ?? 0);
        return numberA - numberB;
    });
}

/** 把 KEYn / TIPn / ICONn 等有序段按编号排到各自家族后面，保持普通段原顺序。 */
function orderNumberedSections(doc: IniDoc): boolean {
    const plain: string[] = [];
    const families = new Map<string, string[]>();
    for (const name of Object.keys(doc)) {
        const match = name.match(NUMBERED_SECTION);
        if (!match) {
            plain.push(name);
            continue;
        }
        const list = families.get(match[1]) ?? [];
        list.push(name);
        families.set(match[1], list);
    }
    const ordered = [...plain];
    for (const list of families.values()) {
        ordered.push(...sortNumbered(list));
    }
    const current = Object.keys(doc);
    if (ordered.every((name, index) => name === current[index])) {
        return false;
    }
    const snapshot: IniDoc = {};
    for (const name of ordered) {
        snapshot[name] = doc[name];
    }
    for (const name of current) {
        delete doc[name];
    }
    Object.assign(doc, snapshot);
    return true;
}

/** 重新编号一个家族，从 1 开始连续排列。 */
function renumberFamily(doc: IniDoc, family: string) {
    const names = sortNumbered(Object.keys(doc).filter(name => name.match(NUMBERED_SECTION)?.[1] === family));
    const bodies = names.map(name => doc[name]);
    for (const name of names) {
        delete doc[name];
    }
    bodies.forEach((body, index) => {
        doc[`${family}${index + 1}`] = body;
    });
}

/**
 * 按实际段数回写 *_NUM。工具书反复强调“改完回文件头改数量”，这里由工具代劳。
 * LIST_NUM 表示可见单元格数，不是段数，不在这里处理。
 */
export function syncCounts(docName: DocName): boolean {
    const doc = state.workingDocs[docName];
    if (!doc) {
        return false;
    }
    let changed = false;
    const set = (section: string, key: string, value: number, create = false) => {
        if (!doc[section]) {
            if (!create) {
                return;
            }
            doc[section] = {};
        }
        const next = String(value);
        if (doc[section][key] !== next) {
            doc[section][key] = next;
            changed = true;
        }
    };
    if (docName === 'board') {
        const keys = countFamily(doc, 'KEY');
        const tips = countFamily(doc, 'TIP');
        set('PANEL', 'KEY_NUM', keys, keys > 0);
        set('PANEL', 'TIP_NUM', tips, tips > 0);
    } else if (docName === 'cand') {
        const icons = countFamily(doc, 'ICON');
        const tips = countFamily(doc, 'TIP');
        set('CAND', 'ICON_NUM', icons, icons > 0);
        set('CAND', 'TIP_NUM', tips, tips > 0);
    } else if (docName === 'gen') {
        const offsets = countFamily(doc, 'OFFSET');
        set('PANEL', 'OFFSET_NUM', offsets, offsets > 0);
    } else if (docName === 'css') {
        const styles = countFamily(doc, 'STYLE');
        set('GLOBAL', 'STYLE_NUM', styles, styles > 0);
    }
    if (changed) {
        markDocEdited(docName);
    }
    return changed;
}

/** 删除按键，并把后面的编号补位，避免出现空洞。 */
export async function deleteKey(name: string): Promise<boolean> {
    if (!/^KEY\d+$/.test(name)) {
        return false;
    }
    if (state.variant === 'original') {
        await setVariant('working');
    }
    const board = state.workingDocs.board;
    if (!board[name]) {
        return false;
    }
    delete board[name];
    renumberFamily(board, 'KEY');
    orderNumberedSections(board);
    syncCounts('board');
    markDocEdited('board');
    // 编号补位后，原来的选中项可能对应到另一个键，直接清空选择更安全。
    state.op.multiKeys = [];
    if (state.op.selectedKey === name) {
        state.op.selectedKey = '';
    }
    saveOp();
    await rebuildView();
    return true;
}

/** 复制一个按键到编号末尾，并稍微错开位置，方便拖到目标处。 */
export async function duplicateKey(name: string): Promise<string> {
    if (state.variant === 'original') {
        await setVariant('working');
    }
    const board = state.workingDocs.board;
    const source = board[name];
    if (!source) {
        return '';
    }
    const numbers = Object.keys(board)
        .map(key => Number(key.match(/^KEY(\d+)$/)?.[1] ?? 0))
        .filter(value => value > 0);
    const nextName = `KEY${Math.max(0, ...numbers) + 1}`;
    board[nextName] = { ...source };
    const rect = parseRect(source.VIEW_RECT);
    if (rect) {
        board[nextName].VIEW_RECT = formatRect([rect[0] + 10, rect[1] + 10, rect[2], rect[3]]);
    }
    syncCounts('board');
    markDocEdited('board');
    state.op.mode = 'key';
    state.op.selectedKey = nextName;
    state.op.selectedIcon = '';
    saveOp();
    await rebuildView();
    notify(`已复制为 ${nextName}`, 'success');
    return nextName;
}

/** 改按键编号；目标编号已存在时拒绝。 */
export async function renameKey(from: string, to: string): Promise<boolean> {
    if (!/^KEY\d+$/.test(from) || !/^KEY\d+$/.test(to) || from === to) {
        return false;
    }
    if (state.variant === 'original') {
        await setVariant('working');
    }
    const board = state.workingDocs.board;
    if (!board[from]) {
        return false;
    }
    if (board[to]) {
        notify(`${to} 已存在`, 'error');
        return false;
    }
    board[to] = board[from];
    delete board[from];
    orderNumberedSections(board);
    syncCounts('board');
    markDocEdited('board');
    if (state.op.selectedKey === from) {
        state.op.selectedKey = to;
        saveOp();
    }
    await rebuildView();
    return true;
}

/** 平移按键；存在 TOUCH_RECT 时一起平移，避免点击区域和视觉错位。 */
export async function moveKeys(dx: number, dy: number) {
    if (!dx && !dy) {
        return;
    }
    const names = targetKeyNames();
    if (!names.length) {
        return;
    }
    if (state.variant === 'original') {
        await setVariant('working');
    }
    let changed = false;
    for (const name of names) {
        const section = state.workingDocs.board[name];
        const rect = parseRect(section?.VIEW_RECT);
        if (!section || !rect) {
            continue;
        }
        section.VIEW_RECT = formatRect([rect[0] + dx, rect[1] + dy, rect[2], rect[3]]);
        const touch = parseRect(section.TOUCH_RECT);
        if (touch) {
            section.TOUCH_RECT = formatRect([touch[0] + dx, touch[1] + dy, touch[2], touch[3]]);
        }
        const moved = parseRect(section.VIEW_RECT);
        if (moved) {
            syncGeometry(name, moved, rect);
        }
        changed = true;
    }
    if (changed) {
        markBoardEdited();
    }
}

/** 改宽高（右下角方向）；TOUCH_RECT 等比缩放到新的矩阵内。 */
export async function resizeKeys(dw: number, dh: number) {
    if (!dw && !dh) {
        return;
    }
    const names = targetKeyNames();
    if (!names.length) {
        return;
    }
    if (state.variant === 'original') {
        await setVariant('working');
    }
    let changed = false;
    for (const name of names) {
        const section = state.workingDocs.board[name];
        const rect = parseRect(section?.VIEW_RECT);
        if (!section || !rect) {
            continue;
        }
        const next: Rect = [rect[0], rect[1], Math.max(1, rect[2] + dw), Math.max(1, rect[3] + dh)];
        section.VIEW_RECT = formatRect(next);
        const touch = parseRect(section.TOUCH_RECT);
        if (touch) {
            section.TOUCH_RECT = formatRect(scaleTouch(touch, rect, next));
        }
        syncGeometry(name, next, rect);
        changed = true;
    }
    if (changed) {
        markBoardEdited();
    }
}

/** 手柄拖拽后写入精确矩阵。 */
export async function setKeyRect(name: string, rect: Rect) {
    if (state.variant === 'original') {
        await setVariant('working');
    }
    const section = state.workingDocs.board[name];
    if (!section) {
        return;
    }
    const old = parseRect(section.VIEW_RECT);
    const next: Rect = [
        rect[0],
        rect[1],
        Math.max(1, rect[2]),
        Math.max(1, rect[3]),
    ];
    section.VIEW_RECT = formatRect(next);
    const touch = parseRect(section.TOUCH_RECT);
    if (old && touch) {
        section.TOUCH_RECT = formatRect(scaleTouch(touch, old, next));
    }
    syncGeometry(name, next, old);
    markBoardEdited();
}

/** 把旧矩阵里的 TOUCH_RECT 按比例映射到新矩阵。 */
function scaleTouch(touch: Rect, from: Rect, to: Rect): Rect {
    const sx = to[2] / Math.max(1, from[2]);
    const sy = to[3] / Math.max(1, from[3]);
    return [
        to[0] + (touch[0] - from[0]) * sx,
        to[1] + (touch[1] - from[1]) * sy,
        Math.max(1, touch[2] * sx),
        Math.max(1, touch[3] * sy),
    ];
}

/** 兼容多键编辑器的“叠加”按钮：0=X 1=Y 2=宽 3=高。 */
export async function nudgeSelected(axis: number) {
    const delta = state.op.multiDelta.split(',').map(value => Number(value) || 0);
    const value = delta[axis] || 0;
    if (!value) {
        return;
    }
    if (axis === 0) {
        await moveKeys(value, 0);
    } else if (axis === 1) {
        await moveKeys(0, value);
    } else if (axis === 2) {
        await resizeKeys(value, 0);
    } else if (axis === 3) {
        await resizeKeys(0, value);
    }
}

export function setMultiDelta(value: string) {
    state.op.multiDelta = value;
    saveOp();
}

export function clearMultiSelection() {
    state.op.multiKeys = [];
    saveOp();
}
