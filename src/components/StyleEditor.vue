<script setup lang="ts">
import { computed, ref } from 'vue';
import { copyStyle, navigateRef, seekImage, setField, state } from '../core/state';
import { STYLE_FIELDS } from '../core/fields';
import FieldRow from './FieldRow.vue';

const props = defineProps<{ id: string }>();
const emit = defineEmits<{ (e: 'close'): void }>();

const name = computed(() => `STYLE${props.id}`);
const data = computed(() => state.docs.css[name.value] ?? {});
const targetPath = computed(() => state.docPaths.css || state.roles?.css || '');
const showTarget = computed(() => !!targetPath.value && targetPath.value !== state.activePath);
const targetDirty = computed(() => !!targetPath.value && !!state.dirtyPaths[targetPath.value]);
const copyTo = ref('');
const copyFrom = ref('');
const showRefs = ref(false);

const sliceLinks = computed(() => {
    const links: { key: string; name: string; index: string }[] = [];
    for (const key of ['NM_IMG', 'HL_IMG']) {
        const tag = String(data.value[key] ?? '').trim();
        const [imageName, index] = tag.split(',');
        if (imageName && index) {
            links.push({ key, name: imageName.trim(), index: index.trim() });
        }
    }
    return links;
});

const refs = computed(() => state.refs.styles[String(props.id)] ?? []);

function update(key: string, value: string) {
    setField('css', name.value, key, value);
}

async function doCopyTo() {
    if (!copyTo.value.trim()) {
        return;
    }
    await copyStyle(props.id, copyTo.value.trim());
}

async function doCopyFrom() {
    if (!copyFrom.value.trim()) {
        return;
    }
    await copyStyle(copyFrom.value.trim(), props.id);
}
</script>

<template>
    <div class="style-editor">
        <div class="se-head">
            <span class="se-title">{{ name }}</span>
            <button class="btn btn-sm btn-ghost" @click="emit('close')">收起</button>
        </div>
        <div v-if="showTarget" class="se-target" :title="`样式写入 ${targetPath}`">
            <span>写入</span>
            <span class="se-target-path">{{ targetPath }}</span>
            <span class="chip" :class="{ dirty: targetDirty }">{{ targetDirty ? '已修改' : '未修改' }}</span>
        </div>

        <FieldRow
            v-for="field in STYLE_FIELDS"
            :key="field.key"
            :field="field"
            :value="data[field.key] ?? ''"
            @update="value => update(field.key, value)"
        />

        <div v-if="sliceLinks.length" class="se-links">
            <span class="se-links-label">跳转切片</span>
            <button
                v-for="link in sliceLinks"
                :key="link.key"
                class="chip"
                :title="`在图片预览中高亮 ${link.name}.png 的 IMG${link.index}`"
                @click="seekImage(link.name, link.index)"
            >
                {{ link.name }}.png · IMG{{ link.index }}
            </button>
        </div>

        <div class="se-refs">
            <span class="se-links-label">被引用</span>
            <span class="hint">{{ refs.length }} 处</span>
            <button v-if="refs.length" class="btn btn-sm btn-ghost se-refs-toggle" @click="showRefs = !showRefs">
                {{ showRefs ? '收起' : '查看' }}
            </button>
            <div v-if="showRefs" class="se-ref-list">
                <button
                    v-for="(ref, index) in refs"
                    :key="`${ref.doc}-${ref.section}-${ref.key}-${index}`"
                    class="chip"
                    :title="`${ref.section}.${ref.key} = ${ref.value}`"
                    @click="navigateRef(ref)"
                >
                    {{ ref.section }}<span class="se-ref-key">·{{ ref.key }}</span>
                </button>
                <span v-if="!refs.length" class="hint">没有其它位置引用 {{ name }}。</span>
            </div>
        </div>

        <div class="divider" />

        <div class="copy-row">
            <span>复制到</span>
            <input v-model="copyTo" class="input mono" placeholder="1215" />
            <button class="btn btn-sm" @click="doCopyTo">复制</button>
        </div>
        <div class="copy-row">
            <span>从…覆盖</span>
            <input v-model="copyFrom" class="input mono" placeholder="1215" />
            <button class="btn btn-sm" @click="doCopyFrom">覆盖</button>
        </div>
    </div>
</template>

<style scoped>
.style-editor {
    margin-top: 6px;
    padding: 9px 10px 10px;
    border: 1px solid var(--line);
    border-left: 2px solid var(--accent);
    border-radius: 8px;
    background: var(--panel-2);
}

.se-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 4px;
}

.se-title {
    flex: none;
    color: var(--accent);
    font-family: var(--mono);
    font-size: 12px;
}

.se-target {
    display: flex;
    align-items: center;
    gap: 5px;
    margin-bottom: 6px;
    color: var(--faint);
    font-size: 11px;
}

.se-target-path {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--mono);
}

.se-target .chip {
    flex: none;
    height: 20px;
    padding: 0 6px;
    font-size: 10.5px;
}

.copy-row {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 7px;
    color: var(--muted);
    font-size: 11.5px;
}

.se-links {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-top: 8px;
}

.se-links-label {
    color: var(--faint);
    font-size: 11px;
}

.se-refs {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-top: 8px;
}

.se-refs-toggle {
    margin-left: auto;
}

.se-ref-list {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    width: 100%;
    margin-top: 2px;
}

.se-ref-key {
    margin-left: 3px;
    color: var(--faint);
}

.copy-row .input {
    width: 84px;
    height: 26px;
}
</style>
