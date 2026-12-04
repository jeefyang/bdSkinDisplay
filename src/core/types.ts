export type IniSection = Record<string, string>;
export type IniDoc = Record<string, IniSection>;

export type Mode = 'list' | 'cand' | 'key' | 'icon' | 'multi';
export type DocName = 'css' | 'board' | 'gen' | 'cand' | 'hint';

export type Variant = 'original' | 'working';
export type FileKind = 'ini' | 'text' | 'image' | 'audio' | 'binary';

export interface AppOptions {
    /** 是否模拟“有候选字”状态 */
    isPersist: boolean;
    /** 是否启用状态补丁 */
    isStatus: boolean;
    /** 当前状态码，如 S4 */
    curStatus: string;
    mode: Mode;
    selectedKey: string;
    selectedIcon: string;
    multiKeys: string[];
    multiDelta: string;
    highlightColor: string;
    /** 0 表示自动适应窗口 */
    zoom: number;
}

export interface SkinDocs {
    css: IniDoc;
    board: IniDoc;
    gen: IniDoc;
    cand: IniDoc;
    hint: IniDoc;
}

export interface ManifestEntry {
    path: string;
    kind: 'text' | 'binary';
    size: number;
}

export interface SkinMeta {
    id: string;
    name: string;
    nameKey: string;
    sourceName: string;
    createdAt: number;
    updatedAt: number;
    topPrefix: string;
    boardPath: string;
    assetRevision: number;
    manifest: ManifestEntry[];
}

export interface SkinFileMeta extends ManifestEntry {
    dirty: boolean;
}

export interface SkinFileRecord {
    skinId: string;
    variant: Variant;
    path: string;
    kind: 'text' | 'binary';
    blob: Blob;
    text: string | null;
    encoding: 'utf-8' | 'gb18030';
    eol: '\n' | '\r\n';
    bom: boolean;
    size: number;
}

export interface BoardCandidate {
    path: string;
    dir: string;
    orientation: 'port' | 'land' | 'other';
    theme: string;
}

export interface LayoutInfo {
    topPrefix: string;
    resDir: string;
    cssPath: string;
    boards: BoardCandidate[];
    defaultBoard: string;
    warnings: string[];
}

export interface RolePaths {
    board: string;
    gen: string;
    css: string;
    cand: string;
    hint: string;
    boardDir: string;
    skinTop: string;
    resDir: string;
}

export interface Piece {
    src: string;
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface TextLayer {
    text: string;
    color: string;
    fontSize: number;
    fontWeight: number;
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface StyleLayer {
    id: string;
    nm: Piece[];
    hl: Piece[];
    nmText?: TextLayer;
    hlText?: TextLayer;
}

export interface RenderKey {
    name: string;
    x: number;
    y: number;
    w: number;
    h: number;
    layers: StyleLayer[];
}

export interface RenderCell {
    name: string;
    x: number;
    y: number;
    w: number;
    h: number;
    layers: StyleLayer[];
}

export interface RenderIcon {
    name: string;
    x: number;
    y: number;
    w: number;
    h: number;
    layers: StyleLayer[];
}

export interface RenderModel {
    width: number;
    height: number;
    panelW: number;
    panelH: number;
    candW: number;
    candH: number;
    candX: number;
    panel: StyleLayer[];
    keys: RenderKey[];
    cells: RenderCell[];
    candLayers: StyleLayer[];
    icons: RenderIcon[];
}

export interface HistoryItem {
    key: string;
    type: 'key' | 'icon';
}

export type IssueLevel = 'error' | 'warn' | 'info';

export interface LintIssue {
    id: string;
    level: IssueLevel;
    code: string;
    path: string;
    section?: string;
    key?: string;
    message: string;
}

export interface HealthState {
    open: boolean;
    running: boolean;
    issues: LintIssue[];
    checkedAt: number;
}

export interface PickerState {
    type: 'function' | 'status';
    title: string;
    onPick: (value: string) => void;
}
