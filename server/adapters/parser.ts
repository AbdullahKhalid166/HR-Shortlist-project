import { createRequire } from 'module';
import mammoth from 'mammoth';
import type {
  ParsedResumeResult,
  ParsedSection,
  ParsedSpan,
  ParserAdapter,
} from './interfaces.ts';

const require = createRequire(import.meta.url);

const SECTION_HEADERS = new Set([
  'summary',
  'profile',
  'about',
  'experience',
  'work experience',
  'employment',
  'career history',
  'skills',
  'technical skills',
  'education',
  'projects',
  'certifications',
  'publications',
  'awards',
  'languages',
]);

function normalizeLine(line: string): string {
  return line.replace(/\s+/g, ' ').trim();
}

function deriveInitials(name: string): string {
  const parts = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);
  if (parts.length === 0) return 'CA';
  return parts.map((p) => p[0]?.toUpperCase() ?? '').join('') || 'CA';
}

function titleFromFilename(filename: string): string {
  const base = filename
    .replace(/\.(pdf|docx|txt)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b(resume|cv|staff|senior|principal|ml|eng|engineer|backend|platform|final|v\d+)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!base) return 'Candidate';
  return base
    .split(' ')
    .slice(0, 3)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

function extractYearsExp(text: string): number {
  const match = text.match(/(\d{1,2})\+?\s*(?:years?|yrs?)(?:\s+of)?\s+(?:experience|exp|in)/i);
  if (match) {
    const n = Number(match[1]);
    if (n >= 0 && n <= 45) return n;
  }
  const years = Array.from(text.matchAll(/\b(200\d|201\d|202[0-6])\b/g)).map((m) => Number(m[1]));
  if (years.length >= 2) {
    const earliest = Math.min(...years);
    const span = Math.max(1, Math.min(25, 2026 - earliest));
    return span;
  }
  return 4;
}

export function buildParsedResultFromText(
  rawTextInput: string,
  filename: string,
  pages: number,
  parseConfidence: number,
  modelId: string
): ParsedResumeResult {
  const rawText = rawTextInput.replace(/\r\n/g, '\n').replace(/\t/g, ' ').trim();
  const lines = rawText.split('\n').map(normalizeLine);
  const nonEmptyLines = lines.filter(Boolean);

  // Extract metadata deterministically from top lines
  const emailMatch = rawText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const email = emailMatch ? emailMatch[0].toLowerCase() : `${filename.replace(/[^a-z0-9]/gi, '').slice(0, 12).toLowerCase() || 'candidate'}@example.com`;

  const firstLine = nonEmptyLines[0] ?? '';
  const looksLikeName =
    firstLine.length >= 3 &&
    firstLine.length <= 42 &&
    !firstLine.includes('@') &&
    !SECTION_HEADERS.has(firstLine.toLowerCase()) &&
    /^[A-Za-z][A-Za-z .'-]+$/.test(firstLine);
  const name = looksLikeName ? firstLine : titleFromFilename(filename);

  const secondLine = nonEmptyLines[1] ?? '';
  const currentRole =
    secondLine && !secondLine.includes('@') && secondLine.length <= 80 && !SECTION_HEADERS.has(secondLine.toLowerCase())
      ? secondLine.split('|')[0].split('·')[0].trim()
      : 'Software Engineer';

  const locMatch =
    rawText.match(/(?:San Francisco|New York|Seattle|Austin|London|Toronto|Berlin|Remote|Boston|Chicago|Los Angeles|Dublin|Singapore|Amsterdam)(?:,\s*[A-Z]{2})?(?:\s*·\s*(?:Hybrid|Remote|On-site))?/i);
  const location = locMatch ? locMatch[0] : 'Remote';

  const yearsExp = extractYearsExp(rawText);

  // Split into sections
  const sections: ParsedSection[] = [];
  let current: ParsedSection = { title: 'Profile', paragraphs: [] };
  for (const line of nonEmptyLines) {
    const cleanedHeading = line.replace(/:$/, '').trim().toLowerCase();
    const isHeader =
      SECTION_HEADERS.has(cleanedHeading) ||
      (/^[A-Z][A-Z &/-]{3,32}$/.test(line) && SECTION_HEADERS.has(line.toLowerCase()));

    if (isHeader) {
      if (current.paragraphs.length > 0) sections.push(current);
      current = {
        title: cleanedHeading
          .split(/\s+/)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(' '),
        paragraphs: [],
      };
    } else {
      // Detect period line like "Staff Engineer — Acme (2021 – Present)"
      const periodMatch = line.match(/((?:19|20)\d{2}\s*[–-]\s*(?:Present|Current|(?:19|20)\d{2}))/i);
      if (periodMatch && !current.period && current.paragraphs.length === 0) {
        current.period = periodMatch[1];
      }
      current.paragraphs.push(line);
    }
  }
  if (current.paragraphs.length > 0) sections.push(current);

  if (sections.length === 0) {
    sections.push({
      title: 'Resume Text',
      paragraphs: [rawText.slice(0, 1200) || 'Empty document'],
    });
  }

  // Extract verbatim spans with exact character offsets
  const spans: ParsedSpan[] = [];
  let searchOffset = 0;

  for (const section of sections) {
    for (const para of section.paragraphs) {
      const cleanPara = para.replace(/^[-•*]\s*/, '').trim();
      if (cleanPara.length < 18) continue;
      if (cleanPara === name || cleanPara === email) continue;

      const idx = rawText.indexOf(cleanPara, Math.max(0, searchOffset - 60));
      const startPos = idx >= 0 ? idx : Math.max(0, rawText.indexOf(cleanPara));
      const endPos = startPos >= 0 ? startPos + cleanPara.length : 0;
      if (idx >= 0) searchOffset = endPos;

      const lower = cleanPara.toLowerCase();
      let field: string = 'experience';
      if (section.title.toLowerCase().includes('education') || /\b(ph\.?d|m\.?s\.?|b\.?s\.?|university|mit|stanford|berkeley|degree|bachelor|master)\b/.test(lower)) {
        field = 'education';
      } else if (section.title.toLowerCase().includes('skill') || /^(skills|languages|stack|tools):/i.test(cleanPara)) {
        field = 'skills';
      } else if (/\b(rag|retrieval|bm25|vector|embedding|rerank|llm|kubernetes|gpu|mlops|search|inference|soc 2|pii|compliance|fraud|streaming|distributed)\b/.test(lower)) {
        field = 'domain';
      }

      const estPage = Math.min(pages, Math.max(1, Math.floor((Math.max(0, startPos) / Math.max(rawText.length, 1)) * pages) + 1));
      const confidence = Math.min(0.99, Math.max(0.72, parseConfidence * (cleanPara.length > 45 ? 0.99 : 0.92)));

      spans.push({
        field,
        text: cleanPara,
        page: estPage,
        startPos: Math.max(0, startPos),
        endPos: Math.max(0, endPos),
        confidence: Number(confidence.toFixed(2)),
        sectionTitle: section.title,
      });

      if (spans.length >= 24) break;
    }
    if (spans.length >= 24) break;
  }

  const summarySec = sections.find((s) => /summary|profile|about/i.test(s.title));
  const summary =
    summarySec?.paragraphs.slice(0, 2).join(' ') ||
    spans.slice(0, 2).map((s) => s.text).join(' ').slice(0, 240) ||
    `${currentRole} with ${yearsExp} years of experience.`;

  return {
    rawText,
    pages,
    confidence: Number(parseConfidence.toFixed(2)),
    sections,
    spans,
    candidate: {
      name,
      initials: deriveInitials(name),
      email,
      currentRole,
      location,
      yearsExp,
      summary: summary.slice(0, 280),
    },
    modelId,
  };
}

export class LocalDocumentParser implements ParserAdapter {
  readonly modelId = 'parser-docling-local';

  async parse(buffer: Buffer, filename: string, mime: string): Promise<ParsedResumeResult> {
    const ext = filename.toLowerCase();
    let text = '';
    let pages = 1;
    let confidence = 0.95;

    if (mime === 'application/pdf' || ext.endsWith('.pdf')) {
      try {
        // Use pdf-parse library directly (skipping test runner entrypoint)
        const pdfParse = require('pdf-parse/lib/pdf-parse.js');
        const parsed = await pdfParse(buffer);
        text = String(parsed.text ?? '').trim();
        pages = Math.max(1, Number(parsed.numpages ?? 1));
        confidence = text.length > 80 ? 0.94 : 0.72;
      } catch {
        // Safe printable text extraction fallback if PDF stream is synthetic/unusual
        text = buffer
          .toString('utf8')
          .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, ' ')
          .replace(/\s{2,}/g, ' ')
          .trim();
        confidence = 0.65;
      }
    } else if (
      mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      ext.endsWith('.docx')
    ) {
      const result = await mammoth.extractRawText({ buffer });
      text = String(result.value ?? '').trim();
      pages = Math.max(1, Math.ceil(text.length / 2600));
      confidence = text.length > 80 ? 0.96 : 0.75;
    } else {
      text = buffer.toString('utf8').trim();
      pages = Math.max(1, Math.ceil(text.length / 2800));
      confidence = text.length > 40 ? 0.98 : 0.78;
    }

    if (!text) {
      throw new Error(`No readable text could be extracted from ${filename}.`);
    }

    return buildParsedResultFromText(text, filename, pages, confidence, this.modelId);
  }
}
