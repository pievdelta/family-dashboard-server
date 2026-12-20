// Setup and pairing are local services. A browser on an unrelated site must
// not be able to read the pairing code or change the family's configuration.
// Native apps and command-line clients do not send browser Origin headers.
export function protectLocalSetup(req, res, next) {
  res.set('Cache-Control', 'no-store');
  res.set('X-Frame-Options', 'DENY');
  res.set('Content-Security-Policy', "frame-ancestors 'none'; object-src 'none'; base-uri 'self'");
  const origin = req.get('origin');
  const referer = req.get('referer');
  const safeNavigation = req.method === 'GET' &&
    req.get('sec-fetch-mode') === 'navigate' && req.get('sec-fetch-dest') === 'document';
  const crossSite = ['cross-site', 'same-site'].includes(req.get('sec-fetch-site'));
  try {
    const target = new URL(`${req.protocol}://${req.get('host')}`).origin;
    const source = origin || (referer && !safeNavigation ? new URL(referer).origin : undefined);
    if ((source && source !== target) || (crossSite && !safeNavigation)) {
      return res.status(403).json({ error: 'Open the family server directly to use setup or pairing.' });
    }
  } catch {
    return res.status(403).json({ error: 'Invalid request origin.' });
  }
  return next();
}
