FROM node:20

WORKDIR /usr/src/app

COPY package*.json ./
RUN npm install

COPY . .
RUN npm run build && cp src/swagger.yaml dist/swagger.yaml

EXPOSE 3000
CMD ["npm", "start"]
