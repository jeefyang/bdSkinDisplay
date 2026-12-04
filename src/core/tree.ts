import type { ManifestEntry } from './types';

export interface TreeNode {
    name: string;
    path: string;
    isDir: boolean;
    children: TreeNode[];
    size?: number;
    kind?: 'text' | 'binary';
    dirty?: boolean;
}

function sortTree(node: TreeNode) {
    node.children.sort((a, b) => {
        if (a.isDir !== b.isDir) {
            return a.isDir ? -1 : 1;
        }
        return a.name.localeCompare(b.name, 'zh-Hans-CN');
    });
    for (const child of node.children) {
        sortTree(child);
    }
}

export function buildFileTree(
    manifest: ManifestEntry[],
    dirty: Record<string, true> = {},
): TreeNode[] {
    const root: TreeNode = { name: '', path: '', isDir: true, children: [] };
    for (const entry of manifest) {
        const parts = entry.path.split('/').filter(Boolean);
        let current = root;
        let prefix = '';
        parts.forEach((part, index) => {
            prefix = prefix ? `${prefix}/${part}` : part;
            const isFile = index === parts.length - 1;
            let node = current.children.find(child => child.name === part && child.isDir === !isFile);
            if (!node) {
                node = { name: part, path: prefix, isDir: !isFile, children: [] };
                current.children.push(node);
            }
            if (isFile) {
                node.size = entry.size;
                node.kind = entry.kind;
                node.dirty = !!dirty[entry.path];
            }
            current = node;
        });
    }
    sortTree(root);
    return root.children;
}

/** 只保留匹配过滤词的节点；目录只要后代有匹配就保留。 */
export function filterTree(nodes: TreeNode[], query: string): TreeNode[] {
    const keyword = query.trim().toLowerCase();
    if (!keyword) {
        return nodes;
    }
    const walk = (node: TreeNode): TreeNode | null => {
        if (!node.isDir) {
            return node.path.toLowerCase().includes(keyword) ? node : null;
        }
        const children = node.children.map(walk).filter((child): child is TreeNode => !!child);
        if (children.length) {
            return { ...node, children };
        }
        return node.path.toLowerCase().includes(keyword) ? { ...node, children: [] } : null;
    };
    return nodes.map(walk).filter((node): node is TreeNode => !!node);
}

export function collectFiles(nodes: TreeNode[]): TreeNode[] {
    const files: TreeNode[] = [];
    const walk = (node: TreeNode) => {
        if (node.isDir) {
            node.children.forEach(walk);
        } else {
            files.push(node);
        }
    };
    nodes.forEach(walk);
    return files;
}
