/**
 * 文档格式转换的公共类型。
 *
 * 每种输入格式实现一个 Converter，由 index.ts 按扩展名注册；
 * 以后加 pdf/xlsx 之类只需要再写一个转换器并注册进去。
 */

export interface ConvertResult {
    /** 转换出的纯文本 */
    text: string;
    /** 来源格式名（如 DOCX），供界面拼 summary */
    format: string;
    /** 非空段落/表格块数，供界面拼 summary */
    paragraphs: number;
    /** 字符数（按 Unicode 码点计），供界面拼 summary */
    characters: number;
}

export interface Converter {
    /** 稳定的标识，用于日志与测试 */
    id: string;
    /** 支持的扩展名（小写、不带点） */
    extensions: string[];
    /** input[accept] 用的过滤串 */
    accept: string;
    /** 转换器显示名的 i18n 键，界面 t() 后展示 */
    label: string;
    convert: (file: File) => Promise<ConvertResult>;
}

/** 转换错误码，界面层据此映射 doc_convert.error.<code> 的多语言文案 */
export type ConvertErrorCode =
    | 'not_zip'
    | 'truncated'
    | 'local_header'
    | 'unsupported_method'
    | 'browser_unsupported'
    | 'decompress_failed'
    | 'file_too_large'
    | 'entry_too_large'
    | 'read_failed'
    | 'no_body_part'
    | 'xml_parse'
    | 'no_body'
    | 'empty_text';

/** 转换失败时抛出；code 供界面映射多语言文案，message 仅用于日志排查 */
export class ConvertError extends Error {
    readonly code: ConvertErrorCode;
    constructor(code: ConvertErrorCode, message?: string) {
        super(message ?? code);
        this.name = 'ConvertError';
        this.code = code;
    }
}
