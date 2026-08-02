import base64
import os
from io import BytesIO
from typing import List, Optional

import requests
from PIL import Image


DEFAULT_OLLAMA_URL = "http://localhost:11434"
DEFAULT_MODEL = "qwen3-vl:8b-instruct"


class OllamaClient:
    def __init__(self, base_url: Optional[str] = None, model: Optional[str] = None):
        self.base_url = (base_url or os.environ.get("JARVIS_OLLAMA_URL", DEFAULT_OLLAMA_URL)).rstrip("/")
        self.model = model or os.environ.get("JARVIS_MODEL", DEFAULT_MODEL)

    def health(self) -> bool:
        try:
            resp = requests.get(f"{self.base_url}/api/tags", timeout=5)
            return resp.status_code == 200
        except Exception:
            return False

    def list_models(self) -> List[dict]:
        try:
            resp = requests.get(f"{self.base_url}/api/tags", timeout=10)
            resp.raise_for_status()
            data = resp.json()
            models = data.get("models", [])
            return [
                {
                    "name": m.get("name"),
                    "size": m.get("size"),
                    "capabilities": m.get("details", {}).get("capabilities", []),
                }
                for m in models
            ]
        except Exception as e:
            return [{"error": str(e)}]

    def encode_image(self, image: Image.Image) -> str:
        buffer = BytesIO()
        image.save(buffer, format="PNG")
        return base64.b64encode(buffer.getvalue()).decode("utf-8")

    def chat(self, messages: List[dict], stream: bool = False, temperature: float = 0.7, timeout: int = 120):
        url = f"{self.base_url}/api/chat"
        payload = {
            "model": self.model,
            "messages": messages,
            "stream": stream,
            "options": {"temperature": temperature},
        }
        try:
            resp = requests.post(url, json=payload, timeout=timeout)
            resp.raise_for_status()
            return resp.json()
        except Exception as e:
            return {"error": str(e)}

    def vision_summary(self, image: Image.Image, prompt: Optional[str] = None) -> str:
        prompt = prompt or "描述这张屏幕截图，包括用户正在做什么、打开的软件、页面内容。请用中文简洁回答。"
        img_b64 = self.encode_image(image)
        messages = [
            {
                "role": "user",
                "content": prompt,
                "images": [img_b64],
            }
        ]
        result = self.chat(messages)
        if "error" in result:
            return f"视觉理解失败：{result['error']}"
        return result.get("message", {}).get("content", "")

    def text_chat(self, prompt: str, system_prompt: Optional[str] = None) -> str:
        messages = []
        if system_prompt:
            messages.append({"role": "system", "content": system_prompt})
        messages.append({"role": "user", "content": prompt})
        result = self.chat(messages)
        if "error" in result:
            return f"对话失败：{result['error']}"
        return result.get("message", {}).get("content", "")
