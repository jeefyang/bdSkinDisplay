import { basename, dirname, joinPath } from './paths';
import type { BoardCandidate, IniDoc, LayoutInfo, ManifestEntry, RolePaths } from './types';

function actualPath(manifest: ManifestEntry[], candidate: string): string {
    if (!candidate) {
        return '';
    }
    const lower = candidate.toLowerCase();
    const hit = manifest.find(entry => entry.path.toLowerCase() === lower);
    return hit ? hit.path : '';
}

export function findResDir(skinTop: string, manifest: ManifestEntry[]): string {
    const cssDirs = [
        ...new Set(
            manifest
                .filter(entry => /\.css$/i.test(entry.path))
                .map(entry => dirname(entry.path))
                .filter(dir => basename(dir).toLowerCase() === 'res'),
        ),
    ];
    const expected = joinPath(skinTop, 'res');
    if (cssDirs.some(dir => dir.toLowerCase() === expected.toLowerCase())) {
        return expected;
    }
    if (cssDirs.some(dir => dir.toLowerCase() === 'res')) {
        return 'res';
    }
    if (cssDirs.length) {
        return cssDirs.sort((a, b) => a.length - b.length || a.localeCompare(b))[0];
    }
    return expected;
}

export function findCss(resDir: string, manifest: ManifestEntry[]): string {
    const inRes = manifest.filter(
        entry => /\.css$/i.test(entry.path) && (!resDir || dirname(entry.path).toLowerCase() === resDir.toLowerCase()),
    );
    const preferred = inRes.find(entry => basename(entry.path).toLowerCase() === 'default.css');
    if (preferred) {
        return preferred.path;
    }
    if (inRes.length) {
        return inRes[0].path;
    }
    const any = manifest.find(entry => /\.css$/i.test(entry.path));
    return any?.path ?? '';
}

export function pickDefaultBoard(boards: BoardCandidate[]): string {
    if (!boards.length) {
        return '';
    }
    const scored = boards.map(board => {
        const name = basename(board.path).toLowerCase();
        let score = 0;
        if (board.orientation === 'port') {
            score += 100;
        } else if (board.orientation === 'other') {
            score += 5;
        }
        if (name === 'py_9.ini') {
            score += 50;
        } else if (name.startsWith('py')) {
            score += 30;
        }
        if (name.includes('_9')) {
            score += 10;
        }
        return { board, score };
    });
    scored.sort((a, b) => b.score - a.score || a.board.path.localeCompare(b.board.path));
    return scored[0].board.path;
}

export function detectLayout(manifest: ManifestEntry[], docs: Record<string, IniDoc>): LayoutInfo {
    const genDirs = new Set(
        manifest
            .filter(entry => basename(entry.path).toLowerCase() === 'gen.ini')
            .map(entry => dirname(entry.path).toLowerCase()),
    );
    const boards: BoardCandidate[] = [];
    for (const entry of manifest) {
        if (!/\.ini$/i.test(entry.path) || basename(entry.path).toLowerCase() === 'gen.ini') {
            continue;
        }
        const doc = docs[entry.path];
        if (!doc || (!doc.PANEL && !doc.KEY1)) {
            continue;
        }
        const dir = dirname(entry.path);
        if (genDirs.size && !genDirs.has(dir.toLowerCase())) {
            continue;
        }
        const dirName = basename(dir).toLowerCase();
        const orientation = dirName === 'port' ? 'port' : dirName === 'land' ? 'land' : 'other';
        const theme =
            orientation === 'other' ? basename(dir) : basename(dirname(dir));
        boards.push({ path: entry.path, dir, orientation, theme });
    }
    const defaultBoard = pickDefaultBoard(boards);
    const boardDir = defaultBoard ? dirname(defaultBoard) : '';
    const topPrefix = boardDir ? dirname(boardDir) : '';
    const resDir = findResDir(topPrefix, manifest);
    return {
        topPrefix,
        resDir,
        cssPath: findCss(resDir, manifest),
        boards,
        defaultBoard,
        warnings: [],
    };
}

export function rolePaths(
    boardPath: string,
    docs: Record<string, IniDoc>,
    manifest: ManifestEntry[],
): RolePaths {
    const board = actualPath(manifest, boardPath) || boardPath;
    const boardDir = dirname(board);
    const skinTop = dirname(boardDir);
    const resDir = findResDir(skinTop, manifest);
    const css = findCss(resDir, manifest);
    const genCandidate = joinPath(boardDir, 'gen.ini');
    const gen = actualPath(manifest, genCandidate);
    const boardDoc = docs[board] ?? {};
    const genDoc = docs[gen] ?? {};
    const candName = boardDoc.CAND?.LAYOUT_NAME || genDoc.CAND?.LAYOUT_NAME || '';
    const hintName = boardDoc.HINT?.LAYOUT_NAME || genDoc.HINT?.LAYOUT_NAME || '';
    return {
        board,
        gen,
        css,
        cand: candName ? actualPath(manifest, joinPath(boardDir, `${candName}.cnd`)) : '',
        hint: hintName ? actualPath(manifest, joinPath(boardDir, `${hintName}.pop`)) : '',
        boardDir,
        skinTop,
        resDir,
    };
}
