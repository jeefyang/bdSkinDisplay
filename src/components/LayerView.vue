<script setup lang="ts">
import { computed } from 'vue';
import type { Piece, StyleLayer, TextLayer } from '../core/types';

const props = defineProps<{ layer: StyleLayer }>();

const hasHlImg = computed(() => props.layer.hl.length > 0);
const hasHlText = computed(() => !!props.layer.hlText);

function pieceStyle(piece: Piece) {
    const base = {
        left: `${piece.x}px`,
        top: `${piece.y}px`,
        width: `${piece.w}px`,
        height: `${piece.h}px`,
    };
    if (!piece.tile) {
        return base;
    }
    return {
        ...base,
        backgroundImage: `url("${piece.src}")`,
        backgroundSize: `${piece.tileW ?? 0}px ${piece.tileH ?? 0}px`,
        backgroundRepeat: piece.tile === 'x' ? 'repeat-x' : piece.tile === 'y' ? 'repeat-y' : 'repeat',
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
        textShadow:
            text.shadowSize && text.shadowSize > 0 && text.shadowColor
                ? `0 ${text.shadowSize}px ${Math.max(1, Math.round(text.shadowSize * 0.75))}px ${text.shadowColor}`
                : 'none',
    };
}
</script>

<template>
    <div class="layer" :class="{ 'has-hl-img': hasHlImg, 'has-hl-text': hasHlText }">
        <template v-for="(piece, i) in layer.nm" :key="`n${i}`">
            <div v-if="piece.tile" class="piece nm tile" :style="pieceStyle(piece)" />
            <img v-else class="piece nm" :src="piece.src" :style="pieceStyle(piece)" alt="" draggable="false" />
        </template>
        <template v-for="(piece, i) in layer.hl" :key="`h${i}`">
            <div v-if="piece.tile" class="piece hl tile" :style="pieceStyle(piece)" />
            <img v-else class="piece hl" :src="piece.src" :style="pieceStyle(piece)" alt="" draggable="false" />
        </template>
        <div v-if="layer.nmText" class="txt nm" :style="textStyle(layer.nmText)">{{ layer.nmText.text }}</div>
        <div v-if="layer.hlText" class="txt hl" :style="textStyle(layer.hlText)">{{ layer.hlText.text }}</div>
    </div>
</template>
