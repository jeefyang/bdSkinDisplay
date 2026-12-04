import type { DocName, SkinDocs } from './types';

export interface RefEntry {
    doc: DocName;
    section: string;
    key: string;
    value: string;
}

export interface ImageRef {
    style: string;
    index: string;
}

export interface RefIndex {
    styles: Record<string, RefEntry[]>;
    offsets: Record<string, RefEntry[]>;
    images: Record<string, ImageRef[]>;
}

const DOC_ORDER: DocName[] = ['board', 'gen', 'cand', 'hint', 'css'];

function push<T>(map: Record<string, T[]>, key: string, value: T) {
    const list = map[key] ?? (map[key] = []);
    if (!list.some(item => JSON.stringify(item) === JSON.stringify(value))) {
        list.push(value);
    }
}

function isStyleKey(key: string): boolean {
    return key === 'STYLE' || key.endsWith('_STYLE');
}

export function buildRefIndex(docs: SkinDocs): RefIndex {
    const index: RefIndex = { styles: {}, offsets: {}, images: {} };
    for (const docName of DOC_ORDER) {
        const doc = docs[docName];
        for (const section of Object.keys(doc)) {
            const data = doc[section];
            for (const key of Object.keys(data)) {
                const value = String(data[key] ?? '').trim();
                if (!value) {
                    continue;
                }
                if (isStyleKey(key)) {
                    for (const part of value.split(',')) {
                        const id = part.trim();
                        if (/^\d+$/.test(id) && id !== '0') {
                            push(index.styles, id, { doc: docName, section, key, value });
                        }
                    }
                }
                if (key === 'POS_TYPE') {
                    for (const part of value.split(',')) {
                        const id = part.trim();
                        if (/^\d+$/.test(id) && id !== '0') {
                            push(index.offsets, id, { doc: docName, section, key, value });
                        }
                    }
                }
                if (docName === 'css' && /^STYLE\d+$/.test(section) && (key === 'NM_IMG' || key === 'HL_IMG')) {
                    const [name, slice] = value.split(',');
                    if (name && slice) {
                        push(index.images, name.trim(), { style: section.replace(/^STYLE/, ''), index: slice.trim() });
                    }
                }
            }
        }
    }
    return index;
}

export function emptyRefIndex(): RefIndex {
    return { styles: {}, offsets: {}, images: {} };
}
