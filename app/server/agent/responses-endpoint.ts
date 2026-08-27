const RESPONSES_SUFFIX = /\/responses\/?$/;

export function resolveResponsesBaseUrl(
  databricksHost: string,
  configuredUrlOrPath: string,
): string {
  const configured = configuredUrlOrPath.trim();
  const absolute = /^https?:\/\//i.test(configured)
    ? configured
    : `${databricksHost.replace(/\/+$/, '')}/${configured.replace(/^\/+/, '')}`;

  return absolute.replace(/\/+$/, '').replace(RESPONSES_SUFFIX, '');
}
