import base64
import time
import uuid

import requests
from flask import current_app


class ImageProviderError(Exception):
    pass


def generate_image(prompt):
    base_url = current_app.config["IMAGE_BASE_URL"].rstrip("/")
    client_id = str(uuid.uuid4())
    workflow = {
        "3": {"class_type": "KSampler", "inputs": {"seed": int(time.time()), "steps": 20, "cfg": 8, "sampler_name": "euler", "scheduler": "normal", "denoise": 1, "model": ["4", 0], "positive": ["6", 0], "negative": ["7", 0], "latent_image": ["5", 0]}},
        "4": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": current_app.config["IMAGE_CHECKPOINT"]}},
        "5": {"class_type": "EmptyLatentImage", "inputs": {"width": 512, "height": 512, "batch_size": 1}},
        "6": {"class_type": "CLIPTextEncode", "inputs": {"text": prompt, "clip": ["4", 1]}},
        "7": {"class_type": "CLIPTextEncode", "inputs": {"text": "blurry, low quality, distorted", "clip": ["4", 1]}},
        "8": {"class_type": "VAEDecode", "inputs": {"samples": ["3", 0], "vae": ["4", 2]}},
        "9": {"class_type": "SaveImage", "inputs": {"filename_prefix": "bubblegumAI", "images": ["8", 0]}},
    }

    try:
        queued = requests.post(
            f"{base_url}/prompt",
            json={"prompt": workflow, "client_id": client_id},
            timeout=15,
        )
        queued.raise_for_status()
        prompt_id = queued.json()["prompt_id"]
        deadline = time.monotonic() + current_app.config["IMAGE_TIMEOUT_SECONDS"]

        while time.monotonic() < deadline:
            history = requests.get(f"{base_url}/history/{prompt_id}", timeout=15).json()
            outputs = history.get(prompt_id, {}).get("outputs", {})
            for output in outputs.values():
                images = output.get("images", [])
                if images:
                    image = images[0]
                    result = requests.get(
                        f"{base_url}/view",
                        params={"filename": image["filename"], "subfolder": image.get("subfolder", ""), "type": image.get("type", "output")},
                        timeout=30,
                    )
                    result.raise_for_status()
                    encoded = base64.b64encode(result.content).decode("ascii")
                    return f"data:image/png;base64,{encoded}"
            time.sleep(1)
    except (requests.RequestException, ValueError, KeyError, TypeError) as exc:
        raise ImageProviderError("Local image generation is unavailable. Start ComfyUI and check the configured model.") from exc

    raise ImageProviderError("Image generation timed out. Check ComfyUI and its model configuration.")
