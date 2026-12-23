// User text and labels go through esc() before inclusion in HTML.
export const $ = id => document.getElementById(id)
export const esc = value => String(value).replace(/[&<>"']/g,
  c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]))
export const icon = (id, size = 18) =>
  `<svg class="icon" width="${size}" height="${size}" aria-hidden="true"><use href="/icons.svg#${id}"/></svg>`
export const box = (id, color = 'teal') => `<span class="box ${color}">${icon(id,19)}</span>`
export const modes = {transcript:['phone-call','Call transcript'], message:['mail','Message'], url:['link-2','URL']}
export const fmt = n => n.toLocaleString('en-US')
export const pct = n => (100 * n).toFixed(1) + '%'
export const signals = {
  authority:['user-round','purple'], urgency:['clock-3','amber'], bypass:['phone-off','orange'],
  secrecy:['eye-off','orange'], secret:['key-round','red'], payment:['banknote','red'],
  remote:['monitor-up','red'], url:['globe','blue']
}

export async function request(path, body) {
  const options = body ? {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)} : {}
  let response
  try {
    response = await fetch('/api/' + path, options)
  } catch {
    throw new Error('Cannot reach Crosscheck. Restart the local app and refresh this page.')
  }
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Request failed.')
  return data
}

export function showDialog(title, content, wide = false) {
  const modal = $('modal')
  modal.classList.toggle('wide', wide)
  modal.innerHTML = `<div class="dialog-head"><h2 id="modal-title">${title}</h2>
    <button class="plain square" id="close" aria-label="Close">${icon('x',20)}</button></div>
    <div class="dialog-body">${content}</div>`
  $('close').onclick = () => modal.close()
  modal.onclick = e => { if (e.target === modal) modal.close() }
  if (!modal.open) modal.showModal()
}

let timeout
export function notice(message) {
  clearTimeout(timeout)
  $('toast').textContent = message
  $('toast').hidden = false
  timeout = setTimeout(() => { $('toast').hidden = true }, 4000)
}

export function download(filename, text, type='text/plain') {
  const href = URL.createObjectURL(new Blob([text], {type}))
  const a = document.createElement('a')
  a.download = filename
  a.href = href
  a.click()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}
