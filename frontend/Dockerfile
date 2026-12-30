# Development stage
FROM node:22-alpine AS development
RUN apk upgrade --no-cache
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
EXPOSE 3000
CMD ["npm", "run", "dev"]

# Build stage — always on the native builder arch.
# Cross-compiling Node/npm under QEMU for linux/arm64 crashes with
# "qemu: uncaught target signal 4 (Illegal instruction)". Vite output is
# architecture-independent static files, so building on $BUILDPLATFORM is safe.
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
RUN apk upgrade --no-cache
WORKDIR /app
COPY package*.json ./
RUN npm ci --include=dev
COPY . .
RUN npm run build

# Production stage — static assets only (no Node/npm runtime)
FROM nginx:alpine AS production
RUN apk upgrade --no-cache
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/templates/default.conf.template
# The template is rendered only when the container command is nginx. Other commands
# get this fixed config, and some of them edit its "proxy_pass http://backend:8000".
RUN sed -e '/resolver /d' -e '/set $backend_host /d' -e 's/$backend_host/backend/' \
    /etc/nginx/templates/default.conf.template > /etc/nginx/conf.d/default.conf
ENV BACKEND_HOST=backend \
    NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1 \
    NGINX_ENVSUBST_FILTER='^(BACKEND_HOST|NGINX_LOCAL_RESOLVERS)$'
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
