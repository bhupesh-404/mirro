# Mirro realtime CRDT engine.
# Build from this folder: docker build -t mirro-realtime .

# 1. Install all dependencies (including the TypeScript compiler).
FROM node:22-alpine AS install
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# 2. Compile to dist/, then drop the development dependencies.
FROM install AS build
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

# 3. Runtime image: production dependencies and compiled code only, run as the non-root "node" user.
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
USER node
EXPOSE 1234 1235
# The internal health route needs the shared secret, like every internal route.
HEALTHCHECK --interval=15s --timeout=3s --start-period=70s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.REALTIME_INTERNAL_PORT||1235)+'/internal/health',{headers:{'X-Internal-Secret':process.env.INTERNAL_SECRET}}).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "dist/index.js"]
