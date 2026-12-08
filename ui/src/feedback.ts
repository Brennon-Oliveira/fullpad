/** O formulário público de bugs e sugestões, com os campos preenchidos pelo link. */
const FORM = "https://docs.google.com/forms/d/e/1FAIpQLSeOwdlN9rXvWlPCS7OOQRU7ji6rF0o9IgsQ24TodXK37SD4_A/viewform";
const FIELD_TYPE = "entry.1038613989"; // "Tipo"
const FIELD_VERSION = "entry.50479888"; // "Versão ou dispositivo"

/** O texto tem de ser igual ao da opção no formulário, senão ela não vem marcada. */
export type FeedbackType = "Bug" | "Sugestão de recurso";

/** Só a versão e o `userAgent` vão no link: nada das notas nem dos arquivos. */
export function feedbackUrl(type: FeedbackType, version: string, userAgent: string): string {
  const app = version ? `fullpad ${version}` : "fullpad";
  const params = new URLSearchParams({ usp: "pp_url", [FIELD_TYPE]: type, [FIELD_VERSION]: `${app} · ${userAgent}` });
  return `${FORM}?${params}`;
}
