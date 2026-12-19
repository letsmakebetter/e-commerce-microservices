FROM node:18-alpine AS build
WORKDIR /src/app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

ARG REACT_APP_API_GATEWAY_URL=http://localhost:4000/
ARG REACT_APP_USE_MOCKS=false
ENV REACT_APP_API_GATEWAY_URL=$REACT_APP_API_GATEWAY_URL \
    REACT_APP_USE_MOCKS=$REACT_APP_USE_MOCKS
RUN npm run build

FROM nginx:1.25-alpine
COPY nginx.conf /etc/nginx/nginx.conf
COPY --from=build /src/app/build /store-ui
EXPOSE 80
