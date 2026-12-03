FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 HF_HOME=/state/models
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends \
    gosu libgomp1 libpango-1.0-0 libpangoft2-1.0-0 fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*
COPY backend/requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu 'torch==2.8.0+cpu' \
    && pip install --no-cache-dir -r /tmp/requirements.txt
COPY backend backend
RUN sed -i 's/\r$//' /app/backend/start-server.sh && chmod 0755 /app/backend/start-server.sh
COPY agents agents
COPY data data
RUN mkdir -p /state/chroma /app/data/rag/corpus /app/reports/output /app/uploads/pdfs \
    && groupadd -g 10001 app && useradd -u 10001 -g app app \
    && chown -R app:app /state /app/data/rag/corpus /app/reports /app/uploads
EXPOSE 8000
ENTRYPOINT ["/app/backend/start-server.sh"]
