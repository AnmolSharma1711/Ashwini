// Hosted builds must never silently point at a visitor's localhost.
if (process.env.VERCEL || process.env.GITHUB_ACTIONS || process.env.CHECK_DEPLOYMENT) {
  const value = process.env.REACT_APP_API_URL;
  if (!value || !value.startsWith('https://') || new URL(value).origin !== value ||
      ['localhost', '127.0.0.1', '[::1]'].includes(new URL(value).hostname)) {
    throw new Error('Set REACT_APP_API_URL to the HTTPS backend origin without /api or a trailing slash.');
  }
}
