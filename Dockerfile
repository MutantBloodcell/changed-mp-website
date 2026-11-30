FROM nginx:alpine
COPY index.html patcher.js app.js /usr/share/nginx/html/
EXPOSE 80
