#!/usr/bin/env node
'use strict';

/**
 * Long-form genre pack slicer (v5 five-section standard structure).
 *
 * Mirrors the short-form slice-genre-pack.js and reuses sliceGenrePack / selectedGenreCards
 * from build_writer_prompt.js so narrative-writer / story-architect / character-designer can
 * load only the sections they need instead of the full pack.
 *
 * Usage:
 *   node skills/story-long-write/scripts/slice_long_genre_pack.js --list [--json]
 *   node skills/story-long-write/scripts/slice_long_genre_pack.js --stage plan|write|character --genre <pack slug> [--no-examples] [--json]
 *   node skills/story-long-write/scripts/slice_long_genre_pack.js --stage plan|write|character --project <book dir> [--no-examples] [--json]
 *   node skills/story-long-write/scripts/slice_long_genre_pack.js --stage plan|write|character --file <pack path> [--no-examples] [--json]
 */

const fs = require('fs');
const path = require('path');
const { selectedGenreCards, sliceGenrePack } = require('./build_writer_prompt.js');

const GENRE_DIR = path.resolve(__dirname, '..', 'references', 'genre-styles');
const STAGE_SECTIONS = {
  plan: [1, 2, 3],
  write: [4, 5],
  character: [3],
};

function listGenrePacks(genreDir = GENRE_DIR) {
  if (!fs.existsSync(genreDir)) return [];
  return fs.readdirSync(genreDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .map(({ name }) => ({ name: name.slice(0, -3), file: name, path: path.join(genreDir, name) }))
    .sort((a, b) => a.file.localeCompare(b.file, 'en'));
}

function findGenrePack(selection, packs = listGenrePacks()) {
  const value = String(selection || '').trim().replace(/^`([^`]+)`$/, '$1');
  if (!value) return null;
  const pack = packs.find((c) => value === c.name || value === `references/genre-styles/${c.file}`);
  return pack ? { pack, matched_by: value === pack.name ? 'exact_name' : 'path' } : null;
}

function parseArgs(argv) {
  const opts = { stage: '', genre: '', project: '', file: '', list: false, noExamples: false, json: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--stage' && argv[i + 1]) opts.stage = argv[++i];
    else if (arg.startsWith('--stage=')) opts.stage = arg.slice('--stage='.length);
    else if (arg === '--genre' && argv[i + 1]) opts.genre = argv[++i];
    else if (arg.startsWith('--genre=')) opts.genre = arg.slice('--genre='.length);
    else if (arg === '--project' && argv[i + 1]) opts.project = argv[++i];
    else if (arg.startsWith('--project=')) opts.project = arg.slice('--project='.length);
    else if (arg === '--file' && argv[i + 1]) opts.file = argv[++i];
    else if (arg.startsWith('--file=')) opts.file = arg.slice('--file='.length);
    else if (arg === '--list') opts.list = true;
    else if (arg === '--no-examples') opts.noExamples = true;
    else if (arg === '--json') opts.json = true;
    else if (arg === '-h' || arg === '--help') opts.help = true;
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.list && !opts.help) {
    const packs = listGenrePacks().map(({ name }) => name);
    console.log(opts.json ? JSON.stringify({ packs }) : packs.join('\n'));
    return;
  }
  if (opts.help || !STAGE_SECTIONS[opts.stage]) {
    const usage = 'Usage: node slice_long_genre_pack.js --list [--json] or --stage plan|write|character (--genre <pack slug> | --project <book dir> | --file <path>) [--no-examples] [--json]';
    if (opts.help) {
      console.log(usage);
      process.exit(0);
    }
    console.error(usage);
    process.exit(2);
  }

  let packPath = '';
  let packName = '';
  let matchedBy = 'file';
  if (opts.file) {
    packPath = path.resolve(opts.file);
    if (!fs.existsSync(packPath)) {
      console.error(`Genre pack not found: ${packPath}`);
      process.exit(2);
    }
    packName = path.basename(packPath, '.md');
  } else if (opts.genre) {
    const resolved = findGenrePack(opts.genre);
    if (!resolved) {
      console.error(`Invalid genre pack: "${opts.genre}". Run --list for the ${listGenrePacks().length} official long-form packs; for a niche story pick "general-long".`);
      process.exit(2);
    }
    packPath = resolved.pack.path;
    packName = resolved.pack.name;
    matchedBy = resolved.matched_by;
  } else if (opts.project) {
    const cards = selectedGenreCards(path.resolve(opts.project));
    if (!cards.length) {
      console.error('No valid long-form "Genre pack" found in settings/genre-positioning.md. Run --list for official pack slugs; for a niche story pick "general-long".');
      process.exit(2);
    }
    packPath = cards[0][0];
    packName = path.basename(packPath, '.md');
    matchedBy = 'project';
  } else {
    console.error('Provide --genre <pack slug>, --project <book dir>, or --file <path>.');
    process.exit(2);
  }

  const rawText = fs.readFileSync(packPath, 'utf8');
  const wantedNums = opts.stage === 'write' && opts.noExamples ? [4] : STAGE_SECTIONS[opts.stage];
  const sliced = sliceGenrePack(rawText, wantedNums);
  if (opts.noExamples && !sliced.sliced) {
    console.error('Non-standard five-section genre pack cannot isolate excerpts; have the main session read the prose-technique section directly.');
    process.exit(2);
  }

  if (opts.json) {
    console.log(JSON.stringify({
      stage: opts.stage,
      pack: packName,
      path: packPath,
      matched_by: matchedBy,
      sliced: sliced.sliced,
      sections: wantedNums,
      char_count: sliced.text.length,
      full_char_count: rawText.length,
      text: sliced.text,
    }, null, 2));
  } else {
    process.stdout.write(sliced.text + '\n');
  }
}

if (require.main === module) main();

module.exports = { listGenrePacks, findGenrePack, STAGE_SECTIONS };
