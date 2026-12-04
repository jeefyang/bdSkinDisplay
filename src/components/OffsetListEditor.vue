<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ensureOffset, state } from '../core/state';
import OffsetEditor from './OffsetEditor.vue';

const active = ref<number | null>(null);
const expanded = ref(false);
const query = ref('');
const newId = ref('');

watch(
    () => state.activeOffsetId,
    id => {
        if (id && /^\d+$/.test(id)) {
            active.value = Number(id);
            expanded.value = false;
        }
    },
    { immediate: true },
);

const ids = computed(() =>
    Object.keys(state.docs.gen)
        .map(name => {
            const match = name.match(/^OFFSET(\d+)$/);
            return match ? Number(match[1]) : null;
        })
        .filter((value): value is number => value != null)
        .sort((a, b) => a - b),
);

const filteredIds = computed(() => {
    const q = query.value.trim();
    return q ? ids.value.filter(id => String(id).includes(q)) : ids.value;
});

function toggle(id: number) {
    state.activeOffsetId = '';
    active.value = active.value === id ? null : id;
}

function onSelect(event: Event) {
    const value = (event.target as HTMLSelectElement).value;
    active.value = value ? Number(value) : null;
}

async function create() {
    const id = newId.value.trim();
    if (!id) {
        return;
    }
    if (await ensureOffset(id)) {
        active.value = Number(id);
        newId.value = '';
    }
}
</script>

<template>
    <div class="stack">
        <div class="target-row">
            <span class="target-key">偏移表</span>
            <span class="hint">{{ ids.length }} 个 OFFSET · OFFSET_NUM = {{ state.docs.gen.PANEL?.OFFSET_NUM ?? '—' }}</span>
        </div>

        <div v-if="ids.length" class="picker-row">
            <select class="select" :value="active ?? ''" @change="onSelect">
                <option value="">选择偏移…</option>
                <option v-for="id in ids" :key="id" :value="id">OFFSET{{ id }}</option>
            </select>
            <button class="btn btn-sm btn-ghost" @click="expanded = !expanded">
                {{ expanded ? '收起列表' : '浏览全部' }}
            </button>
        </div>

        <div v-if="expanded && ids.length" class="list-panel">
            <input v-model="query" class="input mono" placeholder="筛选编号…" />
            <div class="style-list style-list-scroll">
                <button
                    v-for="id in filteredIds"
                    :key="id"
                    class="chip"
                    :class="{ active: active === id }"
                    @click="toggle(id)"
                >
                    OFFSET{{ id }}
                </button>
                <span v-if="!filteredIds.length" class="hint">没有匹配的编号。</span>
            </div>
        </div>
        <div v-else-if="!ids.length" class="inspector-empty">
            当前 gen.ini 里没有 OFFSET 段。可以先新建一个，或在文件树里选择别的 gen.ini。
        </div>

        <div class="add-row">
            <input v-model="newId" class="input mono" placeholder="新偏移编号，如 27" @keyup.enter="create" />
            <button class="btn btn-sm" @click="create">新建偏移</button>
        </div>

        <OffsetEditor v-if="active != null" :id="String(active)" @close="active = null" />
    </div>
</template>
