<script setup lang="ts">
import { ref, nextTick, onMounted, onUnmounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAgentSocket } from '@/composables/useAgentSocket';
import { executeAgent } from '@/api/client';

interface ChatMessage {
  id: string;
  role: 'user' | 'agent' | 'system' | 'error';
  content: string;
  timestamp: number;
}

const route = useRoute();
const router = useRouter();
const projectId = route.params.id as string;
const { socket, connected } = useAgentSocket();

const messages = ref<ChatMessage[]>([]);
const inputText = ref('');
const isRunning = ref(false);
const currentSessionId = ref<string | null>(null);
const messagesContainer = ref<HTMLElement | null>(null);

function addMessage(role: ChatMessage['role'], content: string): void {
  messages.value.push({ id: crypto.randomUUID(), role, content, timestamp: Date.now() });
  scrollToBottom();
}

function scrollToBottom(): void {
  nextTick(() => {
    if (messagesContainer.value) messagesContainer.value.scrollTop = messagesContainer.value.scrollHeight;
  });
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

async function handleSubmit(): Promise<void> {
  const text = inputText.value.trim();
  if (!text || isRunning.value) return;
  inputText.value = '';
  addMessage('user', text);
  isRunning.value = true;
  try {
    const result = await executeAgent(projectId, text);
    currentSessionId.value = result.sessionId;
  } catch (err) {
    addMessage('error', `启动失败: ${err instanceof Error ? err.message : String(err)}`);
    isRunning.value = false;
  }
}

function handleKeydown(e: KeyboardEvent): void {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSubmit(); }
}

function onAgentStart(data: { sessionId: string; projectId: string }) {
  if (data.projectId !== projectId) return;
  currentSessionId.value = data.sessionId;
  addMessage('system', `Agent 会话已启动`);
}

function onAgentThinking(data: { sessionId: string; phase: string }) {
  if (data.sessionId !== currentSessionId.value) return;
  addMessage('system', `正在思考... (${data.phase})`);
}

function onAgentDecision(data: { sessionId: string; intent: string; confidence: number; taskCount: number; needsClarification: boolean; clarificationQuestion: string | null }) {
  if (data.sessionId !== currentSessionId.value) return;
  if (data.needsClarification && data.clarificationQuestion) {
    addMessage('agent', data.clarificationQuestion);
    isRunning.value = false;
    return;
  }
  addMessage('agent', `意图: ${data.intent} (${Math.round(data.confidence * 100)}%)\n计划执行 ${data.taskCount} 个任务`);
}

function onAgentExecuting(data: { sessionId: string; taskType: string; description: string }) {
  if (data.sessionId !== currentSessionId.value) return;
  addMessage('system', `执行 ${data.taskType}: ${data.description}`);
}

function onAgentResult(data: { sessionId: string; taskId: string; approved: boolean; outputPreview: string }) {
  if (data.sessionId !== currentSessionId.value) return;
  addMessage('agent', `${data.approved ? '✅ 通过' : '❌ 未通过'}\n${data.outputPreview}`);
}

function onAgentSupervision(data: { sessionId: string; taskId: string; verdict: string; score: number; summary: string }) {
  if (data.sessionId !== currentSessionId.value) return;
  addMessage('system', `监督 [${data.verdict}] 评分: ${data.score}\n${data.summary}`);
}

function onAgentReviewCreated(data: { sessionId: string; taskId: string; runId: string; summary: string }) {
  if (data.sessionId !== currentSessionId.value) return;
  addMessage('system', `需要人工复核：${data.summary}\n完整结果已保存到任务房间。`);
}

function onAgentDone(data: { sessionId: string; success: boolean; error?: string }) {
  if (data.sessionId !== currentSessionId.value) return;
  addMessage('system', data.success ? '✅ Agent 执行完成' : `❌ Agent 执行失败: ${data.error}`);
  isRunning.value = false;
  currentSessionId.value = null;
}

function onAgentError(data: { sessionId: string; error: string }) {
  if (data.sessionId !== currentSessionId.value) return;
  addMessage('error', data.error);
  isRunning.value = false;
  currentSessionId.value = null;
}

onMounted(() => {
  socket.on('agent:start', onAgentStart);
  socket.on('agent:thinking', onAgentThinking);
  socket.on('agent:decision', onAgentDecision);
  socket.on('agent:executing', onAgentExecuting);
  socket.on('agent:result', onAgentResult);
  socket.on('agent:supervision', onAgentSupervision);
  socket.on('agent:review-created', onAgentReviewCreated);
  socket.on('agent:done', onAgentDone);
  socket.on('agent:error', onAgentError);
});

onUnmounted(() => {
  socket.off('agent:start', onAgentStart);
  socket.off('agent:thinking', onAgentThinking);
  socket.off('agent:decision', onAgentDecision);
  socket.off('agent:executing', onAgentExecuting);
  socket.off('agent:result', onAgentResult);
  socket.off('agent:supervision', onAgentSupervision);
  socket.off('agent:review-created', onAgentReviewCreated);
  socket.off('agent:done', onAgentDone);
  socket.off('agent:error', onAgentError);
});
</script>

<template>
  <div class="agent-wrapper">
    <!-- Connection Status -->
    <div class="agent-status">
      <div>
        <span class="page-kicker">Agent Console</span>
        <h1 class="agent-title">生产助理</h1>
      </div>
      <span class="connection" :class="{ online: connected }">
        <span class="connection-dot"></span>
        {{ connected ? '已连接' : '断开' }}
      </span>
    </div>

    <!-- Messages -->
    <div ref="messagesContainer" class="messages">
      <div v-if="messages.length === 0" class="empty">
        <div class="empty-icon">AI</div>
        <h3>向 Agent 发送指令</h3>
        <p>例如："请将第一集剧本拆解为分镜"</p>
      </div>

      <div v-for="msg in messages" :key="msg.id" class="msg" :class="[`msg--${msg.role}`]">
        <div class="msg-header">
          <span class="msg-role">
            {{ msg.role === 'user' ? 'YOU' : msg.role === 'agent' ? 'AGENT' : msg.role === 'error' ? 'ERROR' : 'SYSTEM' }}
          </span>
          <span class="msg-time">{{ formatTime(msg.timestamp) }}</span>
        </div>
        <div class="msg-content">{{ msg.content }}</div>
      </div>

    </div>

    <!-- Input -->
    <form class="input-bar" @submit.prevent="handleSubmit">
      <textarea
        v-model="inputText"
        class="input"
        placeholder="输入指令... (Enter 发送, Shift+Enter 换行)"
        rows="1"
        :disabled="isRunning"
        @keydown="handleKeydown"
      />
      <button type="submit" class="btn btn--primary" :disabled="isRunning || !inputText.trim()">
        {{ isRunning ? '执行中' : '发送' }}
      </button>
    </form>
  </div>
</template>

<style scoped>
.agent-wrapper {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background:
    linear-gradient(90deg, rgba(255,255,255,0.018) 1px, transparent 1px),
    linear-gradient(180deg, rgba(255,255,255,0.014) 1px, transparent 1px);
  background-size: 40px 40px;
}

.agent-status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--sp-5) var(--sp-6);
  background: rgba(18, 21, 28, 0.78);
  border-bottom: 1px solid var(--border);
  flex-shrink: 0;
}

.agent-title {
  margin-top: 2px;
  font-size: 22px;
  line-height: 1.2;
}

.connection {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  padding: var(--sp-2) var(--sp-3);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: rgba(8, 10, 14, 0.28);
  font-size: 12px;
  color: var(--text-muted);
}
.connection.online { color: var(--success); }
.connection-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--text-muted);
}
.connection.online .connection-dot { background: var(--success); }

.messages {
  flex: 1;
  overflow-y: auto;
  padding: var(--sp-8);
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
}

.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  text-align: center;
  gap: var(--sp-3);
}
.empty-icon {
  display: grid;
  place-items: center;
  width: 68px;
  height: 68px;
  border: 1px solid var(--border-accent);
  border-radius: var(--radius-md);
  background: var(--accent-subtle);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 20px;
  font-weight: 800;
}
.empty h3 { font-size: 18px; font-weight: 600; color: var(--text-primary); }
.empty p { color: var(--text-muted); font-size: 14px; }

.msg {
  max-width: 85%;
  padding: var(--sp-4);
  border-radius: var(--radius-md);
  line-height: 1.6;
  font-size: 13px;
  white-space: pre-wrap;
  word-break: break-word;
}

.msg--user {
  align-self: flex-end;
  background: linear-gradient(180deg, #ffd06f, var(--accent));
  color: var(--text-inverse);
  border-bottom-right-radius: var(--radius-sm);
}
.msg--user .msg-role { color: rgba(0,0,0,0.5); }
.msg--user .msg-time { color: rgba(0,0,0,0.4); }

.msg--agent {
  align-self: flex-start;
  background: linear-gradient(180deg, rgba(31, 37, 49, 0.96), rgba(18, 21, 28, 0.98));
  border: 1px solid var(--border);
  border-bottom-left-radius: var(--radius-sm);
}

.msg--system {
  align-self: flex-start;
  background: rgba(18, 21, 28, 0.68);
  color: var(--text-secondary);
  font-size: 12px;
  font-style: italic;
  border: 1px solid var(--border-subtle);
}

.msg--error {
  align-self: flex-start;
  background: rgba(196, 92, 92, 0.1);
  border: 1px solid rgba(196, 92, 92, 0.3);
  color: var(--error);
}

.msg-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--sp-1);
}
.msg-role { font-size: 11px; font-weight: 600; }
.msg-time { font-size: 10px; color: var(--text-muted); }

.input-bar {
  display: flex;
  gap: var(--sp-3);
  padding: var(--sp-5) var(--sp-6);
  border-top: 1px solid var(--border);
  background: rgba(18, 21, 28, 0.92);
  flex-shrink: 0;
}
.input-bar .input {
  flex: 1;
  resize: none;
  min-height: 40px;
  max-height: 120px;
}

@media (max-width: 720px) {
  .agent-status,
  .input-bar {
    align-items: stretch;
    flex-direction: column;
  }

  .messages {
    padding: var(--sp-4);
  }

  .msg {
    max-width: 100%;
  }
}
</style>
