<script setup lang="ts">
import { computed } from 'vue';
import { state } from '../core/state';
import KeyEditor from './editors/KeyEditor.vue';
import IconEditor from './editors/IconEditor.vue';
import ListEditor from './editors/ListEditor.vue';
import CandEditor from './editors/CandEditor.vue';
import MultiKeyEditor from './editors/MultiKeyEditor.vue';

const titles = {
    key: '按键检查器',
    icon: '图标检查器',
    multi: '多键编辑',
    list: '列表配置',
    cand: '候选栏配置',
};

const title = computed(() => titles[state.op.mode]);
const subtitle = computed(() => {
    const parts = [state.op.boardName || '未加载'];
    if (state.op.isStatus && state.op.curStatus) {
        parts.push(state.op.curStatus);
    }
    return parts.join(' · ');
});
</script>

<template>
    <div class="inspector-head">
        <span class="inspector-title">{{ title }}</span>
        <span class="inspector-sub">{{ subtitle }}</span>
    </div>

    <section class="card">
        <div class="card-body">
            <KeyEditor v-if="state.op.mode === 'key'" />
            <IconEditor v-else-if="state.op.mode === 'icon'" />
            <ListEditor v-else-if="state.op.mode === 'list'" />
            <CandEditor v-else-if="state.op.mode === 'cand'" />
            <MultiKeyEditor v-else />
        </div>
    </section>
</template>
