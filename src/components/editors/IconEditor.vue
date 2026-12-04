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
import { ICON_FIELDS, type FieldDef } from '../../core/fields';
import FieldRow from '../FieldRow.vue';

const baseName = computed(() => state.op.selectedIcon);
const finalName = computed(() => currentFinalKey('icon'));
const baseData = computed(() => state.docs.cand[baseName.value] ?? {});
const finalData = computed(() => state.docs.cand[finalName.value] ?? {});

function dataFor(field: FieldDef) {
    return field.baseOnly ? baseData.value : finalData.value;
}

function update(field: FieldDef, value: string) {
    const target = field.baseOnly ? baseName.value : finalName.value;
    if (!target) {
        return;
    }
    setField('cand', target, field.key, value);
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
        jump.value = name ? name.replace(/^ICON/, '') : '';
    },
    { immediate: true },
);

async function jumpTo() {
    const value = String(jump.value ?? '').trim();
    if (!value) {
        return;
    }
    const name = `ICON${value}`;
    if (!state.docs.cand[name]) {
        if (!window.confirm(`${name} 不存在，要创建吗？`)) {
            jump.value = baseName.value.replace(/^ICON/, '');
            return;
        }
        state.docs.cand[name] = {};
        const cand = state.docs.cand.CAND ?? (state.docs.cand.CAND = {});
        cand.ICON_NUM = String((Number(cand.ICON_NUM) || 0) + 1);
        persistDoc('cand');
    }
    state.op.selectedIcon = name;
    state.op.selectedKey = '';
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
            <span class="hint">点击候选栏里的图标可切换</span>
        </div>

        <div class="jump-row">
            <span class="file-row-label">图标编号</span>
            <input v-model="jump" class="input mono" @keyup.enter="jumpTo" />
            <button class="btn btn-sm" @click="jumpTo">跳转</button>
        </div>

        <FieldRow
            v-for="field in ICON_FIELDS"
            :key="field.key"
            :field="field"
            :value="dataFor(field)[field.key] ?? ''"
            @update="value => update(field, value)"
            @pick="pick(field)"
        />
    </div>
    <div v-else class="inspector-empty">
        先在预览中点击候选栏上的图标。<br />
        如果图标当前处于隐藏状态，可以用编号直接跳转。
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
