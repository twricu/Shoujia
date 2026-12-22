// 小工具：转义、按钮、悬停说明、确认框
export const $ = (id: string): HTMLElement => document.getElementById(id)!;
export const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export interface ButtonOptions {
  /** 动作名和参数，对应 data-do / data-a / data-b / data-c */
  do: [string, ...(string | number)[]];
  /** 不能点的原因；为 null 时可以点 */
  reason?: string | null;
  tip?: string;
  cls?: string;
}
/** 置灰的按钮不用 disabled，否则鼠标移上去收不到事件，显示不了原因 */
export function button(html: string, o: ButtonOptions): string {
  const [name, ...args] = o.do;
  const data = args.map((a, i) => ` data-${'abc'[i]}="${esc(String(a))}"`).join('');
  const tip = o.reason ?? o.tip;
  return `<button data-do="${name}"${data}${o.cls ? ` class="${o.cls}"` : ''}${o.reason ? ' aria-disabled="true"' : ''}${tip ? ` data-tip="${esc(tip)}"` : ''}>${html}</button>`;
}

/** 换掉内容但保留滚动位置 */
export function render(el: HTMLElement, html: string): void {
  const top = el.querySelector('.body')?.scrollTop ?? 0;
  el.innerHTML = html;
  const b = el.querySelector('.body');
  if (b) b.scrollTop = top;
}

export function setupTips(): void {
  const tip = $('tip');
  const move = (e: PointerEvent): void => {
    const t = (e.target as Element | null)?.closest?.<HTMLElement>('[data-tip]');
    tip.hidden = !t;
    if (!t) return;
    tip.textContent = t.dataset.tip!;
    const x = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8);
    const y = e.clientY + 18 + tip.offsetHeight > innerHeight ? e.clientY - tip.offsetHeight - 10 : e.clientY + 18;
    tip.style.transform = `translate(${x}px, ${y}px)`;
  };
  addEventListener('pointermove', move);
  addEventListener('pointerdown', () => { tip.hidden = true; });
}
