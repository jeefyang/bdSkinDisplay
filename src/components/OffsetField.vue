<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ensureOffset } from '../core/state';
import OffsetEditor from './OffsetEditor.vue';

const props = defineProps<{ modelValue: string; disabled?: boolean }>();
const emit = defineEmits<{ (e: 'update', value: string): void }>();

const active = ref('');
const items = computed(() =>
    String(props.modelValue ?? '')
        .split(',')
        .map(part => part.trim())
        .filter(Boolean),
);

watch(items, list => {
    if (active.value && !list.includes(active.value)) {
        active.value = '';
    }
});

async function toggle(id: string) {
    if (props.disabled) {
        return;
    }
    if (active.value === id) {
        active.value = '';
        return;
    }
    if (await ensureOffset(id)) {
        active.value = id;
    }
}

function onText(event: Event) {
    emit('update', (event.target as HTMLInputElement).value);
}
</script>

<template>
    <div class="field-stack">
        <input
            class="input mono"
            :value="modelValue"
            :disabled="disabled"
            placeholder="0,2,10"
            @change="onText"
        />
        <div v-if="items.length" class="chips">
            <button
                v-for="id in items"
                :key="id"
                class="chip"
                :class="{ active: active === id }"
                :disabled="disabled"
                @click="toggle(id)"
            >
                {{ id }}
            </button>
        </div>
        <OffsetEditor v-if="active" :id="active" @close="active = ''" />
    </div>
</template>
