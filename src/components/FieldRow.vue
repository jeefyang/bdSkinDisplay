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

const rawColor = computed(() => String(props.value ?? '').trim().replace(/^#/, ''));
const hasAlpha = computed(() => /^[0-9a-f]{8}$/i.test(rawColor.value));
const rgbHex = computed(() => {
    const raw = rawColor.value;
    if (/^[0-9a-f]{8}$/i.test(raw)) {
        return raw.slice(2).toLowerCase();
    }
    if (/^[0-9a-f]{6}$/i.test(raw)) {
        return raw.toLowerCase();
    }
    if (/^[0-9a-f]{3}$/i.test(raw)) {
        return raw
            .split('')
            .map(char => char + char)
            .join('');
    }
    return '000000';
});
const colorValue = computed(() => `#${rgbHex.value}`);
const alphaDec = computed(() => (hasAlpha.value ? parseInt(rawColor.value.slice(0, 2), 16) : 255));

const isMono = computed(() => ['VIEW_RECT', 'TOUCH_RECT', 'POS', 'SIZE', 'CELL_SIZE', 'PADDING'].includes(props.field.key));

function onText(event: Event) {
    emit('update', (event.target as HTMLInputElement).value);
}

function onSelect(event: Event) {
    emit('update', (event.target as HTMLSelectElement).value);
}

function onColor(event: Event) {
    const rgb = (event.target as HTMLInputElement).value.replace(/^#/, '').toLowerCase();
    emit('update', hasAlpha.value ? `${alphaDec.value.toString(16).padStart(2, '0')}${rgb}` : rgb);
}

function onAlpha(event: Event) {
    const value = Math.max(0, Math.min(255, Number((event.target as HTMLInputElement).value) || 0));
    emit('update', `${value.toString(16).padStart(2, '0')}${rgbHex.value}`);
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
                <div class="field-stack grow">
                    <div class="field-inline">
                        <input
                            class="input mono"
                            :value="value"
                            :disabled="disabled"
                            placeholder="ffffff 或 cc383d4d"
                            @change="onText"
                        />
                        <input
                            class="color-input"
                            type="color"
                            :value="colorValue"
                            :disabled="disabled"
                            @change="onColor"
                        />
                    </div>
                    <div v-if="hasAlpha" class="alpha-row">
                        <input
                            class="alpha-range"
                            type="range"
                            min="0"
                            max="255"
                            :value="alphaDec"
                            :disabled="disabled"
                            @input="onAlpha"
                        />
                        <span class="alpha-value mono">α {{ alphaDec }}</span>
                    </div>
                </div>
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
