FROM python:3.12-slim

RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY catalog.json feed.xml feed-open-lines.xml feed-ghost-to-ghost.xml stream_server.py ./

EXPOSE 8000

CMD ["python3", "stream_server.py", "--host", "0.0.0.0", "--port", "8000", "--transcode", "--bitrate", "64"]
