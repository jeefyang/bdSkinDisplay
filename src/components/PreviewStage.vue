<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import PhonePreview from './PhonePreview.vue';
import { moveKeys, navBack, resizeKeys, saveOp, state } from '../core/state';

const stage = ref<HTMLDivElement | null>(null);
const stageSize = reactive({ w: 0, h: 0 });
const pan = reactive({ x: 0, y: 0 });
const dragging = ref(false);
let dragStart = { x: 0, y: 0, px: 0, py: 0 };
let observer: ResizeObserver | null = null;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const fitZoom = computed(() => {
    const view = state.view;
    if (!view || !stageSize.w || !stageSize.h) {
        return 1;
    }
    const z = Math.min((stageSize.w - 96) / view.width, (stageSize.h - 96) / view.height);
    return clamp(z, 0.05, 1.5);
});

const zoom = computed(() => {
    if (state.op.zoom > 0) {
        return clamp(state.op.zoom, 0.05, 4);
    }
    return clamp(fitZoom.value, 0.05, 4);
});

const zoomPercent = computed(() => Math.round(zoom.value * 100));

const viewportStyle = computed(() => {
    const view = state.view;
    return {
        width: view ? `${view.width}px` : '0px',
        height: view ? `${view.height}px` : '0px',
        transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom.value})`,
    };
});

function setZoom(value: number) {
    state.op.zoom = clamp(value, 0.05, 4);
    saveOp();
}

function zoomBy(factor: number) {
    setZoom(zoom.value * factor);
}

function fit() {
    state.op.zoom = 0;
    pan.x = 0;
    pan.y = 0;
    saveOp();
}

function onWheel(event: WheelEvent) {
    if (!(event.ctrlKey || event.metaKey)) {
        return;
    }
    event.preventDefault();
    zoomBy(event.deltaY < 0 ? 1.1 : 0.9);
}

function onPointerDown(event: PointerEvent) {
    if (event.button !== 0 && event.button !== 1) {
        return;
    }
    if (event.button === 0 && event.target !== stage.value) {
        return;
    }
    if (event.button === 1) {
        event.preventDefault();
    }
    dragging.value = true;
    dragStart = { x: event.clientX, y: event.clientY, px: pan.x, py: pan.y };
}

function onPointerMove(event: PointerEvent) {
    if (!dragging.value) {
        return;
    }
    pan.x = dragStart.px + (event.clientX - dragStart.x);
    pan.y = dragStart.py + (event.clientY - dragStart.y);
}

function stopDrag() {
    dragging.value = false;
}

function isEditableTarget(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null;
    if (!el) {
        return false;
    }
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

function onKeydown(event: KeyboardEvent) {
    if (event.altKey && event.key === 'ArrowLeft') {
        if (state.picker || state.importConflict || state.health?.open) {
            return;
        }
        event.preventDefault();
        void navBack();
        return;
    }
    const arrows = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
    if (!arrows.includes(event.key)) {
        return;
    }
    if (state.picker || state.importConflict || state.health?.open) {
        return;
    }
    if (state.op.mode !== 'key' && state.op.mode !== 'multi') {
        return;
    }
    if (!state.op.selectedKey && !state.op.multiKeys.length) {
        return;
    }
    const targetEl = event.target as HTMLElement | null;
    if (targetEl && targetEl !== document.body && !targetEl.closest('.stage')) {
        return;
    }
    if (isEditableTarget(event.target)) {
        return;
    }
    event.preventDefault();
    const step = event.shiftKey ? 10 : 1;
    const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
    const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
    if (event.ctrlKey || event.metaKey) {
        void resizeKeys(dx, dy);
    } else {
        void moveKeys(dx, dy);
    }
}

onMounted(() => {
    if (stage.value) {
        observer = new ResizeObserver(entries => {
            const rect = entries[0]?.contentRect;
            if (rect) {
                stageSize.w = rect.width;
                stageSize.h = rect.height;
            }
        });
        observer.observe(stage.value);
        const rect = stage.value.getBoundingClientRect();
        stageSize.w = rect.width;
        stageSize.h = rect.height;
    }
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', stopDrag);
    window.addEventListener('keydown', onKeydown);
});

onBeforeUnmount(() => {
    observer?.disconnect();
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', stopDrag);
    window.removeEventListener('keydown', onKeydown);
});
</script>

<template>
    <div
        ref="stage"
        class="stage"
        :class="{ panning: dragging }"
        @wheel="onWheel"
        @pointerdown="onPointerDown"
    >
        <div v-if="state.error && state.view" class="stage-error">{{ state.error }}</div>

        <div v-if="state.view" class="viewport" :style="viewportStyle">
            <PhonePreview :model="state.view" />
        </div>

        <div v-else class="stage-empty">
            <template v-if="state.building">
                <span class="spinner" />
                <div class="title">正在解析皮肤…</div>
                <div class="detail">首次加载会切出所有图片切片，稍等片刻。</div>
            </template>
            <template v-else>
                <div class="title">还没有可预览的皮肤</div>
                <div class="detail">{{ state.error || '把 .bds / .zip 拖进页面，或点击左侧「选择文件」。' }}</div>
            </template>
        </div>

        <div class="stage-info">
            <span v-if="state.view">{{ state.view.panelW }} × {{ state.view.panelH }}</span>
            <span v-if="state.view" class="muted">·</span>
            <span v-if="state.view">{{ state.view.keys.length }} 个按键</span>
            <span class="muted stage-hint">· Ctrl+滚轮缩放 · 拖拽空白平移</span>
        </div>

        <div class="stage-toolbar">
            <button class="btn btn-sm btn-icon" title="缩小" @click="zoomBy(0.85)">−</button>
            <span class="zoom-value">{{ zoomPercent }}%</span>
            <button class="btn btn-sm btn-icon" title="放大" @click="zoomBy(1.15)">+</button>
            <button class="btn btn-sm" title="适应窗口" @click="fit">适应</button>
        </div>
    </div>
</template>
