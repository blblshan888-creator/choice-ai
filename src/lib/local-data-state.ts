import type { AppState } from './types';

/** Same scope as the original web clearHistory, not a full local-data reset. */
export function clearChoiceHistory(state: AppState): AppState {
  return {
    ...state,
    sessions: [], recommendationSnapshots: [], choices: [], schedules: [],
    arrangements: [], feedback: [], events: [], lastFeedbackPromptAt: null,
  };
}
