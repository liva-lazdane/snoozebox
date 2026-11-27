# Recipe for the "api" container (the backend).
FROM node:26-alpine

WORKDIR /app

# 1. Install the libraries first (cached until package.json changes)
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# 2. Copy our own code
COPY src ./src

# Run as the normal user "node", not as administrator (safer)
USER node

EXPOSE 3000
CMD ["node", "src/server.js"]
