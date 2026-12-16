FROM python:3.12-slim

WORKDIR /app
COPY requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY auth.py sorter.py ./

EXPOSE 8789
CMD ["python3", "-u", "sorter.py"]
