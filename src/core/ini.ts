import type { IniDoc } from './types';

/** INI 文本转对象；容忍 BOM、空行、重复段。 */
export function iniToJson(text: string): IniDoc {
    const value: IniDoc = {};
    let section: string | null = null;
    const lines = String(text ?? '')
        .replace(/^﻿/, '')
        .split(/\r\n|\r|\n/);

    for (const raw of lines) {
        const line = raw.trim();
        if (!line) {
            // 空行不重置当前段：皮肤 INI 常在段内用空行分组。
            continue;
        }
        if (line.startsWith(';') || line.startsWith('#')) {
            continue;
        }
        const sec = line.match(/^\[\s*([^\]]*)\s*\]$/);
        if (sec) {
            section = sec[1];
            if (!value[section]) {
                value[section] = {};
            }
            continue;
        }
        const param = line.match(/^([\w.\-_]+)\s*=\s*(.*)$/);
        if (!param) {
            continue;
        }
        if (section) {
            value[section][param[1]] = param[2];
        }
    }
    return value;
}

/** 对象转 INI 文本；空段会被跳过。 */
export function jsonToIni(doc: IniDoc): string {
    const lines: string[] = [];
    for (const section of Object.keys(doc ?? {})) {
        const body = doc[section];
        if (!body || typeof body !== 'object') {
            continue;
        }
        const keys = Object.keys(body);
        if (!keys.length) {
            continue;
        }
        lines.push(`[${section}]`);
        for (const key of keys) {
            const v = body[key];
            lines.push(`${key}=${v == null ? '' : String(v)}`);
        }
        lines.push('');
    }
    return lines.join('\n');
}

export function splitList(value: string | undefined | null): string[] {
    return String(value ?? '')
        .split(',')
        .map(part => part.trim());
}

export function toNumberList(value: string | undefined | null): number[] {
    return splitList(value).map(v => Number(v));
}

export function hasNumbers(list: number[]): boolean {
    return list.length > 0 && list.every(n => Number.isFinite(n));
}
