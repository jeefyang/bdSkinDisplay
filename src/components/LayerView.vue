<script setup lang="ts">
import { computed } from 'vue';
import type { Piece, StyleLayer, TextLayer } from '../core/types';

const props = defineProps<{ layer: StyleLayer }>();

const hasHlImg = computed(() => props.layer.hl.length > 0);
const hasHlText = computed(() => !!props.layer.hlText);

function pieceStyle(piece: Piece) {
    return {
        left: `${piece.x}px`,
        top: `${piece.y}px`,
        width: `${piece.w}px`,
        height: `${piece.h}px`,
    };
}

function textStyle(text: TextLayer) {
    return {
        left: `${text.x}px`,
        top: `${text.y}px`,
        width: `${text.w}px`,
        height: `${text.h}px`,
        color: text.color,
        fontSize: `${text.fontSize || 0}px`,
        fontWeight: text.fontWeight || 400,
    };
}
</script>

<template>
    <div class="layer" :class="{ 'has-hl-img': hasHlImg, 'has-hl-text': hasHlText }">
        <img
            v-for="(piece, i) in layer.nm"
            :key="`n${i}`"
            class="piece nm"
            :src="piece.src"
            :style="pieceStyle(piece)"
            alt=""
            draggable="false"
        />
        <img
            v-for="(piece, i) in layer.hl"
            :key="`h${i}`"
            class="piece hl"
            :src="piece.src"
            :style="pieceStyle(piece)"
            alt=""
            draggable="false"
        />
        <div v-if="layer.nmText" class="txt nm" :style="textStyle(layer.nmText)">{{ layer.nmText.text }}</div>
        <div v-if="layer.hlText" class="txt hl" :style="textStyle(layer.hlText)">{{ layer.hlText.text }}</div>
    </div>
</template>
