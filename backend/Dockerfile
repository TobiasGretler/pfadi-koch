FROM python:3.12-slim AS base
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY alembic.ini ./
COPY alembic/ alembic/
COPY app/ app/

FROM base AS development
CMD ["sh", "-ec", "alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --reload"]

FROM base AS production
ENV PYTHONUNBUFFERED=1
RUN chmod -R a+rX /app
USER 10001:10001
CMD ["sh", "-ec", "exec uvicorn app.main:app --host 0.0.0.0 --port \"${PORT:-8000}\""]
