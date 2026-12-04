import { iniToJson } from './ini';
import { joinPath } from './paths';
import type { IniDoc, Piece } from './types';

export interface AssetSource {
    /** 皮肤 id + 变体 + assetRevision，用于让缓存随皮肤/覆盖操作失效。 */
    cacheKey: string;
    readText(path: string): Promise<string | null>;
    readBlob(path: string): Promise<Blob | null>;
}

interface Asset {
    url: string;
    img: HTMLImageElement;
    w: number;
    h: number;
    til: IniDoc;
}

const assetCache = new Map<string, Promise<Asset>>();
const cutCache = new Map<string, string>();
const pieceCache = new Map<string, Promise<Piece[]>>();
const objectUrls = new Set<string>();

function loadImage(url: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('无法解码图片'));
        img.src = url;
    });
}

function loadAsset(source: AssetSource, path: string): Promise<Asset> {
    const key = `${source.cacheKey}|${path}`;
    const cached = assetCache.get(key);
    if (cached) {
        return cached;
    }
    const task = (async () => {
        const blob = await source.readBlob(path);
        if (!blob) {
            throw new Error(`缺少图片 ${path}`);
        }
        const url = URL.createObjectURL(blob);
        objectUrls.add(url);
        try {
            const img = await loadImage(url);
            const tilPath = path.replace(/\.png$/i, '.til');
            let tilText: string | null = null;
            try {
                tilText = await source.readText(tilPath);
            } catch {
                tilText = null;
            }
            return {
                url,
                img,
                w: img.naturalWidth,
                h: img.naturalHeight,
                til: tilText ? iniToJson(tilText) : {},
            };
        } catch (err) {
            objectUrls.delete(url);
            URL.revokeObjectURL(url);
            throw err;
        }
    })();
    assetCache.set(key, task);
    task.catch(() => assetCache.delete(key));
    return task;
}

function cut(asset: Asset, x: number, y: number, w: number, h: number): string {
    const key = `${asset.url}|${x},${y},${w},${h}`;
    const cached = cutCache.get(key);
    if (cached) {
        return cached;
    }
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, w);
    canvas.height = Math.max(1, h);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
        return '';
    }
    ctx.drawImage(asset.img, x, y, w, h, 0, 0, w, h);
    const data = canvas.toDataURL('image/png');
    cutCache.set(key, data);
    return data;
}

/** 按 til 的九宫格定义，把一张切片铺到目标尺寸。 */
async function buildPieces(
    source: AssetSource,
    pngPath: string,
    index: string | number,
    targetW: number,
    targetH: number,
    isBack: boolean,
    scale = 1,
): Promise<Piece[]> {
    const key = `${source.cacheKey}|${pngPath}|${index}|${targetW}x${targetH}|${isBack ? 1 : 0}|${scale}`;
    const cached = pieceCache.get(key);
    if (cached) {
        return cached;
    }
    const task = (async () => {
        const asset = await loadAsset(source, pngPath);
        const til = asset.til[`IMG${index}`];
        if (!til) {
            console.warn(`缺少切片 IMG${index}：${pngPath}`);
            return [];
        }
        const sourceRect = String(til.SOURCE_RECT ?? '').split(',').map(Number);
        if (sourceRect.length < 4 || sourceRect.some(n => !Number.isFinite(n))) {
            return [];
        }
        const [sX, sY, sW, sH] = sourceRect;
        const scaleParts = String(til.SCALE ?? '')
            .split(',')
            .map(part => part.trim())
            .filter(Boolean)
            .map(Number);
        const tiling = scaleParts.some(n => n === 0);
        let innerStr = til.INNER_RECT;
        if (isBack && !innerStr) {
            innerStr = til.SOURCE_RECT;
        }
        if (!innerStr) {
            if (tiling) {
                return [{ src: cut(asset, sX, sY, sW, sH), x: 0, y: 0, w: targetW, h: targetH, tile: 'xy' as const, tileW: sW, tileH: sH }];
            }
            const w = sW * scale;
            const h = sH * scale;
            return [{ src: cut(asset, sX, sY, sW, sH), x: (targetW - w) / 2, y: (targetH - h) / 2, w, h }];
        }
        const inner = String(innerStr).split(',').map(Number);
        if (inner.length < 4 || inner.some(n => !Number.isFinite(n))) {
            return [];
        }
        const [iX, iY, iW, iH] = inner;
        const curW = targetW - (sW - iW);
        const curH = targetH - (sH - iH);
        const grid: number[][] = [
            [sX, sY, iX - sX, iY - sY, 0, 0],
            [iX, sY, iW, iY - sY, iX - sX, 0, curW, iY - sY],
            [iX + iW, sY, sX + sW - iX - iW, iY - sY, curW + iX - sX, 0],
            [sX, iY, iX - sX, iH, 0, iY - sY, 0, curH],
            [iX, iY, iW, iH, iX - sX, iY - sY, curW, curH],
            [iX + iW, iY, sX + sW - iX - iW, iH, curW + iX - sX, iY - sY, 0, curH],
            [sX, iY + iH, iX - sX, sY + sH - iY - iH, 0, iY - sY + curH],
            [iX, iY + iH, iW, sY + sH - iY - iH, iX - sX, iY - sY + curH, curW, 0],
            [iX + iW, iY + iH, sX + sW - iX - iW, sY + sH - iY - iH, curW + iX - sX, iY - sY + curH],
        ];
        const pieces: Piece[] = [];
        for (let gi = 0; gi < grid.length; gi++) {
            const [capX, capY, capW, capH, imgX, imgY, imgW, imgH] = grid[gi];
            if (capW <= 0 || capH <= 0) {
                continue;
            }
            const w = imgW || capW;
            const h = imgH || capH;
            const tile = tiling ? (gi === 1 || gi === 7 ? 'x' : gi === 3 || gi === 5 ? 'y' : gi === 4 ? 'xy' : null) : null;
            pieces.push({
                src: cut(asset, capX, capY, capW, capH),
                x: imgX,
                y: imgY,
                w,
                h,
                ...(tile ? { tile, tileW: capW, tileH: capH } : {}),
            });
        }
        return pieces;
    })();
    pieceCache.set(key, task);
    task.catch(() => pieceCache.delete(key));
    return task;
}

/** 解析 NM_IMG=素材名,序号 */
export function parseImageTag(value: string | undefined | null): { name: string; index: string } | null {
    if (!value) {
        return null;
    }
    const parts = String(value).split(',');
    if (parts.length < 2 || !parts[0]) {
        return null;
    }
    return { name: parts[0], index: parts[1] };
}

export async function piecesFromTag(
    source: AssetSource,
    resDir: string,
    tag: string | undefined | null,
    targetW: number,
    targetH: number,
    isBack = false,
    scale = 1,
): Promise<Piece[]> {
    const parsed = parseImageTag(tag);
    if (!parsed) {
        return [];
    }
    const pngPath = joinPath(resDir, `${parsed.name}.png`);
    try {
        return await buildPieces(source, pngPath, parsed.index, targetW, targetH, isBack, scale);
    } catch (err) {
        console.warn(err);
        return [];
    }
}

/** 不做九宫格拉伸，直接按 SOURCE_RECT 取一张原图（图标使用）。 */
export async function rawPieceFromTag(
    source: AssetSource,
    resDir: string,
    tag: string | undefined | null,
): Promise<Piece | null> {
    const parsed = parseImageTag(tag);
    if (!parsed) {
        return null;
    }
    try {
        const asset = await loadAsset(source, joinPath(resDir, `${parsed.name}.png`));
        const til = asset.til[`IMG${parsed.index}`];
        if (!til) {
            return null;
        }
        const rect = String(til.SOURCE_RECT ?? '').split(',').map(Number);
        if (rect.length < 4 || rect.some(n => !Number.isFinite(n))) {
            return null;
        }
        const [x, y, w, h] = rect;
        return { src: cut(asset, x, y, w, h), x: 0, y: 0, w, h };
    } catch (err) {
        console.warn(err);
        return null;
    }
}

export function clearImageCache() {
    assetCache.clear();
    cutCache.clear();
    pieceCache.clear();
    for (const url of objectUrls) {
        URL.revokeObjectURL(url);
    }
    objectUrls.clear();
}
