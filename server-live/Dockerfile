# 云原生构建：多阶段 + 非 root + 只带运行时依赖（论文 1.1 容器化）
FROM node:20-alpine AS deps
WORKDIR /app
COPY package*.json ./
# 生产镜像不装 optionalDependencies（mediasoup 需编译环境），需要真 SFU 时用 Dockerfile.sfu
RUN npm ci --omit=dev --omit=optional || npm install --omit=dev --omit=optional

FROM node:20-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package*.json ./
COPY src ./src
RUN addgroup -S app && adduser -S app -G app && chown -R app:app /app
USER app
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
CMD ["node", "src/index.js"]
