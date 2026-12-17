import type { ReviewShortcuts } from "./review-shortcuts";

export const REVIEW_SETTINGS_REQUEST = "TUBITLE_REVIEW_SETTINGS";
export const REVIEW_SETTINGS_RESPONSE = "TUBITLE_REVIEW_SETTINGS_RESPONSE";

export interface ReviewSettings {
  shortcuts: ReviewShortcuts;
  dictionaryUrl: string | null;
}

export const REVIEW_WORD = "TUBITLE_REVIEW_WORD";
export const REVIEW_DICTIONARY_HEIGHT = "TUBITLE_REVIEW_DICTIONARY_HEIGHT";
export const REVIEW_PLAYER_READY = "TUBITLE_REVIEW_PLAYER_READY";
export const REVIEW_PLAYER_ENABLE = "TUBITLE_REVIEW_PLAYER_ENABLE";
export const REVIEW_PLAYER_ACTION = "TUBITLE_REVIEW_PLAYER_ACTION";
