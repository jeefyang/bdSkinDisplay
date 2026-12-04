<script setup lang="ts">
import { computed } from 'vue';
import { setField, state } from '../core/state';
import { OFFSET_FIELDS } from '../core/fields';
import FieldRow from './FieldRow.vue';

const props = defineProps<{ id: string }>();
const emit = defineEmits<{ (e: 'close'): void }>();

const name = computed(() => `OFFSET${props.id}`);
const data = computed(() => state.docs.gen[name.value] ?? {});

function update(key: string, value: string) {
    setField('gen', name.value, key, value);
}
</script>

<template>
    <div class="style-editor">
        <div class="se-head">
            <span class="se-title offset">{{ name }}</span>
            <button class="btn btn-sm btn-ghost" @click="emit('close')">收起</button>
        </div>
        <FieldRow
            v-for="field in OFFSET_FIELDS"
            :key="field.key"
            :field="field"
            :value="data[field.key] ?? ''"
            @update="value => update(field.key, value)"
        />
    </div>
</template>

<style scoped>
.style-editor {
    margin-top: 6px;
    padding: 9px 10px 10px;
    border: 1px solid var(--line);
    border-left: 2px solid var(--accent-2);
    border-radius: 8px;
    background: var(--panel-2);
}

.se-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 4px;
}

.se-title {
    color: var(--accent-2);
    font-family: var(--mono);
    font-size: 12px;
}
</style>
