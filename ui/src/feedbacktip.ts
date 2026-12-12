/** O destaque do botão "Bug ou sugestão", mostrado uma única vez. */
const KEY = "fullpad.feedbackTip";

/**
 * Escurece a janela em volta de `target` e explica para que ele serve. Conta como visto ao
 * aparecer; fecha com "Entendi", Esc ou um clique em qualquer lugar. Clicar no próprio botão
 * (a área destacada) fecha e chama o botão. A promessa termina quando o destaque fecha (na hora, se já
 * foi visto), para quem vem depois, como as novidades, esperar a vez.
 */
export function showFeedbackTip(target: HTMLElement): Promise<void> {
  if (localStorage.getItem(KEY)) return Promise.resolve();
  localStorage.setItem(KEY, "1");
  let finished!: () => void;
  const closed = new Promise<void>((r) => (finished = r));

  const layer = document.createElement("div");
  layer.className = "tip-layer";
  const spot = document.createElement("div");
  spot.className = "tip-spot";
  const card = document.createElement("div");
  card.className = "tip-card";
  card.role = "dialog";
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-labelledby", "tip-title");
  const title = document.createElement("strong");
  title.id = "tip-title";
  title.textContent = "Novidade: peça recursos por aqui";
  const text = document.createElement("p");
  text.textContent = "Sentiu falta de alguma coisa ou algo não funcionou? Use este botão para sugerir uma melhoria ou relatar um bug.";
  const ok = document.createElement("button");
  ok.className = "tip-ok";
  ok.textContent = "Entendi";
  card.append(title, text, ok);
  layer.append(spot, card);
  document.body.append(layer);

  const place = () => {
    const r = target.getBoundingClientRect();
    Object.assign(spot.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    card.style.top = `${r.bottom + 10}px`;
    card.style.right = `${Math.max(8, window.innerWidth - r.right)}px`;
  };
  // Enquanto o destaque está na tela, o teclado é dele: nada é digitado na nota por baixo.
  const onKey = (e: KeyboardEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (e.key === "Escape" || e.key === "Enter" || e.key === " ") close();
  };
  const close = () => {
    const back = previous;
    layer.remove();
    window.removeEventListener("resize", place);
    window.removeEventListener("keydown", onKey, true);
    if (back instanceof HTMLElement) back.focus();
    finished();
  };
  const previous = document.activeElement;
  layer.addEventListener("mousedown", (e) => e.preventDefault()); // não rouba o foco do editor
  layer.addEventListener("click", (e) => {
    if (card.contains(e.target as Node) && e.target !== ok) return;
    close();
    if (e.target === spot) target.click();
  });
  window.addEventListener("resize", place);
  window.addEventListener("keydown", onKey, true);
  place();
  ok.focus();
  return closed;
}
