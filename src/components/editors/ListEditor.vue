<script setup lang="ts">
import { computed } from 'vue';
import { createListSection, setField, state } from '../../core/state';
import { LIST_FIELDS } from '../../core/fields';
import type { DocName } from '../../core/types';
import FieldRow from '../FieldRow.vue';

const section = computed(() => state.docs.board.LIST ?? state.docs.gen.LIST ?? null);
const owner = computed<DocName>(() => (state.docs.board.LIST ? 'board' : 'gen'));

function update(key: string, value: string) {
    setField(owner.value, 'LIST', key, value);
}

async function createList() {
    await createListSection();
}
</script>

<template>
    <div class="stack">
        <div class="target-row">
            <span class="target-key">[LIST]</span>
            <span class="hint">列表背景与滚动条样式只做数据编辑，预览目前只绘制单元格。</span>
        </div>

        <template v-if="section">
            <FieldRow
                v-for="field in LIST_FIELDS"
                :key="field.key"
                :field="field"
                :value="section[field.key] ?? ''"
                @update="value => update(field.key, value)"
            />
        </template>
        <div v-else class="inspector-empty">
            当前键盘表和 gen.ini 都没有 <span class="mono">[LIST]</span> 段。<br />
            可以创建一个最小可用的列表配置。
            <div style="margin-top: 12px">
                <button class="btn btn-primary btn-sm" @click="createList">创建 [LIST] 段</button>
            </div>
        </div>
    </div>
</template>
