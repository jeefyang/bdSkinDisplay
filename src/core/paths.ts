export function joinPath(...parts: (string | undefined | null)[]): string {
    return parts
        .map(part =>
            String(part ?? '')
                .trim()
                .replace(/\\/g, '/')
                .replace(/^\.?\/+/, '')
                .replace(/\/+$/, ''),
        )
        .filter(Boolean)
        .join('/');
}

export function dirname(path: string): string {
    const clean = String(path ?? '').replace(/\\/g, '/');
    const index = clean.lastIndexOf('/');
    return index >= 0 ? clean.slice(0, index) : '';
}

export function basename(path: string): string {
    const clean = String(path ?? '').replace(/\\/g, '/');
    const index = clean.lastIndexOf('/');
    return index >= 0 ? clean.slice(index + 1) : clean;
}

export function extensionOf(path: string): string {
    const name = basename(path);
    const index = name.lastIndexOf('.');
    return index >= 0 ? name.slice(index + 1).toLowerCase() : '';
}

export function normalizeNameKey(name: string): string {
    return String(name ?? '')
        .normalize('NFC')
        .trim()
        .toLowerCase();
}

export function sanitizeName(name: string): string {
    return String(name ?? '')
        .normalize('NFC')
        .replace(/[\u0000-\u001f\\/]/g, '')
        .trim()
        .slice(0, 80);
}

/** 用于下载文件名：去掉 Windows 不允许的字符。 */
export function fileSafeName(name: string): string {
    return (
        String(name ?? '')
            .normalize('NFC')
            .replace(/[\u0000-\u001f\\/:*?"<>|]/g, '')
            .trim()
            .slice(0, 80) || '皮肤'
    );
}

export function uniqueName(base: string, existingKeys: Set<string>): string {
    const clean = sanitizeName(base) || '皮肤包';
    if (!existingKeys.has(normalizeNameKey(clean))) {
        return clean;
    }
    let index = 2;
    while (existingKeys.has(normalizeNameKey(`${clean} (${index})`))) {
        index += 1;
    }
    return `${clean} (${index})`;
}
