export type FieldKind = 'text' | 'number' | 'select' | 'color' | 'style' | 'offset' | 'function' | 'status';

export interface FieldDef {
    key: string;
    label: string;
    kind?: FieldKind;
    tip?: string;
    options?: { label: string; value: string }[];
    /** 状态补丁不覆盖这些字段，始终写基础按键 */
    baseOnly?: boolean;
    placeholder?: string;
}

export const KEY_FIELDS: FieldDef[] = [
    { key: 'BACK_STYLE', label: '按键背景', kind: 'style', tip: '按键背景引用的样式编号' },
    {
        key: 'FORE_STYLE',
        label: '按键前景',
        kind: 'style',
        tip: '允许多个前景，用英文逗号分隔。例如 1,88,200 表示三个前景。',
    },
    {
        key: 'POS_TYPE',
        label: '前景偏移',
        kind: 'offset',
        tip: '与前景一一对应，引用 gen.ini 中的 OFFSET 编号，0 表示居中。',
    },
    { key: 'VIEW_RECT', label: '坐标', baseOnly: true, tip: 'X,Y,宽,高，相对面板左上角。' },
    { key: 'TOUCH_RECT', label: '点击范围', baseOnly: true, tip: '实际点击区域；宽高为 0 表示不可点击。' },
    { key: 'UP', label: '上划', kind: 'function' },
    { key: 'DOWN', label: '下划', kind: 'function' },
    { key: 'LEFT', label: '左划', kind: 'function' },
    { key: 'RIGHT', label: '右划', kind: 'function' },
    { key: 'CENTER', label: '点击', kind: 'function', tip: '点击后传给内核的字符或功能。' },
    { key: 'SHOW', label: '回馈键值', tip: '向内核反馈点击此键后的键值。' },
    { key: 'HOLD', label: '长按', kind: 'function', tip: '长按对应的字符或功能；不能与 HOLDSYM 同时使用。' },
    { key: 'HOLDSYM', label: '长按字符集', tip: '长按后可选的一组字符，字符之间无分隔符。' },
    {
        key: 'STAT_STYLE',
        label: '状态补丁',
        kind: 'status',
        baseOnly: true,
        placeholder: 'S4_1|S14_2',
        tip: '例如 S4_1|S14_2：处于 S4 时使用 TIP1，处于 S14 时使用 TIP2。',
    },
    { key: 'SPACE_VOICE_XY', label: '空格语音坐标', tip: '5.15+，原点在空格键左上角。' },
];

export const ICON_FIELDS: FieldDef[] = [
    { key: 'BACK_STYLE', label: '图标背景', kind: 'style' },
    { key: 'FORE_STYLE', label: '图标前景', kind: 'style' },
    { key: 'SIZE', label: '图标大小', baseOnly: true, tip: '宽,高；图片只做居中摆放，不拉伸。' },
    { key: 'KEY', label: '点击功能', kind: 'function', tip: 'ICON 只支持功能键，不支持输出字符。' },
    {
        key: 'ANCHOR_TYPE',
        label: '锚点',
        kind: 'select',
        baseOnly: true,
        options: [
            { label: '1 左上角', value: '1' },
            { label: '2 中上', value: '2' },
            { label: '3 右上角', value: '3' },
            { label: '4 中左', value: '4' },
            { label: '5 正中心', value: '5' },
            { label: '6 中右', value: '6' },
            { label: '7 左下角', value: '7' },
            { label: '8 中下', value: '8' },
            { label: '9 右下角', value: '9' },
        ],
    },
    { key: 'POS', label: '锚点偏移', baseOnly: true, tip: '以锚点为原点，向右、向下为正。' },
    {
        key: 'PERSIST',
        label: '显示时机',
        kind: 'select',
        options: [
            { label: '都不显示', value: '0' },
            { label: '无候选字时显示', value: '1' },
            { label: '有候选字时显示', value: '2' },
            { label: '有无候选字都显示', value: '3' },
        ],
    },
    { key: 'STAT_STYLE', label: '状态补丁', kind: 'status', baseOnly: true, placeholder: 'S9_1' },
];

export const LIST_FIELDS: FieldDef[] = [
    { key: 'BACK_STYLE', label: '列表背景', kind: 'style', tip: '列表边框/背景样式。' },
    { key: 'CELL_STYLE', label: '单元格样式', kind: 'style' },
    { key: 'FORE_STYLE', label: '文字样式', kind: 'style' },
    { key: 'SCROLL_STYLE', label: '滚动条样式', kind: 'style' },
    { key: 'CELL_SIZE', label: '单元格尺寸', tip: '宽,高。' },
    { key: 'POS', label: '起始位置', tip: 'X,Y，相对面板左上角。' },
    {
        key: 'TYPE',
        label: '列表类型',
        kind: 'select',
        options: [
            { label: '面板内，永久显示', value: '0' },
            { label: '面板内，有列表项时显示', value: '1' },
            { label: '面板上方，始终显示', value: '2' },
            { label: '面板上方，有列表项时显示', value: '3' },
        ],
    },
    { key: 'LIST_NUM', label: '显示数量', tip: '可见单元格数量，超出后滚动。' },
    {
        key: 'LIST_ORDER',
        label: '排列方向',
        kind: 'select',
        options: [
            { label: '竖排', value: '0' },
            { label: '横排', value: '1' },
        ],
    },
    { key: 'NAMES', label: '显示内容', tip: '每个单元格用半角空格隔开。' },
    { key: 'VALUES', label: '对应行为', tip: '按下后执行的符号或功能键，用半角空格隔开。' },
    { key: 'PADDING', label: '内边距', tip: '左,上,右,下。' },
    {
        key: 'SCROLL_SIDE',
        label: '滚动条方向',
        kind: 'select',
        options: [
            { label: '默认，向内', value: '0' },
            { label: '向外', value: '1' },
        ],
    },
];

export const CAND_FIELDS: FieldDef[] = [
    { key: 'BACK_STYLE', label: '候选栏背景', kind: 'style' },
    { key: 'FORE_STYLE', label: '候选字样式', kind: 'style' },
    { key: 'CELL_STYLE', label: '单元格样式', kind: 'style', tip: '分隔线、按下效果。' },
    { key: 'PADDING', label: '内边距', tip: '左,上,右,下，用于给右侧图标留空间。' },
    { key: 'FIRST_GAP', label: '首选额外间距' },
    { key: 'FIRST_FORE', label: '首选字样式', kind: 'style' },
    { key: 'FIRST_BACK', label: '首选背景', kind: 'style' },
    { key: 'ICON_NUM', label: '图标数量' },
    { key: 'CELL_W', label: '候选字间距' },
    { key: 'MORE_W', label: '更多按钮宽度', tip: '为 0 表示不需要更多按钮。' },
    { key: 'TIP_NUM', label: '补丁数量' },
];

export const STYLE_FIELDS: FieldDef[] = [
    { key: 'NM_IMG', label: '普通切片', tip: '素材名,切片序号。素材名不写 .png 后缀。' },
    { key: 'HL_IMG', label: '高亮切片', tip: '格式同上。' },
    { key: 'NM_COLOR', label: '普通颜色', kind: 'color' },
    { key: 'HL_COLOR', label: '高亮颜色', kind: 'color' },
    { key: 'BORDER_COLOR', label: '边框颜色', kind: 'color' },
    { key: 'BORDER_SIZE', label: '边框粗细' },
    { key: 'SHOW', label: '显示文字' },
    { key: 'FONT_NAME', label: '字体名称' },
    { key: 'FONT_SIZE', label: '字号' },
    { key: 'FONT_WEIGHT', label: '字重' },
];

export const OFFSET_FIELDS: FieldDef[] = [
    { key: 'POS', label: '偏移坐标', tip: '自身矩阵中心相对目标矩阵中心的偏移，向右向下为正。' },
];
