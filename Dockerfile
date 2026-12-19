# ---- build ----
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/ai-sdk/package.json packages/ai-sdk/
COPY examples/agent/package.json examples/agent/
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# ---- run ----
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production OVRA_DB=/data/ovra.db PORT=4600
COPY --from=build /app /app
VOLUME /data
EXPOSE 4600
CMD ["node", "--no-warnings=ExperimentalWarning", "apps/api/dist/main.js"]
