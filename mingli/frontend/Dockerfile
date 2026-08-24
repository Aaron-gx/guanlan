FROM node:22-alpine AS builder
WORKDIR /app
ARG BACKEND_URL=http://backend:8000
ENV BACKEND_URL=$BACKEND_URL
# 镜像构建用 standalone 输出（本地 npm run start 不受影响）
ENV NEXT_OUTPUT_STANDALONE=1
COPY package.json ./
RUN npm install --no-audit --no-fund
COPY . .
RUN npm run build

# standalone 运行时：只带 server.js + 必要 node_modules + 静态资源，适配小内存服务器
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public
EXPOSE 3000
CMD ["node", "server.js"]
