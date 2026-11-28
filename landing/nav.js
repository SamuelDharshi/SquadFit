// The navbar becomes a floating bar once the hero is mostly scrolled past.
const header = document.querySelector('header');
const threshold = () => Number(header.dataset.after || 0) || window.innerHeight * 0.6;
const update = () => header.classList.toggle('scrolled', window.scrollY > threshold());
window.addEventListener('scroll', update, { passive: true });
update();
