// Nonogram solver — ditulis dari nol untuk bounty make.fun nonogram-solver-01.
// Strategi: propagasi constraint per baris/kolom lewat DP garis (tanpa enumerasi
// semua penempatan), lalu backtracking pada sel yang paling terkekang bila mentok.
// Deterministik penuh: tanpa jam, tanpa acak; batas kerja dihitung dari ukuran puzzle.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNKNOWN = -1;
const EMPTY = 0;
const FILLED = 1;

type Clue = number[];

interface Puzzle {
  w: number;
  h: number;
  rows: Clue[];
  cols: Clue[];
}

function parsePuzzle(text: string): Puzzle {
  const lines = text.split('\n');
  const head = lines[0].trim().split(/\s+/).map(Number);
  const w = head[0];
  const h = head[1];
  const readClue = (s: string | undefined): Clue => {
    const t = (s ?? '').trim();
    if (t === '' || t === '0') return [];
    return t.split(/\s+/).map(Number);
  };
  const rows: Clue[] = [];
  for (let i = 0; i < h; i++) rows.push(readClue(lines[1 + i]));
  const cols: Clue[] = [];
  for (let j = 0; j < w; j++) cols.push(readClue(lines[1 + h + j]));
  return { w, h, rows, cols };
}

// DP maju atas satu garis: fwd[(i*(m+1)+k)*2+s] = 1 bila k blok pertama
// bisa ditempatkan di sel 0..i-1; s=1 berarti sel i adalah pemisah wajib
// (blok terakhir berakhir tepat di i-1) sehingga sel i harus kosong.
function fwdDP(clue: Clue, known: Int8Array): Uint8Array {
  const n = known.length;
  const m = clue.length;
  const W = m + 1;
  const fwd = new Uint8Array((n + 1) * W * 2);
  const at = (i: number, k: number, s: number): number => (i * W + k) * 2 + s;
  // prefix jumlah sel EMPTY yang diketahui, untuk uji blok O(1)
  const prefEmpty = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) prefEmpty[i + 1] = prefEmpty[i] + (known[i] === EMPTY ? 1 : 0);
  fwd[at(0, 0, 0)] = 1;
  for (let i = 0; i <= n; i++) {
    for (let k = 0; k <= m; k++) {
      // sel i kosong: dari s=0 (bebas) maupun s=1 (pemisah terpenuhi)
      if (i < n && known[i] !== FILLED) {
        if (fwd[at(i, k, 0)] || fwd[at(i, k, 1)]) fwd[at(i + 1, k, 0)] = 1;
      }
      // letakkan blok ke-k mulai di i (hanya dari s=0: butuh pemisah sebelumnya)
      if (k < m && fwd[at(i, k, 0)]) {
        const len = clue[k];
        const end = i + len;
        if (end <= n && prefEmpty[end] - prefEmpty[i] === 0) {
          if (end === n) fwd[at(n, k + 1, 0)] = 1;
          else if (known[end] !== FILLED) fwd[at(end, k + 1, 1)] = 1;
        }
      }
    }
  }
  return fwd;
}

// ---------------------------------------------------------------------------
// DP garis: untuk satu garis (panjang n, clue blocks) dan sel yang sudah
// diketahui (UNKNOWN/EMPTY/FILLED), hitung untuk tiap sel apakah ia BISA
// terisi dan apakah ia BISA kosong di suatu penempatan yang konsisten.
// Mengembalikan null bila tidak ada penempatan yang konsisten (kontradiksi).
// ---------------------------------------------------------------------------
function linePossibilities(
  clue: Clue,
  known: Int8Array,
): { canFill: Uint8Array; canEmpty: Uint8Array } | null {
  const n = known.length;
  const m = clue.length;
  const W = m + 1;
  const fwd = fwdDP(clue, known);
  const fAt = (i: number, k: number, s: number): number => (i * W + k) * 2 + s;
  if (!fwd[fAt(n, m, 0)]) return null;
  // DP balik = DP maju atas garis terbalik (clue dibalik, sel dibalik).
  const revKnown = new Int8Array(n);
  for (let i = 0; i < n; i++) revKnown[i] = known[n - 1 - i];
  const revClue = [...clue].reverse();
  const rev = fwdDP(revClue, revKnown);
  // suf[j][t]: t blok terakhir muat di sel j..n-1; pemisah di ujung kiri
  // suffix boleh berupa sel j-1 sendiri (s=1), yang memang kosong di konteks
  // pemakaian (sel kosong yang diperiksa / pemisah sesudah blok).
  const suf = (j: number, t: number): number =>
    rev[((n - j) * W + t) * 2 + 0] || rev[((n - j) * W + t) * 2 + 1] ? 1 : 0;
  // pref[i][k]: k blok pertama muat di sel 0..i-1; pemisah terakhir boleh
  // berupa sel i sendiri (s=1) bila dipakai sebagai sel kosong.
  const prefAny = (i: number, k: number): number =>
    fwd[fAt(i, k, 0)] || fwd[fAt(i, k, 1)] ? 1 : 0;
  const pref0 = (i: number, k: number): number => fwd[fAt(i, k, 0)];
  const canFill = new Uint8Array(n);
  const canEmpty = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k <= m; k++) {
      if (prefAny(i, k) && suf(i + 1, m - k)) { canEmpty[i] = 1; break; }
    }
  }
  // canFill lewat difference array: tiap awal blok yang valid menandai
  // seluruh rentang bloknya sebagai "bisa terisi" — O(n*m), bukan O(n*m*len).
  const prefEmpty = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) prefEmpty[i + 1] = prefEmpty[i] + (known[i] === EMPTY ? 1 : 0);
  const diff = new Int32Array(n + 1);
  for (let k = 0; k < m; k++) {
    const len = clue[k];
    for (let s = 0; s + len <= n; s++) {
      if (!pref0(s, k)) continue;
      if (prefEmpty[s + len] - prefEmpty[s] !== 0) continue;
      const after = s + len;
      if (after === n) {
        if (m - k - 1 !== 0) continue;
      } else if (known[after] === FILLED || !suf(after + 1, m - k - 1)) continue;
      diff[s]++;
      diff[after]--;
    }
  }
  let acc = 0;
  for (let i = 0; i < n; i++) {
    acc += diff[i];
    if (acc > 0) canFill[i] = 1;
  }
  return { canFill, canEmpty };
}

// ---------------------------------------------------------------------------
// Propagasi: terapkan linePossibilities ke semua baris dan kolom berulang
// sampai fixpoint. Mengembalikan false bila kontradiksi.
// grid: Int8Array h*w, indeks i*w+j.
// ---------------------------------------------------------------------------
function propagate(p: Puzzle, grid: Int8Array): boolean {
  const { w, h } = p;
  const rowKnown = new Int8Array(w);
  const colKnown = new Int8Array(h);
  // Hanya garis yang selnya berubah yang dihitung ulang (dirty set).
  const dirtyRow = new Uint8Array(h).fill(1);
  const dirtyCol = new Uint8Array(w).fill(1);
  let guard = 0;
  for (;;) {
    if (++guard > 100000) return false; // pengaman deterministik
    let anyDirty = false;
    for (let i = 0; i < h; i++) if (dirtyRow[i]) { anyDirty = true; break; }
    if (!anyDirty) for (let j = 0; j < w; j++) if (dirtyCol[j]) { anyDirty = true; break; }
    if (!anyDirty) return true;
    for (let i = 0; i < h; i++) {
      if (!dirtyRow[i]) continue;
      dirtyRow[i] = 0;
      for (let j = 0; j < w; j++) rowKnown[j] = grid[i * w + j];
      // Garis yang sudah penuh: cek murah, tidak perlu DP.
      let hasUnknown = false;
      for (let j = 0; j < w; j++) if (rowKnown[j] === UNKNOWN) { hasUnknown = true; break; }
      if (!hasUnknown) {
        if (!runsMatch(rowKnown.subarray(0, w), p.rows[i])) return false;
        continue;
      }
      const r = linePossibilities(p.rows[i], rowKnown);
      if (r === null) return false;
      for (let j = 0; j < w; j++) {
        const idx = i * w + j;
        if (grid[idx] === UNKNOWN) {
          if (r.canFill[j] && !r.canEmpty[j]) { grid[idx] = FILLED; dirtyCol[j] = 1; }
          else if (r.canEmpty[j] && !r.canFill[j]) { grid[idx] = EMPTY; dirtyCol[j] = 1; }
          else if (!r.canFill[j] && !r.canEmpty[j]) return false;
        }
      }
    }
    for (let j = 0; j < w; j++) {
      if (!dirtyCol[j]) continue;
      dirtyCol[j] = 0;
      for (let i = 0; i < h; i++) colKnown[i] = grid[i * w + j];
      let hasUnknown = false;
      for (let i = 0; i < h; i++) if (colKnown[i] === UNKNOWN) { hasUnknown = true; break; }
      if (!hasUnknown) {
        if (!runsMatch(colKnown.subarray(0, h), p.cols[j])) return false;
        continue;
      }
      const r = linePossibilities(p.cols[j], colKnown);
      if (r === null) return false;
      for (let i = 0; i < h; i++) {
        const idx = i * w + j;
        if (grid[idx] === UNKNOWN) {
          if (r.canFill[i] && !r.canEmpty[i]) { grid[idx] = FILLED; dirtyRow[i] = 1; }
          else if (r.canEmpty[i] && !r.canFill[i]) { grid[idx] = EMPTY; dirtyRow[i] = 1; }
          else if (!r.canFill[i] && !r.canEmpty[i]) return false;
        }
      }
    }
  }
}

function countUnknown(grid: Int8Array): number {
  let n = 0;
  for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) n++;
  return n;
}

// Pilih sel cabang: baris dengan unknown paling sedikit (tapi > 0); bila seri,
// ambil yang pertama. Di dalam baris itu, pilih sel unknown pertama.
function pickBranchCell(p: Puzzle, grid: Int8Array): number {
  const { w, h } = p;
  let bestRow = -1;
  let bestCount = Infinity;
  for (let i = 0; i < h; i++) {
    let c = 0;
    for (let j = 0; j < w; j++) if (grid[i * w + j] === UNKNOWN) c++;
    if (c > 0 && c < bestCount) { bestCount = c; bestRow = i; }
  }
  if (bestRow < 0) return -1;
  for (let j = 0; j < w; j++) if (grid[bestRow * w + j] === UNKNOWN) return bestRow * w + j;
  return -1;
}

// Garis paling terkekang (baris atau kolom) dengan unknown > 0 paling sedikit.
// Mengembalikan {isRow, index, unknowns}.
function pickBranchLine(p: Puzzle, grid: Int8Array): { isRow: boolean; index: number; unknowns: number } | null {
  const { w, h } = p;
  let best: { isRow: boolean; index: number; unknowns: number } | null = null;
  for (let i = 0; i < h; i++) {
    let c = 0;
    for (let j = 0; j < w; j++) if (grid[i * w + j] === UNKNOWN) c++;
    if (c > 0 && (best === null || c < best.unknowns)) best = { isRow: true, index: i, unknowns: c };
  }
  for (let j = 0; j < w; j++) {
    let c = 0;
    for (let i = 0; i < h; i++) if (grid[i * w + j] === UNKNOWN) c++;
    if (c > 0 && (best === null || c < best.unknowns)) best = { isRow: false, index: j, unknowns: c };
  }
  return best;
}

// Enumerasi semua penempatan satu garis yang konsisten dengan sel yang
// diketahui, dalam urutan deterministik (awal blok dari kiri ke kanan).
// Mengembalikan null bila jumlahnya melebihi cap (terlalu banyak untuk dicabang).
function enumerateLine(clue: Clue, known: Int8Array, cap: number): Uint8Array[] | null {
  const n = known.length;
  const m = clue.length;
  const out: Uint8Array[] = [];
  const cur = new Uint8Array(n); // 1 = terisi oleh penempatan ini
  let over = false;
  const rec = (pos: number, k: number): void => {
    if (over) return;
    if (k === m) {
      // sisa sel harus bisa kosong (tidak ada FILLED yang diketahui)
      for (let t = pos; t < n; t++) if (known[t] === FILLED) return;
      out.push(Uint8Array.from(cur));
      if (out.length > cap) over = true;
      return;
    }
    const len = clue[k];
    // blok ke-k mulai di s; sel pos..s-1 harus bisa kosong
    for (let s = pos; s + len <= n; s++) {
      let ok = true;
      for (let t = pos; t < s; t++) if (known[t] === FILLED) { ok = false; break; }
      if (!ok) break; // sel FILLED di pos tidak bisa dilewati; s lebih besar pun tidak
      for (let t = s; t < s + len; t++) if (known[t] === EMPTY) { ok = false; break; }
      if (!ok) {
        // bila sel EMPTY yang diketahui ada di dalam blok, s yang lebih besar
        // masih mungkin (blok bergeser melewatinya) — lanjutkan
        continue;
      }
      const after = s + len;
      if (after < n && known[after] === FILLED) {
        // pemisah wajib kosong tapi terisi: blok tidak boleh mulai di s,
        // tapi s+1 masih mungkin bila sel s+len bukan bagian blok... tidak:
        // bila known[after] FILLED maka blok yang mulai di s invalid; coba s+1.
        continue;
      }
      for (let t = s; t < s + len; t++) cur[t] = 1;
      rec(after + (after < n ? 1 : 0), k + 1);
      for (let t = s; t < s + len; t++) cur[t] = 0;
      if (over) return;
      // bila sel s adalah FILLED yang diketahui, blok HARUS mulai di s
      // (sel itu tidak bisa dilewati sebagai kosong) — tidak ada s lain.
      if (known[s] === FILLED) break;
    }
  };
  rec(0, 0);
  return over ? null : out;
}

interface SearchState {
  budget: number; // simpul pencarian tersisa (deterministik, berbasis ukuran)
  spent: number;
}

// DFS dengan propagasi di tiap simpul. Cabang pada satu garis utuh (baris /
// kolom paling terkekang): coba tiap penempatannya. Bila penempatan terlalu
// banyak, jatuh ke cabang satu sel. Mengembalikan grid lengkap atau null.
function search(p: Puzzle, grid: Int8Array, st: SearchState): Int8Array | null {
  if (st.spent >= st.budget) return null;
  st.spent++;
  if (!propagate(p, grid)) return null;
  const line = pickBranchLine(p, grid);
  if (line === null) return grid; // selesai
  const { w, h } = p;
  const n = line.isRow ? w : h;
  const known = new Int8Array(n);
  if (line.isRow) {
    for (let j = 0; j < w; j++) known[j] = grid[line.index * w + j];
  } else {
    for (let i = 0; i < h; i++) known[i] = grid[i * w + line.index];
  }
  const clue = line.isRow ? p.rows[line.index] : p.cols[line.index];
  const placements = enumerateLine(clue, known, 64);
  if (placements !== null && placements.length >= 2) {
    for (const pl of placements) {
      if (st.spent >= st.budget) return null;
      const next = Int8Array.from(grid);
      if (line.isRow) {
        for (let j = 0; j < w; j++) next[line.index * w + j] = pl[j] ? FILLED : EMPTY;
      } else {
        for (let i = 0; i < h; i++) next[i * w + line.index] = pl[i] ? FILLED : EMPTY;
      }
      const r = search(p, next, st);
      if (r !== null) return r;
    }
    return null;
  }
  // Fallback: cabang satu sel (penempatan terlalu banyak / hanya satu).
  const cell = pickBranchCell(p, grid);
  if (cell < 0) return grid;
  for (const v of [FILLED, EMPTY]) {
    if (st.spent >= st.budget) return null;
    const next = Int8Array.from(grid);
    next[cell] = v;
    const r = search(p, next, st);
    if (r !== null) return r;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Verifikasi mandiri: pastikan grid memenuhi semua clue sebelum ditulis.
// ---------------------------------------------------------------------------
function runsMatch(line: Int8Array, clue: Clue): boolean {
  let bi = 0;
  let run = 0;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === FILLED) run++;
    else if (run > 0) {
      if (bi >= clue.length || clue[bi] !== run) return false;
      bi++;
      run = 0;
    }
  }
  if (run > 0) {
    if (bi >= clue.length || clue[bi] !== run) return false;
    bi++;
  }
  return bi === clue.length;
}

function verifySolution(p: Puzzle, grid: Int8Array): boolean {
  const { w, h } = p;
  const line = new Int8Array(Math.max(w, h));
  for (let i = 0; i < h; i++) {
    for (let j = 0; j < w; j++) line[j] = grid[i * w + j];
    if (!runsMatch(line.subarray(0, w), p.rows[i])) return false;
  }
  for (let j = 0; j < w; j++) {
    for (let i = 0; i < h; i++) line[i] = grid[i * w + j];
    if (!runsMatch(line.subarray(0, h), p.cols[j])) return false;
  }
  return true;
}

function solveInstance(p: Puzzle): Int8Array {
  const cells = p.w * p.h;
  // Anggaran simpul pencarian diskalakan dengan ukuran (bukan jam): puzzle
  // besar mendapat anggaran lebih besar, tapi total tetap terkendali.
  const budget = cells <= 900 ? 20000 : cells <= 2500 ? 3000 : 800;
  const grid = new Int8Array(cells).fill(UNKNOWN);
  const st: SearchState = { budget, spent: 0 };
  const solved = search(p, grid, st);
  if (solved !== null && verifySolution(p, solved)) return solved;
  // Fallback: grid propagasi saja, unknown jadi EMPTY (format tetap valid).
  const partial = new Int8Array(cells).fill(UNKNOWN);
  propagate(p, partial);
  const out = new Int8Array(cells);
  for (let i = 0; i < cells; i++) out[i] = partial[i] === FILLED ? FILLED : EMPTY;
  return out;
}

function main(): void {
  const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const ids = readdirSync(inputDir).sort();
  for (const id of ids) {
    const puzzle = parsePuzzle(readFileSync(join(inputDir, id, 'puzzle.txt'), 'utf8'));
    const grid = solveInstance(puzzle);
    const lines: string[] = [];
    for (let i = 0; i < puzzle.h; i++) {
      let s = '';
      for (let j = 0; j < puzzle.w; j++) s += grid[i * puzzle.w + j] === FILLED ? '#' : '.';
      lines.push(s);
    }
    mkdirSync(join(outputDir, id), { recursive: true });
    writeFileSync(join(outputDir, id, 'solution.txt'), lines.join('\n') + '\n');
  }
}

main();
