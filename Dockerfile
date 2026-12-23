FROM python:3.13-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PORT=8080
RUN pip install --no-cache-dir Pillow==12.2.0 && mkdir /data && chown 10001:10001 /data
COPY Server/updates/server.py Server/updates/admin.html Server/updates/admin.js ./
COPY Web/collection.js Web/full-1[6-9].jpg Web/full-2[0-6].jpg ./seed/
VOLUME ["/data"]
USER 10001:10001
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD python -c "import os,urllib.request;urllib.request.urlopen('http://127.0.0.1:'+os.environ['PORT']+'/health',timeout=3)"
CMD ["python","server.py"]
