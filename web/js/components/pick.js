/** Kiek skelbimų pažymėta savo skelbimų sąraše. */
export function countPicked() {
  const n = document.querySelectorAll('.pick:checked').length;
  document.getElementById('pick-n').textContent = `Pasirinkta: ${n}`;
}
