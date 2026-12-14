// Loaded in <head> so the saved theme applies before the page paints.
let theme = 'light'
try {
  theme = localStorage.getItem('theme') || 'light'
} catch {
  // Storage blocked (private mode): fall back to Paper.
}
document.documentElement.dataset.theme = theme

document.addEventListener('DOMContentLoaded', () => {
  const select = document.getElementById('theme')
  select.value = theme
  select.addEventListener('change', () => {
    document.documentElement.dataset.theme = select.value
    try {
      localStorage.setItem('theme', select.value)
    } catch {
      // Not saved; the choice still applies to this page.
    }
  })
})
