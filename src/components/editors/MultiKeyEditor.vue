<script setup lang="ts">
import { ref, watch } from 'vue';
import {
    clearMultiSelection,
    nudgeSelected,
    saveOp,
    setMultiDelta,
    state,
} from '../../core/state';

const labels = ['X', 'Y', '宽', '高'];
const deltas = ref<string[]>(String(state.op.multiDelta ?? '1,1,1,1').split(',').slice(0, 4));

watch(
    () => state.op.multiDelta,
    value => {
        const next = String(value ?? '').split(',').slice(0, 4);
        while (next.length < 4) {
            next.push('0');
        }
        deltas.value = next;
    },
);

function apply(axis: number) {
    setMultiDelta(deltas.value.join(','));
    nudgeSelected(axis);
}

function remove(name: string) {
    state.op.multiKeys = state.op.multiKeys.filter(item => item !== name);
    saveOp();
}

function onListChange(event: Event) {
    const raw = (event.target as HTMLTextAreaElement).value;
    state.op.multiKeys = raw
        .split(/[\s,]+/)
        .map(v => v.trim())
        .filter(v => v.startsWith('KEY'));
    saveOp();
}

function setSync(event: Event) {
    state.op.syncLayouts = (event.target as HTMLInputElement).checked;
    saveOp();
}
</script>

<template>
    <div class="stack">
        <div class="target-row">
            <span class="target-key">多键编辑</span>
            <span class="hint">已选 {{ state.op.multiKeys.length }} 个按键，点击预览可加入或移出。</span>
        </div>

        <div class="card" style="margin: 0">
            <div class="card-head">
                <span class="card-title">按键集合</span>
                <button class="btn btn-sm btn-ghost" style="margin-left: auto" @click="clearMultiSelection">
                    清空
                </button>
            </div>
            <div class="card-body">
                <textarea
                    class="input mono"
                    :value="state.op.multiKeys.join(',')"
                    placeholder="KEY1,KEY2,KEY3"
                    @change="onListChange"
                />
                <div v-if="state.op.multiKeys.length" class="chips" style="margin-top: 8px">
                    <button v-for="name in state.op.multiKeys" :key="name" class="chip active" @click="remove(name)">
                        {{ name }} ×
                    </button>
                </div>
            </div>
        </div>

        <div class="card" style="margin: 0">
            <div class="card-head">
                <span class="card-title">批量位移</span>
                <span class="hint" style="margin-left: auto">修改 VIEW_RECT</span>
            </div>
            <div class="card-body">
                <div v-for="(label, axis) in labels" :key="label" class="delta-row">
                    <span class="delta-label">{{ label }}</span>
                    <input v-model="deltas[axis]" class="input mono" />
                    <button
                        class="btn btn-sm"
                        :disabled="!state.op.multiKeys.length"
                        @click="apply(axis)"
                    >
                        叠加
                    </button>
                </div>
                <p class="hint" style="margin: 10px 0 0">
                    正值向右/向下/变大，负值向左/向上/变小。每点一次「叠加」都会立即写入本地数据库。
                </p>
            </div>
        </div>

        <label class="mini-check" title="把坐标同步到同目录的其它布局，以及其它方向/分辨率下的同名布局">
            <input type="checkbox" :checked="state.op.syncLayouts" @change="setSync" />
            <span>同步到其它布局</span>
        </label>
    </div>
</template>

<style scoped>
.delta-row {
    display: grid;
    grid-template-columns: 34px minmax(0, 1fr) auto;
    align-items: center;
    gap: 8px;
    padding: 4px 0;
}

.delta-label {
    color: var(--muted);
    font-size: 12px;
}
</style>
