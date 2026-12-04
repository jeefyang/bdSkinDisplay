export type IniSection = Record<string, string>;
export type IniDoc = Record<string, IniSection>;

export type Mode = 'list' | 'cand' | 'key' | 'icon' | 'multi';
export type DocName = 'css' | 'board' | 'gen' | 'cand' | 'hint';

export interface AppOptions {
    /** 皮肤根目录，相对 index.html / public 根 */
    dirBase: string;
    resDir: string;
    cssDir: string;
    cssName: string;
    boardDir: string;
    boardName: string;
    genName: string;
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

export interface SkinUrls {
    css: string;
    board: string;
    gen: string;
    cand: string;
    hint: string;
    /** 皮肤根目录 */
    base: string;
    /** 素材目录 */
    res: string;
    /** 键盘文件所在目录 */
    boardDir: string;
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

export interface PickerState {
    type: 'function' | 'status';
    title: string;
    onPick: (value: string) => void;
}
