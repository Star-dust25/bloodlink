export function triggerBlobDownload(blob: Blob, filename: string): void {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return;
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function extractFilenameFromDisposition(
  disposition?: string | null,
  fallback = 'historial.pdf'
): string {
  if (!disposition) return fallback;
  const match = /filename\*?=(?:UTF-8''|")?([^";\n]+)"?/i.exec(disposition);
  if (!match?.[1]) return fallback;
  return decodeURIComponent(match[1].trim());
}

export async function readBlobText(blob: Blob): Promise<string> {
  if (typeof blob.text === 'function') {
    return blob.text();
  }
  if (typeof FileReader !== 'undefined') {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });
  }
  return '';
}

export async function ensureCsvBomBlob(blob: Blob): Promise<Blob> {
  const text = await readBlobText(blob);
  const clean = text.startsWith('\uFEFF') ? text : `\uFEFF${text}`;
  return new Blob([clean], { type: 'text/csv;charset=utf-8' });
}

export async function verifyPdfBlob(
  blob: Blob
): Promise<{ ok: boolean; error?: string }> {
  if (!blob || blob.size === 0) {
    return { ok: false, error: 'El archivo PDF recibido está vacío.' };
  }
  const headText = await readBlobText(blob.slice(0, 12));
  if (headText.startsWith('%PDF-')) {
    return { ok: true };
  }

  try {
    const fullText = await readBlobText(blob);
    const parsed = JSON.parse(fullText) as { mensaje?: string; detalle?: string };
    return {
      ok: false,
      error: parsed.mensaje || parsed.detalle || 'No se pudo generar el archivo PDF.',
    };
  } catch {
    return { ok: false, error: 'El archivo recibido no tiene un formato PDF válido.' };
  }
}
