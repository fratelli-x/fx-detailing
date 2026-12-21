(function () {
  if (document.getElementById("fx-ai-widget")) return;

  const style = document.createElement("style");
  style.textContent = [
    "#fx-ai-widget { --fx-border: rgba(229, 28, 36, 0.45); --fx-text-muted: #76797b; --fx-text-main: #f0f0f0; --fx-font-body: Inter, \"Segoe UI\", Helvetica, Arial, sans-serif; position: fixed; bottom: var(--fx-ai-bottom, 20px); left: 20px; z-index: 40; display: flex; flex-direction: column-reverse; align-items: flex-start; gap: 10px; font-family: var(--fx-font-body); }",
    "body.lightbox-open #fx-ai-widget { display: none; }",
    "#fx-ai-toggle { background: #e51c24; color: #fff; border: 0; padding: 13px 19px; border-radius: 0; cursor: pointer; font: 700 13px \"Barlow Condensed\", Oswald, \"Arial Narrow\", sans-serif; letter-spacing: 1px; line-height: 1; text-transform: uppercase; box-shadow: 0 12px 40px rgba(0, 0, 0, 0.35); transition: background 0.2s, transform 0.2s; }",
    "#fx-ai-toggle:hover { background: #c70f16; transform: translateY(-2px); }",
    "#fx-ai-box { width: 330px; max-width: calc(100vw - 40px); max-height: min(440px, max(220px, calc(100dvh - var(--fx-ai-bottom, 20px) - 72px))); background: rgba(9, 10, 10, 0.96); color: #fff; border: 2px solid #e51c24; border-radius: 15px; overflow: hidden; box-shadow: 0 18px 45px rgba(0, 0, 0, 0.45); display: flex; flex-direction: column; }",
    "#fx-ai-box[hidden] { display: none; }",
    "#fx-ai-header { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 14px 16px 12px; background: transparent; border-bottom: 1px solid rgba(229, 28, 36, 0.45); font: 700 16px \"Barlow Condensed\", Oswald, \"Arial Narrow\", sans-serif; letter-spacing: 1px; line-height: 1; text-transform: uppercase; }",
    "#fx-ai-header span { position: relative; padding-bottom: 8px; }",
    "#fx-ai-header span::after { content: \"\"; position: absolute; left: 0; bottom: 0; width: 36px; height: 3px; background: #e51c24; }",
    "#fx-ai-close { background: none; border: none; color: #fff; font-size: 22px; line-height: 1; cursor: pointer; padding: 0 2px; }",
    "#fx-ai-close:hover { color: #e51c24; }",
    "#fx-ai-messages { flex: 1 1 auto; min-height: 0; max-height: 280px; overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 10px; font-size: 14px; line-height: 1.45; color: #f0f0f0; }",
    ".fx-msg { padding: 9px 12px; border-radius: 5px; max-width: 85%; white-space: pre-wrap; overflow-wrap: anywhere; }",
    ".fx-bot { background: rgba(255, 255, 255, 0.06); color: #f0f0f0; border-left: 3px solid #e51c24; align-self: flex-start; }",
    ".fx-user { background: #e51c24; color: #fff; align-self: flex-end; }",
    "#fx-ai-live { display: block; width: 100%; margin: 0; padding: 10px 16px; border: 0; border-top: 1px solid var(--fx-border); background: transparent; color: var(--fx-text-muted); font-family: var(--fx-font-body); font-size: 13px; font-weight: 500; letter-spacing: 0.02em; line-height: 1.2; text-align: center; cursor: pointer; }",
    "#fx-ai-live:hover { color: var(--fx-text-main); background: rgba(255, 255, 255, 0.04); }",
    "#fx-ai-form { display: flex; gap: 8px; margin: 0; padding: 12px; max-width: none; border-top: 1px solid var(--fx-border); }",
    "#fx-ai-input { flex: 1; min-width: 0; width: auto; background: rgba(9, 10, 10, 0.85); color: #fff; border: 1px solid #606263; border-radius: 5px; padding: 10px 12px; outline: none; font: 400 13px Inter, \"Segoe UI\", Helvetica, Arial, sans-serif; letter-spacing: 0; text-transform: none; }",
    "#fx-ai-input::placeholder { color: #76797b; }",
    "#fx-ai-input:focus { border-color: #e51c24; box-shadow: 0 0 0 2px rgba(229, 28, 36, 0.2); }",
    "#fx-ai-form button { background: #e51c24; color: #fff; border: 0; border-radius: 0; padding: 0 16px; font: 700 13px \"Barlow Condensed\", Oswald, \"Arial Narrow\", sans-serif; letter-spacing: 1px; line-height: 1; text-transform: uppercase; cursor: pointer; transition: background 0.2s; }",
    "#fx-ai-form button:hover { background: #c70f16; }",
    "#fx-ai-form button:disabled, #fx-ai-input:disabled { cursor: default; opacity: 0.7; }",
    "#fx-ai-toggle .fx-ai-mark, #fx-ai-toggle .fx-ai-more, #fx-ai-teaser { display: none; }",
    "@keyframes fx-ai-nudge {",
    "  0%, 100% { box-shadow: 0 8px 25px rgba(220, 38, 38, 0.45); }",
    "  45% { box-shadow: 0 8px 25px rgba(220, 38, 38, 0.45), 0 0 0 7px rgba(255, 255, 255, 0.22); }",
    "}",
    "@media (max-width: 480px) {",
    "  #fx-ai-widget { bottom: 16px; left: 16px; }",
    "  #fx-ai-toggle { display: inline-flex; align-items: center; max-width: calc(100vw - 104px); padding: 10px 16px; border-radius: 999px; font-size: 13px; white-space: nowrap; }",
    "  #fx-ai-box { width: calc(100vw - 32px); max-width: calc(100vw - 32px); }",
    "  body:has(#fx-ai-box:not([hidden])) .crisp-client,",
    "  body:has(#fx-ai-box:not([hidden])) #crisp-chatbox { display: none !important; }",
    "}",
    "@media (min-width: 768px) {",
    "  #fx-ai-widget { bottom: max(28px, var(--fx-ai-bottom, 28px)); left: 28px; }",
    "  #fx-ai-toggle { display: inline-flex; align-items: center; gap: 8px; padding: 14px 24px; border: 1.5px solid rgba(255, 255, 255, 0.35); border-radius: 999px; font-size: 15px; white-space: nowrap; box-shadow: 0 8px 25px rgba(220, 38, 38, 0.45); animation: fx-ai-nudge 1.6s ease-out 1; }",
    "  #fx-ai-toggle .fx-ai-mark { display: block; flex: 0 0 auto; }",
    "  #fx-ai-toggle .fx-ai-more { display: inline; }",
    "  #fx-ai-teaser { display: flex; align-items: center; gap: 8px; max-width: 340px; margin: 0; padding: 8px 8px 8px 14px; background: rgba(9, 10, 10, 0.94); color: #f0f0f0; border: 1px solid rgba(255, 255, 255, 0.28); border-radius: 999px; box-shadow: 0 10px 28px rgba(0, 0, 0, 0.4); font: 500 13px Inter, \"Segoe UI\", Helvetica, Arial, sans-serif; letter-spacing: 0; line-height: 1.3; text-transform: none; }",
    "  #fx-ai-teaser[hidden] { display: none; }",
    "  #fx-ai-teaser button { flex: 0 0 auto; width: 22px; height: 22px; margin: 0; padding: 0; border: 0; border-radius: 50%; background: transparent; color: #f0f0f0; font: 400 16px/1 Inter, \"Segoe UI\", sans-serif; letter-spacing: 0; text-transform: none; cursor: pointer; }",
    "  #fx-ai-teaser button:hover { color: #e51c24; }",
    "}",
    "@media (min-width: 768px) and (prefers-reduced-motion: reduce) {",
    "  #fx-ai-toggle { animation: none; }",
    "}"
  ].join("\n");
  document.head.appendChild(style);

  const widget = document.createElement("div");
  widget.id = "fx-ai-widget";

  const toggle = document.createElement("button");
  toggle.id = "fx-ai-toggle";
  toggle.type = "button";
  toggle.setAttribute("aria-label", "Ask FX AI, instant advisor");
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-controls", "fx-ai-box");
  const mark = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  mark.setAttribute("class", "fx-ai-mark");
  mark.setAttribute("viewBox", "0 0 24 24");
  mark.setAttribute("width", "18");
  mark.setAttribute("height", "18");
  mark.setAttribute("aria-hidden", "true");
  mark.setAttribute("focusable", "false");
  const markPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
  markPath.setAttribute("fill", "currentColor");
  markPath.setAttribute("d", "M12 1.6l1.45 6.35L19.8 9.4l-6.35 1.45L12 17.2l-1.45-6.35L4.2 9.4l6.35-1.45L12 1.6zM18.4 14.1l.75 2.55 2.55.75-2.55.75-.75 2.55-.75-2.55-2.55-.75 2.55-.75.75-2.55z");
  mark.appendChild(markPath);
  const label = document.createElement("span");
  label.className = "fx-ai-label";
  label.textContent = "Ask FX AI";
  const more = document.createElement("span");
  more.className = "fx-ai-more";
  more.textContent = " \u00b7 Instant Advisor";
  toggle.append(mark, label, more);

  const teaser = document.createElement("div");
  teaser.id = "fx-ai-teaser";
  teaser.hidden = true;
  teaser.setAttribute("role", "note");
  const teaserText = document.createElement("span");
  teaserText.textContent = "Need help choosing a coating or bodykit?";
  const teaserClose = document.createElement("button");
  teaserClose.type = "button";
  teaserClose.setAttribute("aria-label", "Dismiss suggestion");
  teaserClose.textContent = "\u00d7";
  teaser.append(teaserText, teaserClose);

  const box = document.createElement("div");
  box.id = "fx-ai-box";
  box.hidden = true;
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-label", "FX Detailing Advisor");

  const header = document.createElement("div");
  header.id = "fx-ai-header";
  const title = document.createElement("span");
  title.textContent = "FX Detailing Advisor";
  const closeBtn = document.createElement("button");
  closeBtn.id = "fx-ai-close";
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Close chat");
  closeBtn.textContent = "\u00d7";
  header.append(title, closeBtn);

  const messages = document.createElement("div");
  messages.id = "fx-ai-messages";
  messages.setAttribute("aria-live", "polite");
  const greeting = document.createElement("div");
  greeting.className = "fx-msg fx-bot";
  greeting.textContent = "Hi! Ask me anything about detailing, Gtechniq ceramic coatings, or non-invasive bodykit fitting.";
  messages.appendChild(greeting);

  const form = document.createElement("form");
  form.id = "fx-ai-form";
  const input = document.createElement("input");
  input.type = "text";
  input.id = "fx-ai-input";
  input.placeholder = "Ask a question...";
  input.required = true;
  input.maxLength = 1500;
  input.setAttribute("autocomplete", "off");
  input.setAttribute("aria-label", "Your question");
  const send = document.createElement("button");
  send.type = "submit";
  send.textContent = "Send";
  form.append(input, send);

  const live = document.createElement("button");
  live.type = "button";
  live.id = "fx-ai-live";
  live.textContent = "Chat Live with Us";

  box.append(header, messages, live, form);
  widget.append(toggle, teaser, box);
  document.body.appendChild(widget);

  function placeWidget() {
    const banner = document.querySelector(".fx-consent");
    let lift = 20;
    if (banner) {
      const top = banner.getBoundingClientRect().top;
      if (top > 0 && top < window.innerHeight) {
        lift = Math.max(20, Math.round(window.innerHeight - top + 12));
      }
    }
    widget.style.setProperty("--fx-ai-bottom", lift + "px");
  }

  placeWidget();
  window.addEventListener("resize", placeWidget);
  new MutationObserver(placeWidget).observe(document.body, { childList: true });

  const chatHistory = [];
  let sending = false;

  let teaserGone = false;
  let teaserTimer = 0;

  function dismissTeaser() {
    teaserGone = true;
    teaser.hidden = true;
    if (teaserTimer) {
      window.clearTimeout(teaserTimer);
      teaserTimer = 0;
    }
  }

  function setOpen(open) {
    box.hidden = !open;
    box.style.display = open ? "" : "none";
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      dismissTeaser();
      input.focus();
    }
  }

  teaserClose.addEventListener("click", function (event) {
    event.stopPropagation();
    dismissTeaser();
  });

  window.setTimeout(function () {
    if (teaserGone || !box.hidden) return;
    if (!window.matchMedia("(min-width: 768px)").matches) return;
    teaser.hidden = false;
    teaserTimer = window.setTimeout(dismissTeaser, 5000);
  }, 3000);

  window.addEventListener("scroll", function () {
    if (!teaser.hidden) dismissTeaser();
  }, { passive: true });

  live.addEventListener("click", function () {
    setOpen(false);
    if (window.$crisp) {
      window.$crisp.push(["do", "chat:show"]);
      window.$crisp.push(["do", "chat:open"]);
    }
  });

  toggle.addEventListener("click", function () {
    setOpen(box.hidden);
  });

  closeBtn.addEventListener("click", function () {
    setOpen(false);
    toggle.focus();
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !box.hidden) {
      setOpen(false);
      toggle.focus();
    }
  });

  function appendMessage(text, sender) {
    const div = document.createElement("div");
    div.className = "fx-msg " + (sender === "user" ? "fx-user" : "fx-bot");
    div.textContent = text;
    messages.appendChild(div);
    messages.scrollTop = messages.scrollHeight;
    return div;
  }

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    if (sending) return;
    const userText = input.value.trim();
    if (!userText) return;

    input.value = "";
    appendMessage(userText, "user");
    const turn = { role: "user", parts: [{ text: userText }] };
    chatHistory.push(turn);
    sending = true;
    input.disabled = true;
    send.disabled = true;

    const loadingDiv = appendMessage("Thinking...", "bot");

    try {
      const res = await fetch("/.netlify/functions/gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ history: chatHistory.slice(-12) })
      });
      const data = await res.json();
      const reply = data.reply || "Sorry, please use our quote form and we'll get right back to you.";
      loadingDiv.textContent = reply;
      if (res.ok && data.reply) {
        chatHistory.push(data.modelContent && data.modelContent.role === "model"
          ? data.modelContent
          : { role: "model", parts: [{ text: reply }] });
      } else {
        chatHistory.pop();
      }
    } catch (error) {
      loadingDiv.textContent = "Connection error. Please try again or use our quote form.";
      chatHistory.pop();
    } finally {
      sending = false;
      input.disabled = false;
      send.disabled = false;
      if (!box.hidden) input.focus();
    }
  });
})();
