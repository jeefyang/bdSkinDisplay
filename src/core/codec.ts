import type { FileKind } from './types';

const TEXT_EXT = new Set(['ini', 'cnd', 'pop', 'css', 'til', 'txt', 'json', 'xml', 'html', 'js']);
const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp']);
const AUDIO_EXT = new Set(['ogg', 'mp3', 'wav', 'm4a', 'aac']);

const MIME: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    bmp: 'image/bmp',
    ogg: 'audio/ogg',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    m4a: 'audio/mp4',
    aac: 'audio/aac',
};

export function extensionOf(path: string): string {
    const name = String(path ?? '').split('/').pop() ?? '';
    const index = name.lastIndexOf('.');
    return index >= 0 ? name.slice(index + 1).toLowerCase() : '';
}

export function classifyFile(path: string): FileKind {
    const ext = extensionOf(path);
    if (ext === 'ini' || ext === 'cnd' || ext === 'pop' || ext === 'css') {
        return 'ini';
    }
    if (TEXT_EXT.has(ext)) {
        return 'text';
    }
    if (IMAGE_EXT.has(ext)) {
        return 'image';
    }
    if (AUDIO_EXT.has(ext)) {
        return 'audio';
    }
    return 'binary';
}

export function isIniLike(path: string): boolean {
    return classifyFile(path) === 'ini';
}

export function isTextKind(kind: FileKind): boolean {
    return kind === 'ini' || kind === 'text';
}

export function mimeOf(path: string): string {
    return MIME[extensionOf(path)] ?? 'application/octet-stream';
}

/** 包内路径统一为正斜杠，拒绝绝对路径和越界路径。 */
export function normalizeEntryPath(raw: string): string {
    let path = String(raw ?? '')
        .replace(/\\/g, '/')
        .trim();
    path = path.replace(/^\.\/+/, '').replace(/^\/+/, '').replace(/\/+/g, '/');
    if (!path || path.endsWith('/')) {
        return '';
    }
    if (path.startsWith('../') || path.includes('/../') || /^[a-zA-Z]:/.test(path)) {
        return '';
    }
    return path;
}

export interface DecodedText {
    text: string;
    encoding: 'utf-8' | 'gb18030';
    eol: '\n' | '\r\n';
    bom: boolean;
}

export function decodeText(bytes: ArrayBuffer): DecodedText {
    const view = new Uint8Array(bytes);
    const bom = view.length >= 3 && view[0] === 0xef && view[1] === 0xbb && view[2] === 0xbf;
    let text = '';
    let encoding: 'utf-8' | 'gb18030' = 'utf-8';
    try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(view);
    } catch {
        try {
            text = new TextDecoder('gb18030').decode(view);
            encoding = 'gb18030';
        } catch {
            text = new TextDecoder('iso-8859-1').decode(view);
            encoding = 'gb18030';
        }
    }
    text = text.replace(/^﻿/, '');
    return {
        text,
        encoding,
        eol: text.includes('\r\n') ? '\r\n' : '\n',
        bom,
    };
}

export interface EncodeOptions {
    eol?: '\n' | '\r\n';
    bom?: boolean;
}

export function encodeText(text: string, options: EncodeOptions = {}): Blob {
    const normalized = String(text ?? '').replace(/\r\n/g, '\n');
    const withEol = options.eol === '\r\n' ? normalized.replace(/\n/g, '\r\n') : normalized;
    const body = options.bom ? `﻿${withEol}` : withEol;
    return new Blob([body], { type: 'text/plain;charset=utf-8' });
}
