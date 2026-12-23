export const DEFAULT_AUTH_DOMAIN = 'purvaphalguni-production.firebaseapp.com';
// Exact production payment Worker origin; browser CSP must permit authenticated checkout requests.
export const PAYMENT_GATEWAY_ORIGIN = 'https://purvaphalguni-payment-gateway.purvaphalguni01.workers.dev';
export const API_SECURITY_HEADERS: Record<string,string> = {
  'Content-Security-Policy': "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
  'Strict-Transport-Security':'max-age=86400',
  'X-Frame-Options': 'DENY', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};
export function browserSecurityHeaders(options: {studio?:boolean;authDomain?:string;localEmulators?:boolean;apiBaseUrl?:string} = {}) {
  const domain=options.authDomain || DEFAULT_AUTH_DOMAIN;
  if(!/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i.test(domain)||domain.includes('..'))throw new Error('CSP requires an exact Firebase auth hostname.');
  const connect=["'self'",'https://cloudflareinsights.com','https://identitytoolkit.googleapis.com','https://securetoken.googleapis.com','https://firestore.googleapis.com','https://firebaseinstallations.googleapis.com','https://fcmregistrations.googleapis.com','https://fcm.googleapis.com',`https://${domain}`];
  if(options.apiBaseUrl){
    const api=new URL(options.apiBaseUrl);
    if(api.username||api.password||api.search||api.hash||(api.protocol!=='https:'&&!(options.localEmulators&&api.protocol==='http:'&&['localhost','127.0.0.1'].includes(api.hostname))))throw new Error('CSP requires an approved HTTPS API origin.');
    connect.push(api.origin);
  }
  if(!options.studio)connect.push(PAYMENT_GATEWAY_ORIGIN,'https://ipinfo.io','https://api.bigdatacloud.net','https://freehoroscopeapi.com','https://jagannatha-hora-359167915530.europe-west1.run.app');
  if(options.localEmulators)connect.push('http://127.0.0.1:8080','http://127.0.0.1:9099','http://localhost:8080','http://localhost:9099');
  const engineOrigins=options.studio?[]:['https://purvaphalguni.com','https://www.purvaphalguni.com','https://test.purvaphalguni.com'];
  const engineSourceSuffix=engineOrigins.length?' '+engineOrigins.join(' '):'';
  const csp=["default-src 'none'",`base-uri 'self'${engineSourceSuffix}`,"object-src 'none'","frame-ancestors 'none'","form-action 'self'",
    `script-src 'self'${engineSourceSuffix} https://apis.google.com https://www.gstatic.com https://static.cloudflareinsights.com`,
    `style-src 'self' 'unsafe-inline'${engineSourceSuffix}`,
    `font-src 'self'${engineSourceSuffix}`,
    "img-src 'self' data: blob: https://www.google.com/images/cleardot.gif https://commons.wikimedia.org https://upload.wikimedia.org",
    "media-src 'self' https://framerusercontent.com",
    `connect-src ${connect.join(' ')}`,`frame-src 'self' https://${domain}${options.localEmulators?' http://127.0.0.1:9099 http://localhost:9099':''}`,
    "worker-src 'self'","manifest-src 'self'"].join('; ');
  return {...API_SECURITY_HEADERS,'Content-Security-Policy':csp,'Referrer-Policy':'strict-origin-when-cross-origin',
    'Cross-Origin-Opener-Policy':'same-origin-allow-popups',
    'Permissions-Policy':`camera=(), microphone=(), geolocation=${options.studio?'()':'(self)'}`,
    'Strict-Transport-Security':'max-age=86400',
  };
}
export function renderBrowserHeaders(options: Parameters<typeof browserSecurityHeaders>[0] = {}) {
  const base=Object.entries(browserSecurityHeaders(options)).map(([key,value])=>`  ${key}: ${value}`).join('\n');
  return `/*\n${base}\n/\n  Cache-Control: no-store\n/index.html\n  Cache-Control: no-store\n/404.html\n  Cache-Control: no-store\n  X-Robots-Tag: noindex\n/offline.html\n  Cache-Control: no-cache\n/api/*\n  Cache-Control: no-store\n/release.json\n  Cache-Control: no-store\n/RELEASE_COMMIT\n  Cache-Control: no-store\n/sw.js\n  Cache-Control: no-cache\n/asset-manifest.js\n  Cache-Control: no-cache\n`;
}
/** Reuse the built static policy for the optional Express HTML host. */
export function globalBrowserHeaders(text: string): Record<string,string> {
  const headers:Record<string,string>={};let active=false;
  for(const line of text.split('\n')){
    if(line.trim()&&!/^\s/.test(line)){active=line.trim()==='/*';continue;}
    if(!active)continue;
    const index=line.indexOf(':');if(index<0)continue;
    const name=line.slice(0,index).trim(),value=line.slice(index+1).trim();
    if(headers[name]&&headers[name]!==value)throw new Error('Conflicting global security headers.');
    headers[name]=value;
  }
  return headers;
}
