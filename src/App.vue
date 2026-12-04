<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import AppHeader from './components/AppHeader.vue';
import SkinLibrary from './components/SkinLibrary.vue';
import FileTreePanel from './components/FileTreePanel.vue';
import SettingsPanel from './components/SettingsPanel.vue';
import PreviewStage from './components/PreviewStage.vue';
import Inspector from './components/Inspector.vue';
import PickerDialog from './components/PickerDialog.vue';
import ImportConflictDialog from './components/ImportConflictDialog.vue';
import HealthDialog from './components/HealthDialog.vue';
import { importFiles, init, state } from './core/state';

const dragging = ref(false);
let dragDepth = 0;

function hasFiles(event: DragEvent): boolean {
    return Array.from(event.dataTransfer?.types ?? []).includes('Files');
}

function onDragEnter(event: DragEvent) {
    if (!hasFiles(event)) {
        return;
    }
    event.preventDefault();
    dragDepth += 1;
    dragging.value = true;
}

function onDragOver(event: DragEvent) {
    if (!hasFiles(event)) {
        return;
    }
    event.preventDefault();
    if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'copy';
    }
}

function onDragLeave(event: DragEvent) {
    if (!hasFiles(event)) {
        return;
    }
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) {
        dragging.value = false;
    }
}

function onDrop(event: DragEvent) {
    if (!hasFiles(event)) {
        return;
    }
    event.preventDefault();
    dragDepth = 0;
    dragging.value = false;
    if (event.dataTransfer?.files?.length) {
        void importFiles(event.dataTransfer.files);
    }
}

function onWindowDragEnd() {
    dragDepth = 0;
    dragging.value = false;
}

onMounted(() => {
    if (window.innerWidth < 1120) {
        state.ui.left = false;
        state.ui.right = false;
    } else if (window.innerWidth < 1380) {
        state.ui.right = false;
    }
    window.addEventListener('dragend', onWindowDragEnd);
    void init();
});

onBeforeUnmount(() => {
    window.removeEventListener('dragend', onWindowDragEnd);
});
</script>

<template>
    <div
        class="app"
        :class="{ 'hide-left': !state.ui.left, 'hide-right': !state.ui.right }"
        @dragenter="onDragEnter"
        @dragover="onDragOver"
        @dragleave="onDragLeave"
        @drop="onDrop"
    >
        <AppHeader />

        <div class="workspace">
            <aside v-show="state.ui.left" class="sidebar left">
                <SkinLibrary />
                <FileTreePanel />
                <SettingsPanel />
            </aside>

            <main class="stage-wrap">
                <PreviewStage />
            </main>

            <aside v-show="state.ui.right" class="sidebar right">
                <Inspector />
            </aside>
        </div>

        <div v-if="dragging" class="drop-overlay">
            <div class="drop-overlay-box">
                <div class="drop-overlay-title">{{ state.importing ? '正在导入皮肤包…' : '松开导入皮肤包' }}</div>
                <div class="drop-overlay-sub">支持 .bds / .zip，同名皮肤会提示覆盖或重命名</div>
                <div v-if="state.importing" class="import-progress">
                    <div class="import-bar" :style="{ width: `${Math.max(4, state.importProgress)}%` }" />
                    <span>{{ Math.round(state.importProgress) }}%</span>
                </div>
            </div>
        </div>

        <PickerDialog v-if="state.picker" />
        <HealthDialog v-if="state.health.open" />
        <ImportConflictDialog />

        <div v-if="state.toast" class="toast" :class="state.toast.kind">
            {{ state.toast.text }}
        </div>
    </div>
</template>
