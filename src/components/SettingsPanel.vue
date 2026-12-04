<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
    clearHistory,
    clearLibrary,
    deleteSkin,
    exportVariant,
    notify,
    openPicker,
    overwriteOriginal,
    rebuildView,
    restoreAll,
    saveOp,
    selectIcon,
    selectKey,
    state,
} from '../core/state';
import type { HistoryItem } from '../core/types';

const statusDraft = ref(state.op.curStatus);

watch(
    () => state.op.curStatus,
    value => {
        statusDraft.value = value;
    },
);

async function setStatusEnabled(event: Event) {
    state.op.isStatus = (event.target as HTMLInputElement).checked;
    saveOp();
    await rebuildView();
}

async function setPersist(event: Event) {
    state.op.isPersist = (event.target as HTMLInputElement).checked;
    saveOp();
    await rebuildView();
}

async function applyStatus() {
    state.op.curStatus = statusDraft.value.trim();
    saveOp();
    await rebuildView();
}

function pickStatus() {
    openPicker({
        type: 'status',
        title: '选择当前状态',
        onPick: async value => {
            statusDraft.value = value;
            state.op.curStatus = value;
            saveOp();
            await rebuildView();
        },
    });
}

function setHighlight(event: Event) {
    state.op.highlightColor = (event.target as HTMLInputElement).value;
    saveOp();
}

function setHighlightText(event: Event) {
    state.op.highlightColor = (event.target as HTMLInputElement).value;
    saveOp();
}

function pickHistory(item: HistoryItem) {
    if (item.type === 'key') {
        state.op.mode = 'key';
        state.op.selectedIcon = '';
        selectKey(item.key);
    } else {
        state.op.mode = 'icon';
        state.op.selectedKey = '';
        selectIcon(item.key);
    }
}

const dirtyCount = computed(() => Object.keys(state.dirtyPaths).length);

const stats = computed(() => {
    const view = state.view;
    return {
        keys: view?.keys.length ?? 0,
        icons: view?.icons.length ?? 0,
        cells: view?.cells.length ?? 0,
    };
});

function copyStatus() {
    const text = statusDraft.value;
    navigator.clipboard?.writeText(text).then(
        () => notify(`已复制 ${text}`, 'success'),
        () => notify('复制失败', 'error'),
    );
}
</script>

<template>
    <section class="card">
        <div class="card-head">
            <span class="card-title">状态与预览</span>
        </div>
        <div class="card-body">
            <label class="switch" style="margin-bottom: 10px">
                <input type="checkbox" :checked="state.op.isStatus" @change="setStatusEnabled" />
                <span class="switch-track" />
                <span>启用状态补丁</span>
            </label>

            <div class="status-row">
                <input v-model="statusDraft" class="input mono" @keyup.enter="applyStatus" />
                <button class="btn btn-sm" @click="pickStatus">选择</button>
                <button class="btn btn-sm btn-ghost btn-icon" title="复制状态码" @click="copyStatus">⧉</button>
            </div>
            <p class="hint" style="margin: 6px 0 12px">
                状态补丁按 <span class="mono">S4_1|S14_2</span> 的格式匹配，开启后会优先绘制 TIP 数据。
            </p>

            <label class="switch" style="margin-bottom: 12px">
                <input type="checkbox" :checked="state.op.isPersist" @change="setPersist" />
                <span class="switch-track" />
                <span>模拟“有候选字”</span>
            </label>

            <div class="field" style="grid-template-columns: 76px minmax(0, 1fr)">
                <label class="field-label">多选颜色</label>
                <div class="field-control">
                    <input
                        class="input mono"
                        :value="state.op.highlightColor"
                        @change="setHighlightText"
                    />
                    <input
                        class="color-input"
                        type="color"
                        :value="state.op.highlightColor"
                        @change="setHighlight"
                    />
                </div>
            </div>

            <div class="divider" />

            <div class="stats">
                <span><b>{{ stats.keys }}</b> 按键</span>
                <span><b>{{ stats.icons }}</b> 图标</span>
                <span><b>{{ stats.cells }}</b> 列表格</span>
            </div>
        </div>
    </section>

    <section class="card">
        <div class="card-head">
            <span class="card-title">皮肤数据</span>
            <span v-if="dirtyCount" class="chip dirty" style="margin-left: auto">{{ dirtyCount }} 处修改</span>
        </div>
        <div class="card-body">
            <div class="action-grid">
                <button class="btn btn-sm" :disabled="!dirtyCount" @click="restoreAll">全部恢复原始</button>
                <button class="btn btn-sm" :disabled="!dirtyCount" @click="overwriteOriginal()">全部覆盖原始</button>
                <button class="btn btn-sm" :disabled="!state.activeId" @click="exportVariant('working')">导出修改包</button>
                <button class="btn btn-sm" :disabled="!state.activeId" @click="exportVariant('original')">导出原始包</button>
                <button class="btn btn-sm btn-danger" :disabled="!state.activeId" @click="deleteSkin(state.activeId)">
                    删除当前皮肤
                </button>
                <button class="btn btn-sm btn-danger" :disabled="!state.library.length" @click="clearLibrary">
                    清空全部数据
                </button>
            </div>
            <p class="hint" style="margin: 10px 0 0">
                原始快照一直保留；只有点「覆盖原始」才会替换。未修改的文件导出时保持原始字节。
            </p>
        </div>
    </section>

    <section class="card">
        <div class="card-head">
            <span class="card-title">最近点击</span>
            <button
                v-if="state.history.length"
                class="btn btn-sm btn-ghost"
                style="margin-left: auto"
                @click="clearHistory"
            >
                清空
            </button>
        </div>
        <div class="card-body">
            <div v-if="state.history.length" class="history-list">
                <button
                    v-for="item in state.history"
                    :key="`${item.type}-${item.key}`"
                    class="chip"
                    :class="{ active: (item.type === 'key' ? state.op.selectedKey : state.op.selectedIcon) === item.key }"
                    @click="pickHistory(item)"
                >
                    {{ item.key }}
                </button>
            </div>
            <div v-else class="hint">在预览里点击按键或图标后，会出现在这里。</div>
        </div>
    </section>
</template>

<style scoped>
.status-row {
    display: flex;
    gap: 6px;
}

.status-row .input {
    flex: 1;
}

.stats {
    display: flex;
    gap: 16px;
    color: var(--faint);
    font-size: 11.5px;
}

.stats b {
    color: var(--text);
    font-weight: 600;
    font-family: var(--mono);
}
</style>
