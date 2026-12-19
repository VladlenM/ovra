FROM node:22-slim AS build
WORKDIR /app
COPY . .
RUN npm ci && npm run build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production OVRA_DB=/data/ovra.db PORT=4600
COPY --from=build /app /app
VOLUME /data
EXPOSE 4600
CMD ["npm", "start"]
