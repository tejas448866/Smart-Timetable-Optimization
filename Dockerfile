# Multi-stage Dockerfile for Smart Timetable Optimizer
FROM node:22-bookworm-slim AS build

# Install g++ to compile the C++ optimization engine for Linux
RUN apt-get update && apt-get install -y --no-install-recommends g++ make && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy dependency files
COPY package*.json ./
RUN npm ci --omit=dev

# Copy source code
COPY . .

# Compile native C++ solver for Linux environment
RUN cd backend && g++ -O3 main.cpp -o main && chmod +x main || echo "Using JS optimizer fallback"

EXPOSE 5000

ENV PORT=5000
ENV NODE_ENV=production
ENV NATIVE_ENGINE=true

CMD ["npm", "start"]
