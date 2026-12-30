FROM node:22-slim

WORKDIR /app

# Copy package manifests first for better Docker layer caching
COPY package*.json ./

# Install dependencies cleanly
RUN npm ci

# Copy application source
COPY . .

# Build multi-page production bundle (index.html + admin.html)
RUN npm run build

# Expose Cloud Run default port
ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080

# Start custom Express server for SPA/MPA routing and /healthz
CMD ["npm", "start"]
