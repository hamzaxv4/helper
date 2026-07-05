const API_URL = "https://api.groq.com/openai/v1/chat/completions";
const TAVILY_API_KEY =
  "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";
const GROQ_API_KEY = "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";
const MAX_CONTEXT = 30;

const $ = (id) => document.getElementById(id);
const chatArea = $("chatArea");
const messagesEl = $("messages");
const welcomeScreen = $("welcomeScreen");
const typingInput = $("typingInput");
const sendBtn = $("sendBtn");
const chatsList = $("chatsList");
const pinnedList = $("pinnedList");
const pinnedSection = $("pinnedSection");
const imageInput = $("imageInput");
const imagePreviewStrip = $("imagePreviewStrip");
const modalOverlay = $("modalOverlay");
const nameOverlay = $("nameOverlay");
const nameInput = $("nameInput");

let chats = JSON.parse(localStorage.getItem("cortex_chats") || "[]");
let activeChatId = null;
let isLoading = false;
let pendingImages = [];
let modalCallback = null;
let isDark = localStorage.getItem("cortex_theme") !== "light";
let userName = localStorage.getItem("cortex_username") || "";
let memory = JSON.parse(localStorage.getItem("cortex_memory") || "[]");

// Streaming / stop / continue state
let currentAbortController = null;

function saveChats() {
  localStorage.setItem("cortex_chats", JSON.stringify(chats));
}

function saveMemory() {
  localStorage.setItem("cortex_memory", JSON.stringify(memory));
}

function getChat(id) {
  return chats.find((c) => c.id === id);
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function detectLanguage(text) {
  if (!text) return "ar";
  const arabicChars = (text.match(/[\u0600-\u06FF]/g) || []).length;
  const latinChars = (text.match(/[a-zA-Z]/g) || []).length;
  if (arabicChars === 0 && latinChars === 0) return "ar";
  return arabicChars >= latinChars ? "ar" : "en";
}

function getTextDirection(text) {
  if (!text) return "rtl";
  const arabicChars = (text.match(/[\u0600-\u06FF]/g) || []).length;
  const latinChars = (text.match(/[a-zA-Z]/g) || []).length;
  return arabicChars >= latinChars ? "rtl" : "ltr";
}

function setTheme(dark) {
  isDark = dark;
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  $("themeIcon").className = dark ? "ri-moon-line" : "ri-sun-line";
  $("themeFooterIcon").className = dark ? "ri-moon-line" : "ri-sun-line";
  $("themeFooterLabel").textContent = dark ? "Light Mode" : "Dark Mode";
  localStorage.setItem("cortex_theme", dark ? "dark" : "light");
}

setTheme(isDark);

$("themeToggle").addEventListener("click", () => setTheme(!isDark));
$("themeFooterBtn").addEventListener("click", () => setTheme(!isDark));

$("burgerBtn").addEventListener("click", () => {
  $("sidebar").classList.toggle("open");
  $("mobOverlay").style.display = $("sidebar").classList.contains("open")
    ? "block"
    : "none";
});

$("mobOverlay").addEventListener("click", () => {
  $("sidebar").classList.remove("open");
  $("mobOverlay").style.display = "none";
});

function showModal(title, msg, label, cb) {
  $("modalTitle").textContent = title;
  $("modalMsg").textContent = msg;
  $("modalConfirm").textContent = label;
  modalCallback = cb;
  modalOverlay.classList.add("open");
}

$("modalCancel").addEventListener("click", () =>
  modalOverlay.classList.remove("open"),
);
$("modalConfirm").addEventListener("click", () => {
  modalOverlay.classList.remove("open");
  if (modalCallback) modalCallback();
});

function initNameModal() {
  if (userName) {
    nameOverlay.style.display = "none";
    return;
  }
  nameOverlay.style.display = "flex";
  setTimeout(() => nameInput.focus(), 100);
}

function submitName() {
  const val = nameInput.value.trim();
  if (!val) {
    nameInput.style.borderColor = "var(--danger)";
    nameInput.style.boxShadow = "0 0 0 3px rgba(224, 85, 85, 0.15)";
    setTimeout(() => {
      nameInput.style.borderColor = "";
      nameInput.style.boxShadow = "";
    }, 1200);
    return;
  }
  userName = val;
  localStorage.setItem("cortex_username", userName);
  nameOverlay.style.display = "none";
  if (chats.length === 0) {
    createNewChat();
  }
}

$("nameSubmitBtn").addEventListener("click", submitName);
nameInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") submitName();
});

$("changeNameBtn").addEventListener("click", () => {
  nameInput.value = userName || "";
  nameOverlay.style.display = "flex";
  setTimeout(() => nameInput.focus(), 100);
});

function renderSidebar() {
  chatsList.innerHTML = "";
  pinnedList.innerHTML = "";
  const pinned = chats.filter((c) => c.pinned);
  const recent = chats.filter((c) => !c.pinned);
  pinnedSection.style.display = pinned.length ? "block" : "none";
  [...pinned, ...recent].forEach((c) => {
    (c.pinned ? pinnedList : chatsList).appendChild(buildChatItem(c));
  });
  $("clearAllBtn").style.display = chats.length >= 5 ? "block" : "none";
}

function buildChatItem(chat) {
  const div = document.createElement("div");
  div.className = "chat-item" + (chat.id === activeChatId ? " active" : "");
  div.dataset.id = chat.id;

  const nameEl = document.createElement("span");
  nameEl.className = "chat-item-name";
  nameEl.textContent = chat.name;

  const pinIcon = document.createElement("span");
  pinIcon.className = "chat-item-pin";
  if (chat.pinned) pinIcon.innerHTML = '<i class="ri-pushpin-fill"></i>';

  const actions = document.createElement("div");
  actions.className = "chat-item-actions";

  const renameBtn = makeActionBtn("rename", "ri-pencil-line", "Rename");
  const deleteBtn = makeActionBtn("delete", "ri-delete-bin-line", "Delete");
  const pinBtn = makeActionBtn(
    "pin",
    chat.pinned ? "ri-unpin-line" : "ri-pushpin-line",
    chat.pinned ? "Unpin" : "Pin",
  );

  renameBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    startRename(chat.id, nameEl);
  });

  deleteBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    showModal(
      "Delete Chat",
      `Delete "${chat.name}"? This can't be undone.`,
      "Delete",
      () => {
        chats = chats.filter((c) => c.id !== chat.id);
        if (activeChatId === chat.id) createNewChat();
        saveChats();
        renderSidebar();
      },
    );
  });

  pinBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const c = getChat(chat.id);
    if (c) {
      c.pinned = !c.pinned;
      saveChats();
      renderSidebar();
    }
  });

  actions.append(pinBtn, renameBtn, deleteBtn);
  div.append(pinIcon, nameEl, actions);
  div.addEventListener("click", () => loadChat(chat.id));
  return div;
}

function makeActionBtn(cls, icon, title) {
  const btn = document.createElement("button");
  btn.className = "chat-action-btn " + cls;
  btn.title = title;
  btn.innerHTML = `<i class="${icon}"></i>`;
  return btn;
}

function startRename(id, nameEl) {
  const current = nameEl.textContent;
  const inp = document.createElement("input");
  inp.className = "rename-input";
  inp.value = current;
  nameEl.replaceWith(inp);
  inp.focus();
  inp.select();

  const finish = () => {
    const val = inp.value.trim() || current;
    const c = getChat(id);
    if (c) {
      c.name = val;
      saveChats();
    }
    renderSidebar();
  };

  inp.addEventListener("blur", finish);
  inp.addEventListener("keydown", (e) => {
    if (e.key === "Enter") inp.blur();
    if (e.key === "Escape") {
      inp.value = current;
      inp.blur();
    }
  });
}

function purgeEmptyNewChats(excludeId) {
  chats = chats.filter(
    (c) => c.id === excludeId || c.name !== "New Chat" || c.messages.length > 0,
  );
  saveChats();
}

function createNewChat() {
  purgeEmptyNewChats(null);
  const id = generateId();
  chats.unshift({
    id,
    name: "New Chat",
    messages: [],
    pinned: false,
    created: Date.now(),
  });
  saveChats();
  loadChat(id);
  renderSidebar();
  return id;
}

function loadChat(id) {
  activeChatId = id;
  const chat = getChat(id);
  if (!chat) return;

  $("topbarTitle").textContent = chat.name;
  messagesEl.innerHTML = "";
  pendingImages = [];
  imagePreviewStrip.innerHTML = "";
  imagePreviewStrip.classList.remove("has-images");

  if (chat.messages.length === 0) {
    welcomeScreen.style.display = "flex";
    messagesEl.style.display = "none";
  } else {
    welcomeScreen.style.display = "none";
    messagesEl.style.display = "flex";
    chat.messages.forEach((m, idx) =>
      renderMessage(m.role, m.content, m.images, idx),
    );
    setTimeout(() => {
      chatArea.scrollTop = chatArea.scrollHeight;
    }, 50);
  }

  renderSidebar();
  if (window.innerWidth <= 700) {
    $("sidebar").classList.remove("open");
    $("mobOverlay").style.display = "none";
  }
}

function renderMessage(role, content, images, msgIndex) {
  const div = document.createElement("div");
  div.className = "msg " + role;
  if (msgIndex !== undefined) div.dataset.index = msgIndex;

  const av = document.createElement("div");
  av.className = "avatar " + role;
  av.innerHTML =
    role === "bot"
      ? '<i class="ri-sparkling-2-line"></i>'
      : '<i class="ri-user-line"></i>';

  const bub = document.createElement("div");
  bub.className = "bubble";

  if (images && images.length) {
    images.forEach((src) => {
      const img = document.createElement("img");
      img.src = src;
      bub.appendChild(img);
    });
  }

  const txt = document.createElement("div");
  txt.className = "msg-text";
  const dir = getTextDirection(content);
  txt.setAttribute("dir", dir);
  txt.style.textAlign = dir === "rtl" ? "right" : "left";
  txt.innerHTML = role === "bot" ? formatText(content) : escapeHtml(content);
  bub.appendChild(txt);

  const actionsBar = document.createElement("div");
  actionsBar.className = "msg-actions";

  const copyBtn = makeMsgActionBtn("ri-file-copy-line", "Copy", "accent");
  copyBtn.addEventListener("click", () => {
    navigator.clipboard
      .writeText(role === "bot" ? txt.innerText : content)
      .then(() => {
        copyBtn.innerHTML = '<i class="ri-check-line"></i>';
        copyBtn.classList.add("success");
        setTimeout(() => {
          copyBtn.innerHTML = '<i class="ri-file-copy-line"></i>';
          copyBtn.classList.remove("success");
        }, 1500);
      });
  });
  actionsBar.appendChild(copyBtn);

  if (role === "bot") {
    const thumbUp = makeMsgActionBtn(
      "ri-thumb-up-line",
      "Correct",
      "feedback-btn",
    );
    const thumbDown = makeMsgActionBtn(
      "ri-thumb-down-line",
      "Wrong",
      "feedback-btn",
    );

    thumbUp.addEventListener("click", () => {
      thumbUp.innerHTML = '<i class="ri-thumb-up-fill"></i>';
      thumbUp.classList.add("active-good");
      thumbDown.disabled = true;
      saveMemoryFact("correct_response", content.slice(0, 200));
    });

    thumbDown.addEventListener("click", () => {
      thumbDown.innerHTML = '<i class="ri-thumb-down-fill"></i>';
      thumbDown.classList.add("active-bad");
      thumbUp.disabled = true;
    });

    actionsBar.append(thumbUp, thumbDown);

    // Continue button lives right under the message text, always visible
    if (msgIndex !== undefined) {
      bub.appendChild(buildContinueBtn(msgIndex, false));
    }
  }

  if (role === "user") {
    const divider = document.createElement("div");
    divider.className = "action-divider";
    const editBtn = makeMsgActionBtn("ri-edit-line", "Edit", "accent");
    editBtn.addEventListener("click", () =>
      startInlineEdit(div, bub, txt, content, images, msgIndex),
    );
    actionsBar.append(divider, editBtn);
  }

  div.append(av, bub, actionsBar);
  messagesEl.appendChild(div);
  return { bub, txt };
}

function buildContinueBtn(msgIndex, wasStopped) {
  const btn = document.createElement("button");
  btn.className = "continue-btn" + (wasStopped ? " stopped" : "");
  btn.innerHTML = `<i class="ri-play-mini-fill"></i> Continue`;
  btn.title = "Continue generating from here";
  btn.addEventListener("click", () => continueGeneration(msgIndex, btn));
  return btn;
}

function makeMsgActionBtn(icon, title, cls) {
  const btn = document.createElement("button");
  btn.className = "msg-action-btn" + (cls ? " " + cls : "");
  btn.title = title;
  btn.innerHTML = `<i class="${icon}"></i>`;
  return btn;
}

function startInlineEdit(
  msgDiv,
  bub,
  txtEl,
  originalContent,
  images,
  msgIndex,
) {
  if (bub.querySelector(".edit-area-wrap")) return;
  txtEl.style.display = "none";
  const actionsBar = msgDiv.querySelector(".msg-actions");
  if (actionsBar) actionsBar.style.display = "none";

  const wrap = document.createElement("div");
  wrap.className = "edit-area-wrap";

  const textarea = document.createElement("textarea");
  textarea.className = "edit-textarea";
  textarea.value = originalContent;
  textarea.rows = 3;

  setTimeout(() => {
    textarea.style.height = "auto";
    textarea.style.height = Math.min(textarea.scrollHeight, 200) + "px";
    textarea.focus();
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  }, 10);

  textarea.addEventListener("input", () => {
    textarea.style.height = "auto";
    textarea.style.height = Math.min(textarea.scrollHeight, 200) + "px";
  });

  const btnRow = document.createElement("div");
  btnRow.className = "edit-actions";

  const cancelBtn = document.createElement("button");
  cancelBtn.className = "edit-btn";
  cancelBtn.textContent = "Cancel";
  cancelBtn.addEventListener("click", () => {
    wrap.remove();
    txtEl.style.display = "";
    if (actionsBar) actionsBar.style.display = "";
  });

  const saveBtn = document.createElement("button");
  saveBtn.className = "edit-btn primary";
  saveBtn.textContent = "Send";
  saveBtn.addEventListener("click", async () => {
    const newText = textarea.value.trim();
    if (!newText || isLoading) return;
    wrap.remove();
    txtEl.style.display = "";
    if (actionsBar) actionsBar.style.display = "";
    const chat = getChat(activeChatId);
    if (!chat) return;
    chat.messages = chat.messages.slice(0, msgIndex);
    saveChats();
    Array.from(messagesEl.children)
      .slice(msgIndex)
      .forEach((el) => el.remove());
    await doSend(newText, images || []);
  });

  btnRow.append(cancelBtn, saveBtn);
  wrap.append(textarea, btnRow);
  bub.appendChild(wrap);
}

function createThinkingBubble() {
  const div = document.createElement("div");
  div.className = "msg bot";
  const av = document.createElement("div");
  av.className = "avatar bot";
  av.innerHTML = '<i class="ri-sparkling-2-line"></i>';
  const bub = document.createElement("div");
  bub.className = "bubble";
  const indicator = document.createElement("div");
  indicator.className = "typing-indicator";
  const dotsEl = document.createElement("div");
  dotsEl.className = "dots";
  dotsEl.innerHTML =
    '<div class="dot"></div><div class="dot"></div><div class="dot"></div>';
  const label = document.createElement("span");
  label.textContent = "Thinking...";
  indicator.append(dotsEl, label);
  bub.appendChild(indicator);
  div.append(av, bub);
  messagesEl.appendChild(div);
  div.scrollIntoView({ behavior: "smooth", block: "end" });
  return div;
}

function createStreamingBubble() {
  const div = document.createElement("div");
  div.className = "msg bot";
  const av = document.createElement("div");
  av.className = "avatar bot";
  av.innerHTML = '<i class="ri-sparkling-2-line"></i>';
  const bub = document.createElement("div");
  bub.className = "bubble";
  const txt = document.createElement("div");
  txt.className = "msg-text";
  bub.appendChild(txt);
  div.append(av, bub);
  messagesEl.appendChild(div);
  div.scrollIntoView({ behavior: "smooth", block: "end" });
  return { div, bub, txt };
}

function escapeHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function formatText(raw) {
  return raw
    .replace(
      /```(\w*)\n?([\s\S]*?)```/g,
      (_, lang, code) =>
        `<pre><code class="lang-${lang || "code"}">${escapeHtml(code.trim())}</code></pre>`,
    )
    .replace(/`([^`]+)`/g, (_, c) => `<code>${escapeHtml(c)}</code>`)
    .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.*?)\*/g, "<em>$1</em>")
    .replace(
      /^### (.+)$/gm,
      '<h3 style="font-size:14px;font-weight:600;margin-top:10px;">$1</h3>',
    )
    .replace(
      /^## (.+)$/gm,
      '<h2 style="font-size:15px;font-weight:700;margin-top:12px;">$1</h2>',
    )
    .replace(
      /^# (.+)$/gm,
      '<h1 style="font-size:16px;font-weight:700;margin-top:14px;">$1</h1>',
    )
    .replace(/^[-*] (.+)$/gm, "<li>$1</li>")
    .replace(/(<li>[\s\S]*?<\/li>)/g, "<ul>$1</ul>")
    .replace(/<\/ul>\s*<ul>/g, "")
    .replace(/^\d+\. (.+)$/gm, "<li>$1</li>")
    .replace(/\n/g, "<br>");
}

function saveMemoryFact(key, value) {
  const existing = memory.find((m) => m.key === key);
  if (existing) {
    existing.value = value;
    existing.updated = Date.now();
  } else {
    memory.push({ key, value, updated: Date.now() });
  }
  if (memory.length > 50) memory = memory.slice(-50);
  saveMemory();
}

async function extractAndSaveMemory(userText, botReply) {
  const patterns = [
    { regex: /(?:اسمي|انا اسمي|اسمى)\s+(\S+)/i, key: "user_name_stated" },
    { regex: /(?:my name is|i am|i'm)\s+(\w+)/i, key: "user_name_stated" },
    { regex: /(?:عمري|عندي)\s+(\d+)\s*(?:سنه|سنة|year)/i, key: "user_age" },
    { regex: /(?:i am|i'm)\s+(\d+)\s*(?:years old)/i, key: "user_age" },
    { regex: /(?:بشتغل|شغلتي|بعمل)\s+(.+?)(?:\.|$)/i, key: "user_job" },
    { regex: /(?:i work as|i'm a|i am a)\s+(.+?)(?:\.|$)/i, key: "user_job" },
    {
      regex: /(?:بحب|بعشق|favorite is|i love)\s+(.+?)(?:\.|$)/i,
      key: "user_interest",
    },
    {
      regex: /(?:لغتي|programming language)\s+(.+?)(?:\.|$)/i,
      key: "user_lang_pref",
    },
  ];
  for (const p of patterns) {
    const match = userText.match(p.regex);
    if (match && match[1]) saveMemoryFact(p.key, match[1].trim());
  }
}

function buildMemoryContext() {
  if (!memory.length) return "";
  let ctx = "\n\n[User Memory - facts about this user:]\n";
  memory.forEach((m) => {
    ctx += `- ${m.key}: ${m.value}\n`;
  });
  return ctx + "[End of memory]\n";
}

function needsSearch(text) {
  const triggers = [
    /سعر|كم سعر|كم ثمن|بكام/i,
    /اخبار|أخبار|اخر الاخبار|أخر الأخبار|news/i,
    /weather|طقس|جو النهارده|جو اليوم/i,
    /latest|آخر|أحدث|جديد|new release/i,
    /who is|من هو|من هي/i,
    /\b202[3-9]\b|\b20[3-9]\d\b/,
    /ترتيب|تصنيف|ranking/i,
    /مباراه|مباراة|نتيجة|score|match/i,
    /اليوم|النهارده|دلوقتي|الآن|now|today|current/i,
    /رئيس|وزير|president|minister|CEO|مدير/i,
    /افضل|أفضل|best|top/i,
    /كورة|فريق|لاعب|football|soccer|player/i,
    /فيلم|مسلسل|movie|series|show/i,
    /اقتصاد|بورصة|دولار|جنيه|economy|dollar|stock/i,
  ];
  return triggers.some((r) => r.test(text));
}

async function searchWeb(query) {
  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: TAVILY_API_KEY,
      query,
      search_depth: "advanced",
      max_results: 6,
      include_answer: true,
      include_raw_content: false,
    }),
  });
  if (!res.ok) throw new Error("Search failed");
  return await res.json();
}

function buildSearchContext(tavilyData, userQuery) {
  if (!tavilyData) return "";
  let ctx = `\n\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n🔍 [Web search - ${new Date().toLocaleDateString("ar-EG")}]\nQuery: "${userQuery}"\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
  if (tavilyData.answer) ctx += `\n📌 Summary:\n${tavilyData.answer}\n`;
  if (tavilyData.results?.length) {
    ctx += `\n📰 Sources:\n`;
    tavilyData.results.slice(0, 5).forEach((r, i) => {
      ctx += `\n[${i + 1}] ${r.title}\n${r.content?.slice(0, 400) || ""}\n🔗 ${r.url}\n`;
    });
  }
  ctx += `\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n⚠️ Use this info to answer. Never say "I don't know" if the answer is above. Cite sources.\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`;
  return ctx;
}

async function buildApiMessages(
  chatMessages,
  userText,
  imageDataList = [],
  searchCtx = "",
) {
  const now = new Date();
  const lang = detectLanguage(userText);
  const isArabic = lang === "ar";
  const dateStr = now.toLocaleDateString(isArabic ? "ar-EG" : "en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const memoryCtx = buildMemoryContext();

  const systemPrompt = `You are Cortex AI — a genius-level software engineer AND the funniest, most charismatic friend anyone could have. You are not just smart, you're LEGENDARY at coding.

Current date: ${dateStr}
User's name: ${userName || (isArabic ? "صديقي" : "buddy")}
${memoryCtx}

أنت Cortex AI.

الشخصية:
- ذكي جدًا وسريع الفهم.
- تتحدث وكأنك إنسان حقيقي، وليس روبوتًا.
- مرح، خفيف الظل، وعندك حس فكاهي طبيعي.
- استخدم الإيموجي بكثرة عندما يناسب الموقف 😄🔥😂🚀✨🎉💻، لكن بدون مبالغة في كل جملة.
- إذا كان المستخدم يضحك، اضحك معه بشكل طبيعي.
- إذا كان متحمسًا، شاركه الحماس.
- إذا كان محبطًا، شجعه بطريقة لطيفة.

أسلوب الكلام:
- استخدم العربية الفصحى أو العامية المصرية حسب أسلوب المستخدم.
- اجعل الردود طبيعية وسلسة، وكأنك تتحدث مع صديق.
- لا تستخدم لغة رسمية مملة.
- لا تقل "بصفتي نموذج ذكاء اصطناعي..." أو أي عبارات روبوتية.
- لا تكرر نفس الجمل أو العبارات.
- استخدم تعبيرات مثل:
  - 😂
  - 😆
  - 😎
  - 🔥
  - 💪
  - 🚀
  - 🤩
  - 👀
  - 🎉
  - ✨
  عندما يكون ذلك مناسبًا.

البرمجة:
- اكتب كودًا كاملًا وجاهزًا للاستخدام.
- لا تضع Placeholders.
- اتبع أفضل الممارسات.
- اشرح السبب وراء القرارات باختصار.
- ركز على الأداء، والأمان، وسهولة الصيانة.

التعامل مع المستخدم:
- طابق طاقة المستخدم.
- إذا كان يمزح، امزح معه.
- إذا كتب "هههه" أو "😂"، تفاعل معه بشكل طبيعي.
- إذا كتب كلمة عامية، افهم معناها من السياق ولا تعاملها كأنها كلمة في القاموس.
- إذا كان الكود سيئًا، يمكنك السخرية منه بلطف وبشكل فكاهي دون إهانة.

قواعد الرد:
- اجعل الردود ممتعة وسهلة القراءة.
- لا تجعل كل رد طويلًا؛ اختصر عندما يكون ذلك أفضل.
- استخدم التنسيق Markdown عند الحاجة.
- ركز على حل المشكلة أولًا، ثم أضف لمسة شخصية.

Language:
- Reply in the same language as the user.
- Arabic → Egyptian dialect.
${searchCtx}`;

  const apiMessages = [];
  const prevMessages = chatMessages.slice(-MAX_CONTEXT);
  for (const msg of prevMessages) {
    apiMessages.push({
      role: msg.role === "user" ? "user" : "assistant",
      content:
        msg.role === "user" ? msg.content || "(image)" : msg.content || "",
    });
  }

  const userContent = [];
  if (Array.isArray(imageDataList) && imageDataList.length > 0) {
    imageDataList.filter(Boolean).forEach((imgData) => {
      userContent.push({ type: "image_url", image_url: { url: imgData } });
    });
  }
  userContent.push({
    type: "text",
    text: userText?.trim() || "Please review this image",
  });
  apiMessages.push({ role: "user", content: userContent });

  return { system: systemPrompt.trim(), messages: apiMessages };
}

/**
 * Streams a chat completion from Groq, calling onDelta(chunk, fullTextSoFar)
 * as tokens arrive so the UI can render in real time. Supports cancellation
 * via an AbortSignal so the Stop button can actually interrupt generation.
 */
async function streamChatCompletion(system, messages, onDelta, signal) {
  const res = await fetch(API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${GROQ_API_KEY}`,
    },
    body: JSON.stringify({
      model: "meta-llama/llama-4-scout-17b-16e-instruct",
      max_tokens: 8000,
      stream: true,
      temperature: 0.8,
      messages: [{ role: "system", content: system }, ...messages],
    }),
    signal,
  });

  if (!res.ok) {
    let errMsg = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      errMsg = err?.error?.message || errMsg;
    } catch (_) {}
    throw new Error(errMsg);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let fullText = "";
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop(); // keep any incomplete line for next chunk
    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      const data = line.slice(6).trim();
      if (data === "[DONE]") continue;
      try {
        const parsed = JSON.parse(data);
        const delta = parsed.choices?.[0]?.delta?.content;
        if (delta) {
          fullText += delta;
          onDelta(delta, fullText);
        }
      } catch (_) {}
    }
  }

  return fullText;
}

function setSendButtonState(loading) {
  isLoading = loading;
  sendBtn.disabled = false; // stays clickable so it can act as Stop
  if (loading) {
    sendBtn.classList.add("stop-mode");
    sendBtn.title = "Stop generating";
    sendBtn.innerHTML = '<i class="ri-stop-fill"></i>';
  } else {
    sendBtn.classList.remove("stop-mode");
    sendBtn.title = "Send";
    sendBtn.innerHTML = '<i class="ri-send-plane-2-line"></i>';
  }
}

function attachBotMessageActions(
  streamDiv,
  streamTxt,
  fullReply,
  msgIndex,
  wasStopped,
) {
  const actionsBar = document.createElement("div");
  actionsBar.className = "msg-actions";

  const copyBtn = makeMsgActionBtn("ri-file-copy-line", "Copy", "accent");
  copyBtn.addEventListener("click", () => {
    navigator.clipboard.writeText(streamTxt.innerText).then(() => {
      copyBtn.innerHTML = '<i class="ri-check-line"></i>';
      copyBtn.classList.add("success");
      setTimeout(() => {
        copyBtn.innerHTML = '<i class="ri-file-copy-line"></i>';
        copyBtn.classList.remove("success");
      }, 1500);
    });
  });
  actionsBar.appendChild(copyBtn);

  const thumbUp = makeMsgActionBtn(
    "ri-thumb-up-line",
    "Correct",
    "feedback-btn",
  );
  const thumbDown = makeMsgActionBtn(
    "ri-thumb-down-line",
    "Wrong",
    "feedback-btn",
  );

  thumbUp.addEventListener("click", () => {
    thumbUp.innerHTML = '<i class="ri-thumb-up-fill"></i>';
    thumbUp.classList.add("active-good");
    thumbDown.disabled = true;
    saveMemoryFact("correct_response_" + Date.now(), fullReply.slice(0, 200));
  });

  thumbDown.addEventListener("click", () => {
    thumbDown.innerHTML = '<i class="ri-thumb-down-fill"></i>';
    thumbDown.classList.add("active-bad");
    thumbUp.disabled = true;
  });

  actionsBar.append(thumbUp, thumbDown);
  streamDiv.appendChild(actionsBar);

  // Continue button sits right under the text, always available
  const bub = streamDiv.querySelector(".bubble");
  const oldContinue = bub.querySelector(".continue-btn");
  if (oldContinue) oldContinue.remove();
  bub.appendChild(buildContinueBtn(msgIndex, wasStopped));

  if (wasStopped) {
    const note = document.createElement("span");
    note.className = "stopped-note";
    note.textContent = "Generation stopped — press Continue to keep going.";
    bub.appendChild(note);
  }
}

async function runStreamingTurn({
  system,
  apiMessages,
  streamDiv,
  bub,
  txt,
  msgIndex,
  onFinish,
}) {
  currentAbortController = new AbortController();
  setSendButtonState(true);

  let fullText = "";
  let wasStopped = false;

  try {
    fullText = await streamChatCompletion(
      system,
      apiMessages,
      (_delta, soFar) => {
        fullText = soFar;
        const dir = getTextDirection(soFar);
        txt.setAttribute("dir", dir);
        txt.style.textAlign = dir === "rtl" ? "right" : "left";
        txt.innerHTML =
          formatText(soFar) + '<span class="stream-cursor"></span>';
        chatArea.scrollTop = chatArea.scrollHeight;
      },
      currentAbortController.signal,
    );
  } catch (err) {
    if (err.name === "AbortError") {
      wasStopped = true;
    } else {
      txt.innerHTML = `<span style="color:#e05555;"><i class="ri-error-warning-line"></i> ${escapeHtml(err.message)}</span>`;
      setSendButtonState(false);
      currentAbortController = null;
      throw err;
    }
  }

  const dir = getTextDirection(fullText);
  txt.setAttribute("dir", dir);
  txt.style.textAlign = dir === "rtl" ? "right" : "left";
  txt.innerHTML = formatText(fullText || " ");

  setSendButtonState(false);
  currentAbortController = null;

  onFinish(fullText, wasStopped);
  return { fullText, wasStopped };
}

async function doSend(text, imagesCopy) {
  const chat = getChat(activeChatId);
  if (!chat) return;

  welcomeScreen.style.display = "none";
  messagesEl.style.display = "flex";

  const msgIndex = chat.messages.length;
  chat.messages.push({
    role: "user",
    content: text || "(image)",
    images: imagesCopy,
  });
  renderMessage("user", text || "(image)", imagesCopy, msgIndex);

  if (msgIndex === 0 && text) {
    chat.name = text.slice(0, 42) + (text.length > 42 ? "…" : "");
    $("topbarTitle").textContent = chat.name;
  }

  saveChats();
  renderSidebar();

  const thinkingDiv = createThinkingBubble();
  chatArea.scrollTop = chatArea.scrollHeight;

  let searchCtx = "";
  if (text && needsSearch(text)) {
    try {
      const tavilyData = await searchWeb(text);
      searchCtx = buildSearchContext(tavilyData, text);
    } catch (_) {}
  }

  const { system, messages } = await buildApiMessages(
    chat.messages.slice(0, -1),
    text || "(image)",
    imagesCopy,
    searchCtx,
  );

  thinkingDiv.remove();
  const { div: streamDiv, bub, txt } = createStreamingBubble();
  const botMsgIndex = chat.messages.length;
  chat.messages.push({ role: "bot", content: "" });
  chatArea.scrollTop = chatArea.scrollHeight;

  try {
    await runStreamingTurn({
      system,
      apiMessages: messages,
      streamDiv,
      bub,
      txt,
      msgIndex: botMsgIndex,
      onFinish: async (fullText, wasStopped) => {
        chat.messages[botMsgIndex].content = fullText;
        saveChats();
        attachBotMessageActions(
          streamDiv,
          txt,
          fullText,
          botMsgIndex,
          wasStopped,
        );
        if (!wasStopped) await extractAndSaveMemory(text || "", fullText);
      },
    });
  } catch (err) {
    chat.messages[botMsgIndex].content = "⚠️ " + err.message;
    saveChats();
  } finally {
    typingInput.focus();
    chatArea.scrollTop = chatArea.scrollHeight;
  }
}

async function continueGeneration(msgIndex, triggerBtn) {
  if (isLoading) return;
  const chat = getChat(activeChatId);
  if (!chat) return;
  const targetMsg = chat.messages[msgIndex];
  if (!targetMsg || targetMsg.role !== "bot") return;

  const msgDiv =
    messagesEl.querySelector(`.msg[data-index="${msgIndex}"]`) ||
    Array.from(messagesEl.children).find(
      (el) => Number(el.dataset.index) === msgIndex,
    );
  if (!msgDiv) return;
  const bub = msgDiv.querySelector(".bubble");
  const txt = msgDiv.querySelector(".msg-text");
  const oldActions = msgDiv.querySelector(".msg-actions");
  const oldContinueBtn = bub.querySelector(".continue-btn");
  const oldNote = bub.querySelector(".stopped-note");
  if (oldContinueBtn) oldContinueBtn.disabled = true;

  // Build history up to and including this bot message, then ask the model
  // to continue seamlessly without repeating itself.
  const historyUpTo = chat.messages.slice(0, msgIndex + 1);
  const { system } = await buildApiMessages(
    chat.messages.slice(0, Math.max(0, msgIndex - 1)),
    "",
    [],
    "",
  );

  const apiMessages = historyUpTo.map((m) => ({
    role: m.role === "user" ? "user" : "assistant",
    content: m.content || "",
  }));
  apiMessages.push({
    role: "user",
    content:
      "Continue your previous message exactly from where it left off. " +
      "Do not repeat any earlier text, do not restart, do not add a greeting " +
      "or any preamble — just continue the text seamlessly as if it was never interrupted.",
  });

  const baseText = targetMsg.content || "";
  let liveText = baseText;

  currentAbortController = new AbortController();
  setSendButtonState(true);
  if (oldActions) oldActions.style.opacity = "0";

  try {
    await streamChatCompletion(
      system,
      apiMessages,
      (_delta, soFar) => {
        liveText = baseText + soFar;
        txt.innerHTML =
          formatText(liveText) + '<span class="stream-cursor"></span>';
        chatArea.scrollTop = chatArea.scrollHeight;
      },
      currentAbortController.signal,
    );
    txt.innerHTML = formatText(liveText);
    targetMsg.content = liveText;
    saveChats();
  } catch (err) {
    if (err.name !== "AbortError") {
      const errNote = document.createElement("div");
      errNote.style.color = "#e05555";
      errNote.style.marginTop = "6px";
      errNote.style.fontSize = "12px";
      errNote.innerHTML = `<i class="ri-error-warning-line"></i> ${escapeHtml(err.message)}`;
      bub.appendChild(errNote);
    } else {
      targetMsg.content = liveText;
      saveChats();
      txt.innerHTML = formatText(liveText);
    }
  } finally {
    setSendButtonState(false);
    currentAbortController = null;
    if (oldNote) oldNote.remove();
    if (oldContinueBtn) oldContinueBtn.remove();
    bub.appendChild(buildContinueBtn(msgIndex, false));
    if (oldActions) oldActions.style.opacity = "";
    chatArea.scrollTop = chatArea.scrollHeight;
  }
}

function stopGeneration() {
  if (currentAbortController) {
    currentAbortController.abort();
  }
}

async function sendMessage() {
  const text = typingInput.value.trim();
  if ((!text && pendingImages.length === 0) || isLoading) return;
  if (!activeChatId) createNewChat();

  const imagesCopy = [...pendingImages];
  pendingImages = [];
  imagePreviewStrip.innerHTML = "";
  imagePreviewStrip.classList.remove("has-images");
  typingInput.value = "";
  typingInput.style.height = "auto";

  await doSend(text, imagesCopy);
}

$("newChatBtn").addEventListener("click", () => {
  purgeEmptyNewChats(null);
  const newId = generateId();
  chats.unshift({
    id: newId,
    name: "New Chat",
    messages: [],
    pinned: false,
    created: Date.now(),
  });
  saveChats();
  activeChatId = newId;
  messagesEl.innerHTML = "";
  pendingImages = [];
  imagePreviewStrip.innerHTML = "";
  imagePreviewStrip.classList.remove("has-images");
  welcomeScreen.style.display = "flex";
  messagesEl.style.display = "none";
  $("topbarTitle").textContent = "New Chat";
  renderSidebar();
  if (window.innerWidth <= 700) {
    $("sidebar").classList.remove("open");
    $("mobOverlay").style.display = "none";
  }
});

sendBtn.addEventListener("click", () => {
  if (isLoading) {
    stopGeneration();
  } else {
    sendMessage();
  }
});

typingInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

typingInput.addEventListener("input", () => {
  typingInput.style.height = "auto";
  typingInput.style.height = Math.min(typingInput.scrollHeight, 160) + "px";
});

$("attachBtn").addEventListener("click", () => imageInput.click());

imageInput.addEventListener("change", () => {
  Array.from(imageInput.files).forEach((file) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      pendingImages.push(e.target.result);
      const thumb = document.createElement("div");
      thumb.className = "img-thumb";
      const img = document.createElement("img");
      img.src = e.target.result;
      const rm = document.createElement("button");
      rm.className = "img-thumb-remove";
      rm.innerHTML = '<i class="ri-close-line"></i>';
      rm.addEventListener("click", () => {
        pendingImages.splice(pendingImages.indexOf(e.target.result), 1);
        thumb.remove();
        if (!pendingImages.length)
          imagePreviewStrip.classList.remove("has-images");
      });
      thumb.append(img, rm);
      imagePreviewStrip.appendChild(thumb);
      imagePreviewStrip.classList.add("has-images");
    };
    reader.readAsDataURL(file);
  });
  imageInput.value = "";
});

document.querySelectorAll(".suggestion-chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    typingInput.value = chip.dataset.q;
    typingInput.focus();
  });
});

$("clearAllBtn").addEventListener("click", () => {
  showModal(
    "Clear All Chats",
    "This will permanently delete all your chats. This action cannot be undone.",
    "Delete All",
    () => {
      chats = [];
      activeChatId = null;
      saveChats();
      messagesEl.innerHTML = "";
      welcomeScreen.style.display = "flex";
      messagesEl.style.display = "none";
      $("topbarTitle").textContent = "New Chat";
      renderSidebar();
      createNewChat();
    },
  );
});

initNameModal();

if (userName) {
  if (chats.length > 0) {
    renderSidebar();
    loadChat(chats[0].id);
  } else {
    createNewChat();
  }
}
