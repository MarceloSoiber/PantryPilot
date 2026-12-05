import { formatResponse, isSensitive } from '../answer/format-response.js';
import { answerSystemPrompt, createAnswerPrompt, type AnswerPromptInput } from '../prompts/answer.js';

export interface TextLlmClient {
  generateText(input: { system: string; prompt: string }): Promise<string>;
}

export function createAnswerNode({ llmClient }: { llmClient: TextLlmClient }) {
  return async (state: AnswerPromptInput): Promise<{ answer: string }> => {
    // Avoid sending sensitive requests to the model or generating unsupported answers.
    const canGenerate = !isSensitive(state.question) && state.documents.length > 0;
    const answer = canGenerate
      ? await llmClient.generateText({ system: answerSystemPrompt, prompt: createAnswerPrompt(state) })
      : '';
    return { answer: formatResponse(state.question, answer, state.documents, state.sufficient && state.documents.length > 0) };
  };
}
