<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { classifyFile } from '../core/codec';
import { basename } from '../core/paths';
import {
    overwriteOriginal,
    restoreFile,
    selectBoard,
    selectFile,
    state,
} from '../core/state';
import { buildFileTree, filterTree, type TreeNode } from '../core/tree';

const query = ref('');
const expanded = reactive<Record<string, true>>({});

const tree = computed(() => buildFileTree(state.meta?.manifest ?? [], state.dirtyPaths));
const rows = computed(() => flatten(filterTree(tree.value, query.value)));
const boards = computed(() => state.layout?.boards ?? []);

interface Row {
    node: TreeNode;
    depth: number;
}

function flatten(nodes: TreeNode[], depth = 0): Row[] {
    const out: Row[] = [];
    for (const node of nodes) {
        out.push({ node, depth });
        const open = query.value.trim() ? true : !!expanded[node.path];
        if (node.isDir && open && node.children.length) {
            out.push(...flatten(node.children, depth + 1));
        }
    }
    return out;
}

function expandAncestors(path: string) {
    if (!path) {
        return;
    }
    const parts = path.split('/');
    let prefix = '';
    for (let i = 0; i < parts.length - 1; i += 1) {
        prefix = prefix ? `${prefix}/${parts[i]}` : parts[i];
        expanded[prefix] = true;
    }
}

function resetExpanded() {
    for (const key of Object.keys(expanded)) {
        delete expanded[key];
    }
    for (const node of tree.value) {
        if (node.isDir) {
            expanded[node.path] = true;
        }
    }
    const roles = state.roles;
    if (roles) {
        [roles.board, roles.gen, roles.css, roles.cand, roles.hint].forEach(expandAncestors);
    }
    expanded['res'] = true;
}

function toggle(node: TreeNode) {
    if (!node.isDir) {
        return;
    }
    if (expanded[node.path]) {
        delete expanded[node.path];
    } else {
        expanded[node.path] = true;
    }
}

async function open(node: TreeNode) {
    if (node.isDir) {
        toggle(node);
    } else {
        await selectFile(node.path);
    }
}

function kindLabel(path: string): string {
    return {
        ini: 'INI',
        text: 'TXT',
        image: 'IMG',
        audio: 'AUD',
        binary: 'BIN',
    }[classifyFile(path)];
}

function onBoardChange(event: Event) {
    const value = (event.target as HTMLSelectElement).value;
    if (value) {
        void selectBoard(value);
    }
}

watch(
    () => state.activeId,
    () => resetExpanded(),
    { immediate: true },
);

watch(
    () => state.roles,
    () => resetExpanded(),
);

watch(
    () => state.activePath,
    path => expandAncestors(path),
);
</script>

<template>
    <section class="card">
        <div class="card-head">
            <span class="card-title">文件</span>
            <span v-if="state.meta" class="hint" style="margin-left: auto">{{ state.meta.manifest.length }} 个</span>
        </div>
        <div v-if="state.meta" class="card-body">
            <div class="tree-tools">
                <input v-model="query" class="input" placeholder="筛选文件路径…" />
                <select class="select" :value="state.roles?.board ?? ''" @change="onBoardChange">
                    <option value="" disabled>选择预览布局</option>
                    <option v-for="board in boards" :key="board.path" :value="board.path">
                        {{ board.theme ? `${board.theme} / ` : '' }}{{ board.orientation }} / {{ basename(board.path) }}
                    </option>
                </select>
            </div>

            <div class="tree">
                <div
                    v-for="row in rows"
                    :key="row.node.path"
                    class="tree-row"
                    :class="{
                        active: state.activePath === row.node.path,
                        dirty: !!state.dirtyPaths[row.node.path],
                    }"
                    :style="{ paddingLeft: `${6 + row.depth * 13}px` }"
                    @click="open(row.node)"
                >
                    <span class="tree-caret">{{ row.node.isDir ? (expanded[row.node.path] || query.trim() ? '▾' : '▸') : '' }}</span>
                    <span class="tree-name" :class="{ dir: row.node.isDir }">{{ row.node.name }}</span>
                    <span v-if="row.node.isDir" class="tree-kind dir">DIR</span>
                    <span v-else class="tree-kind" :class="classifyFile(row.node.path)">{{ kindLabel(row.node.path) }}</span>
                    <span v-if="state.dirtyPaths[row.node.path]" class="tree-dot" title="已修改" />
                    <span v-if="!row.node.isDir" class="tree-actions" @click.stop>
                        <button
                            v-if="state.dirtyPaths[row.node.path]"
                            class="mini-btn"
                            title="恢复此文件的原始内容"
                            @click="restoreFile(row.node.path)"
                        >
                            恢复
                        </button>
                        <button
                            v-if="state.dirtyPaths[row.node.path]"
                            class="mini-btn"
                            title="用修改后的内容覆盖原始快照"
                            @click="overwriteOriginal(row.node.path)"
                        >
                            覆盖
                        </button>
                    </span>
                </div>
                <div v-if="!rows.length" class="hint" style="padding: 8px 6px">没有匹配的文件。</div>
            </div>
        </div>
        <div v-else class="card-body">
            <div class="inspector-empty">导入皮肤包后，这里会显示压缩包里的目录和文件。</div>
        </div>
    </section>
</template>
