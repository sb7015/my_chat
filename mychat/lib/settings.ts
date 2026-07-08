'use client';

import type { Settings } from './types';

const KEY = 'mychat.settings.v1';

export const defaultSettings: Settings = {
  provider: 'anthropic',
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  models: [],
  model: '',
  effort: 'standard',
};

export function loadSettings(): Settings {
  if (typeof window === 'undefined') return { ...defaultSettings };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...defaultSettings };
    const parsed = JSON.parse(raw);
    return { ...defaultSettings, ...parsed };
  } catch {
    return { ...defaultSettings };
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch (e) {
    console.error('Failed to save settings', e);
  }
}
