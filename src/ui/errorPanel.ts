export interface ErrorPanel {
  set(log: string): void;
}

export function createErrorPanel(el: HTMLElement): ErrorPanel {
  return {
    set(log: string) {
      const text = log.trim();
      el.textContent = text;
      el.hidden = text === '';
    },
  };
}
