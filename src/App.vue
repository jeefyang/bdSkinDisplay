<script setup lang="ts">
import { onMounted } from 'vue';
import AppHeader from './components/AppHeader.vue';
import FilePanel from './components/FilePanel.vue';
import SettingsPanel from './components/SettingsPanel.vue';
import PreviewStage from './components/PreviewStage.vue';
import Inspector from './components/Inspector.vue';
import PickerDialog from './components/PickerDialog.vue';
import { init, state } from './core/state';

onMounted(() => {
    if (window.innerWidth < 1120) {
        state.ui.left = false;
        state.ui.right = false;
    } else if (window.innerWidth < 1380) {
        state.ui.right = false;
    }
    void init();
});
</script>

<template>
    <div
        class="app"
        :class="{ 'hide-left': !state.ui.left, 'hide-right': !state.ui.right }"
    >
        <AppHeader />

        <div class="workspace">
            <aside v-show="state.ui.left" class="sidebar left">
                <FilePanel />
                <SettingsPanel />
            </aside>

            <main class="stage-wrap">
                <PreviewStage />
            </main>

            <aside v-show="state.ui.right" class="sidebar right">
                <Inspector />
            </aside>
        </div>

        <PickerDialog v-if="state.picker" />

        <div v-if="state.toast" class="toast" :class="state.toast.kind">
            {{ state.toast.text }}
        </div>
    </div>
</template>
