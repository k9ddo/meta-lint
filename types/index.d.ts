export interface ExtractedMeta {
  title: string;
  canonical: string;
  tags: Record<string, string>;
}

export interface AuditReport {
  ok: boolean;
  score: number;
  title: string;
  canonical: string;
  tags: Record<string, string>;
  jsonLd: unknown[];
  errors: string[];
  warnings: string[];
}

export interface BatchAuditFileResult extends AuditReport {
  file: string;
}

export interface BatchAuditReport {
  ok: boolean;
  directory: string;
  total: number;
  passed: number;
  failed: number;
  averageScore: number;
  results: BatchAuditFileResult[];
}

export function decodeHtmlEntities(str: string): string;
export function extractMeta(html: string): ExtractedMeta;
export function extractJsonLd(html: string): { items: unknown[]; errors: string[] };
export function auditHtml(html: string): AuditReport;
export function collectHtmlFiles(dirPath: string): Promise<string[]>;
export function auditDirectory(dirPath: string): Promise<BatchAuditReport>;
