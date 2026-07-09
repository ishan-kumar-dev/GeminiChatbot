/* ============================================
   SynthBot — Document Summarizer Chatbot
   Application Logic
   ============================================ */

// ─── State ───────────────────────────────────────────
const state = {
    apiKey: localStorage.getItem('synthbot_api_key') || '',
    summaryLength: 'medium',
    uploadedFile: null,
    uploadedFileContent: '',
    conversationHistory: [],
    isProcessing: false,
};

// ─── DOM Elements ────────────────────────────────────
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

const dom = {
    apiKeyModal: $('#apiKeyModal'),
    apiKeyInput: $('#apiKeyInput'),
    toggleKeyVisibility: $('#toggleKeyVisibility'),
    saveApiKey: $('#saveApiKey'),
    app: $('#app'),
    messagesContainer: $('#messagesContainer'),
    welcomeScreen: $('#welcomeScreen'),
    messageInput: $('#messageInput'),
    sendBtn: $('#sendBtn'),
    uploadBtn: $('#uploadBtn'),
    fileInput: $('#fileInput'),
    fileBadge: $('#fileBadge'),
    fileName: $('#fileName'),
    removeFile: $('#removeFile'),
    statusBadge: $('#statusBadge'),
    dropZone: $('#dropZone'),
    newChatBtn: $('#newChatBtn'),
    changeApiKey: $('#changeApiKey'),
    sidebarToggle: $('#sidebarToggle'),
    sidebar: $('.sidebar'),
};

// ─── Initialization ──────────────────────────────────
function init() {
    if (state.apiKey) {
        showApp();
    }

    // Event Listeners
    dom.saveApiKey.addEventListener('click', handleSaveApiKey);
    dom.apiKeyInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') handleSaveApiKey();
    });
    dom.toggleKeyVisibility.addEventListener('click', toggleKeyVis);

    dom.sendBtn.addEventListener('click', handleSend);
    dom.messageInput.addEventListener('input', handleInputChange);
    dom.messageInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSend();
        }
    });

    dom.uploadBtn.addEventListener('click', () => dom.fileInput.click());
    dom.fileInput.addEventListener('change', handleFileSelect);
    dom.removeFile.addEventListener('click', removeUploadedFile);

    dom.newChatBtn.addEventListener('click', resetChat);
    dom.changeApiKey.addEventListener('click', showApiKeyModal);

    dom.sidebarToggle.addEventListener('click', toggleSidebar);

    // Length selector
    $$('.length-option').forEach((btn) => {
        btn.addEventListener('click', () => {
            $$('.length-option').forEach((b) => b.classList.remove('active'));
            btn.classList.add('active');
            state.summaryLength = btn.dataset.length;
        });
    });

    // Welcome cards
    $$('.welcome-card').forEach((card) => {
        card.addEventListener('click', () => {
            dom.messageInput.value = card.dataset.prompt;
            handleInputChange();
            handleSend();
        });
    });

    // Sidebar actions
    $$('.sidebar-action').forEach((btn) => {
        btn.addEventListener('click', () => handleSidebarAction(btn.dataset.action));
    });

    // Drag and drop
    setupDragAndDrop();

    // Mobile sidebar backdrop
    const backdrop = document.createElement('div');
    backdrop.className = 'sidebar-backdrop';
    backdrop.id = 'sidebarBackdrop';
    document.body.appendChild(backdrop);
    backdrop.addEventListener('click', toggleSidebar);
}

// ─── API Key ─────────────────────────────────────────
function handleSaveApiKey() {
    const key = dom.apiKeyInput.value.trim();
    if (!key) {
        dom.apiKeyInput.style.borderColor = 'var(--error)';
        dom.apiKeyInput.focus();
        setTimeout(() => {
            dom.apiKeyInput.style.borderColor = '';
        }, 2000);
        return;
    }
    state.apiKey = key;
    localStorage.setItem('synthbot_api_key', key);
    showApp();
}

function showApp() {
    dom.apiKeyModal.classList.remove('active');
    dom.app.classList.remove('hidden');
}

function showApiKeyModal() {
    dom.apiKeyInput.value = state.apiKey;
    dom.apiKeyModal.classList.add('active');
}

function toggleKeyVis() {
    const isPassword = dom.apiKeyInput.type === 'password';
    dom.apiKeyInput.type = isPassword ? 'text' : 'password';
}

// ─── Sidebar ─────────────────────────────────────────
function toggleSidebar() {
    dom.sidebar.classList.toggle('open');
    document.getElementById('sidebarBackdrop').classList.toggle('active');
}

// ─── File Handling ───────────────────────────────────
function setupDragAndDrop() {
    let dragCounter = 0;
    const body = document.body;

    body.addEventListener('dragenter', (e) => {
        e.preventDefault();
        dragCounter++;
        dom.dropZone.classList.add('active');
    });

    body.addEventListener('dragleave', (e) => {
        e.preventDefault();
        dragCounter--;
        if (dragCounter === 0) dom.dropZone.classList.remove('active');
    });

    body.addEventListener('dragover', (e) => e.preventDefault());

    body.addEventListener('drop', (e) => {
        e.preventDefault();
        dragCounter = 0;
        dom.dropZone.classList.remove('active');
        const file = e.dataTransfer.files[0];
        if (file) processFile(file);
    });
}

function handleFileSelect(e) {
    const file = e.target.files[0];
    if (file) processFile(file);
    dom.fileInput.value = '';
}

async function processFile(file) {
    const maxSize = 10 * 1024 * 1024; // 10MB
    if (file.size > maxSize) {
        addMessage('bot', 'The file is too large. Please upload a file under 10MB.');
        return;
    }

    state.uploadedFile = file;
    dom.fileName.textContent = file.name;
    dom.fileBadge.classList.remove('hidden');

    try {
        if (file.type === 'application/pdf') {
            state.uploadedFileContent = await extractPdfText(file);
        } else {
            state.uploadedFileContent = await file.text();
        }

        // Truncate if extremely long (Gemini context limits)
        if (state.uploadedFileContent.length > 200000) {
            state.uploadedFileContent = state.uploadedFileContent.substring(0, 200000);
            addMessage('bot', `📄 **${file.name}** loaded successfully! The document was quite large, so I've loaded the first ~200K characters. You can now ask me to summarize it or ask questions about its content.`);
        } else {
            addMessage('bot', `📄 **${file.name}** loaded successfully! (${formatFileSize(file.size)})\n\nYou can now:\n- Ask me to **summarize** it\n- Ask **questions** about its content\n- Request **key points** extraction\n\nThe current summary length is set to **${state.summaryLength}**. You can change it from the sidebar.`);
        }
    } catch (err) {
        console.error('File processing error:', err);
        addMessage('bot', `❌ Sorry, I couldn't read that file. Error: ${err.message}`);
        removeUploadedFile();
    }
}

async function extractPdfText(file) {
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    let text = '';
    for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        text += content.items.map((item) => item.str).join(' ') + '\n\n';
    }
    return text.trim();
}

function removeUploadedFile() {
    state.uploadedFile = null;
    state.uploadedFileContent = '';
    dom.fileBadge.classList.add('hidden');
    dom.fileName.textContent = '';
}

function formatFileSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(1) + ' MB';
}

// ─── Sidebar Actions ─────────────────────────────────
function handleSidebarAction(action) {
    if (!state.uploadedFileContent) {
        addMessage('bot', 'Please upload a document first before using this action.');
        return;
    }
    const prompts = {
        summarize: `Please summarize the uploaded document. Use a ${state.summaryLength} summary length.`,
        keypoints: 'Extract the key points from the uploaded document as a bullet-point list.',
        questions: 'Generate 5 thoughtful questions based on the uploaded document that would help someone understand the material better.',
    };
    dom.messageInput.value = prompts[action];
    handleInputChange();
    handleSend();

    // Close sidebar on mobile
    if (window.innerWidth <= 768) toggleSidebar();
}

// ─── Chat ────────────────────────────────────────────
function handleInputChange() {
    const textarea = dom.messageInput;
    textarea.style.height = 'auto';
    textarea.style.height = Math.min(textarea.scrollHeight, 150) + 'px';
    dom.sendBtn.disabled = !textarea.value.trim();
}

async function handleSend() {
    const text = dom.messageInput.value.trim();
    if (!text || state.isProcessing) return;

    // Hide welcome screen
    if (dom.welcomeScreen) {
        dom.welcomeScreen.remove();
    }

    // Add user message
    addMessage('user', text);

    // Clear input
    dom.messageInput.value = '';
    dom.messageInput.style.height = 'auto';
    dom.sendBtn.disabled = true;

    // Process with Gemini
    await callGemini(text);
}

function addMessage(role, content, extra = {}) {
    const container = dom.messagesContainer;
    const msgDiv = document.createElement('div');
    msgDiv.className = `message ${role}`;

    const avatarLabel = role === 'bot' ? '✦' : '⟠';
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    let extraHTML = '';
    if (extra.summaryLength) {
        extraHTML += `<div class="summary-length-tag">${extra.summaryLength} summary</div>`;
    }
    if (extra.fileName) {
        extraHTML += `<div class="file-attached">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
            ${extra.fileName}
        </div>`;
    }

    const formattedContent = formatMarkdown(content);

    msgDiv.innerHTML = `
        <div class="message-avatar">${avatarLabel}</div>
        <div class="message-content">
            <div class="message-bubble">
                ${extraHTML}
                ${formattedContent}
            </div>
            <div class="message-meta">
                ${time}
                ${role === 'bot' ? `<button class="copy-btn" onclick="copyMessage(this)">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                    Copy
                </button>` : ''}
            </div>
        </div>
    `;

    container.appendChild(msgDiv);
    scrollToBottom();
}

function addTypingIndicator() {
    const container = dom.messagesContainer;
    const msgDiv = document.createElement('div');
    msgDiv.className = 'message bot';
    msgDiv.id = 'typingIndicator';

    msgDiv.innerHTML = `
        <div class="message-avatar">✦</div>
        <div class="message-content">
            <div class="message-bubble">
                <div class="typing-indicator">
                    <span></span><span></span><span></span>
                </div>
            </div>
        </div>
    `;

    container.appendChild(msgDiv);
    scrollToBottom();
}

function removeTypingIndicator() {
    const indicator = document.getElementById('typingIndicator');
    if (indicator) indicator.remove();
}

function scrollToBottom() {
    dom.messagesContainer.scrollTo({
        top: dom.messagesContainer.scrollHeight,
        behavior: 'smooth',
    });
}

// ─── Gemini API ──────────────────────────────────────
async function callGemini(userMessage) {
    state.isProcessing = true;
    setStatus('processing', 'Thinking...');
    addTypingIndicator();

    // Build the system instruction
    const systemInstruction = buildSystemPrompt(userMessage);

    // Build conversation messages for the API
    const contents = buildContents(userMessage);

    try {
        const response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${state.apiKey}`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    system_instruction: {
                        parts: [{ text: systemInstruction }],
                    },
                    contents: contents,
                    generationConfig: {
                        temperature: 0.7,
                        topP: 0.95,
                        topK: 40,
                        maxOutputTokens: 8192,
                    },
                }),
            }
        );

        if (!response.ok) {
            const errData = await response.json().catch(() => ({}));
            throw new Error(errData?.error?.message || `API Error ${response.status}`);
        }

        const data = await response.json();
        const reply =
            data?.candidates?.[0]?.content?.parts?.[0]?.text ||
            'I received an empty response. Please try again.';

        // Save to conversation history
        state.conversationHistory.push(
            { role: 'user', parts: [{ text: userMessage }] },
            { role: 'model', parts: [{ text: reply }] }
        );

        // Keep history manageable (last 20 turns)
        if (state.conversationHistory.length > 40) {
            state.conversationHistory = state.conversationHistory.slice(-40);
        }

        removeTypingIndicator();

        const extra = {};
        if (isSummarizationRequest(userMessage) && state.uploadedFileContent) {
            extra.summaryLength = state.summaryLength;
            if (state.uploadedFile) extra.fileName = state.uploadedFile.name;
        }
        addMessage('bot', reply, extra);
        setStatus('ready', 'Ready');
    } catch (err) {
        console.error('Gemini API Error:', err);
        removeTypingIndicator();

        const errorMsg = err.message;

        addMessage('bot', `<div class="error-message">⚠️ ${errorMsg}</div>`);
        setStatus('error', 'Error');

        setTimeout(() => setStatus('ready', 'Ready'), 5000);
    } finally {
        state.isProcessing = false;
    }
}

function buildSystemPrompt(userMessage) {
    let prompt = `You are SynthBot, a friendly and intelligent AI assistant specialized in document summarization and general conversation. 

Your core capabilities:
1. **Document Summarization**: You can summarize documents at three detail levels:
   - **Short**: A concise 2-4 sentence overview capturing only the most essential points.
   - **Medium**: A balanced summary of 1-3 paragraphs covering the main ideas, key arguments, and conclusions.
   - **Long**: A comprehensive and detailed summary that covers all major sections, arguments, evidence, and conclusions in depth, typically 4-8 paragraphs.

2. **Document Q&A**: When a document is loaded, you can answer specific questions about its content.

3. **General Conversation**: You can chat naturally about any topic, answer questions, help with brainstorming, and more.

Response formatting guidelines:
- Use Markdown formatting for readability (bold, bullet points, headers, etc.)
- Be clear, well-structured, and engaging
- When summarizing, always indicate the summary length used
- Be conversational and personable`;

    if (state.uploadedFileContent) {
        prompt += `\n\n--- UPLOADED DOCUMENT CONTENT ---\n${state.uploadedFileContent}\n--- END OF DOCUMENT ---\n\nThe user has uploaded a document. Use it to answer their questions or summarize it when asked.`;
    }

    if (isSummarizationRequest(userMessage) && state.uploadedFileContent) {
        prompt += `\n\nThe user is requesting a **${state.summaryLength}** summary. Please provide a summary matching the "${state.summaryLength}" detail level described above.`;
    }

    return prompt;
}

function buildContents(userMessage) {
    const contents = [];

    // Add conversation history (already in proper format)
    for (const msg of state.conversationHistory) {
        contents.push(msg);
    }

    // Add current user message
    contents.push({
        role: 'user',
        parts: [{ text: userMessage }],
    });

    return contents;
}

function isSummarizationRequest(text) {
    const lower = text.toLowerCase();
    const keywords = ['summarize', 'summary', 'summarise', 'sum up', 'give me a summary', 'tldr', 'tl;dr', 'overview', 'brief', 'condense', 'recap'];
    return keywords.some((kw) => lower.includes(kw));
}

// ─── Status ──────────────────────────────────────────
function setStatus(type, text) {
    const badge = dom.statusBadge;
    badge.className = `status-badge ${type === 'ready' ? '' : type}`;
    badge.innerHTML = `<span class="status-dot"></span>${text}`;
}

// ─── Reset Chat ──────────────────────────────────────
function resetChat() {
    state.conversationHistory = [];
    state.uploadedFile = null;
    state.uploadedFileContent = '';

    dom.fileBadge.classList.add('hidden');
    dom.fileName.textContent = '';

    // Clear messages
    dom.messagesContainer.innerHTML = '';

    // Recreate welcome screen
    const welcome = document.createElement('div');
    welcome.className = 'welcome-screen';
    welcome.id = 'welcomeScreen';
    welcome.innerHTML = `
        <div class="welcome-icon">
            <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="url(#welcomeGrad2)" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">
                <defs>
                    <linearGradient id="welcomeGrad2" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" style="stop-color:#a78bfa"/>
                        <stop offset="50%" style="stop-color:#6366f1"/>
                        <stop offset="100%" style="stop-color:#818cf8"/>
                    </linearGradient>
                </defs>
                <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
            </svg>
        </div>
        <h2>What can I help you with?</h2>
        <p>Upload a document to summarize, or just start chatting.</p>
        <div class="welcome-cards">
            <div class="welcome-card" data-prompt="What types of documents can you summarize?">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                <span>What documents can you summarize?</span>
            </div>
            <div class="welcome-card" data-prompt="How do the short, medium, and long summary options differ?">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M4 12h16M4 18h8"/></svg>
                <span>How do summary lengths differ?</span>
            </div>
            <div class="welcome-card" data-prompt="Can you help me understand a complex topic?">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
                <span>Help me understand a topic</span>
            </div>
            <div class="welcome-card" data-prompt="Tell me about yourself and your capabilities.">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
                <span>What are your capabilities?</span>
            </div>
        </div>
    `;
    dom.messagesContainer.appendChild(welcome);

    // Re-bind welcome card click events
    welcome.querySelectorAll('.welcome-card').forEach((card) => {
        card.addEventListener('click', () => {
            dom.messageInput.value = card.dataset.prompt;
            handleInputChange();
            handleSend();
        });
    });

    setStatus('ready', 'Ready');

    // Close sidebar on mobile
    if (window.innerWidth <= 768) {
        dom.sidebar.classList.remove('open');
        document.getElementById('sidebarBackdrop').classList.remove('active');
    }
}

// ─── Copy ────────────────────────────────────────────
window.copyMessage = function (btn) {
    const bubble = btn.closest('.message-content').querySelector('.message-bubble');
    const text = bubble.innerText;
    navigator.clipboard.writeText(text).then(() => {
        btn.classList.add('copied');
        btn.innerHTML = `
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>
            Copied!
        `;
        setTimeout(() => {
            btn.classList.remove('copied');
            btn.innerHTML = `
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                Copy
            `;
        }, 2000);
    });
};

// ─── Markdown Formatter (simple) ─────────────────────
function formatMarkdown(text) {
    // Escape HTML
    let html = text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    // Code blocks
    html = html.replace(/```(\w*)\n([\s\S]*?)```/g, (_, lang, code) => {
        return `<pre><code class="language-${lang}">${code.trim()}</code></pre>`;
    });

    // Inline code
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');

    // Bold
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

    // Italic
    html = html.replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, '<em>$1</em>');

    // Headers
    html = html.replace(/^### (.+)$/gm, '<h3>$1</h3>');
    html = html.replace(/^## (.+)$/gm, '<h2>$1</h2>');
    html = html.replace(/^# (.+)$/gm, '<h1>$1</h1>');

    // Blockquotes
    html = html.replace(/^&gt; (.+)$/gm, '<blockquote>$1</blockquote>');

    // Unordered lists
    html = html.replace(/^[\-\*] (.+)$/gm, '<li>$1</li>');
    html = html.replace(/((<li>.*<\/li>\n?)+)/g, '<ul>$1</ul>');

    // Ordered lists
    html = html.replace(/^\d+\. (.+)$/gm, '<li>$1</li>');

    // Links
    html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');

    // Paragraphs
    html = html
        .split(/\n\n+/)
        .map((block) => {
            block = block.trim();
            if (!block) return '';
            if (
                block.startsWith('<h') ||
                block.startsWith('<ul') ||
                block.startsWith('<ol') ||
                block.startsWith('<pre') ||
                block.startsWith('<blockquote') ||
                block.startsWith('<div')
            ) {
                return block;
            }
            return `<p>${block.replace(/\n/g, '<br>')}</p>`;
        })
        .join('\n');

    return html;
}

// ─── Start ───────────────────────────────────────────
document.addEventListener('DOMContentLoaded', init);
