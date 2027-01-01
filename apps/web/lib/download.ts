import { ApiError, toQueryString } from './api';

/**
 * Downloads a file produced by the API (e.g. a CSV export) with the session cookie,
 * then hands it to the browser under the server-provided file name.
 */
export async function downloadFile(path: string, query: Record<string, string | number | undefined>): Promise<void> {
  const res = await fetch(`/api/v1${path}${toQueryString(query)}`, { credentials: 'same-origin', cache: 'no-store' });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { code?: string; message?: string };
    throw new ApiError(res.status, body.code ?? 'errors.internal', body.message ?? res.statusText);
  }
  const blob = await res.blob();
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? 'export.csv';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
