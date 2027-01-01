import type { CallAnswer } from '../../embeddable/admission/admitAndExecute';
import { answerPayload } from '../answer';

/**
 * A tool's answer as a script gets it: its data always in
 * `structuredContent.answer.data`, so a script reads every tool one way. A
 * tool that gives a structured answer keeps it. For any other, `data` is the
 * JSON its text holds, or `{ text }`, with kind `unstructured`: the tool made
 * no structured answer itself. A failure stays as it is.
 */
export function withAnswerData(answer: CallAnswer): CallAnswer {
  if (answer.isError === true || answer.structuredContent !== undefined)
    return answer;
  const payload = answerPayload({ isError: false, content: answer.content });
  const data =
    typeof payload === 'object' && payload !== null
      ? payload
      : { text: answer.content.map((part) => part.text).join('\n') };
  return {
    ...answer,
    structuredContent: { answer: { kind: 'unstructured', data } },
  };
}
