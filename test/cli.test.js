import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const execFileAsync = promisify(execFile);

test('CLI supports --json, --markdown, and --strict exit codes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'meta-lint-cli-'));
  const htmlPath = join(dir, 'page.html');
  await writeFile(
    htmlPath,
    `<head>
      <title>Demo</title>
      <meta property="og:title" content="Demo" />
      <meta property="og:description" content="Desc" />
      <meta property="og:image" content="https://example.com/og.jpg" />
      <meta property="og:url" content="https://example.com/" />
      <meta property="og:type" content="website" />
    </head>`,
    'utf8',
  );

  try {
    const { stdout: jsonOut } = await execFileAsync('node', ['bin/meta-lint.js', htmlPath, '--json']);
    const parsed = JSON.parse(jsonOut);
    assert.equal(parsed.ok, true);
    assert.ok(parsed.warnings.length > 0);

    const { stdout: mdOut } = await execFileAsync('node', ['bin/meta-lint.js', htmlPath, '--markdown']);
    assert.match(mdOut, /## Meta Lint Report:/);
    assert.match(mdOut, /\*\*Score:\*\*/);

    await assert.rejects(
      execFileAsync('node', ['bin/meta-lint.js', htmlPath, '--strict']),
      (err) => err.code === 1,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('CLI supports directory batch auditing with --json and --markdown', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'meta-lint-cli-dir-'));
  try {
    await mkdir(join(dir, 'sub'), { recursive: true });
    await writeFile(
      join(dir, 'index.html'),
      `<head>
        <title>Home</title>
        <link rel="canonical" href="https://example.com/" />
        <meta name="theme-color" content="#0f172a" />
        <meta property="og:title" content="Home" />
        <meta property="og:description" content="Desc" />
        <meta property="og:image" content="https://example.com/og.jpg" />
        <meta property="og:url" content="https://example.com/" />
        <meta property="og:type" content="website" />
        <meta name="twitter:card" content="summary_large_image" />
      </head>`,
      'utf8',
    );
    await writeFile(
      join(dir, 'sub', 'blog.html'),
      `<head>
        <title>Blog</title>
        <link rel="canonical" href="https://example.com/blog" />
        <meta name="theme-color" content="#0f172a" />
        <meta property="og:title" content="Blog" />
        <meta property="og:description" content="Blog desc" />
        <meta property="og:image" content="https://example.com/blog.jpg" />
        <meta property="og:url" content="https://example.com/blog" />
        <meta property="og:type" content="article" />
        <meta name="twitter:card" content="summary_large_image" />
      </head>`,
      'utf8',
    );

    const { stdout: jsonOut } = await execFileAsync('node', ['bin/meta-lint.js', dir, '--json']);
    const batch = JSON.parse(jsonOut);
    assert.equal(batch.ok, true);
    assert.equal(batch.total, 2);
    assert.equal(batch.passed, 2);
    assert.equal(batch.averageScore, 100);

    const { stdout: mdOut } = await execFileAsync('node', ['bin/meta-lint.js', dir, '--markdown']);
    assert.match(mdOut, /## Meta Lint Directory Report:/);
    assert.match(mdOut, /\| File \| Score \|/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
