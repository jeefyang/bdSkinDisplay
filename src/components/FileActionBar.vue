<script setup lang="ts">
import { computed } from 'vue';
import { basename } from '../core/paths';
import { copyPathText, downloadPath, overwriteOriginal, restoreFile, state } from '../core/state';

const props = defineProps<{ path: string }>();

const dirty = computed(() => !!state.dirtyPaths[props.path]);
const file = computed(() => state.files.find(item => item.path === props.path) ?? null);
const isText = computed(() => file.value?.kind === 'text');
const name = computed(() => basename(props.path));
</script>

<template>
    <div class="file-action-bar">
        <div class="file-action-head">
            <span class="file-path" :title="path">{{ name }}</span>
            <span class="chip" :class="{ dirty }">{{ dirty ? '已修改' : '未修改' }}</span>
        </div>
        <div class="file-action-buttons">
            <button v-if="dirty" class="btn btn-sm" @click="restoreFile(path)">恢复原始</button>
            <button v-if="dirty" class="btn btn-sm" @click="overwriteOriginal(path)">覆盖原始</button>
            <button v-if="isText" class="btn btn-sm btn-ghost" @click="copyPathText(path)">复制</button>
            <button class="btn btn-sm btn-ghost" @click="downloadPath(path)">下载</button>
        </div>
    </div>
</template>
