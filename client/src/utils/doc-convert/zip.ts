/**
 * 极简 ZIP 读取器。
 *
 * docx 就是一个 ZIP 包，我们只需要取出 word/document.xml 这一个条目。
 * 不引第三方库的原因：只需要「读中央目录 + 解一个 deflate 条目」这点功能，
 * DecompressionStream('deflate-raw') 浏览器原生就有（'deflate-raw' 需 Chrome 103+ / Safari 16.4+ / Firefox 113+）。
 */
import { ConvertError } from './types';

const EOCD_SIG = 0x06054b50;
const CEN_SIG = 0x02014b50;
const LOC_SIG = 0x04034b50;

/** 中央目录可能带 comment，所以 EOCD 要从尾部往前找，最多扫 64KB */
const EOCD_MAX_SCAN = 0xffff + 22;

/** 条目解压后尺寸上限（64MB）：正文 XML 通常只有几 MB，这已很宽裕；
 * 防止恶意「zip 炸弹」把内存撑到几个 GB 让标签页崩溃 */
const MAX_INFLATED_BYTES = 64 * 1024 * 1024;

export interface ZipEntry {
    name: string;
    compressedSize: number;
    uncompressedSize: number;
    method: number;
    localHeaderOffset: number;
}

function findEocd(view: DataView): number {
    const len = view.byteLength;
    const start = Math.max(0, len - EOCD_MAX_SCAN);
    for (let i = len - 22; i >= start; i--) {
        if (view.getUint32(i, true) !== EOCD_SIG) continue;
        // EOCD 之后必须恰好是 commentLen 字节的 comment；comment 里的签名是假命中，继续向前扫
        if (view.getUint16(i + 20, true) === len - i - 22) return i;
    }
    return -1;
}

/** 列出全部条目（只读元信息，不解压） */
export function listEntries(buf: ArrayBuffer): ZipEntry[] {
    const view = new DataView(buf);
    const eocd = findEocd(view);
    if (eocd < 0) throw new ConvertError('not_zip');

    const count = view.getUint16(eocd + 10, true);
    let p = view.getUint32(eocd + 16, true);
    const decoder = new TextDecoder();
    const entries: ZipEntry[] = [];

    for (let i = 0; i < count; i++) {
        if (p + 46 > view.byteLength || view.getUint32(p, true) !== CEN_SIG) break;
        const nameLen = view.getUint16(p + 28, true);
        const extraLen = view.getUint16(p + 30, true);
        const commentLen = view.getUint16(p + 32, true);
        // 整条记录（含 name/extra/comment）必须落在文件内，否则是截断的损坏文件
        if (p + 46 + nameLen + extraLen + commentLen > view.byteLength) throw new ConvertError('truncated');
        const nameBytes = new Uint8Array(buf, p + 46, nameLen);
        entries.push({
            name: decoder.decode(nameBytes),
            method: view.getUint16(p + 10, true),
            compressedSize: view.getUint32(p + 20, true),
            uncompressedSize: view.getUint32(p + 24, true),
            localHeaderOffset: view.getUint32(p + 42, true),
        });
        p += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
}

/** 取出指定条目的解压后内容；找不到返回 undefined */
export async function readEntry(buf: ArrayBuffer, wanted: string): Promise<Uint8Array | undefined> {
    const entry = listEntries(buf).find(e => e.name === wanted);
    if (!entry) return undefined;

    const view = new DataView(buf);
    const lho = entry.localHeaderOffset;
    if (lho + 30 > view.byteLength || view.getUint32(lho, true) !== LOC_SIG) {
        throw new ConvertError('local_header');
    }
    // 局部头的名字/扩展区长度可能和中央目录不同，必须重新读
    const nameLen = view.getUint16(lho + 26, true);
    const extraLen = view.getUint16(lho + 28, true);
    const dataStart = lho + 30 + nameLen + extraLen;
    // 压缩数据必须完整落在文件内，防止越界读
    if (dataStart + entry.compressedSize > view.byteLength) throw new ConvertError('truncated');
    const data = new Uint8Array(buf, dataStart, entry.compressedSize);

    if (entry.method === 0) return data;
    if (entry.method !== 8) throw new ConvertError('unsupported_method');

    if (typeof DecompressionStream === 'undefined') {
        throw new ConvertError('browser_unsupported');
    }
    // 中央目录声明的尺寸可能撒谎，解压前先查一次，解压时再累计一次
    if (entry.uncompressedSize > MAX_INFLATED_BYTES) throw new ConvertError('entry_too_large');

    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const reader = stream.getReader();
    // 中央目录给了尺寸就按它一次分配、原地写入：chunks 累积再拼接会让解压数据在内存里存两份，
    // 大文档下这会在转码前后顶到 GB 级，是实际会卡住页面的开销。
    // 声明尺寸为 0（data descriptor 写出的包）或中途发现偏小时，才退回 chunks 累积。
    let out: Uint8Array | undefined = entry.uncompressedSize > 0 ? new Uint8Array(entry.uncompressedSize) : undefined;
    let chunks: Uint8Array[] | undefined;
    let total = 0;
    try {
        for (;;) {
            const { done, value } = await reader.read();
            if (done || !value) break;
            const next = total + value.byteLength;
            // 流式累计，超限立即终止，不等整个流解完
            if (next > MAX_INFLATED_BYTES) throw new ConvertError('entry_too_large');
            if (out && next <= out.byteLength) {
                out.set(value, total);
            } else if (out) {
                // 中央目录低报了尺寸：扩容一次，之后继续原地写
                const grown = new Uint8Array(Math.min(MAX_INFLATED_BYTES, Math.max(next, out.byteLength * 2)));
                grown.set(out.subarray(0, total), 0);
                grown.set(value, total);
                out = grown;
            } else {
                (chunks ??= []).push(value);
            }
            total = next;
        }
    } catch (e) {
        // 无论超限还是流损坏，都提前终止解压流，避免继续往内存里解
        void reader.cancel().catch(() => {});
        throw e instanceof ConvertError ? e : new ConvertError('decompress_failed');
    }

    if (out) {
        // 通常正好用完；声明尺寸偏大时裁掉尾部，避免把多分配的空字节传给后面的解码器
        return total === out.byteLength ? out : out.subarray(0, total);
    }
    const joined = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks ?? []) {
        joined.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return joined;
}
