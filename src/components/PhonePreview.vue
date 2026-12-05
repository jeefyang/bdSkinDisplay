<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import LayerView from './LayerView.vue';
import { addHistory, moveKeys, selectIcon, selectKey, setKeyRect, state } from '../core/state';
import type { RenderKey, RenderModel } from '../core/types';

const props = defineProps<{ model: RenderModel }>();

const phone = ref<HTMLDivElement | null>(null);
const drag = ref<{ names: string[]; dx: number; dy: number } | null>(null);
const resizeRect = ref<{ name: string; rect: [number, number, number, number] } | null>(null);

type Rect = [number, number, number, number];

type Session =
    | {
          kind: 'drag';
          name: string;
          names: string[];
          wasSelected: boolean;
          startX: number;
          startY: number;
          scale: number;
          moved: boolean;
      }
    | {
          kind: 'resize';
          name: string;
          edge: string;
          startX: number;
          startY: number;
          scale: number;
          from: Rect;
          cur: Rect;
      };

let session: Session | null = null;

const edges = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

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

const keyMode = computed(() => state.op.mode === 'key' || state.op.mode === 'multi');

const canDrag = computed(() => keyMode.value && state.op.dragKeys);

const aboveH = computed(() => Math.max(0, props.model.height - props.model.panelH));
const candTop = computed(() => (props.model.candInside ? aboveH.value + props.model.candY : props.model.candY));
const listTop = computed(() => (props.model.listAbove ? props.model.listY : aboveH.value + props.model.listY));

function zoomScale(): number {
    const el = phone.value;
    if (!el || !props.model.width) {
        return 1;
    }
    return el.getBoundingClientRect().width / props.model.width || 1;
}

function keyBoxStyle(key: RenderKey) {
    if (resizeRect.value?.name === key.name) {
        const [x, y, w, h] = resizeRect.value.rect;
        return { ...boxStyle(x, y, w, h), zIndex: 6 };
    }
    if (drag.value?.names.includes(key.name)) {
        return {
            ...boxStyle(key.x, key.y, key.w, key.h),
            transform: `translate(${drag.value.dx}px, ${drag.value.dy}px)`,
            zIndex: 6,
            cursor: 'grabbing',
        };
    }
    return boxStyle(key.x, key.y, key.w, key.h);
}

function onKeyClick(name: string) {
    if (keyMode.value) {
        return;
    }
    addHistory(name, 'key');
}

function onIconClick(name: string) {
    if (state.op.mode === 'icon') {
        selectIcon(name);
    } else {
        addHistory(name, 'icon');
    }
}

function onKeyPointerDown(event: PointerEvent, key: RenderKey) {
    if (event.button !== 0 || !keyMode.value) {
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    const wasSelected =
        state.op.mode === 'multi' ? state.op.multiKeys.includes(key.name) : state.op.selectedKey === key.name;
    if (!wasSelected) {
        selectKey(key.name);
    }
    if (!state.op.dragKeys) {
        return;
    }
    const names = state.op.mode === 'multi' ? [...state.op.multiKeys] : [key.name];
    if (!names.includes(key.name)) {
        names.push(key.name);
    }
    session = {
        kind: 'drag',
        name: key.name,
        names,
        wasSelected,
        startX: event.clientX,
        startY: event.clientY,
        scale: zoomScale(),
        moved: false,
    };
    drag.value = null;
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp, { once: true });
}

function onHandlePointerDown(event: PointerEvent, key: RenderKey, edge: string) {
    if (event.button !== 0) {
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    const from: Rect = [key.x, key.y, key.w, key.h];
    session = {
        kind: 'resize',
        name: key.name,
        edge,
        startX: event.clientX,
        startY: event.clientY,
        scale: zoomScale(),
        from,
        cur: [...from],
    };
    resizeRect.value = { name: key.name, rect: [...from] };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp, { once: true });
}

function onPointerMove(event: PointerEvent) {
    if (!session) {
        return;
    }
    const dx = (event.clientX - session.startX) / session.scale;
    const dy = (event.clientY - session.startY) / session.scale;
    if (session.kind === 'drag') {
        if (!session.moved && Math.abs(dx) < 2 && Math.abs(dy) < 2) {
            return;
        }
        session.moved = true;
        drag.value = { names: session.names, dx: Math.round(dx), dy: Math.round(dy) };
        return;
    }
    const [x, y, w, h] = session.from;
    let left = x;
    let top = y;
    let right = x + w;
    let bottom = y + h;
    if (session.edge.includes('w')) {
        left = Math.min(right - 8, x + dx);
    }
    if (session.edge.includes('e')) {
        right = Math.max(left + 8, x + w + dx);
    }
    if (session.edge.includes('n')) {
        top = Math.min(bottom - 8, y + dy);
    }
    if (session.edge.includes('s')) {
        bottom = Math.max(top + 8, y + h + dy);
    }
    session.cur = [Math.round(left), Math.round(top), Math.round(right - left), Math.round(bottom - top)];
    resizeRect.value = { name: session.name, rect: session.cur };
}

async function onPointerUp() {
    window.removeEventListener('pointermove', onPointerMove);
    const current = session;
    session = null;
    if (!current) {
        return;
    }
    if (current.kind === 'drag') {
        const moved = drag.value;
        drag.value = null;
        if (moved && (moved.dx || moved.dy)) {
            await moveKeys(moved.dx, moved.dy);
            return;
        }
        // 没拖动、且原本已选中的多选键：视为取消选择。
        if (!current.moved && current.wasSelected && state.op.mode === 'multi') {
            selectKey(current.name);
        }
        return;
    }
    const rect = resizeRect.value?.rect;
    resizeRect.value = null;
    if (
        rect &&
        (rect[0] !== current.from[0] ||
            rect[1] !== current.from[1] ||
            rect[2] !== current.from[2] ||
            rect[3] !== current.from[3])
    ) {
        await setKeyRect(current.name, rect);
    }
}

onBeforeUnmount(() => {
    window.removeEventListener('pointermove', onPointerMove);
});
</script>

<template>
    <div
        ref="phone"
        class="phone"
        :style="{ width: `${model.width}px`, height: `${model.height}px` }"
    >
        <div
            class="board"
            :style="{ top: `${aboveH}px`, width: `${model.panelW}px`, height: `${model.panelH}px` }"
        >
            <LayerView v-for="(layer, i) in model.panel" :key="`panel-${i}`" :layer="layer" />

            <div
                v-for="key in model.keys"
                :key="key.name"
                class="keybox hoverable"
                :class="{ draggable: canDrag }"
                :style="keyBoxStyle(key)"
                @click.stop="onKeyClick(key.name)"
                @pointerdown="onKeyPointerDown($event, key)"
            >
                <LayerView v-for="(layer, i) in key.layers" :key="`key-layer-${i}`" :layer="layer" />
                <div v-if="isSelectedKey(key.name)" class="sel-ring" />
                <div
                    v-else-if="isMultiKey(key.name)"
                    class="multi-ring"
                    :style="{ borderColor: state.op.highlightColor }"
                />
                <template v-if="isSelectedKey(key.name) && state.op.dragKeys && !drag && !resizeRect">
                    <span
                        v-for="edge in edges"
                        :key="edge"
                        class="handle"
                        :class="`handle-${edge}`"
                        @pointerdown="onHandlePointerDown($event, key, edge)"
                    />
                </template>
            </div>
        </div>

        <div
            v-if="model.listW > 0 && model.listH > 0"
            class="listbox"
            :style="{
                left: `${model.listX}px`,
                top: `${listTop}px`,
                width: `${model.listW}px`,
                height: `${model.listH}px`,
            }"
        >
            <LayerView v-for="(layer, i) in model.listLayers" :key="`list-bg-${i}`" :layer="layer" />
            <div
                v-for="(cell, i) in model.cells"
                :key="`cell-${i}`"
                class="cellbox hoverable"
                :style="boxStyle(cell.x, cell.y, cell.w, cell.h)"
            >
                <LayerView v-for="(layer, li) in cell.layers" :key="`cell-layer-${li}`" :layer="layer" />
            </div>
            <div
                v-if="model.scroll"
                class="scrollbar"
                :style="{
                    left: `${model.scroll.x}px`,
                    top: `${model.scroll.y}px`,
                    width: `${model.scroll.w}px`,
                    height: `${model.scroll.h}px`,
                    background: model.scroll.color,
                }"
            />
        </div>

        <div
            v-if="model.candH > 0"
            class="candbox hoverable"
            :style="{
                left: `${model.candX}px`,
                top: `${candTop}px`,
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
</template>
