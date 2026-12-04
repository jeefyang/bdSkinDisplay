<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue';
import { closeHealth, fixHealthSafe, focusIssue, runHealthCheck, state } from '../core/state';
import type { LintIssue } from '../core/types';

const safeFixCount = computed(
    () =>
        new Set(
            state.health.issues
                .filter(
                    issue =>
                        issue.code === 'count.mismatch' &&
                        issue.section === 'GLOBAL' &&
                        issue.key === 'TILE_NUM' &&
                        /\.til$/i.test(issue.path),
                )
                .map(issue => issue.path),
        ).size,
);

const counts = computed(() => {
    const result = { error: 0, warn: 0, info: 0 };
    for (const issue of state.health.issues) {
        result[issue.level] += 1;
    }
    return result;
});

const checkedText = computed(() => {
    if (!state.health.checkedAt) {
        return '';
    }
    const date = new Date(state.health.checkedAt);
    return date.toLocaleTimeString('zh-CN', { hour12: false });
});

function onIssue(issue: LintIssue) {
    void focusIssue(issue);
}

function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
        closeHealth();
    }
}

onMounted(() => window.addEventListener('keydown', onKeydown));
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));
</script>

<template>
    <div class="modal-mask" @click.self="closeHealth">
        <div class="modal health-dialog">
            <div class="modal-head health-head">
                <span class="modal-title">皮肤体检</span>
                <span class="health-checked">{{ checkedText ? `${checkedText} 检查` : '' }}</span>
                <button class="btn btn-sm" :disabled="state.health.running" @click="runHealthCheck">重新检查</button>
                <button class="btn btn-sm btn-ghost" @click="closeHealth">关闭</button>
            </div>

            <div class="modal-body health-body">
                <div v-if="state.health.running" class="health-running">
                    <span class="spinner" />
                    <span>正在检查声明数量、引用和切片…</span>
                </div>

                <template v-else>
                    <div class="health-summary">
                        <span class="tag error">错误 {{ counts.error }}</span>
                        <span class="tag warn">警告 {{ counts.warn }}</span>
                        <span class="tag info">提示 {{ counts.info }}</span>
                        <span class="hint">当前检查的是{{ state.variant === 'working' ? '修改后' : '原始' }}版本</span>
                        <button
                            v-if="safeFixCount"
                            class="btn btn-sm"
                            :disabled="state.health.running"
                            title="只修正 TILE_NUM 与实际切片数不一致的文件，其它问题不动"
                            @click="fixHealthSafe"
                        >
                            一键修复（{{ safeFixCount }}）
                        </button>
                    </div>
                    <div class="health-note">
                        错误＝会导致皮肤显示异常；警告＝不规范但输入法通常仍能运行；提示＝优化建议。重复定义以最后一个值为准，
                        <span class="mono">INFO</span> 的说明/水印行按提示处理。
                    </div>

                    <div v-if="!state.health.issues.length" class="health-empty">
                        没有发现问题。声明数量、样式/切片引用和切片区域都通过了检查。
                    </div>

                    <button
                        v-for="issue in state.health.issues"
                        :key="issue.id"
                        class="health-row"
                        :title="issue.path"
                        @click="onIssue(issue)"
                    >
                        <span class="health-dot" :class="issue.level" />
                        <span class="health-main">
                            <span class="health-msg">{{ issue.message }}</span>
                            <span class="health-meta">
                                <span v-if="issue.section" class="health-loc">
                                    {{ issue.section }}{{ issue.key ? `.${issue.key}` : '' }}{{ issue.line ? ` · 第 ${issue.line} 行` : '' }}
                                </span>
                                <span v-if="issue.path" class="health-path">{{ issue.path }}</span>
                            </span>
                        </span>
                    </button>
                </template>
            </div>
        </div>
    </div>
</template>

<style scoped>
.health-dialog {
    width: min(760px, 100%);
}

.health-head {
    flex-wrap: wrap;
    row-gap: 8px;
}

.health-head .modal-title {
    flex: none;
    white-space: nowrap;
}

.health-checked {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: right;
    color: var(--faint);
    font-size: 11px;
}

.health-head .btn {
    flex: none;
}

.health-body {
    min-height: 140px;
}

.health-running {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 28px 4px;
    color: var(--muted);
}

.health-summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 0 0 10px;
    border-bottom: 1px solid var(--line-soft);
    margin-bottom: 8px;
}

.health-summary .btn {
    margin-left: auto;
}

.tag {
    height: 22px;
    padding: 0 8px;
    border-radius: 999px;
    font-size: 11px;
    display: inline-flex;
    align-items: center;
    border: 1px solid transparent;
}

.tag.error {
    color: var(--danger);
    background: var(--danger-soft);
    border-color: rgba(248, 113, 113, 0.32);
}

.tag.warn {
    color: var(--warn);
    background: rgba(251, 191, 36, 0.08);
    border-color: rgba(251, 191, 36, 0.3);
}

.tag.info {
    color: var(--muted);
    background: var(--panel-2);
    border-color: var(--line);
}

.health-empty {
    padding: 28px 4px;
    color: var(--muted);
    text-align: center;
}

.health-note {
    padding: 0 0 8px;
    color: var(--faint);
    font-size: 11px;
    line-height: 1.5;
}

.health-row {
    display: grid;
    grid-template-columns: 8px minmax(0, 1fr);
    gap: 9px;
    width: 100%;
    padding: 8px 6px;
    text-align: left;
    background: transparent;
    border: 0;
    border-bottom: 1px solid var(--line-soft);
    border-radius: 6px;
}

.health-row:hover {
    background: var(--panel-2);
}

.health-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    margin-top: 5px;
}

.health-dot.error {
    background: var(--danger);
}

.health-dot.warn {
    background: var(--warn);
}

.health-dot.info {
    background: var(--faint);
}

.health-main {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
}

.health-msg {
    color: var(--text);
    font-size: 12.5px;
    line-height: 1.45;
    overflow-wrap: anywhere;
}

.health-meta {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
}

.health-loc {
    flex: none;
    color: var(--muted);
    font-family: var(--mono);
    font-size: 11px;
}

.health-path {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: right;
    color: var(--faint);
    font-family: var(--mono);
    font-size: 11px;
}
</style>
