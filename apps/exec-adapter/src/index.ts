// Stage 3: BullMQ consumer that talks to Judge0 on the isolated exec VM (Blueprint §10).
import type { LanguageId } from '@pocketcode/shared';

export interface ExecutionProvider {
  submitRun(input: { languageId: LanguageId; source: string; stdin: string }): Promise<string>;
  getResult(token: string): Promise<unknown>;
  health(): Promise<boolean>;
}
