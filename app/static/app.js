
(() => {
  "use strict";

  const $ = (selector) => document.querySelector(selector);

  const els = {
    sidebar: $("#sidebar"),
    history: $("#historyList"),
    newChat: $("#newChat"),
    closeSidebar: $("#closeSidebar"),
    openSidebar: $("#openSidebar"),
    overlay: $("#mobileOverlay"),
    themeToggle: $("#themeToggle"),
    themeIcon: $("#themeIcon"),
    themeLabel: $("#themeLabel"),
    welcome: $("#welcome"),
    messages: $("#messages"),
    form: $("#chatForm"),
    input: $("#messageInput"),
    provider: $("#providerSelect"),
    modelBadgeText: $("#modelBadgeText"),
    connectionTitle: $(".connection-title"),
    connectionSubtitle: $(".connection-subtitle"),
    send: $("#sendButton"),
    toast: $("#toast")
  };

  const STORAGE_KEY = "local-ai-conversations-v1";
  const THEME_KEY = "local-ai-theme-v1";
  const REQUEST_TIMEOUT_MS = 180000;
  const MAX_TOKENS = 2048;

  let chats = loadChats();
  let activeId = null;
  let busy = false;
  let toastTimeout = null;

  // --------------------------------------------------
  // Conversation storage
  // --------------------------------------------------

  function loadChats() {
    try {
      const value = JSON.parse(
        localStorage.getItem(STORAGE_KEY) || "[]"
      );

      return Array.isArray(value)
        ? value.filter(
            (chat) =>
              chat &&
              typeof chat.id === "string" &&
              Array.isArray(chat.messages)
          )
        : [];
    } catch {
      return [];
    }
  }

  function saveChats() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(chats)
      );
    } catch {
      showToast(
        "Could not save history. Browser storage may be full."
      );
    }
  }

  function makeId() {
    return `${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 9)}`;
  }

  function currentChat() {
    return chats.find(
      (chat) => chat.id === activeId
    ) || null;
  }

  function newChat() {
    if (busy) return;

    activeId = null;

    els.messages.replaceChildren();
    els.welcome.hidden = false;
    els.input.value = "";

    resizeInput();
    renderHistory();
    closeMobileSidebar();
    els.input.focus();
  }

  function selectChat(id) {
    if (busy) return;

    activeId = id;

    renderMessages();
    renderHistory();
    closeMobileSidebar();
  }

  function renderHistory() {
    els.history.replaceChildren();

    if (!chats.length) {
      const empty = document.createElement("div");

      empty.className = "connection-subtitle";
      empty.style.padding = "8px 10px";
      empty.textContent =
        "Your conversations will appear here.";

      els.history.append(empty);
      return;
    }

    for (const chat of [...chats].reverse()) {
      const item = document.createElement("div");

      item.className =
        `history-item${chat.id === activeId ? " active" : ""}`;

      const open = document.createElement("button");

      open.type = "button";
      open.className = "history-title";
      open.style.cssText =
        "background:transparent;border:0;text-align:left;color:inherit;min-width:0;";
      open.textContent = chat.title || "New conversation";
      open.title = chat.title || "New conversation";

      open.addEventListener("click", () => {
        selectChat(chat.id);
      });

      const remove = document.createElement("button");

      remove.type = "button";
      remove.className = "delete-chat";
      remove.textContent = "×";
      remove.title = "Delete conversation";
      remove.setAttribute(
        "aria-label",
        `Delete ${chat.title || "conversation"}`
      );

      remove.addEventListener("click", (event) => {
        event.stopPropagation();

        if (busy) return;

        chats = chats.filter(
          (conversation) => conversation.id !== chat.id
        );

        if (activeId === chat.id) {
          activeId = null;
        }

        saveChats();

        if (!activeId) {
          els.messages.replaceChildren();
          els.welcome.hidden = false;
        }

        renderHistory();
        renderMessages();
        showToast("Conversation deleted");
      });

      item.append(open, remove);
      els.history.append(item);
    }
  }

  function renderMessages() {
    const chat = currentChat();

    els.messages.replaceChildren();

    els.welcome.hidden = Boolean(
      chat && chat.messages.length
    );

    if (!chat) return;

    for (const message of chat.messages) {
      appendMessage(
        message.role,
        message.content,
        true
      );
    }

    scrollToBottom();
  }

  // --------------------------------------------------
  // Copy response
  // --------------------------------------------------

  async function copyText(content) {
    if (
      navigator.clipboard &&
      window.isSecureContext
    ) {
      await navigator.clipboard.writeText(content);
      return;
    }

    const textarea = document.createElement("textarea");

    textarea.value = content;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "0";
    textarea.style.left = "-9999px";

    document.body.appendChild(textarea);

    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(
      0,
      textarea.value.length
    );

    try {
      if (!document.execCommand("copy")) {
        throw new Error(
          "Browser rejected the copy command"
        );
      }
    } finally {
      textarea.remove();
    }
  }

  // --------------------------------------------------
  // Message rendering
  // --------------------------------------------------

  function appendMessage(
    role,
    content,
    withActions = true
  ) {
    const row = document.createElement("article");

    row.className = `message ${role}`;

    const avatar = document.createElement("div");

    avatar.className = "message-avatar";
    avatar.textContent = role === "user" ? "Y" : "✳";
    avatar.setAttribute("aria-hidden", "true");

    const body = document.createElement("div");

    body.className = "message-body";

    const label = document.createElement("div");

    label.className = "message-role";
    label.textContent =
      role === "user" ? "You" : "AI Assistant";

    const text = document.createElement("div");

    text.className = "message-content";
    text.textContent = content;

    body.append(label, text);

    if (role === "assistant" && withActions) {
      addCopyAction(body, content);
    }

    row.append(avatar, body);
    els.messages.append(row);

    return row;
  }

  function addCopyAction(body, content) {
    const actions = document.createElement("div");

    actions.className = "message-actions";

    const copy = document.createElement("button");

    copy.className = "message-action";
    copy.type = "button";
    copy.textContent = "Copy response";

    copy.addEventListener("click", async () => {
      try {
        await copyText(content);
        showToast("Response copied");
      } catch (error) {
        console.error("Copy failed:", error);

        showToast(
          "Copy failed. Select the response and copy manually."
        );
      }
    });

    actions.append(copy);
    body.append(actions);
  }

  function showTyping() {
    const row = document.createElement("article");

    row.className = "message assistant";
    row.id = "typingIndicator";

    const avatar = document.createElement("div");

    avatar.className = "message-avatar";
    avatar.textContent = "✳";

    const body = document.createElement("div");

    body.className = "message-body";

    const label = document.createElement("div");

    label.className = "message-role";
    label.textContent = "AI Assistant";

    const typing = document.createElement("div");

    typing.className = "typing";
    typing.setAttribute(
      "aria-label",
      "AI is responding"
    );

    for (let i = 0; i < 3; i++) {
      typing.append(document.createElement("span"));
    }

    body.append(label, typing);
    row.append(avatar, body);
    els.messages.append(row);

    scrollToBottom();
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.add("show");

    clearTimeout(toastTimeout);

    toastTimeout = setTimeout(() => {
      els.toast.classList.remove("show");
    }, 2600);
  }

  function scrollToBottom() {
    requestAnimationFrame(() => {
      const conversation = $("#conversation");

      if (conversation) {
        conversation.scrollTop =
          conversation.scrollHeight;
      }
    });
  }

  // --------------------------------------------------
  // Input and busy state
  // --------------------------------------------------

  function resizeInput() {
    els.input.style.height = "auto";

    els.input.style.height =
      `${Math.min(els.input.scrollHeight, 200)}px`;

    els.send.disabled =
      busy || !els.input.value.trim();
  }

  function setBusy(value) {
    busy = value;

    els.input.disabled = value;
    els.send.classList.toggle("busy", value);
    els.send.textContent = value ? "…" : "↑";

    els.send.disabled =
      value || !els.input.value.trim();

    els.newChat.disabled = value;
  }

  // --------------------------------------------------
  // Provider display
  // --------------------------------------------------

  function updateProviderDisplay() {
    const selectedProvider = els.provider.value;

    if (selectedProvider === "openai") {
      els.modelBadgeText.textContent =
        "OpenAI · GPT-4.1 mini";

      els.connectionTitle.textContent =
        "OpenAI provider";

      els.connectionSubtitle.textContent =
        "Cloud model via OpenAI API";

    } else if (selectedProvider === "gemini") {
      els.modelBadgeText.textContent =
        "Gemini · 2.5 Flash";

      els.connectionTitle.textContent =
        "Gemini provider";

      els.connectionSubtitle.textContent =
        "Cloud model via Gemini API";

    } else if (selectedProvider === "ollama") {
      els.modelBadgeText.textContent =
        "Ollama · Local Qwen3";

      els.connectionTitle.textContent =
        "Ollama provider";

      els.connectionSubtitle.textContent =
        "Local model via Ollama";

    } else {
      els.modelBadgeText.textContent =
        "LiteLLM · Qwen3 8B";

      els.connectionTitle.textContent =
        "LiteLLM provider";

      els.connectionSubtitle.textContent =
        "Local Qwen3 via LiteLLM";
    }
  }

  function friendlyError(error) {
    if (error.name === "AbortError") {
      return (
        "The request timed out. The selected model may need " +
        "more time, or the connection may be slow."
      );
    }

    return (
      error.message ||
      "Something went wrong while contacting the AI backend."
    );
  }

  // --------------------------------------------------
  // Streaming helpers
  // --------------------------------------------------

  function createStreamedAssistantMessage() {
    $("#typingIndicator")?.remove();

    const row = document.createElement("article");

    row.className = "message assistant";

    const avatar = document.createElement("div");

    avatar.className = "message-avatar";
    avatar.textContent = "✳";
    avatar.setAttribute("aria-hidden", "true");

    const body = document.createElement("div");

    body.className = "message-body";

    const label = document.createElement("div");

    label.className = "message-role";
    label.textContent = "AI Assistant";

    const content = document.createElement("div");

    content.className = "message-content";
    content.textContent = "";

    body.append(label, content);
    row.append(avatar, body);
    els.messages.append(row);

    return { row, body, content };
  }

  function processSSEEvent(eventText, onToken) {
    const dataLines = eventText
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).replace(/^ /, ""));

    if (!dataLines.length) {
      return false;
    }

    const rawData = dataLines.join("\n");

    if (rawData.trim() === "[DONE]") {
      return true;
    }

    let event;

    try {
      event = JSON.parse(rawData);
    } catch {
      throw new Error(
        "The streaming API returned invalid event data."
      );
    }

    if (event.error) {
      throw new Error(event.error);
    }

    if (
      typeof event.token === "string" &&
      event.token.length > 0
    ) {
      onToken(event.token);
    }

    return false;
  }

  // --------------------------------------------------
  // Send message using Server-Sent Events
  // --------------------------------------------------

  async function sendMessage(rawText) {
    const message = rawText.trim();

    if (!message || busy) return;

    if (!activeId) {
      activeId = makeId();

      chats.push({
        id: activeId,
        title:
          message.replace(/\s+/g, " ").slice(0, 48) ||
          "New conversation",
        messages: []
      });
    }

    const chat = currentChat();

    if (!chat) return;

    chat.messages.push({
      role: "user",
      content: message
    });

    saveChats();

    els.welcome.hidden = true;
    appendMessage("user", message, false);

    els.input.value = "";
    resizeInput();
    renderHistory();
    showTyping();
    setBusy(true);

    const controller = new AbortController();
    const startedAt = performance.now();

    let firstTokenAt = null;
    let assistantText = "";
    let assistantRow = null;
    let assistantBody = null;
    let assistantContent = null;
    let streamFinished = false;
    let assistantSaved = false;

    const timeoutId = setTimeout(() => {
      controller.abort();
    }, REQUEST_TIMEOUT_MS);

    function receiveToken(token) {
      if (!assistantRow) {
        const elements =
          createStreamedAssistantMessage();

        assistantRow = elements.row;
        assistantBody = elements.body;
        assistantContent = elements.content;
      }

      if (firstTokenAt === null) {
        firstTokenAt = performance.now();

        console.info(
          "[AI] Time to first token:",
          `${Math.round(firstTokenAt - startedAt)} ms`
        );
      }

      assistantText += token;
      assistantContent.textContent = assistantText;

      scrollToBottom();
    }

    function saveAssistantMessage() {
      if (!assistantText || assistantSaved) {
        return;
      }

      chat.messages.push({
        role: "assistant",
        content: assistantText
      });

      assistantSaved = true;
      saveChats();
    }

    try {
      const response = await fetch(
        "/api/v1/chat/stream",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Accept": "text/event-stream"
          },
          body: JSON.stringify({
            provider: els.provider.value,
            message,
            system_prompt:
              "You are a helpful and accurate assistant. " +
              "Follow the user's requested response length " +
              "and level of detail. If the user asks for a " +
              "big paragraph, write a substantial, " +
              "well-developed paragraph. Be concise only " +
              "when appropriate. Never include internal reasoning.",
            temperature: 0.3,
            max_tokens: MAX_TOKENS
          }),
          signal: controller.signal
        }
      );

      if (!response.ok) {
        let detail =
          `The AI API returned HTTP ${response.status}.`;

        try {
          const data = await response.json();

          if (typeof data.detail === "string") {
            detail = data.detail;
          }
        } catch {
          // Use the HTTP status message if no JSON is available.
        }

        throw new Error(detail);
      }

      const contentType =
        response.headers.get("content-type") || "";

      if (
        !contentType.includes("text/event-stream")
      ) {
        throw new Error(
          "The backend did not return a streaming response. " +
          "Verify that /api/v1/chat/stream is configured for SSE."
        );
      }

      if (!response.body) {
        throw new Error(
          "The browser could not read the response stream."
        );
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();

        if (done) break;

        buffer += decoder.decode(value, {
          stream: true
        });

        const events = buffer.split(/\r?\n\r?\n/);

        buffer = events.pop() || "";

        for (const eventText of events) {
          const isDone = processSSEEvent(
            eventText,
            receiveToken
          );

          if (isDone) {
            streamFinished = true;
          }
        }

        // Stop reading when the server signals completion.
        if (streamFinished) {
          await reader.cancel();
          break;
        }
      }

      buffer += decoder.decode();

      if (buffer.trim() && !streamFinished) {
        const isDone = processSSEEvent(
          buffer,
          receiveToken
        );

        if (isDone) {
          streamFinished = true;
        }
      }

      if (!assistantText.trim()) {
        throw new Error(
          "The AI stream ended without any response text. " +
          "Check the backend logs and selected model."
        );
      }

      saveAssistantMessage();

      if (assistantBody) {
        addCopyAction(assistantBody, assistantText);
      }

      console.info(
        "[AI] Total response time:",
        `${Math.round(performance.now() - startedAt)} ms`
      );

      if (!streamFinished) {
        console.warn(
          "[AI] Stream ended without a [DONE] event."
        );
      }

      scrollToBottom();

    } catch (error) {
      const explanation = friendlyError(error);

      if (assistantRow && assistantText) {
        // Keep any text received before a connection failure.
        saveAssistantMessage();

        const warning = document.createElement("p");

        warning.textContent =
          `\n\n[Response interrupted: ${explanation}]`;

        assistantContent.append(warning);

        if (assistantBody) {
          addCopyAction(assistantBody, assistantText);
        }

      } else {
        $("#typingIndicator")?.remove();

        appendMessage(
          "assistant",
          `I couldn't get a response.\n\n${explanation}`
        );
      }

      console.error(
        "[AI] Streaming request failed:",
        error
      );

      showToast("Could not complete the AI response");

    } finally {
      clearTimeout(timeoutId);

      setBusy(false);
      renderHistory();
      els.input.focus();
    }
  }

  // --------------------------------------------------
  // Mobile sidebar
  // --------------------------------------------------

  function openMobileSidebar() {
    els.sidebar.classList.add("open");
    els.overlay.classList.add("visible");
  }

  function closeMobileSidebar() {
    els.sidebar.classList.remove("open");
    els.overlay.classList.remove("visible");
  }

  // --------------------------------------------------
  // Theme
  // --------------------------------------------------

  function applyTheme(theme) {
    document.body.classList.toggle(
      "light",
      theme === "light"
    );

    els.themeIcon.textContent =
      theme === "light" ? "☀" : "☾";

    els.themeLabel.textContent =
      theme === "light"
        ? "Switch to dark mode"
        : "Switch to light mode";

    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // The theme still works for the current session.
    }
  }

  // --------------------------------------------------
  // Event listeners
  // --------------------------------------------------

  els.form.addEventListener("submit", (event) => {
    event.preventDefault();
    sendMessage(els.input.value);
  });

  els.input.addEventListener("input", resizeInput);

  els.provider.addEventListener(
    "change",
    updateProviderDisplay
  );

  els.input.addEventListener("keydown", (event) => {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.isComposing
    ) {
      event.preventDefault();

      if (
        !busy &&
        els.input.value.trim()
      ) {
        els.form.requestSubmit();
      }
    }
  });

  els.newChat.addEventListener("click", newChat);

  els.openSidebar.addEventListener(
    "click",
    openMobileSidebar
  );

  els.closeSidebar.addEventListener(
    "click",
    closeMobileSidebar
  );

  els.overlay.addEventListener(
    "click",
    closeMobileSidebar
  );

  els.themeToggle.addEventListener("click", () => {
    applyTheme(
      document.body.classList.contains("light")
        ? "dark"
        : "light"
    );
  });

  document.querySelectorAll(".suggestion").forEach(
    (button) => {
      button.addEventListener("click", () => {
        els.input.value =
          button.dataset.prompt || "";

        resizeInput();
        els.input.focus();
      });
    }
  );

  document.addEventListener("keydown", (event) => {
    if (
      (event.ctrlKey || event.metaKey) &&
      event.key.toLowerCase() === "k"
    ) {
      event.preventDefault();
      newChat();
    }

    if (event.key === "Escape") {
      closeMobileSidebar();
    }
  });

  // --------------------------------------------------
  // Initial setup
  // --------------------------------------------------

  try {
    applyTheme(
      localStorage.getItem(THEME_KEY) || "dark"
    );
  } catch {
    applyTheme("dark");
  }

  updateProviderDisplay();
  renderHistory();
  renderMessages();
  resizeInput();
})();
