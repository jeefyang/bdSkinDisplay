<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { classifyFile, mimeOf } from '../core/codec';
import { iniToJson } from '../core/ini';
import { basename } from '../core/paths';
import { seekStyle, state } from '../core/state';
import * as vfs from '../core/vfs';

interface Slice {
    index: string;
    x: number;
    y: number;
    w: number;
    h: number;
}

const url = ref('');
const text = ref('');
const loading = ref(false);
const failed = ref('');
const imageW = ref(0);
const imageH = ref(0);
const slices = ref<Slice[]>([]);

const path = computed(() => state.activePath);
const kind = computed(() => classifyFile(path.value));
const file = computed(() => state.files.find(item => item.path === path.value) ?? null);
const name = computed(() => basename(path.value));

const imageBase = computed(() => name.value.replace(/\.png$/i, ''));
const imageRefs = computed(() => (kind.value === 'image' ? (state.refs.images[imageBase.value] ?? []) : []));
const focusedIndex = computed(() => {
    const focus = state.focusSlice;
    if (!focus || kind.value !== 'image') {
        return '';
    }
    return focus.name.toLowerCase() === imageBase.value.toLowerCase() ? focus.index : '';
});

function sliceStyle(slice: Slice) {
    if (!imageW.value || !imageH.value) {
        return {};
    }
    return {
        left: `${(slice.x / imageW.value) * 100}%`,
        top: `${(slice.y / imageH.value) * 100}%`,
        width: `${(slice.w / imageW.value) * 100}%`,
        height: `${(slice.h / imageH.value) * 100}%`,
    };
}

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
    slices.value = [];
    try {
        if (kind.value === 'image' || kind.value === 'audio') {
            url.value = (await vfs.assetUrl(path.value, state.variant)) ?? '';
            if (!url.value) {
                failed.value = '找不到这个文件';
            }
            if (kind.value === 'image') {
                const tilText = await vfs.readText(path.value.replace(/\.png$/i, '.til'), state.variant);
                if (tilText) {
                    const til = iniToJson(tilText);
                    slices.value = Object.keys(til)
                        .filter(key => /^IMG\d+$/.test(key))
                        .map(key => {
                            const rect = String(til[key].SOURCE_RECT ?? '')
                                .split(',')
                                .map(Number);
                            return { index: key.replace(/^IMG/, ''), x: rect[0], y: rect[1], w: rect[2], h: rect[3] };
                        })
                        .filter(slice => [slice.x, slice.y, slice.w, slice.h].every(Number.isFinite));
                }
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
                <div class="image-stage">
                    <img :src="url" alt="" @load="onImageLoad" />
                    <span
                        v-for="slice in slices"
                        :key="slice.index"
                        class="slice-box"
                        :class="{ focus: focusedIndex === slice.index }"
                        :style="sliceStyle(slice)"
                        :title="`IMG${slice.index}`"
                    />
                </div>
            </div>
            <div v-if="imageW" class="hint">
                {{ imageW }} × {{ imageH }} px · {{ slices.length }} 个切片<span v-if="focusedIndex">
                    · 已定位 IMG{{ focusedIndex }}</span
                >
            </div>
            <div v-if="imageRefs.length" class="image-refs">
                <div class="preview-head">
                    <span class="mono">被样式引用</span>
                    <span class="chip">{{ imageRefs.length }}</span>
                </div>
                <div class="chips">
                    <button
                        v-for="(ref, index) in imageRefs"
                        :key="`${ref.style}-${index}`"
                        class="chip"
                        :title="`跳转到 STYLE${ref.style}`"
                        @click="seekStyle(ref.style)"
                    >
                        STYLE{{ ref.style }}<span class="image-ref-slice">·IMG{{ ref.index }}</span>
                    </button>
                </div>
            </div>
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
