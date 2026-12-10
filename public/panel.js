const btn = document.getElementById('aibtn');
btn?.addEventListener('click', async () => {
  const form = document.getElementById('pform');
  const msg = document.getElementById('aimsg');
  const data = new URLSearchParams();
  for (const [k, v] of new FormData(form)) if (typeof v === 'string') data.append(k, v);
  btn.disabled = true;
  msg.textContent = 'Writing...';
  try {
    const res = await fetch('/panel/ai/description', { method: 'POST', body: data });
    const out = await res.json();
    if (!res.ok) throw new Error(out.error);
    form.elements.description.value = out.text;
    msg.textContent = out.ai ? 'Written by AI. Review it, then save.' : 'Basic draft (no AI key set). Review it, then save.';
  } catch (e) {
    msg.textContent = e.message || 'Could not do that.';
  }
  btn.disabled = false;
});
