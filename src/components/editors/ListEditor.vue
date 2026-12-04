<script setup lang="ts">
import { computed } from 'vue';
import { persistDoc, rebuildView, setField, state } from '../../core/state';
import { LIST_FIELDS } from '../../core/fields';
import FieldRow from '../FieldRow.vue';

const section = computed(() => state.docs.board.LIST ?? null);

function update(key: string, value: string) {
    setField('board', 'LIST', key, value);
}

async function createList() {
    state.docs.board.LIST = {
        CELL_STYLE: '',
        CELL_SIZE: '144,102',
        POS: '0,0',
        TYPE: '0',
        LIST_NUM: '5',
        LIST_ORDER: '0',
        NAMES: '， 。 ？ ！',
        PADDING: '0,0,0,0',
    };
    persistDoc('board');
    await rebuildView();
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
            当前键盘表没有 <span class="mono">[LIST]</span> 段。<br />
            可以创建一个最小可用的列表配置。
            <div style="margin-top: 12px">
                <button class="btn btn-primary btn-sm" @click="createList">创建 [LIST] 段</button>
            </div>
        </div>
    </div>
</template>
