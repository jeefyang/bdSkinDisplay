<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { classifyFile } from '../core/codec';
import { setMode, navBack, state } from '../core/state';
import FileActionBar from './FileActionBar.vue';
import KeyEditor from './editors/KeyEditor.vue';
import IconEditor from './editors/IconEditor.vue';
import ListEditor from './editors/ListEditor.vue';
import CandEditor from './editors/CandEditor.vue';
import MultiKeyEditor from './editors/MultiKeyEditor.vue';
import IniFileEditor from './IniFileEditor.vue';
import FilePreview from './FilePreview.vue';
import StyleListEditor from './StyleListEditor.vue';
import OffsetListEditor from './OffsetListEditor.vue';

const candTab = ref<'icon' | 'cand'>('icon');

const path = computed(() => state.activePath);
const fileKind = computed(() => (path.value ? classifyFile(path.value) : 'binary'));
const isBoard = computed(() => !!path.value && path.value === state.roles?.board);
const isCand = computed(() => !!path.value && path.value === state.roles?.cand);
const isCss = computed(() => !!path.value && path.value === state.roles?.css);
const isGen = computed(() => !!path.value && path.value === state.roles?.gen);
const hasSpecial = computed(() => isBoard.value || isCand.value || isCss.value || isGen.value);
const editMode = ref<'special' | 'fields'>('special');

watch(
    () => state.activePath,
    () => {
        editMode.value = 'special';
    },
);

const boardMode = computed<'key' | 'list' | 'multi'>(() =>
    state.op.mode === 'list' || state.op.mode === 'multi' ? state.op.mode : 'key',
);

const title = computed(() => {
    if (!state.meta) {
        return '未加载皮肤';
    }
    if (isBoard.value) {
        return { key: '按键检查器', list: '列表配置', multi: '多键编辑' }[boardMode.value];
    }
    if (isCand.value) {
        return '图标检查器';
    }
    if (isCss.value) {
        return '样式表';
    }
    if (isGen.value) {
        return '偏移配置';
    }
    if (fileKind.value === 'image') {
        return '图片预览';
    }
    if (fileKind.value === 'audio') {
        return '音频预览';
    }
    if (fileKind.value === 'ini') {
        return '文件编辑';
    }
    if (fileKind.value === 'text') {
        return '文本预览';
    }
    return '文件信息';
});

const subtitle = computed(() => path.value || '未选择文件');
</script>

<template>
    <div v-if="!state.meta" class="inspector-empty">
        先导入一个皮肤包，再从左侧文件树里选文件。
    </div>

    <template v-else>
        <div class="inspector-head">
            <button
                v-if="state.navStack.length"
                class="btn btn-sm btn-ghost nav-back"
                title="返回上一跳（Alt+←）"
                @click="navBack"
            >
                ←
            </button>
            <span class="inspector-title">{{ title }}</span>
            <span class="inspector-sub" :title="subtitle">{{ subtitle }}</span>
        </div>

        <div v-if="state.variant === 'original'" class="banner">
            正在查看原始版本。开始编辑会自动切换到修改副本。
        </div>

        <FileActionBar v-if="path" :path="path" />

        <section class="card">
            <div class="card-body" style="padding-bottom: 0">
                <div v-if="fileKind === 'ini' && hasSpecial" class="seg-row" style="margin-bottom: 10px">
                    <button class="seg" :class="{ active: editMode === 'special' }" @click="editMode = 'special'">
                        专用编辑
                    </button>
                    <button class="seg" :class="{ active: editMode === 'fields' }" @click="editMode = 'fields'">
                        全部字段
                    </button>
                </div>
                <div v-if="isBoard && editMode === 'special'" class="seg-row" style="margin-bottom: 10px">
                    <button class="seg" :class="{ active: boardMode === 'key' }" @click="setMode('key')">按键</button>
                    <button class="seg" :class="{ active: boardMode === 'list' }" @click="setMode('list')">列表</button>
                    <button class="seg" :class="{ active: boardMode === 'multi' }" @click="setMode('multi')">多键</button>
                </div>
            </div>
            <div class="card-body">
                <IniFileEditor v-if="fileKind === 'ini' && (!hasSpecial || editMode === 'fields')" />
                <template v-else-if="isBoard">
                    <KeyEditor v-if="boardMode === 'key'" />
                    <ListEditor v-else-if="boardMode === 'list'" />
                    <MultiKeyEditor v-else />
                </template>
                <template v-else-if="isCand">
                    <div class="seg-row" style="margin-bottom: 10px">
                        <button class="seg" :class="{ active: candTab === 'icon' }" @click="candTab = 'icon'">图标</button>
                        <button class="seg" :class="{ active: candTab === 'cand' }" @click="candTab = 'cand'">候选栏配置</button>
                    </div>
                    <IconEditor v-if="candTab === 'icon'" />
                    <CandEditor v-else />
                </template>
                <StyleListEditor v-else-if="isCss" />
                <OffsetListEditor v-else-if="isGen" />
                <FilePreview v-else />
            </div>
        </section>
    </template>
</template>
