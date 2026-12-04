<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { closePicker, state } from '../core/state';
import { shortKeyDescList, statusDescList } from '../core/catalog';

const search = ref('');
const searchInput = ref<HTMLInputElement | null>(null);

const source = computed(() => (state.picker?.type === 'status' ? statusDescList : shortKeyDescList));

const items = computed(() => {
    const query = search.value.trim().toLowerCase();
    if (!query) {
        return source.value;
    }
    return source.value.filter(
        item => item.v.toLowerCase().includes(query) || item.d.toLowerCase().includes(query),
    );
});

function choose(value: string) {
    state.picker?.onPick(value);
    closePicker();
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
                <div class="picker-grid">
                    <button v-for="item in items" :key="item.v" class="picker-item" @click="choose(item.v)">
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
