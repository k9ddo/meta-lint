# meta-lint

Zero-dependency Node.js CLI and library for validating OpenGraph, Twitter/X, Discord, Threads, and JSON-LD metadata from local HTML files or live URLs.

## Features

- Zero runtime dependencies (Node.js >= 20)
- TypeScript declarations included (`types/index.d.ts`)
- Audits required OpenGraph tags (`og:title`, `og:description`, `og:image`, `og:url`, `og:type`)
- Validates Twitter/X card types (`summary`, `summary_large_image`, `app`, `player`)
- Checks Discord `theme-color` hex formatting and absolute HTTPS `og:image` URLs
- Extracts and validates `<script type="application/ld+json">` structured data blocks
- Decodes named and numeric HTML entities in titles and attributes
- Computes a 0–100 audit score and supports `--json`, `--markdown`, `--strict`, and `--timeout <ms>`

## CLI Usage

```bash
npx @k9ddo/meta-lint https://example.com
npx @k9ddo/meta-lint ./dist/index.html --json
npx @k9ddo/meta-lint https://example.com --markdown --strict
npx @k9ddo/meta-lint https://example.com --timeout 5000
```

### Exit Codes

- `0` — No errors (and no warnings when `--strict` is set)
- `1` — One or more audit errors (or warnings under `--strict`)
- `2` — Invalid arguments or network/file read failure

## Programmatic API

```js
import { auditHtml, extractJsonLd, extractMeta } from '@k9ddo/meta-lint';

const report = auditHtml('<head><title>Demo</title></head>');
console.log(report.score, report.errors, report.warnings, report.jsonLd);
```

## Maintenance & Contributions

Pull requests, bug reports, and test coverage improvements are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).
CI runs `node --test` on Node.js 20 and 22 for every push and pull request.

## License

MIT
