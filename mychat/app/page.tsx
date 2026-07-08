'use client';

import { useEffect, useRef, useState } from 'react';
import ArtifactPanel from '@/components/ArtifactPanel';
import ChatPane from '@/components/ChatPane';
import SettingsModal from '@/components/SettingsModal';
import Sidebar from '@/components/Sidebar';
import UsageView from '@/components/UsageView';
import { completeOnce, streamChat } from '@/lib/chatApi';
import { addUsage, db, uid } from '@/lib/db';
import { buildSummaryPrompt, SUMMARIZER_SYSTEM, SYSTEM_PROMPT } from '@/lib/prompt';
import { buildHistoryBlock, detectHistoryIntent, extractKeywords, searchHistory } from '@/lib/retrieval';
import { defaultSettings, loadSettings, saveSettings } from '@/lib/settings';
import { compactLimit, estimateMessages, estimateTokens, KEEP_LAST } from '@/lib/tokens';
import type { ChatPayloadMessage, DocSpec, Settings } from '@/lib/types';

export default function Page() {
  const [mounted, setMounted] = useState(false);
  const [settings, setSettingsState] = useState<Settings>(defaultSettings);
  const settingsRef = useRef<Settings>(defaultSettings);
  const [view, setView] = useState<'chat' | 'usage'>('chat');
  const [chatId, setChatId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [artifact, setArtifact] = useState<DocSpec | null>(null);
  const [streamingText, setStreamingText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const s = loadSettings();
    settingsRef.current = s;
    setSettingsState(s);
    setMounted(true);
  }, []);

  function updateSettings(s: Settings) {
    settingsRef.current = s;
    setSettingsState(s);
    saveSettings(s);
  }

  const busy = streamingText !== null;

  async function nextOrder(id: string): Promise<number> {
    return db().messages.where('chatId').equals(id).count();
  }

  async function runAssistant(id: string, webSearch: boolean) {
    const s = settingsRef.current;
    setError(null);
    if (!s.apiKey || !s.model) {
      setError('Add an API key and select a model in Settings to start chatting.');
      setSettingsOpen(true);
      return;
    }

    const chat = await db().chats.get(id);
    const all = await db().messages.where('chatId').equals(id).sortBy('order');
    let upto = chat?.summaryUpto ?? 0;
    let summary = chat?.summary ?? '';
    let live = all.filter((m) => m.order >= upto);
    const sysOf = (sum: string) =>
      SYSTEM_PROMPT + (sum ? `\n\n[Summary of earlier conversation]\n${sum}` : '');
    let system = sysOf(summary);
    if (webSearch && s.provider === 'anthropic') {
      system +=
        '\n\nWeb search is enabled for this request. Use it when the answer needs current information, and cite your sources.';
    }

    // In-chat history retrieval: "find the chat where we discussed X"
    const lastUser = [...all].reverse().find((m) => m.role === 'user');
    if (lastUser && detectHistoryIntent(lastUser.content)) {
      try {
        const hits = await searchHistory(extractKeywords(lastUser.content), id);
        system += '\n\n' + (await buildHistoryBlock(hits));
      } catch {
        /* retrieval failure must never block the chat */
      }
    }

    // ---- Auto-compaction: summarize older messages when over threshold ----
    const limit = compactLimit(s.model);
    if (estimateMessages(live, system) > limit && live.length > KEEP_LAST + 1) {
      try {
        const toSum = live.slice(0, live.length - KEEP_LAST);
        const prompt = buildSummaryPrompt(summary, toSum);
        const r = await completeOnce({
          settings: { ...s, effort: 'standard' },
          system: SUMMARIZER_SYSTEM,
          messages: [{ role: 'user', content: prompt }],
          maxTokens: 1200,
        });
        if (r.text.trim()) {
          summary = r.text.trim();
          upto = toSum[toSum.length - 1].order + 1;
          await db().chats.update(id, { summary, summaryUpto: upto });
          await addUsage(
            id,
            s.model,
            r.input ?? estimateTokens(prompt),
            r.output ?? estimateTokens(summary),
            'summary'
          );
          live = all.filter((m) => m.order >= upto);
          system = sysOf(summary);
        }
      } catch {
        // Compaction failed — proceed with full history rather than blocking the user.
      }
    }

    const msgs: ChatPayloadMessage[] = live.map((m) => ({ role: m.role, content: m.content }));

    const ac = new AbortController();
    abortRef.current = ac;
    setStreamingText('');
    let acc = '';
    let usage: { input: number | null; output: number | null } = { input: null, output: null };
    const cites: { url: string; title: string }[] = [];

    try {
      await streamChat(
        { settings: s, system, messages: msgs, maxTokens: 8000, signal: ac.signal, webSearch },
        {
          onDelta: (t) => {
            acc += t;
            setStreamingText(acc);
          },
          onUsage: (input, output) => {
            usage = { input, output };
          },
          onStatus: (t) => {
            if (!acc) setStreamingText(`*${t}*`);
          },
          onCite: (url, title) => {
            if (!cites.some((c) => c.url === url)) cites.push({ url, title });
          },
        }
      );
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) {
        setError(e instanceof Error ? e.message : 'Request failed');
      }
    } finally {
      abortRef.current = null;
      if (acc && cites.length) {
        acc +=
          '\n\n**Sources:**\n' +
          cites
            .slice(0, 8)
            .map((c) => `- [${c.title}](${c.url})`)
            .join('\n');
      }
      if (acc) {
        try {
          const order = await nextOrder(id);
          await db().messages.add({
            id: uid(),
            chatId: id,
            role: 'assistant',
            content: acc,
            createdAt: Date.now(),
            order,
          });
          await db().chats.update(id, { updatedAt: Date.now() });
          await addUsage(
            id,
            s.model,
            usage.input ?? estimateMessages(msgs, system),
            usage.output ?? estimateTokens(acc),
            'chat'
          );
        } catch (e) {
          console.error('Failed to persist assistant message', e);
        }
      }
      setStreamingText(null);
    }
  }

  async function handleSend(text: string, webSearch: boolean) {
    if (busy) return;
    setError(null);
    let id = chatId;
    try {
      if (!id) {
        id = uid();
        const now = Date.now();
        await db().chats.add({
          id,
          title: text.slice(0, 60) || 'New chat',
          createdAt: now,
          updatedAt: now,
          summary: '',
          summaryUpto: 0,
        });
        setChatId(id);
        setView('chat');
      }
      const order = await nextOrder(id);
      await db().messages.add({
        id: uid(),
        chatId: id,
        role: 'user',
        content: text,
        createdAt: Date.now(),
        order,
      });
      await db().chats.update(id, { updatedAt: Date.now() });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save message');
      return;
    }
    await runAssistant(id, webSearch);
  }

  function handleStop() {
    abortRef.current?.abort();
  }

  /** Summarize another chat and insert the summary into the current chat. */
  async function handleSummarizeChat(sourceId: string) {
    if (busy) return;
    const s = settingsRef.current;
    setError(null);
    if (!s.apiKey || !s.model) {
      setError('Add an API key and select a model in Settings first.');
      setSettingsOpen(true);
      return;
    }
    const source = await db().chats.get(sourceId);
    const srcMsgs = await db().messages.where('chatId').equals(sourceId).sortBy('order');
    if (!source || srcMsgs.length === 0) {
      setError('That chat has no messages to summarize.');
      return;
    }

    // Ensure a target chat exists (never summarize a chat into itself).
    let targetId = chatId && chatId !== sourceId ? chatId : null;
    if (!targetId) {
      targetId = uid();
      const now = Date.now();
      await db().chats.add({
        id: targetId,
        title: `Notes from: ${source.title}`.slice(0, 60),
        createdAt: now,
        updatedAt: now,
        summary: '',
        summaryUpto: 0,
      });
      setChatId(targetId);
    }
    setView('chat');
    setStreamingText(`Summarizing “${source.title}”…`);

    try {
      const prompt = buildSummaryPrompt(
        source.summary || '',
        srcMsgs.map((m) => ({ role: m.role, content: m.content }))
      );
      const r = await completeOnce({
        settings: { ...s, effort: 'standard' },
        system: SUMMARIZER_SYSTEM,
        messages: [{ role: 'user', content: prompt }],
        maxTokens: 1200,
      });
      const summaryText = r.text.trim();
      if (!summaryText) throw new Error('Model returned an empty summary.');
      const order = await nextOrder(targetId);
      await db().messages.add({
        id: uid(),
        chatId: targetId,
        role: 'assistant',
        content: `**Summary of “${source.title}”:**\n\n${summaryText}`,
        createdAt: Date.now(),
        order,
      });
      await db().chats.update(targetId, { updatedAt: Date.now() });
      await addUsage(
        targetId,
        s.model,
        r.input ?? estimateTokens(prompt),
        r.output ?? estimateTokens(summaryText),
        'summary'
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Summarization failed');
    } finally {
      setStreamingText(null);
    }
  }

  async function handleDeleteChat(id: string) {
    if (!confirm('Delete this chat? Usage records are kept.')) return;
    await db().messages.where('chatId').equals(id).delete();
    await db().chats.delete(id);
    if (chatId === id) setChatId(null);
  }

  if (!mounted) {
    return <div className="h-screen bg-paper" />;
  }

  return (
    <div className="flex h-screen overflow-hidden bg-paper text-ink">
      <Sidebar
        view={view}
        chatId={chatId}
        settings={settings}
        busy={busy}
        onNewChat={() => {
          setChatId(null);
          setView('chat');
          setError(null);
        }}
        onSelectChat={(id) => {
          setChatId(id);
          setView('chat');
          setError(null);
        }}
        onDeleteChat={handleDeleteChat}
        onShowUsage={() => setView('usage')}
        onModelChange={(m) => updateSettings({ ...settingsRef.current, model: m })}
        onEffortChange={(e) => updateSettings({ ...settingsRef.current, effort: e })}
        onOpenSettings={() => setSettingsOpen(true)}
        onSummarizeChat={handleSummarizeChat}
      />

      <main className="relative flex min-w-0 flex-1">
        {view === 'usage' ? (
          <UsageView />
        ) : (
          <ChatPane
            chatId={chatId}
            model={settings.model}
            busy={busy}
            streamingText={streamingText}
            error={error}
            onSend={handleSend}
            onStop={handleStop}
            onOpenArtifact={setArtifact}
          />
        )}
        {artifact && <ArtifactPanel spec={artifact} onClose={() => setArtifact(null)} />}
      </main>

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onSave={(s) => {
            updateSettings(s);
            setSettingsOpen(false);
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}
