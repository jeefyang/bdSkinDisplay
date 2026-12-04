import { basename, joinPath } from './paths';
import { iniToJson } from './ini';
import type { DocName, IniDoc, LintIssue, ManifestEntry, RolePaths, SkinDocs } from './types';

export interface LintInput {
    docs: SkinDocs;
    docPaths: Record<DocName, string>;
    roles: RolePaths;
    manifest: ManifestEntry[];
    /** 读取当前变体的文本。 */
    readText: (path: string) => Promise<string | null>;
    /** 读取图片尺寸；不可用时返回 null。 */
    imageSize?: (path: string) => Promise<{ w: number; h: number } | null>;
}

const TEXT_LIKE = /\.(ini|cnd|pop|css|til)$/i;
const STYLE_KEY = /_STYLE$/i;
const NON_EMPTY_HARD = new Set(['VIEW_RECT', 'SIZE', 'CELL_SIZE', 'POS', 'KEY', 'ANCHOR_TYPE']);
const NON_EMPTY_SOFT = new Set(['BACK_STYLE', 'FORE_STYLE', 'CELL_STYLE', 'POS_TYPE', 'CENTER']);

function numericFamilies(doc: IniDoc): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const name of Object.keys(doc ?? {})) {
        const match = name.match(/^([A-Z]+)(\d+)$/);
        if (match) {
            counts[match[1]] = (counts[match[1]] ?? 0) + 1;
        }
    }
    return counts;
}

function parseRect(value: string | undefined | null): [number, number, number, number] | null {
    if (!value) {
        return null;
    }
    const list = String(value).split(',').map(item => Number(item));
    if (list.length < 4 || list.some(item => !Number.isFinite(item))) {
        return null;
    }
    return [list[0], list[1], list[2], list[3]];
}

function intersect(a: [number, number, number, number], b: [number, number, number, number]): boolean {
    return a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
}

function contains(outer: [number, number, number, number], inner: [number, number, number, number]): boolean {
    return (
        inner[0] >= outer[0] &&
        inner[1] >= outer[1] &&
        inner[0] + inner[2] <= outer[0] + outer[2] &&
        inner[1] + inner[3] <= outer[1] + outer[3]
    );
}

export async function runLint(input: LintInput): Promise<LintIssue[]> {
    const issues: LintIssue[] = [];
    const push = (issue: Omit<LintIssue, 'id'>) => {
        issues.push({ ...issue, id: `${issues.length}:${issue.code}:${issue.path}:${issue.section ?? ''}:${issue.key ?? ''}` });
    };
    const { docs, docPaths, roles, manifest } = input;
    const pathSet = new Set(manifest.map(entry => entry.path.toLowerCase()));
    const exists = (path: string) => pathSet.has(path.toLowerCase());

    const cssDoc = docs.css;
    const boardDoc = docs.board;
    const genDoc = docs.gen;
    const candDoc = docs.cand;

    /* ---------- 声明数量 ---------- */
    const checkCount = (
        doc: IniDoc,
        section: string,
        key: string,
        family: string,
        path: string,
        label: string,
    ) => {
        const declaredRaw = doc[section]?.[key];
        const actual = numericFamilies(doc)[family] ?? 0;
        if (declaredRaw == null || String(declaredRaw).trim() === '') {
            if (actual > 0) {
                push({
                    level: 'warn',
                    code: 'count.missing',
                    path,
                    section,
                    key,
                    message: `缺少 ${section}.${key} 声明，实际有 ${actual} 个 ${label}`,
                });
            }
            return;
        }
        const declared = Number(declaredRaw);
        if (!Number.isFinite(declared)) {
            push({
                level: 'error',
                code: 'count.format',
                path,
                section,
                key,
                message: `${section}.${key} 不是数字：${declaredRaw}`,
            });
            return;
        }
        if (declared !== actual) {
            // 真实皮肤里声明值普遍偏大（像是容量而不是精确数量），这里只提示，不当作致命错误。
            push({
                level: 'warn',
                code: 'count.mismatch',
                path,
                section,
                key,
                message: `${section}.${key} 声明 ${declared}，实际 ${actual} 个 ${label}`,
            });
        }
    };

    checkCount(boardDoc, 'PANEL', 'KEY_NUM', 'KEY', docPaths.board, 'KEY');
    checkCount(boardDoc, 'PANEL', 'TIP_NUM', 'TIP', docPaths.board, 'TIP');
    checkCount(genDoc, 'PANEL', 'OFFSET_NUM', 'OFFSET', docPaths.gen, 'OFFSET');
    checkCount(candDoc, 'CAND', 'ICON_NUM', 'ICON', docPaths.cand, 'ICON');
    checkCount(candDoc, 'CAND', 'TIP_NUM', 'TIP', docPaths.cand, 'TIP');
    checkCount(cssDoc, 'GLOBAL', 'STYLE_NUM', 'STYLE', docPaths.css, 'STYLE');

    /* ---------- 引用溢出 ---------- */
    const checkStyleRefs = (doc: IniDoc, path: string) => {
        for (const [sectionName, section] of Object.entries(doc ?? {})) {
            for (const [key, raw] of Object.entries(section ?? {})) {
                if (!STYLE_KEY.test(key)) {
                    continue;
                }
                for (const token of String(raw ?? '').split(',').map(item => item.trim())) {
                    if (!token) {
                        continue;
                    }
                    if (!/^\d+$/.test(token)) {
                        push({
                            level: 'error',
                            code: 'ref.style.format',
                            path,
                            section: sectionName,
                            key,
                            message: `${key}=${token} 不是样式编号`,
                        });
                    } else if (!cssDoc[`STYLE${token}`] && token !== '0') {
                        // STYLE0 按约定表示透明样式，缺失是正常的。
                        push({
                            level: 'warn',
                            code: 'ref.style.missing',
                            path,
                            section: sectionName,
                            key,
                            message: `引用了不存在的 STYLE${token}`,
                        });
                    }
                }
                if (!String(raw ?? '').trim() && NON_EMPTY_SOFT.has(key)) {
                    push({
                        level: 'warn',
                        code: 'value.empty',
                        path,
                        section: sectionName,
                        key,
                        message: `${key} 的值为空`,
                    });
                }
            }
        }
    };

    checkStyleRefs(boardDoc, docPaths.board);
    checkStyleRefs(candDoc, docPaths.cand);
    checkStyleRefs(genDoc, docPaths.gen);

    const checkStatusRefs = (doc: IniDoc, path: string) => {
        for (const [sectionName, section] of Object.entries(doc ?? {})) {
            const raw = section?.STAT_STYLE;
            if (!raw) {
                continue;
            }
            for (const part of String(raw).split('|').map(item => item.trim()).filter(Boolean)) {
                const match = part.match(/^S(\d+)_(\d+)$/i);
                if (!match) {
                    push({
                        level: 'warn',
                        code: 'ref.status.format',
                        path,
                        section: sectionName,
                        key: 'STAT_STYLE',
                        message: `状态补丁格式应为 S4_1，当前是 ${part}`,
                    });
                    continue;
                }
                if (!doc[`TIP${match[2]}`]) {
                    push({
                        level: 'error',
                        code: 'ref.status.tip',
                        path,
                        section: sectionName,
                        key: 'STAT_STYLE',
                        message: `引用了不存在的 TIP${match[2]}`,
                    });
                }
            }
        }
    };

    checkStatusRefs(boardDoc, docPaths.board);
    checkStatusRefs(candDoc, docPaths.cand);

    for (const [sectionName, section] of Object.entries(boardDoc ?? {})) {
        const raw = section?.POS_TYPE;
        if (!raw) {
            continue;
        }
        for (const token of String(raw).split(',').map(item => item.trim())) {
            if (!token || Number(token) === 0) {
                continue;
            }
            if (!genDoc[`OFFSET${token}`]) {
                push({
                    level: 'warn',
                    code: 'ref.offset.missing',
                    path: docPaths.board,
                    section: sectionName,
                    key: 'POS_TYPE',
                    message: `引用了 gen.ini 中不存在的 OFFSET${token}`,
                });
            }
        }
    }

    const checkLayoutRef = (doc: IniDoc, path: string, dir: string, section: string, key: string, ext: string) => {
        const name = doc[section]?.[key];
        if (!name) {
            return;
        }
        const target = joinPath(dir, `${name}${ext}`);
        if (!exists(target)) {
            push({
                level: 'warn',
                code: 'ref.layout.missing',
                path,
                section,
                key,
                message: `${section}.${key}=${name} 找不到 ${basename(target)}`,
            });
        }
    };

    checkLayoutRef(boardDoc, docPaths.board, roles.boardDir, 'CAND', 'LAYOUT_NAME', '.cnd');
    checkLayoutRef(boardDoc, docPaths.board, roles.boardDir, 'HINT', 'LAYOUT_NAME', '.pop');
    checkLayoutRef(boardDoc, docPaths.board, roles.boardDir, 'MORE', 'SYM_LAYOUT', '.ini');
    checkLayoutRef(boardDoc, docPaths.board, roles.boardDir, 'MORE', 'LAYOUT_NAME', '.ini');
    checkLayoutRef(genDoc, docPaths.gen, roles.boardDir, 'CAND', 'LAYOUT_NAME', '.cnd');
    checkLayoutRef(genDoc, docPaths.gen, roles.boardDir, 'HINT', 'LAYOUT_NAME', '.pop');

    /* ---------- 空值 ---------- */
    for (const [docName, doc] of Object.entries(docs) as [DocName, IniDoc][]) {
        const path = docPaths[docName];
        if (!path) {
            continue;
        }
        for (const [sectionName, section] of Object.entries(doc ?? {})) {
            for (const [key, raw] of Object.entries(section ?? {})) {
                if (!String(raw ?? '').trim() && NON_EMPTY_HARD.has(key)) {
                    push({
                        level: 'error',
                        code: 'value.empty',
                        path,
                        section: sectionName,
                        key,
                        message: `${key} 的值为空`,
                    });
                }
            }
        }
    }

    /* ---------- 文件与素材 ---------- */
    const pngCount = manifest.filter(entry => /\.png$/i.test(entry.path)).length;
    if (pngCount > 130) {
        push({
            level: pngCount > 200 ? 'error' : 'warn',
            code: 'asset.count',
            path: '',
            message: `皮肤包含 ${pngCount} 个 png，规范建议不超过 130 个（硬上限约 200）`,
        });
    }

    for (const entry of manifest) {
        const name = basename(entry.path);
        if (/[^\x20-\x7e]/.test(name)) {
            push({
                level: 'warn',
                code: 'file.name.charset',
                path: entry.path,
                message: `文件名包含非英文字符：${name}`,
            });
        }
        if (name.length > 80) {
            push({
                level: 'warn',
                code: 'file.name.length',
                path: entry.path,
                message: `文件名过长（${name.length} 字符）`,
            });
        }
    }

    if (manifest.some(entry => /(^|\/)token\.txt$/i.test(entry.path))) {
        push({
            level: 'warn',
            code: 'file.token',
            path: manifest.find(entry => /(^|\/)token\.txt$/i.test(entry.path))?.path ?? '',
            message: '包含 Token.txt（官方唯一标识），修改后导出建议移除',
        });
    }

    /* ---------- 文本文件：换行符、重复键、中文标点 ---------- */
    const textPaths = manifest
        .filter(entry => entry.kind === 'text' && TEXT_LIKE.test(entry.path))
        .map(entry => entry.path);

    const texts = new Map<string, string>();
    await Promise.all(
        textPaths.map(async path => {
            const text = await input.readText(path);
            if (text != null) {
                texts.set(path, text);
            }
        }),
    );

    for (const [path, text] of texts) {
        const hasCrlf = /\r\n/.test(text);
        const hasLf = /(^|[^\r])\n/.test(text);
        if (hasLf && !hasCrlf) {
            push({
                level: 'info',
                code: 'file.eol',
                path,
                message: '使用 LF 换行，皮肤规范建议 CRLF',
            });
        }
        if (/[＝［］｛｝]/.test(text)) {
            push({
                level: 'warn',
                code: 'file.punctuation',
                path,
                message: '包含全角等号或括号，皮肤配置文件应使用英文标点',
            });
        }
        const duplicates = findDuplicateKeys(text);
        for (const item of duplicates) {
            const watermark = item.key.toUpperCase() === 'INFO' && !/^-?\d+(\.\d+)?$/.test(item.firstValue.trim());
            push({
                level: watermark ? 'info' : 'warn',
                code: watermark ? 'file.watermark' : 'file.duplicate',
                path,
                section: item.section,
                key: item.key,
                line: item.line,
                message: watermark
                    ? `第 ${item.firstLine} 行的 INFO 是说明文字（常见于作者水印），被第 ${item.line} 行的「${snippet(item.value)}」覆盖；输入法按最后一个值生效，不影响运行`
                    : `${item.key} 在第 ${item.firstLine} 行与第 ${item.line} 行重复定义（「${snippet(item.firstValue)}」/「${snippet(item.value)}」）；输入法按最后一个值生效`,
            });
        }
    }

    /* ---------- 切片 ---------- */
    for (const [path, text] of texts) {
        if (!/\.til$/i.test(path)) {
            continue;
        }
        const til = iniToJson(text);
        const declared = Number(til.GLOBAL?.TILE_NUM);
        const images = Object.keys(til).filter(name => /^IMG\d+$/.test(name));
        if (Number.isFinite(declared) && declared !== images.length) {
            push({
                level: 'error',
                code: 'count.mismatch',
                path,
                section: 'GLOBAL',
                key: 'TILE_NUM',
                message: `GLOBAL.TILE_NUM 声明 ${declared}，实际 ${images.length} 个切片`,
            });
        }
        const numbers = images
            .map(name => Number(name.slice(3)))
            .sort((a, b) => a - b);
        for (let index = 0; index < numbers.length; index += 1) {
            if (numbers[index] !== index + 1) {
                push({
                    level: 'warn',
                    code: 'slice.order',
                    path,
                    message: '切片序号没有从 IMG1 连续排列',
                });
                break;
            }
        }
        const rects: { name: string; source: [number, number, number, number] }[] = [];
        for (const name of images) {
            const source = parseRect(til[name]?.SOURCE_RECT);
            if (!source) {
                push({
                    level: 'error',
                    code: 'slice.rect',
                    path,
                    section: name,
                    key: 'SOURCE_RECT',
                    message: `${name}.SOURCE_RECT 缺失或格式错误`,
                });
                continue;
            }
            const inner = parseRect(til[name]?.INNER_RECT);
            if (inner && !contains(source, inner)) {
                push({
                    level: 'error',
                    code: 'slice.inner',
                    path,
                    section: name,
                    key: 'INNER_RECT',
                    message: `${name}.INNER_RECT 超出 SOURCE_RECT 范围`,
                });
            }
            rects.push({ name, source });
        }
        for (let i = 0; i < rects.length; i += 1) {
            for (let j = i + 1; j < rects.length; j += 1) {
                if (intersect(rects[i].source, rects[j].source)) {
                    push({
                        level: 'warn',
                        code: 'slice.overlap',
                        path,
                        section: rects[i].name,
                        message: `${rects[i].name} 与 ${rects[j].name} 的切片区域重叠（工具书说明可能导致加载失败）`,
                    });
                }
            }
        }
        const pngPath = path.replace(/\.til$/i, '.png');
        if (!exists(pngPath)) {
            push({
                level: 'error',
                code: 'slice.png',
                path,
                message: `找不到对应素材 ${basename(pngPath)}`,
            });
        } else if (input.imageSize) {
            const size = await input.imageSize(pngPath);
            if (size) {
                for (const item of rects) {
                    if (item.source[0] + item.source[2] > size.w || item.source[1] + item.source[3] > size.h) {
                        push({
                            level: 'error',
                            code: 'slice.bounds',
                            path,
                            section: item.name,
                            key: 'SOURCE_RECT',
                            message: `${item.name} 超出图片尺寸 ${size.w}×${size.h}`,
                        });
                    }
                }
            }
        }
    }

    /* ---------- 样式引用素材 ---------- */
    const resDir = roles.resDir;
    for (const [sectionName, section] of Object.entries(cssDoc ?? {})) {
        if (!/^STYLE\d+$/.test(sectionName)) {
            continue;
        }
        for (const key of ['NM_IMG', 'HL_IMG']) {
            const raw = section?.[key];
            if (!raw) {
                continue;
            }
            const parts = String(raw).split(',');
            const name = parts[0]?.trim();
            const index = parts[1]?.trim();
            if (!name || !index) {
                push({
                    level: 'error',
                  code: 'ref.image.format',
                    path: docPaths.css,
                    section: sectionName,
                    key,
                    message: `${key}=${raw} 格式应为 素材名,切片序号`,
                });
                continue;
            }
            const png = joinPath(resDir, `${name}.png`);
            const til = joinPath(resDir, `${name}.til`);
            if (!exists(png) || !exists(til)) {
                push({
                    level: 'error',
                    code: 'ref.image.missing',
                    path: docPaths.css,
                    section: sectionName,
                    key,
                    message: `引用的素材 ${name} 缺少 png 或 til`,
                });
                continue;
            }
            const tilText = texts.get(til) ?? (await input.readText(til));
            if (tilText) {
                const tilDoc = iniToJson(tilText);
                if (!tilDoc[`IMG${index}`]) {
                    push({
                        level: 'error',
                        code: 'ref.image.index',
                        path: docPaths.css,
                        section: sectionName,
                        key,
                        message: `${name}.til 中不存在 IMG${index}`,
                    });
                }
            }
        }
    }

    /* ---------- 未引用的样式 ---------- */
    const usedStyles = new Set<string>();
    for (const doc of [boardDoc, genDoc, candDoc, docs.hint]) {
        for (const section of Object.values(doc ?? {})) {
            for (const [key, raw] of Object.entries(section ?? {})) {
                if (!STYLE_KEY.test(key)) {
                    continue;
                }
                for (const token of String(raw ?? '').split(',').map(item => item.trim())) {
                    if (/^\d+$/.test(token)) {
                        usedStyles.add(`STYLE${token}`);
                    }
                }
            }
        }
    }
    const styleNames = Object.keys(cssDoc).filter(name => /^STYLE\d+$/.test(name));
    const unused = styleNames.filter(name => !usedStyles.has(name));
    if (styleNames.length && unused.length) {
        push({
            level: 'info',
            code: 'style.unused',
            path: docPaths.css,
            message: `有 ${unused.length} 个 STYLE 没有被当前布局引用（共 ${styleNames.length} 个）`,
        });
    }

    return issues.sort((a, b) => {
        const rank = { error: 0, warn: 1, info: 2 } as const;
        return rank[a.level] - rank[b.level];
    });
}

function snippet(value: string): string {
    const text = String(value ?? '').trim().replace(/\s+/g, ' ');
    return text.length > 18 ? `${text.slice(0, 18)}…` : text;
}

interface DuplicateKey {
    section: string;
    key: string;
    /** 重复出现的那一行。 */
    line: number;
    /** 第一次出现的那一行。 */
    firstLine: number;
    value: string;
    firstValue: string;
}

/** 原文级查重复键；解析成对象后重复项已经被覆盖。 */
function findDuplicateKeys(text: string): DuplicateKey[] {
    const result: DuplicateKey[] = [];
    let section = '';
    const seen = new Map<string, Map<string, { line: number; value: string }>>();
    String(text ?? '')
        .split(/\r\n|\r|\n/)
        .forEach((rawLine, index) => {
            const line = rawLine.trim();
            if (!line || line.startsWith(';') || line.startsWith('#')) {
                return;
            }
            const sec = line.match(/^\[\s*([^\]]*)\s*\]$/);
            if (sec) {
                section = sec[1];
                return;
            }
            const param = line.match(/^([A-Za-z][\w.\-]*)\s*=\s*(.*)$/);
            if (!param || !section) {
                return;
            }
            const keys = seen.get(section) ?? new Map<string, { line: number; value: string }>();
            const first = keys.get(param[1]);
            if (first) {
                result.push({
                    section,
                    key: param[1],
                    line: index + 1,
                    firstLine: first.line,
                    value: param[2],
                    firstValue: first.value,
                });
            } else {
                keys.set(param[1], { line: index + 1, value: param[2] });
            }
            seen.set(section, keys);
        });
    return result;
}
