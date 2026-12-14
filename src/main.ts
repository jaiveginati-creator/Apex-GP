import './style.css';
import { ApexGame } from './engine/ApexGame';

const root = document.querySelector<HTMLDivElement>('#app');

if (!root) {
  throw new Error('Apex GP: #app root element was not found.');
}

const game = new ApexGame(root);
void game.start();

if (import.meta.hot) {
  import.meta.hot.dispose(() => game.dispose());
}
