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

const presets = [
    { key: '375x800', label: '375×800', w: 375, h: 800 },
    { key: '1080x1920', label: '1080×1920', w: 1080, h: 1920 },
    { key: '1080x2340', label: '1080×2340', w: 1080, h: 2340 },
    { key: '1170x2532', label: '1170×2532', w: 1170, h: 2532 },
    { key: '1440x3200', label: '1440×3200', w: 1440, h: 3200 },
];

const deviceSize = computed(() =>
    state.op.deviceLand
        ? { w: state.op.deviceH, h: state.op.deviceW }
        : { w: state.op.deviceW, h: state.op.deviceH },
);

/**
 * 工具书第 7 页的面板框架表：键盘面板宽度始终等于屏幕宽，
 * 高度按屏幕高度的固定比例（port 约 37%，land 约 53%）。
 */
const PANEL_RATIOS = [
    { max: 320, port: 208 / 480, land: 175 / 320 },
    { max: 480, port: 312 / 800, land: 245 / 480 },
    { max: 720, port: 437 / 1280, land: 392 / 720 },
    { max: 1080, port: 707 / 1920, land: 570 / 1080 },
    { max: 1440, port: 936 / 2560, land: 760 / 1440 },
    { max: Infinity, port: 1414 / 3840, land: 1140 / 2160 },
];

const panelRatio = computed(() => {
    const portraitW = Math.min(state.op.deviceW, state.op.deviceH);
    const row = PANEL_RATIOS.find(item => portraitW <= item.max) ?? PANEL_RATIOS[PANEL_RATIOS.length - 1];
    return state.op.deviceLand ? row.land : row.port;
});

const presetValue = computed(
    () => presets.find(preset => preset.w === state.op.deviceW && preset.h === state.op.deviceH)?.key ?? 'custom',
);

const deviceHeight = computed(() => {
    const view = state.view;
    if (!view) {
        return 0;
    }
    if (!state.op.deviceFrame) {
        return view.height;
    }
    const ratio = deviceSize.value.w > 0 ? deviceSize.value.h / deviceSize.value.w : 0;
    return Math.max(1, Math.round(view.width * ratio));
});

const keyboardStretch = computed(() => {
    const view = state.view;
    if (!view || !state.op.deviceFrame || !view.height) {
        return 1;
    }
    return (deviceHeight.value * panelRatio.value) / view.height;
});

const keyboardStyle = computed(() => {
    const view = state.view;
    if (!view) {
        return {};
    }
    const stretch = keyboardStretch.value;
    const uniform = Math.min(1, stretch);
    const textY = stretch > 0 ? uniform / stretch : 1;
    return {
        width: `${view.width}px`,
        height: `${view.height}px`,
        transform: `translateX(-50%) scaleY(${stretch})`,
        '--text-sx': `${uniform}`,
        '--text-sy': `${textY}`,
    };
});

const viewportSize = computed(() => {
    const view = state.view;
    if (!view) {
        return { w: 0, h: 0 };
    }
    return { w: view.width, h: state.op.deviceFrame ? deviceHeight.value : view.height };
});

const deviceStyle = computed(() => {
    const view = state.view;
    if (!view) {
        return {};
    }
    return {
        height: `${deviceHeight.value}px`,
        borderRadius: `${Math.round(view.width * (state.op.deviceLand ? 0.04 : 0.055))}px`,
        '--phone-bezel': `${Math.max(6, Math.round(view.width * 0.016))}px`,
    };
});

const deviceOpen = ref(false);

const fitZoom = computed(() => {
    if (!stageSize.w || !stageSize.h || !viewportSize.value.w) {
        return 1;
    }
    const margin = state.op.deviceFrame ? 170 : 96;
    const z = Math.min((stageSize.w - 96) / viewportSize.value.w, (stageSize.h - margin) / viewportSize.value.h);
    return clamp(z, 0.05, 1.5);
});

const zoom = computed(() => {
    if (state.op.zoom > 0) {
        return clamp(state.op.zoom, 0.05, 4);
    }
    return clamp(fitZoom.value, 0.05, 4);
});

const zoomPercent = computed(() => Math.round(zoom.value * 100));

const viewportStyle = computed(() => ({
    width: `${viewportSize.value.w}px`,
    height: `${viewportSize.value.h}px`,
    transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom.value})`,
}));

function toggleDevice() {
    state.op.deviceFrame = !state.op.deviceFrame;
    if (!state.op.deviceFrame) {
        deviceOpen.value = false;
    }
    saveOp();
}

function onDocPointerDown(event: PointerEvent) {
    if (!deviceOpen.value) {
        return;
    }
    const target = event.target as Element | null;
    if (!target?.closest('.device-pop') && !target?.closest('.device-menu-btn')) {
        deviceOpen.value = false;
    }
}

function toggleOrientation() {
    state.op.deviceLand = !state.op.deviceLand;
    saveOp();
}

function applyPreset(event: Event) {
    const key = (event.target as HTMLSelectElement).value;
    const preset = presets.find(item => item.key === key);
    if (!preset) {
        return;
    }
    state.op.deviceW = preset.w;
    state.op.deviceH = preset.h;
    saveOp();
}

function setDeviceSize(axis: 'w' | 'h', event: Event) {
    const value = Number((event.target as HTMLInputElement).value);
    if (!Number.isFinite(value)) {
        return;
    }
    const clamped = Math.round(clamp(value, 320, 7680));
    if (axis === 'w') {
        state.op.deviceW = clamped;
    } else {
        state.op.deviceH = clamped;
    }
    saveOp();
}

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
    window.addEventListener('pointerdown', onDocPointerDown);
});

onBeforeUnmount(() => {
    observer?.disconnect();
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', stopDrag);
    window.removeEventListener('keydown', onKeydown);
    window.removeEventListener('pointerdown', onDocPointerDown);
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
            <div v-if="state.op.deviceFrame" class="device" :style="deviceStyle">
                <div class="device-screen">
                    <div class="device-keyboard" :style="keyboardStyle">
                        <PhonePreview :model="state.view" />
                    </div>
                </div>
                <span v-if="!state.op.deviceLand" class="device-notch" />
            </div>
            <PhonePreview v-else :model="state.view" />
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
            <template v-if="state.view && state.op.deviceFrame">
                <span>{{ deviceSize.w }} × {{ deviceSize.h }}</span>
                <span class="muted">·</span>
                <span>{{ state.op.deviceLand ? '横屏' : '竖屏' }}</span>
                <span class="muted">·</span>
                <span v-if="state.view && state.op.deviceFrame" class="stage-hint">
                    键盘 {{ Math.round(panelRatio * 100) }}% 屏高 ·
                </span>
            </template>
            <span v-if="state.view">{{ state.view.panelW }} × {{ state.view.panelH }}</span>
            <span v-if="state.view" class="muted">·</span>
            <span v-if="state.view">{{ state.view.keys.length }} 个按键</span>
            <span class="muted stage-hint">· Ctrl+滚轮缩放 · 拖拽空白平移</span>
        </div>

        <div class="stage-toolbar">
            <button
                class="btn btn-sm"
                :class="{ active: state.op.deviceFrame }"
                title="模拟手机屏幕与键盘位置"
                @click="toggleDevice"
            >
                手机框
            </button>
            <template v-if="state.op.deviceFrame">
                <button
                    class="btn btn-sm device-menu-btn"
                    :class="{ active: deviceOpen }"
                    title="设置屏幕分辨率"
                    @click.stop="deviceOpen = !deviceOpen"
                >
                    {{ state.op.deviceW }}×{{ state.op.deviceH }}
                </button>
                <button
                    class="btn btn-sm"
                    :title="state.op.deviceLand ? '切换为竖屏' : '切换为横屏'"
                    @click="toggleOrientation"
                >
                    {{ state.op.deviceLand ? '横屏' : '竖屏' }}
                </button>
            </template>
            <span class="toolbar-sep" />
            <button class="btn btn-sm btn-icon" title="缩小" @click="zoomBy(0.85)">−</button>
            <span class="zoom-value">{{ zoomPercent }}%</span>
            <button class="btn btn-sm btn-icon" title="放大" @click="zoomBy(1.15)">+</button>
            <button class="btn btn-sm" title="适应窗口" @click="fit">适应</button>

            <div v-if="deviceOpen && state.op.deviceFrame" class="device-pop" @click.stop>
                <div class="device-pop-head">
                    <span>屏幕分辨率</span>
                    <button class="mini-btn" title="关闭" @click="deviceOpen = false">×</button>
                </div>
                <label class="device-pop-row">
                    <span>预设</span>
                    <select class="input mono" :value="presetValue" @change="applyPreset">
                        <option v-for="preset in presets" :key="preset.key" :value="preset.key">{{ preset.label }}</option>
                        <option value="custom">自定义</option>
                    </select>
                </label>
                <label class="device-pop-row">
                    <span>宽 × 高</span>
                    <input
                        class="input mono device-size"
                        type="number"
                        min="320"
                        max="7680"
                        step="1"
                        :value="state.op.deviceW"
                        title="屏幕宽（像素）"
                        @change="setDeviceSize('w', $event)"
                    />
                    <span class="device-x">×</span>
                    <input
                        class="input mono device-size"
                        type="number"
                        min="320"
                        max="7680"
                        step="1"
                        :value="state.op.deviceH"
                        title="屏幕高（像素）"
                        @change="setDeviceSize('h', $event)"
                    />
                </label>
                <p class="device-pop-hint">
                    分辨率只决定屏幕比例；键盘图片随面板纵向拉伸，文字只做等比缩放：竖屏约占 37% 屏高，横屏约占 53%。
                </p>
            </div>
        </div>
    </div>
</template>
