<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
    currentFinalKey,
    openPicker,
    persistDoc,
    rebuildView,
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
    if (!state.docs.board[name]) {
        if (!window.confirm(`${name} 不存在，要创建吗？`)) {
            jump.value = baseName.value.replace(/^KEY/, '');
            return;
        }
        state.docs.board[name] = {};
        const panel = state.docs.board.PANEL ?? (state.docs.board.PANEL = {});
        panel.KEY_NUM = String((Number(panel.KEY_NUM) || 0) + 1);
        persistDoc('board');
    }
    state.op.selectedKey = name;
    state.op.selectedIcon = '';
    saveOp();
    await rebuildView();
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
        </div>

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
    grid-template-columns: 74px minmax(0, 1fr) auto;
    align-items: center;
    gap: 8px;
    padding: 0 0 6px;
}
</style>
