import React, { useState } from 'react';
import {
  Copy,
  Check,
  AlertTriangle,
  Lightbulb,
  Sparkles,
  Terminal,
  Bookmark
} from 'lucide-react';

/**
 * Sanitizes markdown / code text into clear, fluent spoken text for Edge Neural TTS.
 * Preserves snake_case identifiers while stripping markdown decoration.
 */
export function cleanSpokenText(text, maxChars = 800, { includeCode = false } = {}) {
  if (!text) return '';

  let cleaned = String(text)
    .replace(/\r\n/g, '\n')
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/```([^\n]*)\n([\s\S]*?)```/g, (_, lang, codeBody) => {
      if (!includeCode) return ' A practical code example is shown here. ';
      const spokenCode = String(codeBody || '')
        .replace(/^\s*#\s*/gm, 'comment: ')
        .replace(/\n+/g, '. ')
        .trim();
      const label = (lang || '').trim() ? `Code snippet in ${lang.trim()}` : 'Code snippet';
      return ` ${label}: ${spokenCode}. `;
    })
    .replace(/```([\s\S]*?)```/g, (_, codeBody) => {
      if (!includeCode) return ' A code example is shown here. ';
      const spokenCode = String(codeBody || '').replace(/\n+/g, '. ').trim();
      return spokenCode ? ` Code snippet: ${spokenCode}. ` : ' A code example is shown here. ';
    })
    .replace(/<br\s*\/?>/gi, '. ')
    .replace(/^\s*\|(?:\s*:?-{2,}:?\s*\|)+\s*$/gm, ' ')
    .replace(/^\s*\|/gm, '')
    .replace(/\|\s*$/gm, '')
    .replace(/\|/g, ', ')
    .replace(/[-:]{3,}/g, ' ')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*(\d+)\.\s+/gm, 'Step $1: ')
    .replace(/^(\s*)#{1,6}\s+/gm, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|$|[.,!?;:])/g, '$1$2')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/(^|\s)_([^_\n]+)_(?=\s|$|[.,!?;:])/g, '$1$2')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*>\s*(\[!NOTE\]|\[!TIP\]|\[!WARNING\])?\s*/gim, '')
    .replace(/(?:💡|⚠️|🎯|🚀|🔍|📌)/gu, '')
    .replace(/\s*\n+\s*/g, '. ')
    .replace(/\.{2,}/g, '.')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (maxChars && cleaned.length > maxChars) {
    const slice = cleaned.slice(0, maxChars);
    const lastPunctuation = Math.max(
      slice.lastIndexOf('. '),
      slice.lastIndexOf('? '),
      slice.lastIndexOf('! ')
    );
    if (lastPunctuation > maxChars * 0.5) {
      cleaned = slice.slice(0, lastPunctuation + 1);
    } else {
      cleaned = slice.trim() + '...';
    }
  }

  return cleaned;
}

function detectCodeLanguage(code = '') {
  const s = String(code || '').trim();
  if (/^\s*using\s+System\b|\bConsole\.WriteLine\b|\bnamespace\s+[A-Z]/.test(s)) return 'csharp';
  if (/\bpublic\s+(?:static\s+)?(?:class|interface|void)\b|\bSystem\.out\.println\b/.test(s)) return 'java';
  if (/\b(?:SELECT|INSERT\s+INTO|UPDATE|CREATE\s+TABLE)\b/i.test(s) && /\bFROM\b|\bWHERE\b|\bVALUES\b/i.test(s)) return 'sql';
  if (/^\s*(?:def\s+\w+\(|import\s+\w+|from\s+\w+\s+import|print\()/m.test(s)) return 'python';
  if (/\b(?:const|let|function|export\s+(?:default|function)|console\.log)\b/.test(s)) return 'javascript';
  if (/^\s*<[a-zA-Z!][^>]*>/.test(s)) return 'html';
  return 'code';
}

export function CodeBlock({ code, language = 'code', isCompact = false }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className={`my-3 sm:my-4 rounded-xl bg-slate-950 border border-slate-800 shadow-md overflow-hidden ${isCompact ? 'text-xs' : 'text-sm'}`}>
      <div className="flex items-center justify-between px-3 sm:px-4 py-1.5 sm:py-2 bg-slate-900/90 border-b border-slate-800 text-2xs font-mono text-slate-400">
        <div className="flex items-center gap-1.5">
          <Terminal className="w-3 h-3 text-indigo-400" />
          <span className="uppercase text-indigo-400 font-bold tracking-wider">{language || 'CODE'}</span>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1.5 px-2 py-0.5 sm:py-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer text-2xs sm:text-xs"
          aria-label={`Copy ${language} code snippet to clipboard`}
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-emerald-400 font-semibold">Copied!</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 text-slate-400" />
              <span>Copy snippet</span>
            </>
          )}
        </button>
      </div>
      <pre
        tabIndex="0"
        aria-label={`${language} code snippet`}
        className={`p-3 sm:p-4 overflow-x-auto font-mono text-emerald-400 leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
          isCompact ? 'text-2xs sm:text-xs' : 'text-xs sm:text-sm'
        }`}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}

/**
 * Parses inline markdown code, links, bold, and italics cleanly.
 */
function renderInlineFormatting(text) {
  if (!text) return null;

  const cleanHtml = String(text).replace(/<br\s*\/?>/gi, ' • ').replace(/<\/?(?:p|div|span|b|strong|i|em)>/gi, '');
  const codeParts = cleanHtml.split(/(`[^`]+`)/g);
  return codeParts.map((part, cIdx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={cIdx}
          className="px-1.5 py-0.5 mx-0.5 rounded bg-slate-800 text-indigo-300 font-mono text-xs border border-slate-700/60 font-semibold inline-block"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    const linkParts = part.split(/(\[[^\]]+\]\(https?:\/\/[^)]+\))/g);
    return linkParts.map((lPart, lIdx) => {
      const linkMatch = lPart.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
      if (linkMatch) {
        return (
          <a
            key={`${cIdx}-${lIdx}`}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-indigo-400 hover:text-indigo-300 underline underline-offset-2"
          >
            {linkMatch[1]}
          </a>
        );
      }

      const boldParts = lPart.split(/(\*\*[^*]+\*\*)/g);
      return boldParts.map((bPart, bIdx) => {
        if (bPart.startsWith('**') && bPart.endsWith('**') && bPart.length > 4) {
          return (
            <strong key={`${cIdx}-${lIdx}-${bIdx}`} className="font-bold text-white">
              {bPart.slice(2, -2)}
            </strong>
          );
        }

        const italicParts = bPart.split(/(?<!\S)(\*[^*\n]+\*)(?!\S)/g);
        return italicParts.map((iPart, iIdx) => {
          if (iPart && iPart.startsWith('*') && iPart.endsWith('*') && iPart.length > 2) {
            return (
              <em key={`${cIdx}-${lIdx}-${bIdx}-${iIdx}`} className="italic text-slate-300">
                {iPart.slice(1, -1)}
              </em>
            );
          }
          return iPart;
        });
      });
    });
  });
}

/**
 * Strips line-start markdown heading hashes outside code blocks while preserving `#` in code and hex colors.
 */
export function stripMarkdownHashes(text) {
  if (!text) return '';
  const codeBlockRe = /```[^\n]*\r?\n[\s\S]*?```/g;
  const segments = [];
  let lastIndex = 0;
  let match;
  const normalized = String(text).replace(/\r\n/g, '\n');

  while ((match = codeBlockRe.exec(normalized)) !== null) {
    segments.push({ isCode: false, text: normalized.slice(lastIndex, match.index) });
    segments.push({ isCode: true, text: match[0] });
    lastIndex = match.index + match[0].length;
  }
  segments.push({ isCode: false, text: normalized.slice(lastIndex) });

  return segments
    .map((seg) => {
      if (seg.isCode) return seg.text;
      return seg.text
        .replace(/^(\s*)#{1,6}\s+/gm, '$1')
        .replace(/\s+#{1,6}\s*$/gm, '')
        .replace(/^\s*#{1,6}\s*$/gm, '');
    })
    .join('')
    .trim();
}

function cleanHeadingLine(line) {
  if (!line) return '';
  return line.replace(/^#{1,6}\s*/, '').replace(/\s+#{1,6}$/, '').trim();
}

function isTableRow(line) {
  const cleaned = String(line || '').replace(/(?:<br\s*\/?>|\s)+$/gi, '').trim();
  return cleaned.startsWith('|') && (cleaned.match(/\|/g) || []).length >= 2;
}

function isTableSeparator(line) {
  const cleaned = String(line || '').replace(/(?:<br\s*\/?>|\s)+$/gi, '').trim();
  return /^\|(?:\s*:?-{2,}:?\s*\|)+$/.test(cleaned.replace(/\s+/g, ''));
}

function parseTableCells(line) {
  const cleaned = String(line || '').replace(/(?:<br\s*\/?>|\s)+$/gi, '').trim();
  return cleaned
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

function groupLinesAndTables(lines) {
  const items = [];
  let i = 0;
  while (i < lines.length) {
    if (isTableRow(lines[i])) {
      const tableLines = [];
      while (i < lines.length && isTableRow(lines[i])) {
        tableLines.push(lines[i]);
        i += 1;
      }
      if (tableLines.length >= 2) {
        const headers = parseTableCells(tableLines[0]);
        const startRow = isTableSeparator(tableLines[1]) ? 2 : 1;
        const rows = tableLines
          .slice(startRow)
          .filter((r) => !isTableSeparator(r))
          .map(parseTableCells);
        items.push({ type: 'table', headers, rows });
      } else {
        items.push({ type: 'line', text: tableLines[0] });
      }
      continue;
    }
    items.push({ type: 'line', text: lines[i] });
    i += 1;
  }
  return items;
}

export function StructuredContentRenderer({ rawContent, className = '', isCompact = false }) {
  if (!rawContent) return null;

  const text = String(rawContent)
    .replace(/\r\n/g, '\n')
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .trim();

  const blocks = [];
  const codeBlockRegex = /```([^\s`\n]*)[ \t]*\n?([\s\S]*?)```/g;
  let lastIndex = 0;
  let match;

  while ((match = codeBlockRegex.exec(text)) !== null) {
    const textBefore = text.slice(lastIndex, match.index);
    if (textBefore.trim()) {
      blocks.push({ type: 'text', content: textBefore });
    }
    blocks.push({
      type: 'code',
      language: (match[1] || '').trim() || detectCodeLanguage(match[2]),
      content: match[2].trim()
    });
    lastIndex = match.index + match[0].length;
  }

  const remaining = text.slice(lastIndex);
  if (remaining.trim()) {
    blocks.push({ type: 'text', content: remaining });
  }

  return (
    <div className={`space-y-4 text-slate-200 leading-relaxed ${isCompact ? 'text-xs' : 'text-sm'} ${className}`}>
      {blocks.map((block, bIdx) => {
        if (block.type === 'code') {
          return <CodeBlock key={bIdx} code={block.content} language={block.language} isCompact={isCompact} />;
        }

        const rawLines = block.content.split('\n').map((l) => l.trim()).filter(Boolean);
        if (rawLines.length === 0) return null;
        const grouped = groupLinesAndTables(rawLines);

        return (
          <div key={bIdx} className="space-y-3">
            {grouped.map((item, lIdx) => {
              if (item.type === 'table') {
                return (
                  <div key={lIdx} className="overflow-x-auto rounded-xl border border-slate-800 my-2.5">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-950 text-slate-200 border-b border-slate-800">
                        <tr>
                          {item.headers.map((h, hIdx) => (
                            <th key={hIdx} className="px-3 py-2 font-bold">
                              {renderInlineFormatting(h)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/80 bg-slate-900/40 text-slate-300">
                        {item.rows.map((row, rIdx) => (
                          <tr key={rIdx}>
                            {row.map((cell, cIdx) => (
                              <td key={cIdx} className="px-3 py-2 align-top">
                                {renderInlineFormatting(cell)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              }

              const line = item.text;
              if (/^(-{3,}|\*{3,})$/.test(line)) {
                return <hr key={lIdx} className="border-slate-800 my-3" />;
              }

              if (/^#\s+/.test(line)) {
                return (
                  <div key={lIdx} className="space-y-2 pb-2 border-b border-slate-800 my-4 pt-2">
                    <h1 className="text-lg sm:text-2xl font-extrabold text-white tracking-tight flex items-center gap-2">
                      <Sparkles className="w-5 h-5 text-indigo-400 shrink-0" />
                      {renderInlineFormatting(cleanHeadingLine(line))}
                    </h1>
                  </div>
                );
              }

              if (/^##\s+/.test(line)) {
                return (
                  <div key={lIdx} className="space-y-2 my-3 pt-2">
                    <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-indigo-500 inline-block shrink-0" />
                      {renderInlineFormatting(cleanHeadingLine(line))}
                    </h2>
                  </div>
                );
              }

              if (/^#{3,6}\s+/.test(line)) {
                const headingText = cleanHeadingLine(line);
                const isKeyTakeaway = /^(?:💡\s*)?(key takeaway|summary)\b/i.test(headingText);

                if (isKeyTakeaway) {
                  return (
                    <div key={lIdx} className="p-3.5 sm:p-4 rounded-xl bg-indigo-950/35 border border-indigo-600/50 space-y-2 my-3">
                      <div className="flex items-center gap-2 text-indigo-300 font-bold text-xs sm:text-sm">
                        <Bookmark className="w-4 h-4 text-indigo-400 shrink-0" />
                        <span>{renderInlineFormatting(headingText)}</span>
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={lIdx} className="space-y-1.5 my-2.5 pt-1">
                    <h3 className="text-sm sm:text-base font-bold text-indigo-300 flex items-center gap-2">
                      <span className="w-1.5 h-1.5 rounded-sm bg-indigo-400 inline-block shrink-0" />
                      {renderInlineFormatting(headingText)}
                    </h3>
                  </div>
                );
              }

              const lowerLine = line.toLowerCase();
              const isCallout =
                line.startsWith('> ') ||
                line.startsWith('💡') ||
                line.startsWith('⚠️') ||
                /^(key takeaway|misconception|core principle|warning)\s*:/i.test(lowerLine);

              if (isCallout) {
                const isWarning = line.startsWith('⚠️') || /^>?\s*(?:\[!warning\]|misconception:|warning:)/i.test(lowerLine);
                const calloutText = line
                  .replace(/^>\s*(\[!NOTE\]|\[!TIP\]|\[!WARNING\])?\s*/i, '')
                  .replace(/^(?:💡|⚠️|🎯|\s)+/u, '')
                  .replace(/^#{1,6}\s*/, '');

                return (
                  <div
                    key={lIdx}
                    role="note"
                    className={`p-3.5 sm:p-4 rounded-xl border my-2.5 space-y-1.5 shadow-sm ${
                      isWarning
                        ? 'bg-amber-950/30 border-amber-700/60 text-amber-200'
                        : 'bg-indigo-950/30 border-indigo-700/60 text-indigo-200'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold text-xs sm:text-sm">
                      {isWarning ? (
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                      ) : (
                        <Lightbulb className="w-4 h-4 text-indigo-400 shrink-0" />
                      )}
                      <span>{renderInlineFormatting(calloutText)}</span>
                    </div>
                  </div>
                );
              }

              if (/^\d+\.\s/.test(line)) {
                const numMatch = line.match(/^(\d+)\.\s*(.*)/);
                const stepText = numMatch[2].replace(/^#{1,6}\s*/, '');
                return (
                  <div key={lIdx} className="flex items-start gap-2.5 pl-1.5 my-1.5">
                    <span className="w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-indigo-600/25 text-indigo-300 border border-indigo-500/40 text-3xs sm:text-2xs font-mono font-bold flex items-center justify-center shrink-0 mt-0.5">
                      {numMatch[1]}
                    </span>
                    <div className="text-slate-300 leading-relaxed text-xs sm:text-sm">
                      {renderInlineFormatting(stepText)}
                    </div>
                  </div>
                );
              }

              if (line.startsWith('- ') || line.startsWith('* ')) {
                const bulletText = line.replace(/^[-*]\s+/, '').replace(/^#{1,6}\s*/, '');
                return (
                  <div key={lIdx} className="flex items-start gap-2 pl-2 my-1 text-slate-300">
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 mt-2 shrink-0" />
                    <div className="leading-relaxed text-xs sm:text-sm">
                      {renderInlineFormatting(bulletText)}
                    </div>
                  </div>
                );
              }

              const cleanText = line.replace(/^#{1,6}\s+/, '').replace(/\s+#{1,6}$/, '');
              return (
                <p key={lIdx} className="text-slate-300 leading-relaxed text-xs sm:text-sm">
                  {renderInlineFormatting(cleanText)}
                </p>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

export default StructuredContentRenderer;
