import {LABELS, messageText, type PromptModel, type ResponseIssue} from './prompt-logic';

export const promptPath=(path:number[])=>path.length?path.join('.'):'root';

export function issueContext(prompt:PromptModel,issue:ResponseIssue,table:any) {
  let choice=prompt;
  for(const index of issue.path)choice=choice?.options?.[index];
  const title=messageText(choice?.title,table)||'This choice';
  const [kind,key]=issue.field.split('.');
  return key?`${title} · ${LABELS[key]??key}`:kind==='payment'?`${title} · Payment`:title;
}

/** Focus an existing control; never select, submit, reset a draft or change indices. */
export function focusIssue(form:HTMLFormElement|null,issue:ResponseIssue) {
  if(!form)return;
  const group=[...form.querySelectorAll<HTMLElement>('[data-prompt-path]')].find(node=>node.dataset.promptPath===promptPath(issue.path));
  if(!group||group.matches(':disabled'))return;
  const field=[...group.querySelectorAll<HTMLElement>('[data-validation-field]')].find(node=>node.dataset.validationField===issue.field&&node.closest('[data-prompt-path]')===group)??group;
  const direct=field.matches('input:not(:disabled),select:not(:disabled),button:not(:disabled)')?field:null;
  const money=issue.field==='payment'?field.querySelector<HTMLElement>('[data-validation-field="payment.megacredits"]:not(:disabled)'):null;
  const control=direct??money??field.querySelector<HTMLElement>('input[type="number"]:not(:disabled),input[type="radio"]:not(:disabled),input[type="checkbox"]:not(:disabled),select:not(:disabled),button:not(:disabled)')??group;
  control.focus();
}
