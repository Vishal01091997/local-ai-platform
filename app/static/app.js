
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
    send: $("#sendButton"),
    toast: $("#toast")
  };

  const STORAGE_KEY = "local-ai-conversations-v1";
  const THEME_KEY = "local-ai-theme-v1";

  let chats = loadChats();
  let activeId = null;
  let busy = false;
  let toastTimeout = null;

  function loadChats() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");

      return Array.isArray(value)
        ? value.filter(
            chat =>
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
      localStorage.setItem(STORAGE_KEY, JSON.stringify(chats));
    } catch {
      showToast("Could not save history. Browser storage may be full.");
    }
  }

  function makeId() {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  }

  function currentChat() {
    return chats.find(chat => chat.id === activeId) || null;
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
      empty.textContent = "Your conversations will appear here.";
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

      open.addEventListener("click", () => selectChat(chat.id));

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "delete-chat";
      remove.textContent = "×";
      remove.title = "Delete conversation";
      remove.setAttribute(
        "aria-label",
        `Delete ${chat.title || "conversation"}`
      );

      remove.addEventListener("click", event => {
        event.stopPropagation();

        if (busy) return;

        chats = chats.filter(c => c.id !== chat.id);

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
    els.welcome.hidden = Boolean(chat && chat.messages.length);

    if (!chat) return;

    for (const message of chat.messages) {
      appendMessage(message.role, message.content, false);
    }

    scrollToBottom();
  }

  async function copyText(content) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(content);
      return;
    }

    // Fallback for browsers without Clipboard API access.
    const textarea = document.createElement("textarea");

    textarea.value = content;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "0";
    textarea.style.left = "-9999px";

    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);

    try {
      if (!document.execCommand("copy")) {
        throw new Error("Browser rejected the copy command");
      }
    } finally {
      textarea.remove();
    }
  }

  function appendMessage(role, content, withActions = true) {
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
    label.textContent = role === "user" ? "You" : "Local AI";

    const text = document.createElement("div");
    text.className = "message-content";
    // Display model output as plain text, never executable HTML.
    text.textContent = content;

    body.append(label, text);

    if (role === "assistant" && withActions) {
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
          showToast("Copy failed. Select the response and copy manually.");
        }
      });

      actions.append(copy);
      body.append(actions);
    }

    row.append(avatar, body);
    els.messages.append(row);

    return row;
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
    label.textContent = "Local AI";

    const typing = document.createElement("div");
    typing.className = "typing";
    typing.setAttribute("aria-label", "AI is responding");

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
        conversation.scrollTop = conversation.scrollHeight;
      }
    });
  }

  function resizeInput() {
    els.input.style.height = "auto";

    els.input.style.height =
      `${Math.min(els.input.scrollHeight, 200)}px`;

    els.send.disabled = busy || !els.input.value.trim();
  }

  function setBusy(value) {
    busy = value;

    els.input.disabled = value;
    els.send.classList.toggle("busy", value);
    els.send.textContent = value ? "…" : "↑";
    els.send.disabled = value || !els.input.value.trim();
    els.newChat.disabled = value;
  }

  function friendlyError(error) {
    if (error.name === "AbortError") {
      return "The request timed out. Your local model may need more time.";
    }

    return (
      error.message ||
      "Something went wrong while contacting the AI backend."
    );
  }

  async function sendMessage(rawText) {
    const message = rawText.trim();

    if (!message || busy) return;

    if (!activeId) {
      activeId = makeId();

      chats.push({
        id: activeId,
        title: message.replace(/\s+/g, " ").slice(0, 48) ||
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
    const timeoutId = setTimeout(() => controller.abort(), 180000);

    try {
      const response = await fetch("/api/v1/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          message,
          system_prompt:
            "You are a helpful assistant. Be clear, accurate, and concise. " +
            "For simple questions, answer in one to three sentences. " +
            "Avoid unnecessary explanations and do not include internal reasoning.",
          temperature: 0.3,
          max_tokens: 256
        }),
        signal: controller.signal
      });

      let data;

      try {
        data = await response.json();
      } catch {
        throw new Error(
          `The API returned an unreadable response (HTTP ${response.status}).`
        );
      }

      if (!response.ok) {
        const detail =
          typeof data.detail === "string" ? data.detail : null;

        throw new Error(
          detail ||
          `The AI API returned HTTP ${response.status}. Check FastAPI, LiteLLM, and Ollama.`
        );
      }

      if (typeof data.answer !== "string") {
        throw new Error("The API response did not contain an answer.");
      }

      $("#typingIndicator")?.remove();

      chat.messages.push({
        role: "assistant",
        content: data.answer
      });

      saveChats();
      appendMessage("assistant", data.answer);
      scrollToBottom();
    } catch (error) {
      $("#typingIndicator")?.remove();

      const explanation = friendlyError(error);

      appendMessage(
        "assistant",
        `I couldn't get a response.\n\n${explanation}`
      );

      showToast("Could not reach the AI backend");
    } finally {
      clearTimeout(timeoutId);
      setBusy(false);
      renderHistory();
      els.input.focus();
    }
  }

  function openMobileSidebar() {
    els.sidebar.classList.add("open");
    els.overlay.classList.add("visible");
  }

  function closeMobileSidebar() {
    els.sidebar.classList.remove("open");
    els.overlay.classList.remove("visible");
  }

  function applyTheme(theme) {
    document.body.classList.toggle("light", theme === "light");

    els.themeIcon.textContent = theme === "light" ? "☀" : "☾";

    els.themeLabel.textContent =
      theme === "light"
        ? "Switch to dark mode"
        : "Switch to light mode";

    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Theme still works for this session.
    }
  }

  els.form.addEventListener("submit", event => {
    event.preventDefault();
    sendMessage(els.input.value);
  });

  els.input.addEventListener("input", resizeInput);

  els.input.addEventListener("keydown", event => {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.isComposing
    ) {
      event.preventDefault();

      if (!busy && els.input.value.trim()) {
        els.form.requestSubmit();
      }
    }
  });

  els.newChat.addEventListener("click", newChat);
  els.openSidebar.addEventListener("click", openMobileSidebar);
  els.closeSidebar.addEventListener("click", closeMobileSidebar);
  els.overlay.addEventListener("click", closeMobileSidebar);

  els.themeToggle.addEventListener("click", () => {
    applyTheme(
      document.body.classList.contains("light") ? "dark" : "light"
    );
  });

  document.querySelectorAll(".suggestion").forEach(button => {
    button.addEventListener("click", () => {
      els.input.value = button.dataset.prompt || "";
      resizeInput();
      els.input.focus();
    });
  });

  document.addEventListener("keydown", event => {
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

  try {
    applyTheme(localStorage.getItem(THEME_KEY) || "dark");
  } catch {
    applyTheme("dark");
  }

  renderHistory();
  renderMessages();
  resizeInput();
})();
