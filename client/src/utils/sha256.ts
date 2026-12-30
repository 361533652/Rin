// 纯 JS 增量 SHA-256：分片读取大文件，避免把 5GB 文件一次性读进内存。
// WebCrypto 的 crypto.subtle.digest 只支持一次性输入，不够用。

const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(x: number, n: number): number {
    return (x >>> n) | (x << (32 - n));
}

export class Sha256 {
    private h = new Uint32Array([
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
        0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ]);
    private pending = new Uint8Array(64);
    private pendingLen = 0;
    private total = 0;
    private w = new Uint32Array(64);

    update(data: Uint8Array): void {
        this.total += data.length;
        let pos = 0;
        if (this.pendingLen > 0) {
            const take = Math.min(64 - this.pendingLen, data.length);
            this.pending.set(data.subarray(0, take), this.pendingLen);
            this.pendingLen += take;
            pos = take;
            if (this.pendingLen === 64) {
                this.compress(this.pending, 0);
                this.pendingLen = 0;
            }
        }
        while (data.length - pos >= 64) {
            this.compress(data, pos);
            pos += 64;
        }
        if (pos < data.length) {
            this.pending.set(data.subarray(pos), 0);
            this.pendingLen = data.length - pos;
        }
    }

    digest(): Uint8Array {
        const bitLen = this.total * 8;
        const padLen = ((this.pendingLen + 9 + 63) >> 6) << 6;
        const pad = new Uint8Array(padLen);
        pad.set(this.pending.subarray(0, this.pendingLen));
        pad[this.pendingLen] = 0x80;
        const lo = bitLen % 0x100000000;
        const hi = Math.floor(bitLen / 0x100000000);
        const dv = new DataView(pad.buffer);
        dv.setUint32(padLen - 8, hi, false);
        dv.setUint32(padLen - 4, lo, false);
        for (let off = 0; off < padLen; off += 64) this.compress(pad, off);

        const out = new Uint8Array(32);
        const odv = new DataView(out.buffer);
        for (let i = 0; i < 8; i++) odv.setUint32(i * 4, this.h[i], false);
        return out;
    }

    private compress(data: Uint8Array, off: number): void {
        const w = this.w;
        for (let i = 0; i < 16; i++) {
            const j = off + i * 4;
            w[i] = (data[j] << 24) | (data[j + 1] << 16) | (data[j + 2] << 8) | data[j + 3];
        }
        for (let i = 16; i < 64; i++) {
            const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
            const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
            w[i] = w[i - 16] + s0 + w[i - 7] + s1;
        }
        let a = this.h[0], b = this.h[1], c = this.h[2], d = this.h[3];
        let e = this.h[4], f = this.h[5], g = this.h[6], h = this.h[7];
        for (let i = 0; i < 64; i++) {
            const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
            const ch = (e & f) ^ (~e & g);
            const t1 = (h + S1 + ch + K[i] + w[i]) | 0;
            const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
            const maj = (a & b) ^ (a & c) ^ (b & c);
            const t2 = (S0 + maj) | 0;
            h = g; g = f; f = e; e = (d + t1) | 0;
            d = c; c = b; b = a; a = (t1 + t2) | 0;
        }
        this.h[0] = (this.h[0] + a) >>> 0;
        this.h[1] = (this.h[1] + b) >>> 0;
        this.h[2] = (this.h[2] + c) >>> 0;
        this.h[3] = (this.h[3] + d) >>> 0;
        this.h[4] = (this.h[4] + e) >>> 0;
        this.h[5] = (this.h[5] + f) >>> 0;
        this.h[6] = (this.h[6] + g) >>> 0;
        this.h[7] = (this.h[7] + h) >>> 0;
    }
}

export function toHex(bytes: Uint8Array): string {
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, '0');
    return s;
}

/** 计算 Blob/File 的 SHA-256（小写十六进制） */
export async function sha256File(
    file: Blob,
    onProgress?: (loaded: number) => void,
    chunkSize = 4 * 1024 * 1024,
): Promise<string> {
    const hasher = new Sha256();
    for (let start = 0; start < file.size; start += chunkSize) {
        const buf = new Uint8Array(await file.slice(start, start + chunkSize).arrayBuffer());
        hasher.update(buf);
        onProgress?.(Math.min(file.size, start + chunkSize));
    }
    return toHex(hasher.digest());
}
