import { mountShell } from '../shell.js';
import { createFinderSvg, updateFinder } from '../finderView.js';

mountShell();
// Decorative only: this animation is NOT live data and shows no numbers.
const svg = createFinderSvg();
svg.setAttribute('aria-hidden', 'true');
svg.removeAttribute('role');
document.querySelector('#hero-art').append(svg);
updateFinder(svg, 'GETTING_CLOSER');
