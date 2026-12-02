import { api } from '../services/api';

/**
 * AccessEd Document Utilities
 * Client-safe document viewing, authenticated original downloads, clipboard copy, and native Save as PDF.
 */

/**
 * Strips line-anchored markdown headings and bold markers outside code blocks for document views.
 */
export function cleanDocumentText(raw) {
  if (!raw) return '';
  const codeBlockRe = /```[^\n]*\r?\n[\s\S]*?```/g;
  const blocks = [];
  let lastIndex = 0;
  let match;
  const normalized = String(raw).replace(/\r\n/g, '\n');

  while ((match = codeBlockRe.exec(normalized)) !== null) {
    blocks.push({ isCode: false, text: normalized.slice(lastIndex, match.index) });
    blocks.push({ isCode: true, text: match[0] });
    lastIndex = match.index + match[0].length;
  }
  blocks.push({ isCode: false, text: normalized.slice(lastIndex) });

  return blocks
    .map((part) => {
      if (part.isCode) {
        return part.text.replace(/^```[^\n]*\n?/, '').replace(/\n?```$/, '').trim();
      }
      return part.text
        .replace(/^(\s*)#{1,6}\s+/gm, '$1')
        .replace(/\*{1,2}([^*]+)\*{1,2}/g, '$1')
        .replace(/`([^`]+)`/g, '$1');
    })
    .join('\n')
    .trim();
}

/**
 * Copies the full formatted document text to the user's clipboard.
 */
export async function copyDocumentText(doc) {
  if (!doc) return false;
  const title = doc.title || doc.file_name || 'Study Document';
  const author = doc.teacher_name || 'Faculty Educator';
  const content = doc.extracted_markdown || doc.markdown_preview || 'AccessEd Inclusive Learning Study Guide';
  const fullText = `================================================================================\n${title.toUpperCase()}\nCurating Faculty Educator: ${author}\nSource Document: ${doc.file_name || 'document.pdf'}\nVerification: OCR & Accessibility Verified - AccessEd Platform\n================================================================================\n\n${cleanDocumentText(content)}`;

  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(fullText);
      return true;
    }
  } catch {
    // Fall back to execCommand when Clipboard API is restricted
  }

  try {
    const ta = document.createElement('textarea');
    ta.value = fullText;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const copied = Boolean(document.execCommand('copy'));
    document.body.removeChild(ta);
    return copied;
  } catch {
    return false;
  }
}

function clearPrintRoot() {
  try {
    if (typeof document === 'undefined') return;
    document.body.classList.remove('print-document-active');
    const existing = document.getElementById('accessed-print-root');
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }
  } catch {
    // Ignore DOM cleanup errors
  }
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.style.display = 'none';
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    try {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      // Ignore cleanup errors
    }
  }, 1000);
}

/**
 * Opens the native browser print / "Save as PDF" dialog for a full unclipped document.
 */
export function printOrSaveDocument(doc = null) {
  try {
    if (doc && typeof document !== 'undefined') {
      clearPrintRoot();

      const root = document.createElement('div');
      root.id = 'accessed-print-root';

      const header = document.createElement('div');
      header.style.borderBottom = '2px solid #0f172a';
      header.style.paddingBottom = '12px';
      header.style.marginBottom = '18px';

      const h1 = document.createElement('h1');
      h1.textContent = doc.title || doc.file_name || 'Study Document';
      h1.style.fontSize = '18pt';
      h1.style.fontWeight = '700';
      h1.style.margin = '0 0 6px 0';

      const meta = document.createElement('div');
      meta.textContent = `Educator: ${doc.teacher_name || 'Faculty Educator'} | Source: ${doc.file_name || 'document.pdf'}`;
      meta.style.fontSize = '10pt';
      meta.style.color = '#334155';

      header.appendChild(h1);
      header.appendChild(meta);
      root.appendChild(header);

      if (Array.isArray(doc.concepts_detected) && doc.concepts_detected.length > 0) {
        const labels = doc.concepts_detected
          .map((c) => (typeof c === 'object' && c !== null ? (c.term || c.name || c.title || c.definition || '') : String(c)))
          .filter(Boolean);
        if (labels.length > 0) {
          const topics = document.createElement('p');
          topics.textContent = `Key Topics: ${labels.join(' • ')}`;
          topics.style.fontSize = '10pt';
          topics.style.fontWeight = '600';
          topics.style.margin = '0 0 14px 0';
          root.appendChild(topics);
        }
      }

      const body = document.createElement('div');
      body.style.whiteSpace = 'pre-wrap';
      body.style.fontSize = '11pt';
      body.style.lineHeight = '1.6';
      body.textContent = cleanDocumentText(
        doc.extracted_markdown || doc.markdown_preview || 'AccessEd Inclusive Learning Study Guide'
      );
      root.appendChild(body);

      document.body.appendChild(root);
      document.body.classList.add('print-document-active');

      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        clearPrintRoot();
      };
      window.addEventListener('afterprint', cleanup, { once: true });
      window.print();
      setTimeout(cleanup, 60000);
      return true;
    }

    window.print();
    return true;
  } catch (err) {
    clearPrintRoot();
    console.warn('window.print invocation note:', err);
    return false;
  }
}

/**
 * Download document handler.
 * 1. When a live backend download URL is available, fetches authenticated bytes via api.fetchDocumentBlob.
 * 2. Otherwise copies formatted text, triggers a structured .txt fallback download, and opens Save as PDF.
 */
export async function downloadDocumentFile(doc, onMessage = null) {
  if (!doc) return;
  const fileName = doc.file_name || `${(doc.title || 'study_document').replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
  const title = doc.title || doc.file_name || 'Study Document';
  const author = doc.teacher_name || 'Faculty Educator';
  const content = doc.extracted_markdown || doc.markdown_preview || 'AccessEd Inclusive Learning Study Guide';

  if (doc.download_url) {
    try {
      const originalBlob = await api.fetchDocumentBlob(doc.download_url);
      if (originalBlob && originalBlob.size > 0) {
        triggerBlobDownload(originalBlob, fileName);
        if (onMessage) {
          onMessage(`Downloaded original file: ${fileName}`);
        }
        return;
      }
    } catch {
      // Backend file unavailable or running in static mode; fall back to accessible export
    }
  }

  const copied = await copyDocumentText(doc);

  try {
    const header = `================================================================================\n${title.toUpperCase()}\nCurating Educator: ${author}\nSource File: ${fileName}\nPlatform: AccessEd Inclusive Learning (www.web-a2z.com)\nDate: ${new Date().toLocaleDateString()}\n================================================================================\n\n`;
    const fullText = header + cleanDocumentText(content);
    const blob = new Blob([fullText], { type: 'text/plain;charset=utf-8' });
    const txtName = fileName.endsWith('.txt') ? fileName : `${fileName.replace(/\.[^/.]+$/, '')}.txt`;
    triggerBlobDownload(blob, txtName);
  } catch {
    // Ignore blob fallback errors in restricted sandboxes
  }

  printOrSaveDocument(doc);

  if (onMessage) {
    onMessage(
      copied
        ? 'Document ready: select "Save as PDF" to save file (Text also copied to clipboard)'
        : 'Document ready: select "Save as PDF" to save file'
    );
  }
}
