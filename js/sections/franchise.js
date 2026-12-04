/** The franchise section (components/Franchise.tsx): the light follows a mouse (a finger has no hover to follow). */
export default function franchise(section) {
    if (!matchMedia('(hover: hover) and (pointer: fine)').matches)
        return;
    let frame = 0;
    let x = 0;
    let y = 0;
    const place = () => {
        frame = 0;
        const box = section.getBoundingClientRect();
        section.style.setProperty('--mx', `${x - box.left}px`);
        section.style.setProperty('--my', `${y - box.top}px`);
    };
    section.addEventListener('pointermove', (event) => {
        x = event.clientX;
        y = event.clientY;
        section.classList.add('is-lit');
        frame || (frame = requestAnimationFrame(place));
    }, { passive: true });
    section.addEventListener('pointerleave', () => section.classList.remove('is-lit'));
}
