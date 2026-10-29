import type { Difficulty } from '@pocketcode/shared/api';
import type { MessageKey } from '../../i18n';

export const DIFFICULTY_LABEL: Record<Difficulty, MessageKey> = {
  easy: 'problems.easy',
  medium: 'problems.medium',
  hard: 'problems.hard',
};

export const DIFFICULTY_CLASS: Record<Difficulty, string> = {
  easy: 'text-ok',
  medium: 'text-accent',
  hard: 'text-danger',
};
