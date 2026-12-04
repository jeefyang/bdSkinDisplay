<script setup lang="ts">
import LayerView from './LayerView.vue';
import { addHistory, selectIcon, selectKey, state } from '../core/state';
import type { RenderModel } from '../core/types';

const props = defineProps<{ model: RenderModel }>();

function boxStyle(x: number, y: number, w: number, h: number) {
    return {
        left: `${x}px`,
        top: `${y}px`,
        width: `${w}px`,
        height: `${h}px`,
    };
}

function isSelectedKey(name: string) {
    return state.op.mode === 'key' && state.op.selectedKey === name;
}

function isMultiKey(name: string) {
    return state.op.mode === 'multi' && state.op.multiKeys.includes(name);
}

function onKeyClick(name: string) {
    if (state.op.mode === 'key' || state.op.mode === 'multi') {
        selectKey(name);
    } else {
        addHistory(name, 'key');
    }
}

function onIconClick(name: string) {
    if (state.op.mode === 'icon') {
        selectIcon(name);
    } else {
        addHistory(name, 'icon');
    }
}
</script>

<template>
    <div class="phone" :style="{ width: `${model.width}px`, height: `${model.height}px` }">
        <div class="cand-area" :style="{ height: `${model.candH}px` }">
            <div
                v-if="model.candH > 0"
                class="candbox hoverable"
                :style="{
                    left: `${model.candX}px`,
                    width: `${model.candW}px`,
                    height: `${model.candH}px`,
                }"
            >
                <LayerView v-for="(layer, i) in model.candLayers" :key="`cand-${i}`" :layer="layer" />
                <div
                    v-for="icon in model.icons"
                    :key="icon.name"
                    class="iconbox"
                    :style="boxStyle(icon.x, icon.y, icon.w, icon.h)"
                    @click.stop="onIconClick(icon.name)"
                >
                    <LayerView v-for="(layer, i) in icon.layers" :key="`icon-${i}`" :layer="layer" />
                    <div v-if="state.op.mode === 'icon' && state.op.selectedIcon === icon.name" class="sel-ring" />
                </div>
            </div>
        </div>

        <div class="board" :style="{ width: `${model.panelW}px`, height: `${model.panelH}px` }">
            <LayerView v-for="(layer, i) in model.panel" :key="`panel-${i}`" :layer="layer" />

            <div
                v-for="(cell, i) in model.cells"
                :key="`cell-${i}`"
                class="cellbox hoverable"
                :style="boxStyle(cell.x, cell.y, cell.w, cell.h)"
            >
                <LayerView v-for="(layer, li) in cell.layers" :key="`cell-layer-${li}`" :layer="layer" />
            </div>

            <div
                v-for="key in model.keys"
                :key="key.name"
                class="keybox hoverable"
                :style="boxStyle(key.x, key.y, key.w, key.h)"
                @click.stop="onKeyClick(key.name)"
            >
                <LayerView v-for="(layer, i) in key.layers" :key="`key-layer-${i}`" :layer="layer" />
                <div v-if="isSelectedKey(key.name)" class="sel-ring" />
                <div
                    v-else-if="isMultiKey(key.name)"
                    class="multi-ring"
                    :style="{ borderColor: state.op.highlightColor }"
                />
            </div>
        </div>
    </div>
</template>
