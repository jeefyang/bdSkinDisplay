<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { closePicker, state } from '../core/state';
import { shortKeyDescList, statusDescList } from '../core/catalog';

const search = ref('');
const searchInput = ref<HTMLInputElement | null>(null);
const tipIndex = ref(1);

const source = computed(() => (state.picker?.type === 'status' ? statusDescList : shortKeyDescList));
const isStatus = computed(() => state.picker?.type === 'status');
const withTip = computed(() => isStatus.value && state.picker?.statusWithTip !== false);

const currentParts = computed(() =>
    String(state.picker?.current ?? '')
        .split('|')
        .map(part => part.trim())
        .filter(Boolean),
);

const items = computed(() => {
    const query = search.value.trim().toLowerCase();
    if (!query) {
        return source.value;
    }
    return source.value.filter(
        item => item.v.toLowerCase().includes(query) || item.d.toLowerCase().includes(query),
    );
});

watch(
    currentParts,
    parts => {
        if (!withTip.value) {
            return;
        }
        const last = parts[parts.length - 1];
        const suffix = last?.split('_')[1];
        const parsed = Number(suffix);
        if (Number.isFinite(parsed) && parsed > 0) {
            tipIndex.value = Math.min(999, Math.floor(parsed));
        }
    },
    { immediate: true },
);

function mergeStatus(status: string): string {
    const parts = [...currentParts.value];
    const index = parts.findIndex(part => part.split('_')[0] === status);
    const entry = `${status}_${Math.max(1, Math.floor(tipIndex.value) || 1)}`;
    if (index >= 0) {
        parts[index] = entry;
    } else {
        parts.push(entry);
    }
    return parts.join('|');
}

function choose(value: string) {
    if (isStatus.value && withTip.value) {
        state.picker?.onPick(mergeStatus(value));
    } else {
        state.picker?.onPick(value);
    }
    closePicker();
}

function isSelected(value: string): boolean {
    return currentParts.value.some(part => part.split('_')[0] === value);
}

function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
        closePicker();
    }
}

onMounted(() => {
    nextTick(() => searchInput.value?.focus());
    window.addEventListener('keydown', onKeydown);
});

onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKeydown);
});
</script>

<template>
    <div class="modal-mask" @click.self="closePicker">
        <div class="modal">
            <div class="modal-head">
                <span class="modal-title">{{ state.picker?.title }}</span>
                <span class="hint" style="margin-left: auto">{{ items.length }} 项</span>
            </div>
            <div class="modal-body">
                <input
                    ref="searchInput"
                    v-model="search"
                    class="input picker-search"
                    placeholder="搜索功能键或说明，例如 F36 / 退格"
                />
                <div v-if="withTip" class="picker-tip">
                    <span class="file-row-label">TIP 序号</span>
                    <input v-model.number="tipIndex" class="input mono tip-index" type="number" min="1" max="999" />
                    <span class="hint">
                        选中后写入 <span class="mono">{{ isStatus ? '状态_TIP' : '状态' }}</span>，已有项会就地替换
                    </span>
                </div>
                <div v-if="isStatus && currentParts.length" class="picker-current">
                    <span class="hint">当前</span>
                    <span class="chip active mono">{{ currentParts.join('|') }}</span>
                </div>
                <div class="picker-grid">
                    <button
                        v-for="item in items"
                        :key="item.v"
                        class="picker-item"
                        :class="{ active: isSelected(item.v) }"
                        @click="choose(item.v)"
                    >
                        <span class="picker-code">{{ item.v }}</span>
                        <span class="picker-desc">{{ item.d || '—' }}</span>
                    </button>
                </div>
            </div>
            <div class="modal-foot">
                <button class="btn btn-ghost" @click="closePicker">关闭</button>
            </div>
        </div>
    </div>
</template>

<style scoped>
.picker-tip {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 0 8px;
}

.picker-tip .hint {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.tip-index {
    width: 64px;
    flex: none;
}

.picker-current {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 0 8px;
}

.picker-item.active {
    border-color: var(--accent);
    background: var(--accent-soft);
}
</style>
