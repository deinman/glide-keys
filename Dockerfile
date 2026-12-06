# Glide Keys is static files only, so the image is just nginx serving them.
# nginx-unprivileged runs as uid 101 and listens on 8080; it needs no capabilities.
FROM nginxinc/nginx-unprivileged:1.31.7-alpine3.24

COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html styles.css /usr/share/nginx/html/
COPY src/ /usr/share/nginx/html/src/

EXPOSE 8080

# BusyBox wget, not a second process: cheap on the Pi.
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1

# Skip the stock entrypoint scripts: they try to rewrite config, which a
# read-only root filesystem doesn't allow.
ENTRYPOINT ["nginx", "-g", "daemon off;"]
