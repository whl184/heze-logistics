FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG VITE_API_BASE_URL=
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
RUN npm run build:h5

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    DEMO_MODE=false \
    HOST=0.0.0.0 \
    PORT=3001 \
    DB_PATH=/app/data/logistics.sqlite
COPY package.json package-lock.json ./
# H5 is already compiled. Keep only server dependencies in the runtime image,
# using the exact direct-dependency versions recorded in the source lockfile.
RUN node -e "const fs=require('node:fs'); const p=JSON.parse(fs.readFileSync('package.json','utf8')); const lock=JSON.parse(fs.readFileSync('package-lock.json','utf8')); const names=['cors','dotenv','express','express-rate-limit','helmet','zod']; p.dependencies=Object.fromEntries(names.map(name=>[name,lock.packages['node_modules/'+name].version])); delete p.devDependencies; fs.writeFileSync('package.json',JSON.stringify(p,null,2));" \
    && npm install --package-lock-only --ignore-scripts --omit=dev \
    && npm ci --omit=dev --ignore-scripts \
    && npm cache clean --force
COPY --from=build /app/dist/build/h5 ./dist/build/h5
COPY server ./server
COPY shared ./shared
COPY THIRD_PARTY_NOTICES.md ./
COPY licenses ./licenses
RUN mkdir -p /app/data && chown -R node:node /app/data
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node", "server/index.js"]
