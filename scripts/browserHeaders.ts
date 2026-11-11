import {writeFileSync} from 'node:fs';
import path from 'node:path';
import type {Plugin} from 'vite';
import {renderBrowserHeaders} from '../src/shared/browserSecurity';
export function browserHeaders(options: Parameters<typeof renderBrowserHeaders>[0]): Plugin {
  return {name:'reviewed-browser-security-headers',writeBundle(output){
    writeFileSync(path.resolve(output.dir || 'dist','_headers'),renderBrowserHeaders(options));
  }};
}
