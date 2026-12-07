export function extractDomain(url = '') {
  if (!url) return '';
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

export function categorizeActivity({ app = '', title = '', url = '', domain = '' }, rules = []) {
  const dom = (domain || extractDomain(url)).toLowerCase();
  const haystack = `${app} ${title} ${url} ${dom}`.toLowerCase();

  for (const rule of rules) {
    if (!rule.patterns || !Array.isArray(rule.patterns)) continue;
    for (const pattern of rule.patterns) {
      if (pattern && haystack.includes(pattern.toLowerCase())) {
        return rule.category;
      }
    }
  }
  return 'other';
}
