FROM node:26.15.1 AS build
WORKDIR /app
RUN npm install --global pnpm@12.27.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build && pnpm prune --prod

FROM node:26.15.1-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/build ./build
COPY --from=build /app/node_modules ./node_modules
COPY package.json ./
COPY drizzle ./drizzle
RUN install -d -o node -g node /data
USER node
CMD ["node", "build/index.js"]
