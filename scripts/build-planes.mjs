// Bundles src/planes/planes.js (with the parts of three it uses) into public/js/planes.js.
// The output is committed: the Docker image and the Blood build have no Node.
import { fileURLToPath } from 'node:url';
import { writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const path = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));

export async function bundlePlanes() {
  const result = await build({
    entryPoints: [path('src/planes/planes.js')],
    bundle: true,
    minify: true,
    format: 'iife',
    target: 'es2022',
    legalComments: 'inline',
    write: false,
  });
  return result.outputFiles[0].text;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const code = await bundlePlanes();
  await writeFile(path('public/js/planes.js'), code);
  console.log(`public/js/planes.js ${(code.length / 1024).toFixed(0)} KB`);
}
