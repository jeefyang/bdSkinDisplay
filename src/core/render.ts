import { hasNumbers, splitList, toNumberList } from './ini';
import { piecesFromTag, rawPieceFromTag, type AssetSource } from './images';
import { getFinalKey, mergeGenDefaults } from './skin';
import type {
    AppOptions,
    IniDoc,
    Piece,
    RenderCell,
    RenderIcon,
    RenderKey,
    RenderModel,
    SkinDocs,
    StyleLayer,
    TextLayer,
} from './types';

export interface RenderAssets {
    source: AssetSource;
    resDir: string;
    /** css GLOBAL.FOR 换算出的缩放比例，用于字体和非拉伸切片。 */
    scale?: number;
}

function cssColor(value: string | undefined | null): string {
    const raw = String(value ?? '').trim().replace(/^#/, '');
    if (!raw) {
        return '';
    }
    if (/^[0-9a-f]{8}$/i.test(raw)) {
        const a = parseInt(raw.slice(0, 2), 16) / 255;
        const r = parseInt(raw.slice(2, 4), 16);
        const g = parseInt(raw.slice(4, 6), 16);
        const b = parseInt(raw.slice(6, 8), 16);
        return `rgba(${r}, ${g}, ${b}, ${a})`;
    }
    if (/^[0-9a-f]{3,6}$/i.test(raw)) {
        return `#${raw}`;
    }
    return raw;
}

function textProps(css: Record<string, string> | undefined, scale: number) {
    return {
        fontSize: Math.round((Number(css?.FONT_SIZE) || 0) * scale),
        fontWeight: Number(css?.FONT_WEIGHT) || 400,
        shadowColor: css?.BORDER_COLOR ? cssColor(css.BORDER_COLOR) : undefined,
        shadowSize: Math.round((Number(css?.BORDER_SIZE) || 0) * scale),
    };
}

function offsetOf(gen: IniDoc, type: string | undefined): [number, number] {    if (!type) {
        return [0, 0];
    }
    const pos = gen[`OFFSET${type}`]?.POS;
    if (!pos) {
        return [0, 0];
    }
    const list = toNumberList(pos);
    if (!hasNumbers(list)) {
        return [0, 0];
    }
    return [list[0] || 0, list[1] || 0];
}

interface LayerOptions {
    dx?: number;
    dy?: number;
    isBack?: boolean;
    isCand?: boolean;
}

async function buildStyleLayer(
    styleTag: string | undefined | null,
    viewW: number,
    viewH: number,
    docs: SkinDocs,
    assets: RenderAssets,
    opts: LayerOptions = {},
): Promise<StyleLayer | null> {
    if (!styleTag) {
        return null;
    }
    const styleName = `STYLE${styleTag}`;
    const css = docs.css[styleName];
    if (!css) {
        return null;
    }
    const scale = assets.scale ?? 1;
    let nmTag = css.NM_IMG;
    const hlTag = css.HL_IMG;
    if (opts.isCand && !nmTag) {
        nmTag = hlTag;
    }
    const [nm, hl] = await Promise.all([
        piecesFromTag(assets.source, assets.resDir, nmTag, viewW, viewH, opts.isBack, scale),
        piecesFromTag(assets.source, assets.resDir, hlTag, viewW, viewH, opts.isBack, scale),
    ]);
    const dx = opts.dx || 0;
    const dy = opts.dy || 0;
    const shift = (list: Piece[]): Piece[] => list.map(p => ({ ...p, x: p.x + dx, y: p.y + dy }));

    const { fontSize, fontWeight, shadowColor, shadowSize } = textProps(css, scale);
    const show = css.SHOW;
    let nmText: TextLayer | undefined;
    let hlText: TextLayer | undefined;
    if (show) {
        const nmColor = css.NM_COLOR || css.HL_COLOR;
        if (nmColor) {
            nmText = {
                text: show,
                color: cssColor(nmColor),
                fontSize,
                fontWeight,
                shadowColor,
                shadowSize,
                x: dx,
                y: dy,
                w: viewW,
                h: viewH,
            };
        }
        if (css.HL_COLOR) {
            hlText = {
                text: show,
                color: cssColor(css.HL_COLOR),
                fontSize,
                fontWeight,
                shadowColor,
                shadowSize,
                x: dx,
                y: dy,
                w: viewW,
                h: viewH,
            };
        }
    }

    const nmPieces = shift(nm);
    const hlPieces = shift(hl);
    if (!nmPieces.length && !hlPieces.length && !nmText && !hlText) {
        return null;
    }
    return { id: styleName, nm: nmPieces, hl: hlPieces, nmText, hlText };
}

async function buildLayerList(
    tags: string[],
    viewW: number,
    viewH: number,
    docs: SkinDocs,
    assets: RenderAssets,
    optsFor: (index: number) => LayerOptions,
    opts: LayerOptions = {},
): Promise<StyleLayer[]> {
    const layers = await Promise.all(
        tags.map((tag, index) => buildStyleLayer(tag, viewW, viewH, docs, assets, { ...opts, ...optsFor(index) })),
    );
    return layers.filter((l): l is StyleLayer => !!l);
}

async function buildPanel(docs: SkinDocs, assets: RenderAssets) {
    const panel = docs.board.PANEL;
    const size = panel ? toNumberList(panel.SIZE) : [];
    const w = hasNumbers(size) ? size[0] : 0;
    const h = hasNumbers(size) ? size[1] : 0;
    if (!panel) {
        return { layers: [] as StyleLayer[], w, h };
    }
    const tags = [panel.BACK_STYLE ?? '', ...splitList(panel.FORE_STYLE)];
    const layers = await buildLayerList(tags, w, h, docs, assets, () => ({}), {});
    return { layers, w, h };
}

async function buildKeys(docs: SkinDocs, op: AppOptions, assets: RenderAssets): Promise<RenderKey[]> {
    const names = Object.keys(docs.board).filter(name => name.startsWith('KEY'));
    const built = await Promise.all(
        names.map(async (name): Promise<RenderKey | null> => {
            const data = docs.board[name];
            if (!data?.VIEW_RECT) {
                return null;
            }
            const rect = toNumberList(data.VIEW_RECT);
            if (!hasNumbers(rect) || rect.length < 4) {
                return null;
            }
            const final = getFinalKey(name, 'key', op, docs);
            const tip = final !== name ? docs.board[final] : undefined;
            const cur = tip || data;
            const layers: StyleLayer[] = [];

            if (cur.BACK_STYLE) {
                const layer = await buildStyleLayer(cur.BACK_STYLE, rect[2], rect[3], docs, assets, { isBack: true });
                if (layer) {
                    layers.push(layer);
                }
            }
            if (cur.FORE_STYLE) {
                const tags = splitList(cur.FORE_STYLE);
                const posTypes = splitList(cur.POS_TYPE);
                for (let i = 0; i < tags.length; i++) {
                    if (!tags[i]) {
                        continue;
                    }
                    const [dx, dy] = offsetOf(docs.gen, posTypes[i]);
                    const layer = await buildStyleLayer(tags[i], rect[2], rect[3], docs, assets, { dx, dy });
                    if (layer) {
                        layers.push(layer);
                    }
                }
            }
            return { name, x: rect[0], y: rect[1], w: rect[2], h: rect[3], layers };
        }),
    );
    return built.filter((k): k is RenderKey => !!k);
}

interface ListBuild {
    cells: RenderCell[];
    layers: StyleLayer[];
    above: boolean;
    x: number;
    y: number;
    w: number;
    h: number;
    scroll: { x: number; y: number; w: number; h: number; color: string } | null;
}

const emptyList = (): ListBuild => ({ cells: [], layers: [], above: false, x: 0, y: 0, w: 0, h: 0, scroll: null });

async function buildList(docs: SkinDocs, assets: RenderAssets): Promise<ListBuild> {
    const list = docs.board.LIST;
    if (!list) {
        return emptyList();
    }
    const cellSize = toNumberList(list.CELL_SIZE);
    if (!hasNumbers(cellSize) || cellSize.length < 2) {
        return emptyList();
    }
    const padding = toNumberList(list.PADDING);
    const pad = [
        Number.isFinite(padding[0]) ? padding[0] : 0,
        Number.isFinite(padding[1]) ? padding[1] : 0,
        Number.isFinite(padding[2]) ? padding[2] : 0,
        Number.isFinite(padding[3]) ? padding[3] : 0,
    ];
    const pos = toNumberList(list.POS);
    const baseX = (Number.isFinite(pos[0]) ? pos[0] : 0) + pad[0];
    const baseY = (Number.isFinite(pos[1]) ? pos[1] : 0) + pad[1];
    const count = Number(list.LIST_NUM) || 0;
    const names = String(list.NAMES ?? '')
        .split(/\s+/)
        .filter(Boolean);
    const horizontal = list.LIST_ORDER === '1';
    const innerW = cellSize[0] - pad[0] - pad[2];
    const innerH = cellSize[1] - pad[1] - pad[3];
    const fontCss = docs.css[`STYLE${list.FORE_STYLE}`];
    const font = textProps(fontCss, assets.scale ?? 1);

    const cells: RenderCell[] = [];
    let x = baseX;
    let y = baseY;
    for (let i = 0; i < count; i++) {
        if (i > 0) {
            x += horizontal ? cellSize[0] : 0;
            y += horizontal ? 0 : cellSize[1];
        }
        const layers: StyleLayer[] = [];
        if (list.CELL_STYLE) {
            const layer = await buildStyleLayer(list.CELL_STYLE, cellSize[0], cellSize[1], docs, assets);
            if (layer) {
                layers.push(layer);
            }
        }
        const text = names[i];
        if (text && fontCss) {
            const nmColor = fontCss.NM_COLOR || fontCss.HL_COLOR;
            const nmText: TextLayer | undefined = nmColor
                ? {
                      text,
                      color: cssColor(nmColor),
                      fontSize: font.fontSize,
                      fontWeight: font.fontWeight,
                      shadowColor: font.shadowColor,
                      shadowSize: font.shadowSize,
                      x: 0,
                      y: 0,
                      w: cellSize[0],
                      h: cellSize[1],
                  }
                : undefined;
            const hlText: TextLayer | undefined = fontCss.HL_COLOR
                ? {
                      text,
                      color: cssColor(fontCss.HL_COLOR),
                      fontSize: font.fontSize,
                      fontWeight: font.fontWeight,
                      shadowColor: font.shadowColor,
                      shadowSize: font.shadowSize,
                      x: 0,
                      y: 0,
                      w: cellSize[0],
                      h: cellSize[1],
                  }
                : undefined;
            if (nmText || hlText) {
                layers.push({ id: `list-text-${i}`, nm: [], hl: [], nmText, hlText });
            }
        }
        cells.push({ name: text ?? '', x, y, w: innerW, h: innerH, layers });
    }
    if (!cells.length) {
        return emptyList();
    }

    const minX = Math.min(...cells.map(cell => cell.x));
    const minY = Math.min(...cells.map(cell => cell.y));
    const maxX = Math.max(...cells.map(cell => cell.x + cell.w));
    const maxY = Math.max(...cells.map(cell => cell.y + cell.h));
    const w = maxX - minX;
    const h = maxY - minY;
    const localCells = cells.map(cell => ({ ...cell, x: cell.x - minX, y: cell.y - minY }));
    const above = Number(list.TYPE ?? 0) >= 2;

    const layers: StyleLayer[] = [];
    if (list.BACK_STYLE) {
        const layer = await buildStyleLayer(list.BACK_STYLE, w, h, docs, assets);
        if (layer) {
            layers.push(layer);
        }
    }

    let scroll: ListBuild['scroll'] = null;
    const scrollCss = list.SCROLL_STYLE ? docs.css[`STYLE${list.SCROLL_STYLE}`] : undefined;
    const scrollColor = scrollCss ? cssColor(scrollCss.NM_COLOR || scrollCss.HL_COLOR) : '';
    if (scrollColor) {
        const thickness = Math.max(3, Math.round(Math.min(cellSize[0], cellSize[1]) * 0.06));
        scroll = horizontal
            ? { x: 0, y: h - thickness, w, h: thickness, color: scrollColor }
            : { x: w - thickness, y: 0, w: thickness, h, color: scrollColor };
    }

    return { cells: localCells, layers, above, x: above ? 0 : minX, y: above ? 0 : minY, w, h, scroll };
}

async function buildIcon(
    name: string,
    docs: SkinDocs,
    op: AppOptions,
    assets: RenderAssets,
    candW: number,
    candH: number,
): Promise<RenderIcon | null> {
    const data = docs.cand[name];
    if (!data) {
        return null;
    }
    const persist = data.PERSIST;
    if (persist === '0') {
        return null;
    }
    if (persist === '1' && op.isPersist) {
        return null;
    }
    if (persist === '2' && !op.isPersist) {
        return null;
    }

    const final = getFinalKey(name, 'icon', op, docs);
    const cur = final !== name && docs.cand[final] ? docs.cand[final] : data;
    const size = toNumberList(data.SIZE);
    const hasSize = hasNumbers(size) && size.length >= 2;
    const pos = toNumberList(data.POS);
    const anchor = Number(data.ANCHOR_TYPE ?? 1) || 1;
    const anchorX = [candW, 0, candW / 2][anchor % 3];
    const anchorY = [0, candH / 2, candH][Math.floor((anchor - 1) / 3)];

    const tags = [cur.BACK_STYLE ?? '', ...splitList(cur.FORE_STYLE)];
    const layers: StyleLayer[] = [];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const tag of tags) {
        if (!tag) {
            continue;
        }
        const styleName = `STYLE${tag}`;
        const css = docs.css[styleName];
        if (!css) {
            continue;
        }
        const nm: Piece[] = [];
        const hl: Piece[] = [];
        for (const [imageTag, target] of [
            [css.NM_IMG, nm],
            [css.HL_IMG, hl],
        ] as const) {
            const piece = await rawPieceFromTag(assets.source, assets.resDir, imageTag);
            if (!piece) {
                continue;
            }
            let ox = 0;
            let oy = 0;
            if (hasSize) {
                ox += (size[0] - piece.w) / 2;
                oy += (size[1] - piece.h) / 2;
            }
            ox += anchorX + (Number.isFinite(pos[0]) ? pos[0] : 0);
            oy += anchorY + (Number.isFinite(pos[1]) ? pos[1] : 0);
            target.push({ ...piece, x: ox, y: oy });
            minX = Math.min(minX, ox);
            minY = Math.min(minY, oy);
            maxX = Math.max(maxX, ox + piece.w);
            maxY = Math.max(maxY, oy + piece.h);
        }
        if (nm.length || hl.length) {
            layers.push({ id: styleName, nm, hl });
        }
    }

    if (!layers.length || !Number.isFinite(minX)) {
        return null;
    }
    for (const layer of layers) {
        for (const piece of [...layer.nm, ...layer.hl]) {
            piece.x -= minX;
            piece.y -= minY;
        }
    }
    return {
        name,
        x: minX,
        y: minY,
        w: Math.max(1, maxX - minX),
        h: Math.max(1, maxY - minY),
        layers,
    };
}

interface CandBuild {
    x: number;
    y: number;
    w: number;
    h: number;
    inside: boolean;
    layers: StyleLayer[];
    icons: RenderIcon[];
}

async function buildCand(
    docs: SkinDocs,
    op: AppOptions,
    assets: RenderAssets,
    panelW: number,
): Promise<CandBuild> {
    const cfg = docs.board.CAND;
    const rect = cfg ? toNumberList(cfg.VIEW_RECT) : [];
    const hasRect = hasNumbers(rect) && rect.length >= 4;
    const type = cfg?.TYPE != null && String(cfg.TYPE).trim() !== '' ? Number(cfg.TYPE) : 4;
    const inside = type === 0 || type === 1 || type === 3;
    const w = hasRect && rect[2] > 0 ? rect[2] : panelW;
    const h = hasRect && rect[3] > 0 ? rect[3] : 0;
    const x = inside || type === 2 ? (hasRect ? rect[0] : 0) : 0;
    const y = inside && hasRect ? rect[1] : 0;
    const cand = docs.cand.CAND;
    if (!cfg || !cand || !w || !h) {
        return { x, y, w, h, inside, layers: [], icons: [] };
    }

    const layers: StyleLayer[] = [];
    if (cand.BACK_STYLE) {
        const layer = await buildStyleLayer(cand.BACK_STYLE, w, h, docs, assets, { isBack: true, isCand: true });
        if (layer) {
            layers.push(layer);
        }
    }
    if (cand.FORE_STYLE) {
        for (const tag of splitList(cand.FORE_STYLE)) {
            if (!tag) {
                continue;
            }
            const layer = await buildStyleLayer(tag, w, h, docs, assets, { isCand: true });
            if (layer) {
                layers.push(layer);
            }
        }
    }

    const names = Object.keys(docs.cand).filter(name => name.startsWith('ICON'));
    const built = await Promise.all(names.map(name => buildIcon(name, docs, op, assets, w, h)));
    return { x, y, w, h, inside, layers, icons: built.filter((i): i is RenderIcon => !!i) };
}

export async function buildView(
    docs: SkinDocs,
    op: AppOptions,
    assets: RenderAssets,
): Promise<RenderModel> {
    const viewDocs: SkinDocs = { ...docs, board: mergeGenDefaults(docs.board, docs.gen) };
    const panelSize = toNumberList(viewDocs.board.PANEL?.SIZE);
    const panelGuess = hasNumbers(panelSize) ? panelSize[0] : 0;
    const forRes = Number(docs.css.GLOBAL?.FOR) || 0;
    const scale = forRes > 0 && panelGuess > 0 ? Math.max(0.2, Math.min(4, panelGuess / forRes)) : 1;
    const sized: RenderAssets = { ...assets, scale };

    const panel = await buildPanel(viewDocs, sized);
    const [keys, list, cand] = await Promise.all([
        buildKeys(viewDocs, op, sized),
        buildList(viewDocs, sized),
        buildCand(viewDocs, op, sized, panel.w),
    ]);

    let panelW = panel.w;
    let panelH = panel.h;
    if (!panelW || !panelH) {
        panelW = Math.max(panelW, ...keys.map(k => k.x + k.w), 0);
        panelH = Math.max(panelH, ...keys.map(k => k.y + k.h), 0);
    }
    if (!panelW) {
        panelW = cand.w || list.w || 0;
    }
    if (!panelH) {
        panelH = cand.h || 0;
    }

    const candAbove = !cand.inside && cand.h > 0;
    const aboveH = (candAbove ? cand.h : 0) + (list.above ? list.h : 0);
    const candY = candAbove ? 0 : cand.y;
    const listY = list.above ? (candAbove ? cand.h : 0) : list.y;
    const width = Math.max(panelW, cand.inside ? 0 : cand.x + cand.w, list.above ? list.x + list.w : 0);
    const height = aboveH + panelH;

    return {
        width,
        height,
        panelW,
        panelH,
        candW: cand.w,
        candH: cand.h,
        candX: cand.x,
        candY,
        candInside: cand.inside,
        panel: panel.layers,
        keys,
        cells: list.cells,
        listLayers: list.layers,
        listAbove: list.above,
        listX: list.x,
        listY,
        listW: list.w,
        listH: list.h,
        scroll: list.scroll,
        candLayers: cand.layers,
        icons: cand.icons,
    };
}
