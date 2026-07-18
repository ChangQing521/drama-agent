# ---- Builder Stage ----
FROM node:24-bookworm-slim AS builder
WORKDIR /app

# Copy workspace root files
COPY package.json yarn.lock turbo.json tsconfig.json ./

# Copy workspace package.json files for dependency resolution
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY apps/desktop/package.json apps/desktop/
COPY packages/shared/package.json packages/shared/

# Install all dependencies
RUN yarn install --frozen-lockfile

# Copy full source
COPY . .

# Build all packages
RUN yarn build

# ---- Production Stage ----
FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production

# Copy workspace root
COPY --from=builder /app/package.json /app/yarn.lock /app/turbo.json ./

# Copy server
COPY --from=builder /app/apps/server/package.json apps/server/
COPY --from=builder /app/apps/server/dist apps/server/dist
COPY --from=builder /app/apps/server/node_modules apps/server/node_modules

# Copy web frontend dist
COPY --from=builder /app/apps/web/dist apps/web/dist

# Copy shared package
COPY --from=builder /app/packages/shared/dist packages/shared/dist
COPY --from=builder /app/packages/shared/package.json packages/shared/

# Copy root node_modules (for turbo, etc.)
COPY --from=builder /app/node_modules node_modules

# Copy skills data
COPY --from=builder /app/data/skills data/skills

# Create runtime directories
RUN mkdir -p data/projects data/models

EXPOSE 5679

CMD ["node", "apps/server/dist/index.js"]
