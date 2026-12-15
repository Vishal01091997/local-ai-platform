from openai import OpenAI
from app.core.config import get_settings


def test_litellm_chat():
    settings = get_settings()

    client = OpenAI(
        base_url=settings.ai_base_url,
        api_key=settings.ai_api_key,
        timeout=120,
    )

    response = client.chat.completions.create(
        model=settings.litellm_model,
        messages=[
            {
                "role": "user",
                "content": "Say hello in one sentence. /no_think"
            }
        ],
        max_tokens=500,
        temperature=0.3,
    )

    choice = response.choices[0]
    answer = choice.message.content or ""

    print("\nModel:", response.model)
    print("Finish reason:", choice.finish_reason)
    print("Answer:", repr(answer))
    print("Usage:", response.usage)

    assert answer.strip(), "Model returned an empty response"