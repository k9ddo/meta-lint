#!/usr/bin/env node
import { readFile, stat } from 'node:fs/promises';
import { auditDirectory, auditHtml } from '../src/index.js';

function parseArgs(argv) {
  let json = false;
  let strict = false;
  let markdown = false;
  let timeoutMs = 10_000;
  let target = '';

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') json = true;
    else if (arg === '--strict') strict = true;
    else if (arg === '--markdown') markdown = true;
    else if (arg === '--timeout' && argv[i + 1]) {
      const parsed = Number.parseInt(argv[i + 1], 10);
      if (Number.isFinite(parsed) && parsed > 0) timeoutMs = parsed;
      i += 1;
    } else if (!arg.startsWith('-') && !target) {
      target = arg;
    }
  }

  return { json, strict, markdown, timeoutMs, target };
}

async function fetchUrl(target, timeoutMs) {
  const res = await fetch(target, {
    signal: AbortSignal.timeout(timeoutMs),
    redirect: 'follow',
    headers: { 'user-agent': 'meta-lint/1.0 (+https://github.com/k9ddo/meta-lint)' },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${target}`);
  }
  return res.text();
}

function formatMarkdown(target, report) {
  const lines = [
    `## Meta Lint Report: \`${target}\``,
    '',
    `- **Score:** ${report.score}/100`,
    `- **Title:** ${report.title || '_(none)_'}`,
    `- **Errors:** ${report.errors.length}`,
    `- **Warnings:** ${report.warnings.length}`,
  ];
  if (report.errors.length) {
    lines.push('', '### Errors', ...report.errors.map((e) => `- ${e}`));
  }
  if (report.warnings.length) {
    lines.push('', '### Warnings', ...report.warnings.map((w) => `- ${w}`));
  }
  return lines.join('\n');
}

function formatBatchMarkdown(batch) {
  const lines = [
    `## Meta Lint Directory Report: \`${batch.directory}\``,
    '',
    `- **Files:** ${batch.total} (${batch.passed} passed, ${batch.failed} failed)`,
    `- **Average Score:** ${batch.averageScore}/100`,
    '',
    '| File | Score | Errors | Warnings |',
    '|---|---:|---:|---:|',
    ...batch.results.map(
      (r) => `| \`${r.file}\` | ${r.score}/100 | ${r.errors.length} | ${r.warnings.length} |`,
    ),
  ];
  return lines.join('\n');
}

function printBatchText(batch) {
  console.log(
    `Directory Audit: ${batch.directory} (${batch.passed}/${batch.total} passed, avg score: ${batch.averageScore}/100)`,
  );
  for (const r of batch.results) {
    console.log(`\n- ${r.file} (Score: ${r.score}/100, Errors: ${r.errors.length}, Warnings: ${r.warnings.length})`);
    for (const err of r.errors) console.log(`    [error] ${err}`);
    for (const warn of r.warnings) console.log(`    [warn]  ${warn}`);
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.target) {
    console.error('Usage: meta-lint <url-or-html-file-or-dir> [--json] [--markdown] [--strict] [--timeout <ms>]');
    process.exit(2);
  }

  try {
    if (!/^https?:\/\//i.test(opts.target)) {
      const info = await stat(opts.target);
      if (info.isDirectory()) {
        const batch = await auditDirectory(opts.target);
        if (opts.json) {
          console.log(JSON.stringify(batch, null, 2));
        } else if (opts.markdown) {
          console.log(formatBatchMarkdown(batch));
        } else {
          printBatchText(batch);
        }
        const passed =
          batch.ok && (!opts.strict || batch.results.every((r) => r.warnings.length === 0));
        process.exit(passed ? 0 : 1);
      }
    }

    const html = /^https?:\/\//i.test(opts.target)
      ? await fetchUrl(opts.target, opts.timeoutMs)
      : await readFile(opts.target, 'utf8');
    const report = auditHtml(html);

    if (opts.json) {
      console.log(JSON.stringify(report, null, 2));
    } else if (opts.markdown) {
      console.log(formatMarkdown(opts.target, report));
    } else {
      console.log(`Audit: ${opts.target} (Score: ${report.score}/100)`);
      console.log(`Title: ${report.title || '(none)'}`);
      console.log(`Errors (${report.errors.length}):`);
      for (const err of report.errors) console.log(`  - ${err}`);
      console.log(`Warnings (${report.warnings.length}):`);
      for (const warn of report.warnings) console.log(`  - ${warn}`);
    }

    const passed = report.ok && (!opts.strict || report.warnings.length === 0);
    process.exit(passed ? 0 : 1);
  } catch (err) {
    console.error(`meta-lint failed: ${err.message}`);
    process.exit(2);
  }
}

main();
