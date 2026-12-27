FROM node:18-alpine AS build
WORKDIR /src/app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# "/": nginx sends /api to the gateway (nginx-store.conf).
ARG REACT_APP_API_GATEWAY_URL=/
ARG REACT_APP_USE_MOCKS=false
ENV REACT_APP_API_GATEWAY_URL=$REACT_APP_API_GATEWAY_URL \
    REACT_APP_USE_MOCKS=$REACT_APP_USE_MOCKS
RUN npm run build

FROM nginx:1.25-alpine
RUN apk add --no-cache openssl
COPY nginx.conf /etc/nginx/nginx.conf
COPY nginx-store.conf /etc/nginx/store.conf
# The nginx image runs every script in this folder before it starts.
COPY --chmod=755 tls-certificate.sh /docker-entrypoint.d/40-tls-certificate.sh
COPY --from=build /src/app/build /store-ui
EXPOSE 80 443
