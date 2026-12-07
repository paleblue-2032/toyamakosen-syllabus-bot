import { MAX_RESPONSE_BYTES, REQUEST_TIMEOUT_MS, SYLLABUS } from './constants.js';
import { logger } from './logger.js';

export class FetchError extends Error {}

async function requestOnce(path: string, query: Record<string, string>): Promise<string> {
  const url = new URL(path, SYLLABUS.baseUrl);
  for (const [key, value] of Object.entries(query)) {
    url.searchParams.set(key, value);
  }

  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        'User-Agent': SYLLABUS.userAgent,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'ja',
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new FetchError('シラバスに接続できませんでした');
  }

  if (!response.ok) {
    throw new FetchError(`シラバスの応答が異常です (HTTP ${response.status})`);
  }

  const length = Number(response.headers.get('content-length') ?? '0');
  if (length > MAX_RESPONSE_BYTES) {
    throw new FetchError('シラバスの応答が大きすぎます');
  }

  const buffer = await response.arrayBuffer();
  if (buffer.byteLength > MAX_RESPONSE_BYTES) {
    throw new FetchError('シラバスの応答が大きすぎます');
  }

  return new TextDecoder('utf-8').decode(buffer);
}

export async function fetchPage(path: string, query: Record<string, string>): Promise<string> {
  try {
    return await requestOnce(path, query);
  } catch (error) {
    if (error instanceof FetchError && error.message.startsWith('シラバスの応答が異常です')) {
      logger.warn(`retry ${path}: ${error.message}`);
      return await requestOnce(path, query);
    }
    throw error;
  }
}
