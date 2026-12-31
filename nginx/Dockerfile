FROM node:22-alpine AS admin-builder

WORKDIR /build
RUN npm install -g pnpm@11.28.5

COPY admin/package.json admin/pnpm-lock.yaml admin/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY admin/ ./
RUN pnpm build

FROM nginx:1.27-alpine

RUN rm -f /etc/nginx/conf.d/default.conf
RUN mkdir -p /var/cache/nginx/flora-images && chown -R nginx:nginx /var/cache/nginx
COPY nginx/nginx.conf /etc/nginx/nginx.conf
COPY nginx/conf.d /etc/nginx/conf.d
COPY --from=admin-builder /build/dist /usr/share/nginx/html/admin

EXPOSE 80 443
