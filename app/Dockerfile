# Stage 1: Test & prepare clean runtime
FROM node:20-alpine AS builder
WORKDIR /app
COPY package.json ./
COPY src ./src
RUN npm test

# Stage 2: Minimal non-root runtime
FROM node:20-alpine AS runtime
WORKDIR /app

RUN addgroup -g 10001 -S appgroup && adduser -u 10001 -S appuser -G appgroup
COPY --from=builder --chown=appuser:appgroup /app /app

USER 10001
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1

CMD ["node", "src/server.js"]
