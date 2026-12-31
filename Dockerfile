# syntax=docker/dockerfile:1
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine
ENV NODE_ENV=production PORT=3001
WORKDIR /app
COPY package.json package-lock.json ./
# Runtime only installs socket.io: Phaser and the client are already bundled into dist/.
RUN npm ci --omit=dev && npm cache clean --force
COPY server ./server
# The enemy simulation is plain TypeScript shared with the client; Node runs it directly.
COPY src/sim ./src/sim
COPY src/config/levels.ts src/config/expandLevels.ts src/config/gameConfig.ts ./src/config/
COPY src/config/bosses ./src/config/bosses
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -qO- http://127.0.0.1:3001/health || exit 1
CMD ["node", "server/index.mjs"]
