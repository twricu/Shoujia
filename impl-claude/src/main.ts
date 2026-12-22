import './ui/style.css';
import { App } from './ui/app';
import { $ } from './ui/dom';
import { loadAssets } from './view/kit';

const screen = $('screen');
screen.hidden = false;
screen.innerHTML = '<div class="center"><h1>授甲</h1><p id="loading">正在载入……</p></div>';
loadAssets((done, total) => { $('loading').textContent = `正在载入 ${done} / ${total}`; }).then(() => {
  const app = new App();
  if (import.meta.env.DEV) Object.assign(window, { app }); // 只在开发时，方便在控制台里查状态
}, (e: unknown) => {
  console.error(e);
  screen.innerHTML = '<div class="center"><h1>授甲</h1><p>模型没有载入成功，请刷新页面重试。</p></div>';
});
