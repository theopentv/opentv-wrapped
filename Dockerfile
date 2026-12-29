FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine
WORKDIR /app
COPY --from=build /app/site ./site
COPY server.mjs package.json ./
COPY functions ./functions
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
