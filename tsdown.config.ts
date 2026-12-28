import { defineConfig } from 'tsdown'

const pluginId = 'dsh-live'

/**
 * Host half: plain ESM Node plugin (`lib/index.js`).
 * Client half: classic browser script loaded through DSH's `window.__ModuleLoader__`.
 * React and DSH client packages stay external and come from the browser module table.
 */
export default defineConfig([
  {
    name: pluginId,
    entry: { index: 'src/index.ts' },
    outDir: 'lib',
    format: 'esm',
    platform: 'node',
    target: 'es2023',
    fixedExtension: false,
    dts: false,
    clean: false,
    deps: { neverBundle: [/^@deepseek-ai\//] },
  },
  {
    name: `${pluginId}/client`,
    entry: { client: 'src/client.tsx' },
    outDir: 'lib',
    format: 'cjs',
    platform: 'browser',
    target: 'es2022',
    fixedExtension: false,
    dts: false,
    sourcemap: false,
    clean: false,
    outputOptions: {
      entryFileNames: 'client.js',
      banner: `window.__ModuleLoader__.load({ id: ${JSON.stringify(pluginId)}, factory: (require) => {`,
      intro: 'var module = { exports: {} }; var exports = module.exports;',
      footer: 'return module.exports; } });',
    },
    esbuild: { jsx: 'automatic' },
    deps: { neverBundle: [/^@deepseek-ai\//, /^react(-dom)?(\/|$)/] },
  },
])

