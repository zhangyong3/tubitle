import type { ReviewShortcuts } from "./review-shortcuts";
import type { ProficiencyLevel } from "./types";

export const REVIEW_SETTINGS_REQUEST = "TUBITLE_REVIEW_SETTINGS";
export const REVIEW_SETTINGS_RESPONSE = "TUBITLE_REVIEW_SETTINGS_RESPONSE";

export interface ReviewSettings {
  shortcuts: ReviewShortcuts;
  dictionaryUrl: string | null;
}

export const PROFILE_LANGUAGE_REQUEST = "TUBITLE_PROFILE_LANGUAGE_REQUEST";
export const PROFILE_LANGUAGE_RESPONSE = "TUBITLE_PROFILE_LANGUAGE_RESPONSE";
export const PROFILE_LANGUAGE_UPDATED = "TUBITLE_PROFILE_LANGUAGE_UPDATED";
export const OPEN_LANGUAGE_SETTINGS_REQUEST = "TUBITLE_OPEN_LANGUAGE_SETTINGS";
export const OPEN_LANGUAGE_SETTINGS_RESPONSE = "TUBITLE_OPEN_LANGUAGE_SETTINGS_RESPONSE";

export const TOOL_DICTIONARY_STATE_REQUEST = "TUBITLE_TOOL_DICTIONARY_STATE_REQUEST";
export const TOOL_DICTIONARY_STATE_RESPONSE = "TUBITLE_TOOL_DICTIONARY_STATE_RESPONSE";
export const OPEN_DICTIONARY_SETTINGS_REQUEST = "TUBITLE_OPEN_DICTIONARY_SETTINGS";
export const OPEN_DICTIONARY_SETTINGS_RESPONSE = "TUBITLE_OPEN_DICTIONARY_SETTINGS_RESPONSE";
export const TOOL_EXTRA_DICTIONARY_LOOKUP = "TUBITLE_TOOL_EXTRA_DICTIONARY_LOOKUP";
export const TOOL_EXTRA_DICTIONARY_RESULT = "TUBITLE_TOOL_EXTRA_DICTIONARY_RESULT";

export type ToolExtraDictionaryProvider = "bing" | "youdao";

export interface ToolCustomDictionaryLink {
  id: string;
  name: string;
  url: string;
}

export interface ToolDictionaryState {
  offlineConfigured: boolean;
  offlineName?: string;
  dictionaryUrl: string | null;
  extraBridgeUrl: string;
  extraProviders: ToolExtraDictionaryProvider[];
  customDictionaries: ToolCustomDictionaryLink[];
}

export interface ProfileLanguageSettings {
  learningLanguage: string;
  targetLanguage: string;
  proficiencyLevel: ProficiencyLevel;
}

export const REVIEW_WORD = "TUBITLE_REVIEW_WORD";
export const REVIEW_DICTIONARY_HEIGHT = "TUBITLE_REVIEW_DICTIONARY_HEIGHT";
export const REVIEW_PLAYER_READY = "TUBITLE_REVIEW_PLAYER_READY";
export const REVIEW_PLAYER_ENABLE = "TUBITLE_REVIEW_PLAYER_ENABLE";
export const REVIEW_PLAYER_ACTION = "TUBITLE_REVIEW_PLAYER_ACTION";
