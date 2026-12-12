pass
# Build gate · local first slice

Clean lockfile install (`npm ci --ignore-scripts`), Biome lint, strict TypeScript, six Node tests and single-file Vite build passed on Node 22.23.1. The client-only build ignores two `use client` directives in Lucide; no server rendering is used. npm audit reported no known vulnerabilities at check time. Rebuild with `npm run check`.
