import { ApiRequestError } from './client';
import { authHeaders } from './session';

function fileNameFrom(header: string | null, fallback: string) {
  const match = header?.match(/filename="([^"]+)"/);
  return match ? match[1] : fallback;
}

export async function downloadFile(path: string, fallbackName: string) {
  const response = await fetch(path, { headers: authHeaders(), credentials: 'include' });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: { message?: string } } | null;
    throw new ApiRequestError(response.status, body?.error?.message ?? 'The report could not be downloaded.');
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = fileNameFrom(response.headers.get('Content-Disposition'), fallbackName);
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
