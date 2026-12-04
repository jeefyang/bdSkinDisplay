<script setup lang="ts">
import { computed, reactive, watch } from 'vue';
import {
    applyPaths,
    clearEverything,
    copyDoc,
    deleteDocCache,
    downloadDoc,
    exportZip,
    forceSaveAll,
    reloadAll,
    state,
} from '../core/state';
import type { AppOptions, DocName } from '../core/types';
import { baseName } from '../core/exporter';

interface FileRow {
    id: string;
    label: string;
    field: keyof AppOptions | null;
    doc: DocName | null;
    readonly?: boolean;
    value: string;
    url: string;
    changed: boolean;
}

const pathFields = [
    'dirBase',
    'resDir',
    'boardDir',
    'cssDir',
    'cssName',
    'boardName',
    'genName',
] as const;

const drafts = reactive<Record<string, string>>({});

function initDrafts() {
    for (const field of pathFields) {
        drafts[field] = String(state.op[field] ?? '');
    }
}

initDrafts();

watch(
    () => pathFields.map(field => state.op[field]),
    initDrafts,
);

const rows = computed<FileRow[]>(() => [
    {
        id: 'base',
        label: '基础文件夹',
        field: 'dirBase',
        doc: null,
        value: drafts.dirBase ?? '',
        url: state.urls.base || '（根目录）',
        changed: (drafts.dirBase ?? '') !== state.op.dirBase,
    },
    {
        id: 'res',
        label: '资源文件夹',
        field: 'resDir',
        doc: null,
        value: drafts.resDir ?? '',
        url: state.urls.res,
        changed: (drafts.resDir ?? '') !== state.op.resDir,
    },
    {
        id: 'board-dir',
        label: '键盘文件夹',
        field: 'boardDir',
        doc: null,
        value: drafts.boardDir ?? '',
        url: state.urls.boardDir,
        changed: (drafts.boardDir ?? '') !== state.op.boardDir,
    },
    {
        id: 'css-dir',
        label: '样式文件夹',
        field: 'cssDir',
        doc: null,
        value: drafts.cssDir ?? '',
        url: [state.urls.base, state.op.cssDir].filter(Boolean).join('/'),
        changed: (drafts.cssDir ?? '') !== state.op.cssDir,
    },
    {
        id: 'css',
        label: '样式表',
        field: 'cssName',
        doc: 'css',
        value: drafts.cssName ?? '',
        url: state.urls.css,
        changed: (drafts.cssName ?? '') !== state.op.cssName,
    },
    {
        id: 'board',
        label: '键盘表',
        field: 'boardName',
        doc: 'board',
        value: drafts.boardName ?? '',
        url: state.urls.board,
        changed: (drafts.boardName ?? '') !== state.op.boardName,
    },
    {
        id: 'gen',
        label: '配置',
        field: 'genName',
        doc: 'gen',
        value: drafts.genName ?? '',
        url: state.urls.gen,
        changed: (drafts.genName ?? '') !== state.op.genName,
    },
    {
        id: 'cand',
        label: '候选框（只读）',
        field: null,
        doc: 'cand',
        readonly: true,
        value: baseName(state.urls.cand),
        url: state.urls.cand,
        changed: false,
    },
    {
        id: 'hint',
        label: '冒泡（只读）',
        field: null,
        doc: 'hint',
        readonly: true,
        value: baseName(state.urls.hint),
        url: state.urls.hint,
        changed: false,
    },
]);

function setDraft(field: keyof AppOptions, event: Event) {
    drafts[field] = (event.target as HTMLInputElement).value;
}

async function loadField(field: keyof AppOptions | null) {
    if (!field) {
        return;
    }
    const value = String(drafts[field] ?? '').trim();
    if (value === String(state.op[field] ?? '')) {
        return;
    }
    await applyPaths({ [field]: value } as Partial<AppOptions>);
}

function reloadDisk() {
    reloadAll(true);
}
</script>

<template>
    <section class="card">
        <div class="card-head">
            <span class="card-title">皮肤文件</span>
            <span class="muted" style="margin-left: auto; font-size: 11px">修改后点「加载」</span>
        </div>
        <div class="card-body tight">
            <div v-for="row in rows" :key="row.id" class="file-row">
                <div class="file-row-head">
                    <span class="file-row-label">{{ row.label }}</span>
                    <span v-if="row.changed" class="chip active">未应用</span>
                </div>
                <input
                    v-if="row.field && !row.readonly"
                    class="input mono"
                    :value="row.value"
                    @input="setDraft(row.field, $event)"
                    @keyup.enter="loadField(row.field)"
                />
                <input v-else class="input mono" :value="row.value || '（未解析）'" disabled />
                <div class="file-url" :title="row.url">{{ row.url || '—' }}</div>
                <div class="file-row-actions">
                    <button
                        v-if="row.field"
                        class="btn btn-sm"
                        :disabled="!row.changed"
                        @click="loadField(row.field)"
                    >
                        加载
                    </button>
                    <template v-if="row.doc">
                        <button class="btn btn-sm btn-ghost" @click="downloadDoc(row.doc)">下载</button>
                        <button class="btn btn-sm btn-ghost" @click="copyDoc(row.doc)">复制</button>
                        <button class="btn btn-sm btn-ghost" @click="deleteDocCache(row.doc)">清缓存</button>
                    </template>
                </div>
            </div>
        </div>
    </section>

    <section class="card">
        <div class="card-head">
            <span class="card-title">操作</span>
        </div>
        <div class="card-body">
            <p class="card-desc">
                所有修改只写入浏览器缓存，不会直接改磁盘文件。导出 zip（或单个文件）后再替换到皮肤目录。
            </p>
            <div class="stack">
                <button class="btn btn-primary" @click="exportZip">导出修改文件 ZIP</button>
                <div class="actions">
                    <button class="btn btn-sm" @click="forceSaveAll">保存到缓存</button>
                    <button class="btn btn-sm" @click="reloadDisk">从磁盘重载</button>
                    <button class="btn btn-sm btn-danger" @click="clearEverything">清空全部缓存</button>
                </div>
            </div>
            <p class="hint" style="margin: 10px 0 0">
                导出的 zip 只包含 INI/CND/POP/CSS 文本，不包含 png/til 素材。
            </p>
        </div>
    </section>
</template>
