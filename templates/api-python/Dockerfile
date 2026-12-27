FROM python:3.13-alpine
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY requirements.txt VERSION ./
RUN pip install --no-cache-dir -r requirements.txt
COPY src ./src
USER 65534
EXPOSE 8080
CMD ["python", "src/main.py"]
