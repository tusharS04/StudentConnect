FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/backend/package.json ./apps/backend/
COPY apps/frontend/package.json ./apps/frontend/

RUN npm ci --workspace=@studentconnect/backend --include-workspace-root

COPY apps/backend ./apps/backend
RUN npm run build --workspace=@studentconnect/backend

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY apps/backend/package.json ./apps/backend/
COPY apps/frontend/package.json ./apps/frontend/

RUN npm ci --omit=dev --workspace=@studentconnect/backend --include-workspace-root
COPY --from=builder /app/apps/backend/dist ./apps/backend/dist

USER node
EXPOSE 4000
CMD ["node", "apps/backend/dist/server.js"]
