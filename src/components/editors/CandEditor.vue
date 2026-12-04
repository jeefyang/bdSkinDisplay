<script setup lang="ts">
import { computed } from 'vue';
import { setField, state } from '../../core/state';
import { CAND_FIELDS } from '../../core/fields';
import FieldRow from '../FieldRow.vue';

const section = computed(() => state.docs.cand.CAND ?? null);
const layoutName = computed(() => state.docs.board.CAND?.LAYOUT_NAME ?? '');
const viewRect = computed(() => state.docs.board.CAND?.VIEW_RECT ?? '');

function update(key: string, value: string) {
    setField('cand', 'CAND', key, value);
}
</script>

<template>
    <div class="stack">
        <div class="target-row">
            <span class="target-key">[CAND]</span>
            <span v-if="layoutName" class="chip">{{ layoutName }}.cnd</span>
            <span v-if="viewRect" class="hint mono">{{ viewRect }}</span>
        </div>

        <template v-if="section">
            <FieldRow
                v-for="field in CAND_FIELDS"
                :key="field.key"
                :field="field"
                :value="section[field.key] ?? ''"
                @update="value => update(field.key, value)"
            />
        </template>
        <div v-else class="inspector-empty">
            键盘表里的 <span class="mono">[CAND].LAYOUT_NAME</span> 没有指向可读取的 .cnd 文件。<br />
            检查键盘表的 LAYOUT_NAME，或在文件树里选择候选框文件。
        </div>
    </div>
</template>
