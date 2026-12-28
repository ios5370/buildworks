/** Origin is the credential's intended receiving service, not merely a string prefix. */
export function providerOrigin(baseUrl: string): string {
  if (typeof baseUrl !== 'string' || baseUrl.length > 2048) throw new Error('Provider base URL must be valid text.');
  let url: URL;
  try { url = new URL(baseUrl); } catch { throw new Error('Enter a valid provider base URL.'); }
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname.toLowerCase());
  if (url.username || url.password || url.search || url.hash || (url.protocol !== 'https:' && !(url.protocol === 'http:' && local))) {
    throw new Error('Provider base URL must use HTTPS or literal loopback HTTP, without credentials, query or fragment.');
  }
  return url.origin;
}
