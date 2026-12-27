#!/usr/bin/env node
/**
 * Syncs the canonical pure-TypeScript simulation engine core
 * from src/engine/simulationCore.ts to backend/src/engine/simulationCore.ts.
 *
 * Keeps standalone Docker builds (backend/Dockerfile context: ./backend)
 * working without duplicating simulation logic.
 *
 * Usage:
 *   node scripts/sync-simulation-engine.mjs         # copy canonical -> backend
 *   node scripts/sync-simulation-engine.mjs --check # verify byte-for-byte parity
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = path.join(rootDir, 'src', 'engine', 'simulationCore.ts');
const targetPath = path.join(rootDir, 'backend', 'src', 'engine', 'simulationCore.ts');

const checkOnly = process.argv.includes('--check');
const sourceContent = fs.readFileSync(sourcePath);

if (checkOnly) {
  if (!fs.existsSync(targetPath)) {
    console.error(`Missing mirrored simulation core at ${targetPath}. Run: npm run sync:engine`);
    process.exit(1);
  }
  const targetContent = fs.readFileSync(targetPath);
  if (!sourceContent.equals(targetContent)) {
    console.error('Simulation engine core drift detected between src/ and backend/src/. Run: npm run sync:engine');
    process.exit(1);
  }
  console.log('Simulation core parity verified: src/engine/simulationCore.ts === backend/src/engine/simulationCore.ts');
  process.exit(0);
}

fs.mkdirSync(path.dirname(targetPath), { recursive: true });
fs.writeFileSync(targetPath, sourceContent);
console.log(`Synced ${path.relative(rootDir, sourcePath)} -> ${path.relative(rootDir, targetPath)}`);
