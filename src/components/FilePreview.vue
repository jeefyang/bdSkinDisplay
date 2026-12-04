<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { classifyFile, mimeOf } from '../core/codec';
import { basename } from '../core/paths';
import { state } from '../core/state';
import * as vfs from '../core/vfs';

const url = ref('');
const text = ref('');
const loading = ref(false);
const failed = ref('');
const imageW = ref(0);
const imageH = ref(0);

const path = computed(() => state.activePath);
const kind = computed(() => classifyFile(path.value));
const file = computed(() => state.files.find(item => item.path === path.value) ?? null);
const name = computed(() => basename(path.value));

function formatSize(bytes: number): string {
    if (!bytes) {
        return '0 B';
    }
    const units = ['B', 'KB', 'MB', 'GB'];
    let value = bytes;
    let index = 0;
    while (value >= 1024 && index < units.length - 1) {
        value /= 1024;
        index += 1;
    }
    return `${value.toFixed(value >= 10 || index === 0 ? 0 : 1)} ${units[index]}`;
}

async function load() {
    loading.value = true;
    failed.value = '';
    url.value = '';
    text.value = '';
    imageW.value = 0;
    imageH.value = 0;
    try {
        if (kind.value === 'image' || kind.value === 'audio') {
            url.value = (await vfs.assetUrl(path.value, state.variant)) ?? '';
            if (!url.value) {
                failed.value = '找不到这个文件';
            }
        } else if (kind.value === 'text' || kind.value === 'ini') {
            text.value = (await vfs.readText(path.value, state.variant)) ?? '';
        }
    } catch (err) {
        failed.value = err instanceof Error ? err.message : String(err);
    } finally {
        loading.value = false;
    }
}

watch(
    [() => state.activePath, () => state.variant, () => state.meta?.assetRevision],
    load,
    { immediate: true },
);

function onImageLoad(event: Event) {
    const img = event.target as HTMLImageElement;
    imageW.value = img.naturalWidth;
    imageH.value = img.naturalHeight;
}
</script>

<template>
    <div class="stack">
        <div class="preview-head">
            <span class="mono">{{ name }}</span>
            <span class="chip">{{ kind }}</span>
            <span v-if="file" class="hint">{{ formatSize(file.size) }} · {{ mimeOf(path) }}</span>
        </div>

        <div v-if="loading" class="inspector-empty">读取中…</div>
        <div v-else-if="failed" class="inspector-empty">{{ failed }}</div>

        <template v-else-if="kind === 'image'">
            <div class="image-preview">
                <img :src="url" alt="" @load="onImageLoad" />
            </div>
            <div v-if="imageW" class="hint">{{ imageW }} × {{ imageH }} px</div>
        </template>

        <template v-else-if="kind === 'audio'">
            <audio :src="url" controls style="width: 100%" />
            <p class="hint">音频文件只读预览，不会写入数据库的修改副本。</p>
        </template>

        <template v-else-if="kind === 'text' || kind === 'ini'">
            <pre class="preview-text">{{ text }}</pre>
        </template>

        <template v-else>
            <div class="inspector-empty">
                二进制文件，无法预览。<br />
                可以使用上方的「下载」按钮保存。
            </div>
        </template>
    </div>
</template>
