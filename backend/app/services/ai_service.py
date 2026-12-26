import json

import requests
from flask import current_app


class AIProviderError(Exception):
    pass


class AIResponseCancelled(Exception):
    pass


def generate_reply_stream(messages, should_stop=None):
    base_url = current_app.config["AI_BASE_URL"].rstrip("/")
    endpoint = f"{base_url}/chat/completions"
    headers = {"Content-Type": "application/json"}
    api_key = current_app.config["AI_API_KEY"]
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"

    payload = {
        "model": current_app.config["AI_MODEL"],
        "messages": messages,
        "temperature": 0.7,
        "stream": True,
    }
    try:
        with requests.post(
            endpoint,
            json=payload,
            headers=headers,
            timeout=(10, current_app.config["AI_STREAM_READ_TIMEOUT_SECONDS"]),
            stream=True,
        ) as response:
            response.raise_for_status()
            for line in response.iter_lines(decode_unicode=False):
                if line:
                    line = line.decode("utf-8")
                if should_stop and should_stop():
                    raise AIResponseCancelled()
                if not line:
                    continue
                raw_line = line.strip()
                if raw_line.startswith("data:"):
                    raw_line = raw_line[5:].strip()
                if raw_line == "[DONE]":
                    break
                try:
                    chunk = json.loads(raw_line)
                    content = chunk["choices"][0].get("delta", {}).get("content", "")
                except (ValueError, KeyError, IndexError, TypeError):
                    continue
                if content:
                    yield content
    except (requests.RequestException, ValueError, KeyError, IndexError) as exc:
        raise AIProviderError(
            "The AI provider could not be reached. If using Ollama, make sure it is running "
            "and the configured model has been downloaded."
        ) from exc


def generate_reply(messages):
    return "".join(generate_reply_stream(messages)).strip()
