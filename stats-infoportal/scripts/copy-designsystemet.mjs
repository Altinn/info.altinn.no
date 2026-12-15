// Copies Designsystemet's styles, theme and script into public/designsystemet/, which Wrangler then serves with the
// page. Wrangler runs this before `wrangler dev` and `wrangler deploy` (build.command in wrangler.jsonc).
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const target = join(import.meta.dirname, '..', 'public', 'designsystemet');
const web = dirname(require.resolve('@digdir/designsystemet-web'));

const files = {
	'designsystemet.css': require.resolve('@digdir/designsystemet-css'),
	'theme.css': require.resolve('@digdir/designsystemet-css/theme.css'),
	// The UMD build has its dependencies bundled in, so the browser can load it without a bundler.
	'designsystemet.js': join(web, '..', 'umd', 'index.js'),
};

mkdirSync(target, { recursive: true });
for (const [name, source] of Object.entries(files)) copyFileSync(source, join(target, name));
