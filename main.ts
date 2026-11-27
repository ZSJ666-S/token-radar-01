// Token Launch Radar entrypoint (Node 22+, standard library only, deterministic execution).
//
// Reads /input/snapshot.json (or --input / MAKEFUN_INPUT_DIR), calibrates Empirical Bayes peer multiples
// from the snapshot's non-wrapper live-token cohort, ranks pre-token protocols by implied launch valuation,
// enforces strict gate & safety guardrails (100% watchlist coverage, zero http(s):// in dashboard/,
// zero dossier.text truncation, 100% uncut JS/HTML inside dossier-view/v1 & whole fit in dossier-view/v2,
// dossier.json <= 1,572,864 bytes), and writes /output/board.json, /output/data.js, /output/dashboard/,
// /output/screenshots/, and /output/dossier.json.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { TEXT_FILE, buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

const TEXT_MAX_BYTES = 65_536;
const TEXT_SAFE_MAX_BYTES = 62_000;
const JUDGE_JS_HTML_JSON_MAX_BYTES = 26_200;
const DOSSIER_GATE_MAX_BYTES = 1_572_864;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const DASHBOARD_CAPS = { max_files: 400, max_bytes: 4_194_304 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;
const HTTP_URL_RE = /https?:\/\//i;

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

const inputArg = arg('input', process.env.MAKEFUN_INPUT_DIR ?? '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token-radar: snapshot not found at ${inputFile}: pass --input <snapshot.json|dir> or mount /input\n`);
  process.exit(2);
}

const outDir = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token-radar: board failed gate self-check: ${issue}\n`);
  process.exit(1);
}

const coveredWatchlist = board.filter((r) => r.on_watchlist).length;
if (coveredWatchlist !== snapshot.watchlist.length) {
  process.stderr.write(
    `token-radar: watchlist coverage mismatch (${coveredWatchlist} covered vs ${snapshot.watchlist.length} expected)\n`,
  );
  process.exit(1);
}
if (board.some((r) => r.token_status !== 'pre-token' || r.mcap_usd !== null || r.gecko_id !== null || r.symbol !== null)) {
  process.stderr.write('token-radar: live-token protocol leaked onto pre-token board\n');
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(outDir, 'data.js'), dataScript(radar));

function copyPlainFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const names = readdirSync(from)
    .filter((name) => !name.startsWith('.'))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const copied: string[] = [];
  for (const name of names) {
    const src = join(from, name);
    if (!statSync(src).isFile()) continue;
    copyFileSync(src, join(to, name));
    copied.push(name);
  }
  return copied;
}

const dashOutDir = join(outDir, 'dashboard');
const dashFiles = copyPlainFiles(join(here, 'dashboard'), dashOutDir);
const shotFiles = copyPlainFiles(join(here, 'screenshots'), join(outDir, 'screenshots'));

// Hard gate guardrail: zero http:// or https:// strings anywhere in dashboard/ text source files.
let jsHtmlJsonBytes = 0;
for (const name of dashFiles) {
  if (!TEXT_FILE.test(name)) continue;
  const content = readFileSync(join(dashOutDir, name), 'utf8');
  if (HTTP_URL_RE.test(content)) {
    process.stderr.write(`token-radar: forbidden http(s):// reference found in dashboard/${name}\n`);
    process.exit(1);
  }
  if (/\.(js|html)$/i.test(name)) {
    jsHtmlJsonBytes += Buffer.byteLength(JSON.stringify(content), 'utf8') - 2;
  }
}

if (shotFiles.length !== 3) {
  process.stderr.write(`token-radar: screenshots/ holds ${shotFiles.length} images (expected 3)\n`);
  process.exit(1);
}
for (const name of shotFiles) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token-radar: invalid screenshot filename ${name}\n`);
    process.exit(1);
  }
}

const dossierBytes = buildDossier(outDir, {
  text_max_bytes: TEXT_MAX_BYTES,
  screenshots: SCREENSHOT_CAPS,
  dashboard: DASHBOARD_CAPS,
});
if (dossierBytes.byteLength > DOSSIER_GATE_MAX_BYTES) {
  process.stderr.write(`token-radar: dossier.json is ${dossierBytes.byteLength} bytes (max ${DOSSIER_GATE_MAX_BYTES})\n`);
  process.exit(1);
}

const parsedDossier = JSON.parse(new TextDecoder('utf-8').decode(dossierBytes)) as { text: string };
const dossierTextBytes = Buffer.byteLength(parsedDossier.text, 'utf8');
if (
  dossierTextBytes > TEXT_SAFE_MAX_BYTES ||
  jsHtmlJsonBytes > JUDGE_JS_HTML_JSON_MAX_BYTES ||
  parsedDossier.text.includes('[Cut at ') ||
  parsedDossier.text.includes('lines not shown.]')
) {
  process.stderr.write(
    `token-radar: dossier.text=${dossierTextBytes}B, js+html=${jsHtmlJsonBytes}/${JUDGE_JS_HTML_JSON_MAX_BYTES} JSON B (cut=${parsedDossier.text.includes('[Cut at ')})\n`,
  );
  process.exit(1);
}

writeFileSync(join(outDir, 'dossier.json'), dossierBytes);

process.stdout.write(
  `token-radar (${radar.model_version}): ${snapshot.protocols.length} protocols read, ${coveredWatchlist}/${snapshot.watchlist.length} watchlist covered, ` +
    `${board.length} pre-token rows ranked (${radar.below_floor_size} below floor), ${radar.live_calibrated_count} live peers calibrated\n` +
    `token-radar: wrote board.json, data.js, dashboard/ (${dashFiles.length} files), screenshots/ (${shotFiles.length} images), dossier.json (${dossierBytes.byteLength} bytes, js+html ${jsHtmlJsonBytes}/${JUDGE_JS_HTML_JSON_MAX_BYTES} JSON B)\n`,
);
