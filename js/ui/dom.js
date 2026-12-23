// Utilitários de DOM, avisos e diálogo de confirmação.

export const $ = (selector) => document.querySelector(selector);

/** Cria um elemento; textos sempre entram como texto, nunca como HTML. */
export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
}

export function notify(message, type = 'info', action = null) {
  const toast = el('div', { className: `toast toast--${type}` }, el('span', { textContent: message }));
  if (action) {
    const button = el('button', { type: 'button', className: 'btn toast__action', textContent: action.label });
    button.addEventListener('click', () => {
      toast.remove();
      action.run();
    });
    toast.append(button);
  }
  $('#toasts').append(toast);
  // Quem oferece "Desfazer" precisa de mais tempo para ser lido e clicado.
  setTimeout(() => toast.remove(), action || type === 'error' ? 10000 : 4500);
  return toast;
}

/** Substituto do confirm() usando <dialog>. */
export function confirmAction(message, confirmLabel = 'Confirmar') {
  const dialog = $('#confirm-dialog');
  $('#confirm-message').textContent = message;
  $('#confirm-ok').textContent = confirmLabel;
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true });
  });
}

/** Liga o arrastar e soltar a uma área, entregando a lista de arquivos. */
export function bindDropZone(zone, onFiles) {
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('is-over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('is-over'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('is-over');
    if (e.dataTransfer.files.length) onFiles([...e.dataTransfer.files]);
  });
}
