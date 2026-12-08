// A small offline QR encoder: byte mode, error correction level M, versions 1 to 10
// (up to 213 bytes), which is plenty for a pairing URL. Written after the QR Code
// standard (ISO/IEC 18004); no network, no dependency.

/** Error correction codewords per block and block count, level M, versions 1..10. */
const ECC_PER_BLOCK = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const NUM_BLOCKS = [1, 1, 2, 2, 4, 4, 4, 4, 5, 5];
const MAX_VERSION = ECC_PER_BLOCK.length;
const FORMAT_BITS_M = 0;

const bit = (x: number, i: number): boolean => ((x >>> i) & 1) !== 0;

function alignmentPositions(ver: number): number[] {
  if (ver === 1) return [];
  const n = Math.floor(ver / 7) + 2;
  const size = ver * 4 + 17;
  const step = Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2;
  const out = [6];
  for (let pos = size - 7; out.length < n; pos -= step) out.splice(1, 0, pos);
  return out;
}

function rawDataModules(ver: number): number {
  let r = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const n = Math.floor(ver / 7) + 2;
    r -= (25 * n - 10) * n - 55;
    if (ver >= 7) r -= 36;
  }
  return r;
}

const dataCodewords = (ver: number) =>
  Math.floor(rawDataModules(ver) / 8) - ECC_PER_BLOCK[ver - 1] * NUM_BLOCKS[ver - 1];

function gfMul(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}

/** The `degree` Reed-Solomon check bytes of `data`. */
export function reedSolomon(data: number[], degree: number): number[] {
  const gen = new Array<number>(degree).fill(0);
  gen[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      gen[j] = gfMul(gen[j], root);
      if (j + 1 < degree) gen[j] ^= gen[j + 1];
    }
    root = gfMul(root, 2);
  }
  const rem = new Array<number>(degree).fill(0);
  for (const b of data) {
    const factor = b ^ (rem.shift() as number);
    rem.push(0);
    gen.forEach((c, i) => (rem[i] ^= gfMul(c, factor)));
  }
  return rem;
}

function addEcc(data: number[], ver: number): number[] {
  const blocks = NUM_BLOCKS[ver - 1];
  const eccLen = ECC_PER_BLOCK[ver - 1];
  const rawCodewords = Math.floor(rawDataModules(ver) / 8);
  const shortBlocks = blocks - (rawCodewords % blocks);
  const shortLen = Math.floor(rawCodewords / blocks);
  const parts: { data: number[]; ecc: number[] }[] = [];
  for (let i = 0, k = 0; i < blocks; i++) {
    const len = shortLen - eccLen + (i < shortBlocks ? 0 : 1);
    const d = data.slice(k, k + len);
    k += len;
    parts.push({ data: d, ecc: reedSolomon(d, eccLen) });
  }
  const out: number[] = [];
  for (let i = 0; i < parts[blocks - 1].data.length; i++)
    parts.forEach((p) => {
      if (i < p.data.length) out.push(p.data[i]);
    });
  for (let i = 0; i < eccLen; i++) parts.forEach((p) => out.push(p.ecc[i]));
  return out;
}

class Grid {
  readonly size: number;
  readonly dark: boolean[][];
  readonly fn: boolean[][];
  constructor(readonly ver: number) {
    this.size = ver * 4 + 17;
    const make = () => Array.from({ length: this.size }, () => new Array<boolean>(this.size).fill(false));
    this.dark = make();
    this.fn = make();
  }
  set(x: number, y: number, v: boolean) {
    this.dark[y][x] = v;
    this.fn[y][x] = true;
  }
  drawFunctionPatterns() {
    const s = this.size;
    for (let i = 0; i < s; i++) {
      this.set(6, i, i % 2 === 0);
      this.set(i, 6, i % 2 === 0);
    }
    for (const [cx, cy] of [[3, 3], [s - 4, 3], [3, s - 4]])
      for (let dy = -4; dy <= 4; dy++)
        for (let dx = -4; dx <= 4; dx++) {
          const d = Math.max(Math.abs(dx), Math.abs(dy));
          const x = cx + dx;
          const y = cy + dy;
          if (x >= 0 && x < s && y >= 0 && y < s) this.set(x, y, d !== 2 && d !== 4);
        }
    const al = alignmentPositions(this.ver);
    al.forEach((ax, i) =>
      al.forEach((ay, j) => {
        if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) return;
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) this.set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }),
    );
    this.drawFormat(0);
    if (this.ver >= 7) {
      let rem = this.ver;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      const bits = (this.ver << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const a = s - 11 + (i % 3);
        const b = Math.floor(i / 3);
        this.set(a, b, bit(bits, i));
        this.set(b, a, bit(bits, i));
      }
    }
  }
  drawFormat(mask: number) {
    const s = this.size;
    const data = (FORMAT_BITS_M << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;
    for (let i = 0; i <= 5; i++) this.set(8, i, bit(bits, i));
    this.set(8, 7, bit(bits, 6));
    this.set(8, 8, bit(bits, 7));
    this.set(7, 8, bit(bits, 8));
    for (let i = 9; i < 15; i++) this.set(14 - i, 8, bit(bits, i));
    for (let i = 0; i < 8; i++) this.set(s - 1 - i, 8, bit(bits, i));
    for (let i = 8; i < 15; i++) this.set(8, s - 15 + i, bit(bits, i));
    this.set(8, s - 8, true);
  }
  drawCodewords(cw: number[]) {
    let i = 0;
    for (let right = this.size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < this.size; vert++)
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          const up = ((right + 1) & 2) === 0;
          const y = up ? this.size - 1 - vert : vert;
          if (!this.fn[y][x] && i < cw.length * 8) {
            this.dark[y][x] = bit(cw[i >>> 3], 7 - (i & 7));
            i++;
          }
        }
    }
  }
  applyMask(mask: number) {
    for (let y = 0; y < this.size; y++)
      for (let x = 0; x < this.size; x++) {
        const inv = [
          (x + y) % 2 === 0,
          y % 2 === 0,
          x % 3 === 0,
          (x + y) % 3 === 0,
          (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
          ((x * y) % 2) + ((x * y) % 3) === 0,
          (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
          (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
        ][mask];
        if (!this.fn[y][x] && inv) this.dark[y][x] = !this.dark[y][x];
      }
  }
  penalty(): number {
    const s = this.size;
    let p = 0;
    const lines = [
      ...this.dark,
      ...Array.from({ length: s }, (_, x) => this.dark.map((row) => row[x])),
    ];
    for (const line of lines) {
      let run = 1;
      for (let i = 1; i <= s; i++) {
        if (i < s && line[i] === line[i - 1]) run++;
        else {
          if (run >= 5) p += run - 2;
          run = 1;
        }
      }
      const str = line.map((b) => (b ? "1" : "0")).join("");
      for (const pat of ["10111010000", "00001011101"]) {
        for (let at = str.indexOf(pat); at >= 0; at = str.indexOf(pat, at + 1)) p += 40;
      }
    }
    for (let y = 0; y < s - 1; y++)
      for (let x = 0; x < s - 1; x++) {
        const c = this.dark[y][x];
        if (c === this.dark[y][x + 1] && c === this.dark[y + 1][x] && c === this.dark[y + 1][x + 1]) p += 3;
      }
    const total = s * s;
    const darkCount = this.dark.reduce((n, row) => n + row.filter(Boolean).length, 0);
    p += (Math.ceil(Math.abs(darkCount * 20 - total * 10) / total) - 1) * 10;
    return p;
  }
}

/** The QR matrix of `text` (UTF-8, byte mode, level M): `true` is a dark module. Throws when it does not fit. */
export function encodeQr(text: string): boolean[][] {
  const bytes = [...new TextEncoder().encode(text)];
  let ver = 1;
  const countBits = (v: number) => (v >= 10 ? 16 : 8);
  while (ver <= MAX_VERSION && 4 + countBits(ver) + bytes.length * 8 > dataCodewords(ver) * 8) ver++;
  if (ver > MAX_VERSION) throw new Error("QR: text too long");
  const capacity = dataCodewords(ver) * 8;
  const bits: number[] = [];
  const push = (v: number, n: number) => {
    for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1);
  };
  push(4, 4);
  push(bytes.length, countBits(ver));
  bytes.forEach((b) => push(b, 8));
  push(0, Math.min(4, capacity - bits.length));
  push(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) push(pad, 8);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));

  const grid = new Grid(ver);
  grid.drawFunctionPatterns();
  grid.drawCodewords(addEcc(data, ver));
  let best = 0;
  let bestScore = Infinity;
  for (let m = 0; m < 8; m++) {
    grid.applyMask(m);
    grid.drawFormat(m);
    const score = grid.penalty();
    if (score < bestScore) {
      best = m;
      bestScore = score;
    }
    grid.applyMask(m);
  }
  grid.applyMask(best);
  grid.drawFormat(best);
  return grid.dark;
}

/** An SVG of the code with a 4-module quiet zone as one SVG path (`d`) over a `size`-module viewBox. */
export function qrPath(matrix: boolean[][]): { path: string; size: number } {
  const quiet = 4;
  const parts: string[] = [];
  matrix.forEach((row, y) =>
    row.forEach((on, x) => {
      if (on) parts.push(`M${x + quiet},${y + quiet}h1v1h-1z`);
    }),
  );
  return { path: parts.join(""), size: matrix.length + quiet * 2 };
}
