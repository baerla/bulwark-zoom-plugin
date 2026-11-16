import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // The UI kit the sandbox gives plugins at run time; tests get a stand-in.
  resolve: { alias: { '@plugin-host/ui': fileURLToPath(new URL('./test-utils/ui-kit.mjs', import.meta.url)) } },
  test: {
    include: ['test/**/*.test.{js,mjs}', 'server/test/**/*.test.{js,mjs}'],
    exclude: ['node_modules/**'],
    environment: 'node',
  },
});
