<script setup lang="ts">
import { ref, watch } from 'vue';
import {
    cancelImport,
    notify,
    resolveImportOverwrite,
    resolveImportRename,
    state,
} from '../core/state';

const name = ref('');

watch(
    () => state.importConflict,
    conflict => {
        if (conflict) {
            name.value = conflict.suggestion;
        }
    },
    { immediate: true },
);

async function overwrite() {
    const conflict = state.importConflict;
    if (!conflict) {
        return;
    }
    if (!window.confirm(`用新包覆盖「${conflict.existing.name}」？旧的原始快照和修改都会被替换。`)) {
        return;
    }
    try {
        await resolveImportOverwrite();
    } catch (err) {
        notify(`导入失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    }
}

async function rename() {
    try {
        await resolveImportRename(name.value);
    } catch (err) {
        notify(`导入失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    }
}

function cancel() {
    cancelImport();
}
</script>

<template>
    <div v-if="state.importConflict" class="modal-mask" @click.self="cancel">
        <div class="modal" style="width: min(460px, 100%)">
            <div class="modal-head">
                <span class="modal-title">发现同名皮肤</span>
            </div>
            <div class="modal-body">
                <p style="margin: 0 0 12px">
                    库里已经有「<b>{{ state.importConflict.existing.name }}</b>」。
                    你可以覆盖它，或者用一个新名称导入。
                </p>
                <div class="field" style="grid-template-columns: 64px minmax(0, 1fr)">
                    <label class="field-label">新名称</label>
                    <input v-model="name" class="input" @keyup.enter="rename" />
                </div>
            </div>
            <div class="modal-foot">
                <button class="btn btn-ghost" @click="cancel">取消</button>
                <button class="btn" @click="rename">使用新名称</button>
                <button class="btn btn-danger" @click="overwrite">覆盖现有</button>
            </div>
        </div>
    </div>
</template>
