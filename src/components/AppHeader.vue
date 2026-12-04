<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { exportCurrentFile, exportVariant, openHealth, setTheme, setVariant, state } from '../core/state';
import type { Variant } from '../core/types';

const menuOpen = ref(false);
const dirtyCount = computed(() => Object.keys(state.dirtyPaths).length);
const errorCount = computed(() => state.health.issues.filter(issue => issue.level === 'error').length);
const themeLabel = computed(() => ({ auto: '自动', light: '浅色', dark: '深色' })[state.op.theme]);

function cycleTheme() {
    const order = ['auto', 'light', 'dark'] as const;
    const index = order.indexOf(state.op.theme);
    setTheme(order[(index + 1) % order.length]);
}

function closeMenu(event: MouseEvent) {
    if (!(event.target as HTMLElement).closest('.export-menu')) {
        menuOpen.value = false;
    }
}

onMounted(() => document.addEventListener('click', closeMenu));
onBeforeUnmount(() => document.removeEventListener('click', closeMenu));

async function changeVariant(variant: Variant) {
    await setVariant(variant);
}

function doExport(variant: Variant) {
    menuOpen.value = false;
    void exportVariant(variant);
}

function doExportFile() {
    menuOpen.value = false;
    void exportCurrentFile();
}
</script>

<template>
    <header class="topbar">
        <div class="brand">
            <div class="brand-mark" />
            <div>
                <div class="brand-title">百度输入法皮肤改造器</div>
                <div class="brand-sub">Skin Workbench · 左手布局</div>
            </div>
        </div>

        <div v-if="state.meta" class="header-skin">
            <span class="header-skin-name" :title="state.meta.name">{{ state.meta.name }}</span>
            <span v-if="dirtyCount" class="chip dirty">{{ dirtyCount }} 处修改</span>
        </div>

        <div class="top-status">
            <span v-if="state.building" class="spinner" />
            <span class="status-dot" :class="{ busy: state.building, error: !!state.error }" />
            <span class="status-text">{{ state.building ? '解析中' : state.error ? '加载失败' : '已就绪' }}</span>

            <div v-if="state.meta" class="seg-row">
                <button class="seg" :class="{ active: state.variant === 'working' }" @click="changeVariant('working')">
                    修改后
                </button>
                <button class="seg" :class="{ active: state.variant === 'original' }" @click="changeVariant('original')">
                    原始
                </button>
            </div>

            <div v-if="state.meta" class="export-menu">
                <button class="btn btn-sm export-btn" @click.stop="menuOpen = !menuOpen">导出 ▾</button>
                <div v-if="menuOpen" class="menu-pop">
                    <button class="menu-item" @click="doExport('working')">导出修改包</button>
                    <button class="menu-item" @click="doExport('original')">导出原始包</button>
                    <button class="menu-item" @click="doExportFile">导出当前文件</button>
                </div>
            </div>

            <button
                v-if="state.meta"
                class="btn btn-sm panel-toggle"
                :class="{ 'has-error': errorCount > 0 }"
                :title="errorCount ? `有 ${errorCount} 个错误` : '检查皮肤规范'"
                @click="openHealth"
            >
                体检{{ errorCount ? ` ${errorCount}` : '' }}
            </button>

            <button
                class="btn btn-sm panel-toggle theme-toggle"
                :title="`界面主题：${themeLabel}（点击切换 自动 / 浅色 / 深色）`"
                @click="cycleTheme"
            >
                {{ themeLabel }}
            </button>

            <button class="btn btn-sm panel-toggle" :class="{ active: state.ui.left }" @click="state.ui.left = !state.ui.left">
                文件
            </button>
            <button class="btn btn-sm panel-toggle" :class="{ active: state.ui.right }" @click="state.ui.right = !state.ui.right">
                属性
            </button>
        </div>
    </header>
</template>

<style scoped>
.panel-toggle.has-error {
    color: var(--danger);
    border-color: rgba(248, 113, 113, 0.4);
    background: var(--danger-soft);
}
</style>
