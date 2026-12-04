<script setup lang="ts">
import { exportZip, setMode, state } from '../core/state';
import type { Mode } from '../core/types';

const modes: { value: Mode; label: string }[] = [
    { value: 'key', label: '按键' },
    { value: 'icon', label: '图标' },
    { value: 'multi', label: '多键' },
    { value: 'list', label: '列表' },
    { value: 'cand', label: '候选框' },
];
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

        <div class="tabs">
            <button
                v-for="mode in modes"
                :key="mode.value"
                class="tab"
                :class="{ active: state.op.mode === mode.value }"
                @click="setMode(mode.value)"
            >
                {{ mode.label }}
            </button>
        </div>

        <div class="top-status">
            <span v-if="state.building" class="spinner" />
            <span class="status-dot" :class="{ busy: state.building, error: !!state.error }" />
            <span class="status-text">{{ state.building ? '解析中' : state.error ? '加载失败' : '已就绪' }}</span>
            <button class="btn btn-sm panel-toggle" :class="{ active: state.ui.left }" @click="state.ui.left = !state.ui.left">
                文件
            </button>
            <button class="btn btn-sm panel-toggle" :class="{ active: state.ui.right }" @click="state.ui.right = !state.ui.right">
                属性
            </button>
            <button class="btn btn-sm export-btn" @click="exportZip">导出 ZIP</button>
        </div>
    </header>
</template>
