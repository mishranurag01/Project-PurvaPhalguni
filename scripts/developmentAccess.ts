import { BlockList, isIP } from 'node:net';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';

/** One explicit policy for Vite dev, preview, Studio and Express middleware mode. */
export function developmentAccess(env: NodeJS.ProcessEnv = process.env) {
  const remote = env.DEV_REMOTE === 'true';
  const rawHost = env.DEV_BIND_HOST || '127.0.0.1';
  const family = isIP(rawHost);
  const host = family === 6 ? new URL(`http://[${rawHost}]`).hostname.slice(1,-1) : rawHost;
  const type = family === 6 ? 'ipv6' : 'ipv4';
  const unspecified = new BlockList();unspecified.addAddress('0.0.0.0');unspecified.addAddress('::','ipv6');
  const loopbacks = new BlockList();loopbacks.addSubnet('127.0.0.0',8);loopbacks.addAddress('::1','ipv6');
  const loopback = !!family && loopbacks.check(host,type);
  if (!family || unspecified.check(host,type) || (!remote && !loopback))
    throw new Error('DEV_BIND_HOST must be a specific IP; non-loopback binding requires DEV_REMOTE=true.');
  const extras = (name: string) => (env[name] || '').split(',').map(v => v.trim()).filter(Boolean);
  const remoteHosts = extras('DEV_ALLOWED_HOSTS').map(value => value.toLowerCase());
  const remoteOrigins = extras('DEV_ALLOWED_ORIGINS');
  if (!remote && (remoteHosts.length || remoteOrigins.length)) throw new Error('Additional development hosts/origins require DEV_REMOTE=true.');
  for (const value of remoteHosts) {
    if (!/^(?:[a-zA-Z0-9](?:[a-zA-Z0-9.-]*[a-zA-Z0-9])?|\[[a-fA-F0-9:]+\])$/.test(value) || value.includes('..'))
      throw new Error('DEV_ALLOWED_HOSTS requires exact hostnames or IPs, without wildcards, ports or schemes.');
  }
  for (const value of remoteOrigins) {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== value || url.hostname.includes('*'))
      throw new Error('DEV_ALLOWED_ORIGINS requires exact HTTP(S) origins, without paths or wildcards.');
  }
  const authorityHost = family === 6 ? `[${host}]` : host;
  const allowedHosts = ['localhost', '127.0.0.1', '[::1]', ...(loopback ? [authorityHost] : []), ...remoteHosts.map(value => new URL('http://' + value).hostname)];
  if (remote && !loopback && !allowedHosts.includes(authorityHost))
    throw new Error('Include DEV_BIND_HOST in DEV_ALLOWED_HOSTS explicitly.');
  const configuredPort = Number(env.PORT);
  const ports = new Set([3000, 3100, 3101, 4173, 5173]);
  if (Number.isInteger(configuredPort) && configuredPort > 0 && configuredPort <= 65535) ports.add(configuredPort);
  const origins = [...ports].flatMap(port => ['localhost', '127.0.0.1', '[::1]'].map(h => new URL(`http://${h}:${port}`).origin));
  origins.push(...remoteOrigins);
  const guard = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    let hostname = '';
    try {
      const authority = req.headers.host || '';
      if (!authority || /[\s/@\\?#]/.test(authority)) throw new Error();
      const url = new URL('http://' + authority);
      hostname = url.hostname;
    } catch { res.statusCode = 403; res.end('Development host denied.'); return; }
    if (!allowedHosts.includes(hostname) || (req.headers.origin !== undefined && !origins.includes(req.headers.origin))) {
      res.statusCode = 403; res.end('Development host or origin denied.'); return;
    }
    next();
  };
  const plugin: Plugin = {
    name: 'explicit-development-access',
    configureServer(server) {
      if (server.config.server.host !== host) throw new Error('Use DEV_REMOTE/DEV_BIND_HOST rather than overriding --host.');
      server.middlewares.use(guard);
    },
    configurePreviewServer(server) {
      if (server.config.preview.host !== host) throw new Error('Use DEV_REMOTE/DEV_BIND_HOST rather than overriding --host.');
      server.middlewares.use(guard);
    },
  };
  return { host, allowedHosts, cors: { origin: origins }, guard, plugin };
}
