<script setup lang="ts">
import { computed } from 'vue';
import type { FieldDef } from '../core/fields';
import StyleField from './StyleField.vue';
import OffsetField from './OffsetField.vue';

const props = defineProps<{
    field: FieldDef;
    value: string;
    disabled?: boolean;
}>();

const emit = defineEmits<{
    (e: 'update', value: string): void;
    (e: 'pick', kind: 'function' | 'status'): void;
}>();

const colorValue = computed(() => {
    const raw = String(props.value ?? '').replace(/^#/, '');
    return /^[0-9a-f]{6}$/i.test(raw) ? `#${raw}` : '#000000';
});

const isMono = computed(() => ['VIEW_RECT', 'TOUCH_RECT', 'POS', 'SIZE', 'CELL_SIZE', 'PADDING'].includes(props.field.key));

function onText(event: Event) {
    emit('update', (event.target as HTMLInputElement).value);
}

function onSelect(event: Event) {
    emit('update', (event.target as HTMLSelectElement).value);
}

function onColor(event: Event) {
    emit('update', (event.target as HTMLInputElement).value.replace(/^#/, ''));
}
</script>

<template>
    <div class="field">
        <label class="field-label" :title="field.tip || field.key">{{ field.label }}</label>
        <div class="field-control">
            <template v-if="field.kind === 'select'">
                <select class="select" :value="value" :disabled="disabled" @change="onSelect">
                    <option value="">（未设置）</option>
                    <option v-for="option in field.options" :key="option.value" :value="option.value">
                        {{ option.label }}
                    </option>
                </select>
            </template>

            <template v-else-if="field.kind === 'style'">
                <StyleField :model-value="value" :disabled="disabled" @update="v => emit('update', v)" />
            </template>

            <template v-else-if="field.kind === 'offset'">
                <OffsetField :model-value="value" :disabled="disabled" @update="v => emit('update', v)" />
            </template>

            <template v-else-if="field.kind === 'function' || field.kind === 'status'">
                <input
                    class="input mono"
                    :value="value"
                    :disabled="disabled"
                    :placeholder="field.placeholder"
                    @change="onText"
                />
                <button
                    class="btn btn-sm"
                    :disabled="disabled"
                    @click="emit('pick', field.kind === 'status' ? 'status' : 'function')"
                >
                    {{ field.kind === 'status' ? '状态' : '功能' }}
                </button>
            </template>

            <template v-else-if="field.kind === 'color'">
                <input class="input mono" :value="value" :disabled="disabled" placeholder="ffffff" @change="onText" />
                <input class="color-input" type="color" :value="colorValue" :disabled="disabled" @change="onColor" />
            </template>

            <template v-else>
                <input
                    class="input"
                    :class="{ mono: isMono }"
                    :value="value"
                    :disabled="disabled"
                    :placeholder="field.placeholder"
                    @change="onText"
                />
            </template>
        </div>
    </div>
</template>
