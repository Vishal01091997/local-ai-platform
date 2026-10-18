import os
from dotenv import load_dotenv
from openai import OpenAI

load_dotenv()

api_key = os.getenv("LLM_API_KEY")
if not api_key:
    raise RuntimeError("LLM_API_KEY is missing from the project .env file.")

client = OpenAI(
    base_url=os.getenv("LLM_BASE_URL", "http://127.0.0.1:4000/v1"),
    api_key=api_key,
)

response = client.chat.completions.create(
    model=os.getenv("LLM_MODEL", "local-qwen"),
    messages=[
        {
            "role": "user",
            "content": "Reply with exactly: FastAPI client connected to local Qwen."
        }
    ],
)

print(response.choices[0].message.content)
