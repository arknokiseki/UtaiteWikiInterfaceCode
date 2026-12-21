import { PluginOption } from 'vite';

/**
 * Every built file must stand alone: a gadget page is a plain script, so an `import`
 * in it is a syntax error that stops the gadget. Rollup writes one whenever two entry
 * files import the same module and it moves that module into a shared chunk. Tests
 * don't notice, since they import the sources. So fail the build instead: let one
 * file own the module, and share it through `window` within the same gadget.
 */
export default function noSharedChunks(): PluginOption {
  return {
    name: 'no-shared-chunks',
    apply: 'build',
    enforce: 'post',

    generateBundle(_options, bundle) {
      for (const [fileName, output] of Object.entries(bundle)) {
        if (output.type !== 'chunk' || output.imports.length === 0) continue;
        this.error(`${fileName} imports ${output.imports.join(', ')}: a module it uses is also used by `
          + 'another entry file, and MediaWiki cannot load the shared chunk');
      }
    },
  };
}
