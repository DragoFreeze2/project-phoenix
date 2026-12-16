FROM python:3.12-slim

WORKDIR /app
COPY requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY indexer.py ./indexer.py

EXPOSE 8788
CMD ["python3", "-u", "indexer.py"]
