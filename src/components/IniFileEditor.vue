<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
    addSectionAtPath,
    removeKeyAtPath,
    setFieldAtPath,
    setRawText,
    state,
} from '../core/state';
import * as vfs from '../core/vfs';

const tab = ref<'fields' | 'raw'>('fields');
const collapsed = ref<Record<string, boolean>>({});
const newSection = ref('');
const raw = ref('');
const saving = ref(false);

const path = computed(() => state.activePath);
const doc = computed(() => state.activeDoc ?? {});
const sections = computed(() => Object.keys(doc.value));

function isOpen(section: string): boolean {
    return !collapsed.value[section];
}

function toggle(section: string) {
    collapsed.value[section] = !collapsed.value[section];
}

function update(section: string, key: string, event: Event) {
    void setFieldAtPath(path.value, section, key, (event.target as HTMLInputElement).value);
}

function remove(section: string, key: string) {
    void removeKeyAtPath(path.value, section, key);
}

async function addKey(section: string) {
    const key = window.prompt(`在 [${section}] 新增键名`);
    if (key?.trim()) {
        await setFieldAtPath(path.value, section, key.trim(), '');
        collapsed.value[section] = false;
    }
}

async function addSection() {
    const section = newSection.value.trim();
    if (!section) {
        return;
    }
    await addSectionAtPath(path.value, section);
    collapsed.value[section] = false;
    newSection.value = '';
}

async function loadRaw() {
    raw.value = (await vfs.readText(path.value, state.variant)) ?? '';
}

async function switchTab(next: 'fields' | 'raw') {
    tab.value = next;
    if (next === 'raw') {
        await loadRaw();
    }
}

async function saveRaw() {
    saving.value = true;
    try {
        await setRawText(path.value, raw.value);
    } finally {
        saving.value = false;
    }
}

watch(
    () => state.activePath,
    () => {
        tab.value = 'fields';
        collapsed.value = {};
        raw.value = '';
    },
);
</script>

<template>
    <div class="stack">
        <div class="seg-row">
            <button class="seg" :class="{ active: tab === 'fields' }" @click="switchTab('fields')">字段</button>
            <button class="seg" :class="{ active: tab === 'raw' }" @click="switchTab('raw')">原始文本</button>
        </div>

        <template v-if="tab === 'fields'">
            <div class="add-row">
                <input v-model="newSection" class="input mono" placeholder="新增段名，如 [KEY27]" @keyup.enter="addSection" />
                <button class="btn btn-sm" @click="addSection">新增段</button>
            </div>

            <div v-if="sections.length" class="ini-sections">
                <div v-for="section in sections" :key="section" class="ini-section">
                    <div class="ini-section-head" @click="toggle(section)">
                        <span class="tree-caret">{{ isOpen(section) ? '▾' : '▸' }}</span>
                        <span class="ini-section-name">[{{ section }}]</span>
                        <span class="hint">{{ Object.keys(doc[section] ?? {}).length }} 项</span>
                        <span class="file-action-spacer" />
                        <button class="mini-btn" @click.stop="addKey(section)">+ 键</button>
                    </div>
                    <div v-if="isOpen(section)" class="ini-keys">
                        <div v-for="(value, key) in doc[section]" :key="key" class="ini-key">
                            <span class="ini-key-name" :title="key">{{ key }}</span>
                            <input
                                class="input mono"
                                :value="value"
                                @change="update(section, key, $event)"
                            />
                            <button class="mini-btn danger" title="删除这个键" @click="remove(section, key)">×</button>
                        </div>
                        <div v-if="!Object.keys(doc[section] ?? {}).length" class="hint" style="padding: 4px 0">
                            空段。点右上角「+ 键」添加。
                        </div>
                    </div>
                </div>
            </div>
            <div v-else class="inspector-empty">
                这个文件没有解析到任何段。<br />
                可以新增一个段，或切到「原始文本」直接编辑。
            </div>
        </template>

        <template v-else>
            <div class="raw-tools">
                <button class="btn btn-sm btn-ghost" @click="loadRaw">重新读取</button>
                <button class="btn btn-sm btn-primary" :disabled="saving" @click="saveRaw">
                    {{ saving ? '保存中…' : '保存文本' }}
                </button>
            </div>
            <textarea v-model="raw" class="input mono raw-editor" spellcheck="false" />
            <p class="hint">
                直接修改整段文本会原样保存；再回到「字段」时按这段文本重新解析。
            </p>
        </template>
    </div>
</template>
