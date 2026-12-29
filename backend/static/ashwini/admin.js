(() => {
  const toggle = document.querySelector('.reveal');
  if (toggle) {
    const password = document.querySelector('#login-form input[type=password]');
    toggle.hidden = false;
    toggle.addEventListener('click', () => {
      const show = password.type === 'password';
      password.type = show ? 'text' : 'password';
      toggle.classList.toggle('visible', show);
      toggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    });
  }

  const filters = document.querySelector('#changelist-filter');
  if (filters) {
    const heading = filters.querySelector('h2');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'filter-toggle';
    button.textContent = heading.textContent;
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', () => {
      const open = filters.classList.toggle('filters-open');
      button.setAttribute('aria-expanded', String(open));
    });
    const label = document.createElement('span');
    label.textContent = heading.textContent;
    heading.replaceChildren(label, button);
    filters.classList.add('collapsible-filters');
  }

  const input = document.querySelector('#record-filter');
  if (!input) return;
  const groups = document.querySelectorAll('.record-group');
  if (!groups.length) return;
  document.querySelector('#filter-box').hidden = false;
  input.addEventListener('input', () => {
    const term = input.value.trim().toLowerCase();
    let found = false;
    for (const group of groups) {
      const section = group.querySelector('h3').textContent.toLowerCase();
      let matches = false;
      for (const row of group.querySelectorAll('.model-row')) {
        row.hidden = !section.includes(term) && !row.firstElementChild.textContent.toLowerCase().includes(term);
        if (!row.hidden) matches = true;
      }
      group.hidden = !matches;
      if (matches) found = true;
    }
    document.querySelector('#no-types').hidden = found;
  });
})();
