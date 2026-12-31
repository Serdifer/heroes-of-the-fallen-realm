import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Exposes /audio/manifest.json listing any .ogg/.mp3/.wav files placed in public/audio/
 * so AudioManager auto-detects drop-in custom music with zero 404 console errors when absent.
 */
function customAudioManifestPlugin(): Plugin {
  const audioDir = path.resolve(__dirname, 'public/audio');
  const getAudioFiles = (): string[] => {
    if (!fs.existsSync(audioDir)) return [];
    return fs
      .readdirSync(audioDir)
      .filter((f) => /\.(ogg|mp3|wav)$/i.test(f))
      .sort();
  };

  return {
    name: 'custom-audio-manifest',
    configureServer(server) {
      server.middlewares.use('/audio/manifest.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify({ files: getAudioFiles() }));
      });
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'audio/manifest.json',
        source: JSON.stringify({ files: getAudioFiles() })
      });
    }
  };
}

export default defineConfig({
  plugins: [customAudioManifestPlugin()],
  server: {
    host: '127.0.0.1',
    port: 3000,
    open: false,
    proxy: {
      '/socket.io': {
        target: 'http://127.0.0.1:3001',
        ws: true,
        changeOrigin: true
      }
    }
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    // Phaser is ~1.5 MB and never changes between game updates: keep it in its own long-cached chunk.
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks: { phaser: ['phaser'] }
      }
    }
  }
});
