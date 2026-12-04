<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
    currentFinalKey,
    deleteKey,
    duplicateKey,
    ensureKeySection,
    openPicker,
    rebuildView,
    renameKey,
    saveOp,
    setField,
    state,
} from '../../core/state';
import { KEY_FIELDS, type FieldDef } from '../../core/fields';
import FieldRow from '../FieldRow.vue';

const baseName = computed(() => state.op.selectedKey);
const finalName = computed(() => currentFinalKey('key'));
const baseData = computed(() => state.docs.board[baseName.value] ?? {});
const finalData = computed(() => state.docs.board[finalName.value] ?? {});

function dataFor(field: FieldDef) {
    return field.baseOnly ? baseData.value : finalData.value;
}

function update(field: FieldDef, value: string) {
    const target = field.baseOnly ? baseName.value : finalName.value;
    if (!target) {
        return;
    }
    setField('board', target, field.key, value);
}

function pick(field: FieldDef) {
    if (field.kind === 'status') {
        openPicker({
            type: 'status',
            title: `${field.label} · 选择状态`,
            current: dataFor(field)[field.key] ?? '',
            statusWithTip: true,
            onPick: value => update(field, value),
        });
    } else if (field.kind === 'function') {
        openPicker({
            type: 'function',
            title: `${field.label} · 选择功能键`,
            onPick: value => update(field, value),
        });
    }
}

const jump = ref('');
watch(
    baseName,
    name => {
        jump.value = name ? name.replace(/^KEY/, '') : '';
    },
    { immediate: true },
);

async function jumpTo() {
    const value = String(jump.value ?? '').trim();
    if (!value) {
        return;
    }
    const name = `KEY${value}`;
    if (!(await ensureKeySection(name))) {
        jump.value = baseName.value.replace(/^KEY/, '');
        return;
    }
    state.op.selectedKey = name;
    state.op.selectedIcon = '';
    saveOp();
    await rebuildView();
}

async function renameTo() {
    const value = String(jump.value ?? '').trim();
    if (!baseName.value || !/^\d+$/.test(value)) {
        return;
    }
    if (await renameKey(baseName.value, `KEY${value}`)) {
        jump.value = value;
    }
}

async function copyKey() {
    if (!baseName.value) {
        return;
    }
    await duplicateKey(baseName.value);
}

async function removeKey() {
    const name = baseName.value;
    if (!name) {
        return;
    }
    if (!window.confirm(`删除 ${name}？后面的按键编号会自动补位。`)) {
        return;
    }
    await deleteKey(name);
}

function setSync(event: Event) {
    state.op.syncLayouts = (event.target as HTMLInputElement).checked;
    saveOp();
}
</script>

<template>
    <div v-if="baseName" class="stack">
        <div class="target-row">
            <span class="target-key">{{ baseName }}</span>
            <template v-if="finalName && finalName !== baseName">
                <span class="target-arrow">→</span>
                <span class="target-tip">{{ finalName }}</span>
            </template>
            <span v-if="state.op.isStatus" class="chip active">{{ state.op.curStatus }}</span>
            <span class="hint">点击预览中的按键可切换</span>
        </div>

        <div class="jump-row">
            <span class="file-row-label">按键编号</span>
            <input v-model="jump" class="input mono" @keyup.enter="jumpTo" />
            <button class="btn btn-sm" @click="jumpTo">跳转</button>
            <button class="btn btn-sm btn-ghost" @click="renameTo">改号</button>
        </div>

        <div class="key-actions">
            <button class="btn btn-sm btn-ghost" @click="copyKey">复制按键</button>
            <button class="btn btn-sm btn-ghost danger" @click="removeKey">删除按键</button>
            <span class="hint">拖动预览中的按键可移动，方向键 ±1（Shift ±10）</span>
        </div>

        <label class="mini-check sync-row" title="把坐标同步到同目录的其它布局，以及其它方向/分辨率下的同名布局">
            <input type="checkbox" :checked="state.op.syncLayouts" @change="setSync" />
            <span>同步到其它布局</span>
        </label>

        <FieldRow
            v-for="field in KEY_FIELDS"
            :key="field.key"
            :field="field"
            :value="dataFor(field)[field.key] ?? ''"
            @update="value => update(field, value)"
            @pick="pick(field)"
        />
    </div>
    <div v-else class="inspector-empty">
        先在左侧预览中点击一个按键。<br />
        也可以用上方编号直接跳到 KEY27 之类的键。
    </div>
</template>

<style scoped>
.jump-row {
    display: grid;
    grid-template-columns: 74px minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 8px;
    padding: 0 0 6px;
}

.key-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    padding: 0 0 8px;
}

.btn.danger {
    color: var(--danger);
}

.btn.danger:hover {
    border-color: rgba(248, 113, 113, 0.45);
    background: var(--danger-soft);
}

.sync-row {
    margin: 0 0 8px;
}
</style>
