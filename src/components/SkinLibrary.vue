<script setup lang="ts">
import { ref } from 'vue';
import {
    deleteSkin,
    exportVariant,
    importFiles,
    renameSkin,
    selectSkin,
    state,
} from '../core/state';
import type { SkinMeta, Variant } from '../core/types';

const fileInput = ref<HTMLInputElement | null>(null);

function choose() {
    fileInput.value?.click();
}

function onFiles(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files?.length) {
        void importFiles(input.files);
    }
    input.value = '';
}

function formatSize(bytes: number): string {
    if (!bytes) {
        return '0 B';
    }
    const units = ['B', 'KB', 'MB', 'GB'];
    let value = bytes;
    let index = 0;
    while (value >= 1024 && index < units.length - 1) {
        value /= 1024;
        index += 1;
    }
    return `${value.toFixed(value >= 10 || index === 0 ? 0 : 1)} ${units[index]}`;
}

function metaSize(meta: SkinMeta): number {
    return meta.manifest.reduce((sum, entry) => sum + entry.size, 0);
}

function dirtyCount(meta: SkinMeta): number {
    return meta.id === state.activeId ? Object.keys(state.dirtyPaths).length : 0;
}

async function activate(meta: SkinMeta) {
    await selectSkin(meta.id);
}

async function rename(meta: SkinMeta) {
    const next = window.prompt('重命名皮肤', meta.name);
    if (next && next !== meta.name) {
        await renameSkin(meta.id, next);
    }
}

async function exportFrom(meta: SkinMeta, variant: Variant) {
    if (meta.id !== state.activeId) {
        await selectSkin(meta.id);
    }
    await exportVariant(variant);
}

async function remove(meta: SkinMeta) {
    await deleteSkin(meta.id);
}
</script>

<template>
    <section class="card">
        <div class="card-head">
            <span class="card-title">皮肤库</span>
            <span class="hint" style="margin-left: auto">{{ state.library.length }} 个</span>
        </div>
        <div class="card-body">
            <div class="dropzone" @click="choose">
                <input
                    ref="fileInput"
                    type="file"
                    accept=".bds,.zip"
                    multiple
                    hidden
                    @change="onFiles"
                />
                <div class="dropzone-title">拖入 .bds / .zip</div>
                <div class="dropzone-sub">或点击选择皮肤包</div>
            </div>

            <div v-if="state.importing" class="import-progress">
                <div class="import-bar" :style="{ width: `${Math.max(4, state.importProgress)}%` }" />
                <span>{{ Math.round(state.importProgress) }}%</span>
            </div>

            <div v-if="state.library.length" class="skin-list">
                <div
                    v-for="meta in state.library"
                    :key="meta.id"
                    class="skin-row"
                    :class="{ active: meta.id === state.activeId }"
                    @click="activate(meta)"
                >
                    <div class="skin-main">
                        <div class="skin-name">{{ meta.name }}</div>
                        <div class="skin-meta">
                            {{ meta.manifest.length }} 文件 · {{ formatSize(metaSize(meta)) }}
                            <span v-if="dirtyCount(meta)" class="chip dirty">{{ dirtyCount(meta) }} 处修改</span>
                        </div>
                    </div>
                    <div class="skin-actions" @click.stop>
                        <button class="mini-btn" title="重命名" @click="rename(meta)">重命名</button>
                        <button class="mini-btn" title="导出原始包" @click="exportFrom(meta, 'original')">原包</button>
                        <button class="mini-btn" title="导出修改包" @click="exportFrom(meta, 'working')">改包</button>
                        <button class="mini-btn danger" title="删除" @click="remove(meta)">删除</button>
                    </div>
                </div>
            </div>
            <div v-else class="inspector-empty">
                还没有皮肤包。<br />
                把 .bds 或 .zip 拖进页面，或点击上面的选择按钮。
            </div>

            <div v-if="state.storageUsage" class="storage-line">
                本地占用 {{ formatSize(state.storageUsage.usage) }} / {{ formatSize(state.storageUsage.quota) }}
            </div>
        </div>
    </section>
</template>
