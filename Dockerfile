FROM node:20-alpine

WORKDIR /app

# Copia arquivos de dependência primeiro (cache melhor)
COPY package.json ./

# Instala dependências
RUN npm install --omit=dev

# Copia o resto do código
COPY . .

# Porta que o app usa
EXPOSE 3000

# Comando de start
CMD ["node", "server.js"]
