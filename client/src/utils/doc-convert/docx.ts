/**
 * DOCX → 纯文本。
 *
 * docx 的正文在 word/document.xml 里，是 OOXML（WordprocessingML）。
 * 这里按 localName 遍历，不依赖前缀是不是 "w"，因为不同生成器（Word / WPS / LibreOffice / pandoc）
 * 用的命名空间前缀并不统一，写死 "w:t" 会在某些文件上取不到文字。
 */
import { ConvertError, type ConvertResult } from './types';
import { readEntry } from './zip';

const DOC_PART = 'word/document.xml';

/** 输入文件上限（64MB）：转换全在浏览器内存里做，过大的压缩包直接拒绝 */
const MAX_FILE_BYTES = 64 * 1024 * 1024;

/** 收集段落可见文字时的临时缓冲 */
type Sink = { text: string };

function isEl(n: Node): n is Element {
    return n.nodeType === Node.ELEMENT_NODE;
}

// 用 childNodes 而不是 children：XML 文档里前者的类型更可靠
function children(el: Element): Element[] {
    return Array.prototype.slice.call(el.childNodes).filter(isEl) as Element[];
}

/** mc:AlternateContent 的 Choice/Fallback 是同一内容的两份呈现，只取一份，避免文字重复 */
function alternateBranch(el: Element): Element | undefined {
    const branches = children(el);
    return branches.find(b => b.localName === 'Choice') ?? branches.find(b => b.localName === 'Fallback');
}

/**
 * 段落内联内容 → 字符串。
 * 只认「可见文字」相关的几类节点，其余（书签、域代码、修订标记）忽略或继续下钻。
 */
function inlineText(el: Element, sink: Sink): void {
    for (const child of children(el)) {
        switch (child.localName) {
            case 't':
                sink.text += child.textContent ?? '';
                break;
            case 'tab':
                sink.text += '\t';
                break;
            case 'br':
            case 'cr':
                sink.text += '\n';
                break;
            case 'noBreakHyphen':
                sink.text += '-';
                break;
            // 修订里被删掉的文字不属于最终稿，跳过
            case 'delText':
            case 'instrText':
            case 'pPr':
            case 'rPr':
                break;
            // Choice/Fallback 是同一内容的两份呈现，只取一份
            case 'AlternateContent': {
                const branch = alternateBranch(child);
                if (branch) inlineText(branch, sink);
                break;
            }
            // 图片、脚注引用等本身没有文字（alt 文本在 wp:docPr 的 descr 等属性上，不会提取），
            // 域结果等内联内容继续下钻
            default:
                inlineText(child, sink);
        }
    }
}

function paragraphText(p: Element): string {
    const sink: Sink = { text: '' };
    inlineText(p, sink);
    // 行尾空白没有意义，但保留行首缩进
    return sink.text.replace(/[ \t]+$/gm, '');
}

/** 行/单元格级的内容控件（sdt/sdtContent）和 customXml 会在 tr/tc 外包一层，先解包再收集 */
function unwrapBlocks(el: Element, localName: 'tr' | 'tc'): Element[] {
    const out: Element[] = [];
    for (const child of children(el)) {
        if (child.localName === localName) out.push(child);
        else if (child.localName === 'sdt' || child.localName === 'sdtContent' || child.localName === 'customXml') {
            out.push(...unwrapBlocks(child, localName));
        }
    }
    return out;
}

/** 单张表的文字：行内单元格用 tab 分隔，行与行用换行 */
function tableText(tbl: Element): string {
    const rows: string[] = [];
    for (const tr of unwrapBlocks(tbl, 'tr')) {
        const cells: string[] = [];
        for (const tc of unwrapBlocks(tr, 'tc')) {
            const cellParas: string[] = [];
            collectBlocks(tc, cellParas);
            cells.push(cellParas.join(' ').trim());
        }
        if (cells.length > 0) rows.push(cells.join('\t'));
    }
    return rows.join('\n');
}

/**
 * 按块级元素收集正文：段落一行、表格若干行。
 * 递归下钻是因为内容常被 sdt（内容控件）、customXml 之类包一层。
 */
function collectBlocks(el: Element, out: string[]): void {
    for (const child of children(el)) {
        switch (child.localName) {
            case 'p':
                out.push(paragraphText(child));
                break;
            case 'tbl':
                out.push(tableText(child));
                break;
            // 这些是纯样式/属性节点，不含正文
            case 'sectPr':
            case 'pPr':
            case 'tblPr':
            case 'trPr':
            case 'tcPr':
            case 'rPr':
                break;
            // Choice/Fallback 是同一内容的两份呈现，只取一份
            case 'AlternateContent': {
                const branch = alternateBranch(child);
                if (branch) collectBlocks(branch, out);
                break;
            }
            default:
                collectBlocks(child, out);
        }
    }
}

function normalize(text: string): string {
    return text
        // 三个以上连续空行压成两个，Word 里常有一堆空段
        .replace(/\n{3,}/g, '\n\n')
        // 行尾空格
        .replace(/[ \t]+$/gm, '')
        .trim();
}

export async function docxToText(file: File): Promise<ConvertResult> {
    if (file.size > MAX_FILE_BYTES) throw new ConvertError('file_too_large');

    let xmlBytes: Uint8Array | undefined;
    try {
        const buf = await file.arrayBuffer();
        xmlBytes = await readEntry(buf, DOC_PART);
    } catch (e) {
        // ConvertError 已带错误码，原样透传；其余异常（文件读取失败等）兜底为通用损坏提示
        throw e instanceof ConvertError ? e : new ConvertError('read_failed');
    }

    if (!xmlBytes) {
        throw new ConvertError('no_body_part');
    }

    const xml = new TextDecoder('utf-8').decode(xmlBytes);
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length > 0) {
        throw new ConvertError('xml_parse');
    }

    const body = doc.documentElement.localName === 'body'
        ? doc.documentElement
        : Array.from(doc.documentElement.getElementsByTagName('*')).find(e => e.localName === 'body');
    if (!body) throw new ConvertError('no_body');

    const blocks: string[] = [];
    collectBlocks(body, blocks);

    const text = normalize(blocks.join('\n\n'));
    if (!text) {
        throw new ConvertError('empty_text');
    }

    const paras = blocks.filter(b => b.trim().length > 0).length;
    // 字符数按 Unicode 码点计，emoji 之类不会被算成两个
    return { text, format: 'DOCX', paragraphs: paras, characters: Array.from(text).length };
}
