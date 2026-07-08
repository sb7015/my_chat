'use client';

import { Download, Loader2, Lock, RefreshCw, Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { fetchModels } from '@/lib/chatApi';
import { db } from '@/lib/db';
import type { Chat, Message, Provider, Settings, UsageRecord } from '@/lib/types';

interface Props {
  settings: Settings;
  onSave: (s: Settings) => void;
  onClose: () => void;
}

interface BackupFile {
  app: string;
  version: number;
  exportedAt: string;
  chats: Chat[];
  messages: Message[];
  usage: UsageRecord[];
}

export default function SettingsModal({ settings, onSave, onClose }: Props) {
  const [draft, setDraft] = useState<Settings>({ ...settings });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function set<K extends keyof Settings>(k: K, v: Settings[K]) {
    setDraft((d) => ({ ...d, [k]: v }));
  }

  async function handleFetchModels() {
    setError(null);
    setNotice(null);
    if (!draft.apiKey.trim()) {
      setError('Enter an API key first.');
      return;
    }
    setLoading(true);
    try {
      const models = await fetchModels(draft);
      setDraft((d) => ({
        ...d,
        models,
        model: models.includes(d.model) ? d.model : models[0] || '',
      }));
      setNotice(`Loaded ${models.length} models.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to fetch models');
    } finally {
      setLoading(false);
    }
  }

  async function handleExport() {
    setError(null);
    try {
      const [chats, messages, usage] = await Promise.all([
        db().chats.toArray(),
        db().messages.toArray(),
        db().usage.toArray(),
      ]);
      const backup: BackupFile = {
        app: 'mychat',
        version: 1,
        exportedAt: new Date().toISOString(),
        chats,
        messages,
        usage,
      };
      const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `mychat_backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      setNotice('Backup downloaded. Your API key is NOT included.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Export failed');
    }
  }

  async function handleImport(file: File) {
    setError(null);
    setNotice(null);
    try {
      const j = JSON.parse(await file.text()) as BackupFile;
      if (j.app !== 'mychat' || !Array.isArray(j.chats)) throw new Error('Not a MyChat backup file.');
      await db().transaction('rw', db().chats, db().messages, db().usage, async () => {
        await db().chats.bulkPut(j.chats || []);
        await db().messages.bulkPut(j.messages || []);
        await db().usage.bulkPut(j.usage || []);
      });
      setNotice(`Imported ${j.chats.length} chats, ${(j.messages || []).length} messages.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Import failed');
    }
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-4"
      onMouseDown={(e) => {
        // Close only when the press STARTS on the backdrop — dragging a text
        // selection out of an input must not close the modal.
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[90vh] w-[420px] max-w-full overflow-y-auto rounded-2xl bg-paper p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <span className="text-[15px] font-medium">Settings</span>
          <button onClick={onClose} aria-label="Close" className="text-soft hover:text-ink">
            <X size={18} />
          </button>
        </div>

        <label className="text-xs text-soft">Provider</label>
        <select
          className="mb-3 mt-1 w-full rounded-lg border border-line bg-white px-2.5 py-2 text-sm outline-none focus:border-clay"
          value={draft.provider}
          onChange={(e) => set('provider', e.target.value as Provider)}
        >
          <option value="anthropic">Anthropic</option>
          <option value="openai">OpenAI-compatible (base URL)</option>
        </select>

        {draft.provider === 'openai' && (
          <>
            <label className="text-xs text-soft">Base URL</label>
            <input
              className="mt-1 w-full rounded-lg border border-line bg-white px-2.5 py-2 text-sm outline-none focus:border-clay"
              value={draft.baseUrl}
              placeholder="https://api.openai.com/v1"
              onChange={(e) => set('baseUrl', e.target.value)}
            />
            <div className="mb-3 mt-1 text-[11px] text-soft">
              OpenAI: https://api.openai.com/v1 · OpenCode Zen: https://opencode.ai/zen/v1 ·
              OpenRouter: https://openrouter.ai/api/v1
            </div>
          </>
        )}

        <label className="text-xs text-soft">API key</label>
        <input
          type="password"
          className="mt-1 w-full rounded-lg border border-line bg-white px-2.5 py-2 text-sm outline-none focus:border-clay"
          value={draft.apiKey}
          placeholder="sk-…"
          autoComplete="off"
          onChange={(e) => set('apiKey', e.target.value)}
        />
        <div className="mb-3 mt-1 flex items-start gap-1 text-[11px] text-soft">
          <Lock size={11} className="mt-0.5 shrink-0" />
          Stored in this browser only. Sent with each request to your own deployment — never saved on
          the server.
        </div>

        <button
          onClick={handleFetchModels}
          disabled={loading}
          className="mb-3 flex w-full items-center justify-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-sm hover:border-clay disabled:opacity-50"
        >
          {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          Fetch available models
        </button>

        {draft.models.length > 0 && (
          <div className="mb-3 max-h-44 overflow-y-auto rounded-lg border border-line bg-white">
            {draft.models.map((m) => (
              <button
                key={m}
                onClick={() => set('model', m)}
                className={`block w-full truncate px-3 py-2 text-left text-[13px] ${
                  draft.model === m
                    ? 'bg-clay/10 font-medium text-clay'
                    : 'text-ink/80 hover:bg-panel'
                }`}
                title={m}
              >
                {m}
              </button>
            ))}
          </div>
        )}

        {error && (
          <div className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">{error}</div>
        )}
        {notice && (
          <div className="mb-3 rounded-lg bg-green-50 px-3 py-2 text-xs text-green-800">{notice}</div>
        )}

        <div className="mb-4 flex gap-2">
          <button
            onClick={handleExport}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-line bg-white px-3 py-2 text-xs hover:border-clay"
          >
            <Download size={13} /> Export backup
          </button>
          <button
            onClick={() => fileRef.current?.click()}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-line bg-white px-3 py-2 text-xs hover:border-clay"
          >
            <Upload size={13} /> Import backup
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleImport(f);
              e.target.value = '';
            }}
          />
        </div>

        <button
          onClick={() => onSave(draft)}
          className="w-full rounded-lg bg-ink px-3 py-2.5 text-sm font-medium text-paper hover:bg-black"
        >
          Save
        </button>
      </div>
    </div>
  );
}
