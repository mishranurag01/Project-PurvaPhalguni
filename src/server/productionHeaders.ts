import { readFileSync } from 'node:fs';
import path from 'node:path';
import { browserSecurityHeaders, globalBrowserHeaders } from '../shared/browserSecurity';

/** Missing optional headers use reviewed defaults; other filesystem failures remain fatal. */
export function productionBrowserHeaders(distPath: string, read: (file: string, encoding: 'utf8') => string = readFileSync) {
  let configured: Record<string, string> = {};
  try {
    configured = globalBrowserHeaders(read(path.join(distPath, '_headers'), 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  return configured['Content-Security-Policy'] ? configured : browserSecurityHeaders();
}
