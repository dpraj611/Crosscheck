import { $, esc, icon, box, modes, signals, request, showDialog, notice, download } from './ui.js'
import { snapshot, renderRisk, renderHosts, timeline } from './assessment.js'
import { setupLab, renderModel, guide, scoring } from './pages.js'

let info, current, turns, index, timer, review
const playing = () => Boolean(timer)
const shown = () => turns.slice(0,index+1)

async function loadCase(item, labRow = null, initial = false) {
  stop()
  const result = await request('analyze', {input:item.input, mode:item.mode})
  current = item
  turns = result.turns
  index = turns.length - 1
  review = labRow
  const [symbol, name] = modes[current.mode]
  $('case-title').innerHTML = `${box(symbol)}<div><h2>${esc(current.title)}</h2>
    <small>${name}${current.mode === 'transcript' ? ' <b>·</b> '+turns.length+' turn'+(turns.length!==1?'s':'') : ''}
    ${item.id ? ' <b>·</b> Sample' : ''}</small></div>`
  $('modal').close()
  if (!initial && location.hash !== '#analyzer') history.pushState(null,'','#analyzer')
  route()
  $('transcript').scrollTop = 0
}

function route() {
  stop()
  const section = ['lab','model'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'analyzer'
  for (const id of ['lab','model','analyzer']) $(id).hidden = section !== id
  for (const a of document.querySelectorAll('nav a')) {
    if (a.hash === '#'+section) a.setAttribute('aria-current','page')
    else a.removeAttribute('aria-current')
  }
  document.title = 'Crosscheck · ' + $(section).querySelector('h1').textContent
  if (section === 'analyzer') render()
  window.scrollTo(0,0)
}

function marked(t) {
  // Python offsets count Unicode code points. Array.from does too.
  const chars = Array.from(t.text)
  let start = 0, out = ''
  const spans = [...t.findings, ...t.links.filter(l=>l.host).map(l=>({...l,key:'url'}))]
  for (const f of spans.sort((a,b)=>a.start-b.start)) {
    if (f.start < start) continue
    out += esc(chars.slice(start, f.start).join(''))
    out += `<button class="mark ${signals[f.key][1]}" data-key="${f.key}" title="Show evidence">${esc(chars.slice(f.start,f.end).join(''))}</button>`
    start = f.end
  }
  return out + esc(chars.slice(start).join(''))
}

function renderTranscript() {
  const multi = current.mode === 'transcript'
  const panel = $('transcript')
  panel.classList.toggle('single', !multi)
  panel.innerHTML = shown().map((t,i) => {
    const self = /^(you|me|student|recipient|agent)$/i.test(t.speaker)
    const avatar = self ? box('user-round','slate') : box('headset','teal')
    return `<div class="turn">${multi ? avatar : ''}<div>${multi ? `<div class="turn-head"><strong>${esc(t.speaker)}</strong>
      <span>${t.time || 'Turn '+(i+1)}</span></div>` : ''}
      <div class="utterance">${marked(t)}</div></div></div>`
  }).join('')
  if (!multi) {
    const {now, best} = snapshot(shown())
    panel.insertAdjacentHTML('beforeend', `<div class="breakdown">
      <h3>Score breakdown</h3>
      ${current.mode === 'url' ? `<p>Normalized host <strong>${esc(best.host)}</strong></p>` : ''}
      <div><span>URL model</span><progress max="100" value="${now.baseline}" class="slate"></progress><strong>${now.baseline}</strong></div>
      ${current.mode === 'message' ? `<div><span>Text rules</span><progress max="100" value="${now.context}" class="teal"></progress><strong>${now.context}</strong></div>` : ''}
      <small>${current.mode === 'url' ? 'Only hostname structure is scored. The page was never opened.' :
        'The highest URL score and unique rule points add up to a maximum of 100.'}</small></div>`)
  }
  if (index < turns.length-1) {
    panel.insertAdjacentHTML('beforeend',`<div class="more">${turns.length-1-index} more turn${turns.length-1-index===1?'':'s'} <button class="plain" id="finish">Show all ${icon('chevrons-right',16)}</button></div>`)
    $('finish').onclick = () => seek(turns.length-1)
  }
  panel.querySelectorAll('[data-key]').forEach(el => el.onclick = () => {
    stop()
    const details = $('finding-' + el.dataset.key)
    details.open = true
    details.scrollIntoView({block:'nearest',behavior:'smooth'})
  })
}

function renderPlayer() {
  $('player').hidden = turns.length < 2
  if (turns.length < 2) return
  $('play').innerHTML = playing() ? icon('pause',15)+'Pause' :
    icon('play',15)+(index === turns.length-1 ? 'Replay' : 'Play')
  $('position').textContent = (index+1)+' / '+turns.length
  $('next').disabled = index === turns.length-1
  $('prev').disabled = index === 0
  // The strip represents word lengths, not an audio recording.
  const n = Math.max(1, Math.floor(88 / turns.length))
  $('wave').innerHTML = turns.map((t,i) => {
    const words = t.text.split(' ')
    const bars = Array.from({length:n},(_,j) => {
      const len = words[j%words.length].length
      const h = 5 + Math.round((4 + (len*7+j*3)%21) * Math.sin(Math.PI*(j+.5)/n)**.55)
      return `<rect x="${j*5}" y="${(32-h)/2}" width="2.8" height="${h}" rx="1.4"/>`
    }).join('')
    return `<button class="wave-turn ${i<=index?'done':''}" aria-label="Jump to turn ${i+1}" title="Turn ${i+1} · ${esc(t.speaker)}">
      <svg viewBox="0 0 ${n*5} 32" preserveAspectRatio="none" aria-hidden="true">${bars}</svg></button>`
  }).join('')
  Array.from($('wave').children).forEach((button,i) => button.onclick = () => seek(i))
}

function render() {
  renderTranscript()
  renderPlayer()
  renderRisk(shown())
  renderHosts(shown())
  timeline(turns,index,seek)
  $('review').hidden = !review
  if (review) {
    $('review').innerHTML = `<div class="panel-heading"><h2>${icon('flask-conical')}Lab review</h2><a href="#lab">Return to lab ${icon('arrow-right',16)}</a></div>
    <p>Expected <strong>${current.alert?'alert':'no alert'}</strong> · Lab threshold <strong>${review.threshold}</strong> · Final decision <strong>${review.score>=review.threshold?'alert':'no alert'}</strong></p>
    <p class="muted">${esc(current.reason)} The analyzer always uses the default threshold of 60.</p>`
  }
}

function stop() {
  clearInterval(timer)
  timer = null
  if (turns) renderPlayer()
}

function seek(i) {
  stop()
  index = i
  render()
  $('transcript').scrollTop = $('transcript').scrollHeight
}

function replay() {
  if (playing()) return stop()
  if (index === turns.length-1) index = 0
  timer = setInterval(() => {
    index++
    if (index === turns.length - 1) stop()
    render()
    $('transcript').scrollTop = $('transcript').scrollHeight
  }, 2200)
  render()
}

function examples() {
  stop()
  showDialog('Load an example',`<p class="muted">Explore a fictional case or compare two messages with the same link.</p>
    <div class="examples">${info.cases.slice(0,6).map((c,i)=>`<button data-example="${i}">
      ${box(modes[c.mode][0])}<span><strong>${c.title}</strong><small>${modes[c.mode][1]}</small></span>${icon(current.id===c.id?'check':'chevron-right')}</button>`).join('')}</div>
    <button id="to-lab" class="plain">All ${info.cases.length} cases in the red team lab ${icon('arrow-right',16)}</button>`)
  document.querySelectorAll('[data-example]').forEach(button => {
    button.onclick = () => loadCase(info.cases[+button.dataset.example]).catch(e=>notice(e.message))
  })
  $('to-lab').onclick = () => { $('modal').close(); location.hash = 'lab' }
}

function editor(edit) {
  stop()
  let mode = edit ? current.mode : 'transcript'
  const drafts = {transcript:'', message:'', url:''}
  if (edit) drafts[mode] = current.input
  const hints = {
    transcript:'One turn per line. Speaker labels are optional.',
    message:'Paste one email, SMS, or chat message. Include https:// or www. for embedded links.',
    url:'Paste one web address or hostname. Crosscheck never visits the site.'
  }
  showDialog(edit?'Edit input':'New analysis',`<div class="selector">${Object.entries(modes).map(([id,[glyph,label]])=>
    `<button data-mode="${id}">${icon(glyph,17)}${label}</button>`).join('')}</div>
    <label for="input" id="hint"></label>
    <textarea id="input" maxlength="8000" spellcheck="false" autocapitalize="off"></textarea>
    <div class="input-foot"><span>${icon('lock-keyhole',14)} Use redacted or fictional data.</span><span id="length"></span></div>
    <p id="error" role="alert"></p>
    <div class="dialog-actions"><button id="cancel">Cancel</button><button id="analyze" class="primary">${icon('scan-line')}Analyze</button></div>`, true)
  const input = $('input')
  input.oninput = () => {
    drafts[mode] = input.value
    $('length').textContent = fmtLength(input.value.length)
    $('error').textContent = ''
  }
  function fmtLength(n) { return n.toLocaleString('en-US')+' / 8,000' }
  function select(id) {
    mode = id
    for (const b of document.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed',b.dataset.mode===mode)
    $('hint').textContent = hints[id]
    input.rows = mode === 'url' ? 3 : 8
    input.placeholder = {transcript:'Caller: …\nYou: …',message:'Paste a message here…',url:'https://campus.test/catalogue'}[mode]
    input.value = drafts[id]
    input.oninput()
    input.focus()
  }
  for (const b of document.querySelectorAll('[data-mode]')) b.onclick = () => select(b.dataset.mode)
  select(mode)
  $('cancel').onclick = () => $('modal').close()
  $('analyze').onclick = async () => {
    $('analyze').disabled = true
    try {
      await loadCase({mode, input:input.value, title:edit && current.id ? current.title+' · Edited' :
        {transcript:'Custom transcript',message:'Custom message',url:'Website check'}[mode]})
    } catch (e) {
      $('error').textContent = e.message
      $('analyze').disabled = false
    }
  }
  input.onkeydown = e => { if ((e.ctrlKey || e.metaKey) && e.key==='Enter') $('analyze').click() }
}

function exportReport() {
  stop()
  const {now, findings, level, advice, links} = snapshot(shown())
  const data = {
    project:'Crosscheck 1.0', generated:new Date().toISOString(), case:current.title,
    mode:current.mode, through_turn:index+1, total_turns:turns.length,
    score:now.score, level, threshold:60, advice, url_only:now.baseline,
    urls_scored:links.filter(l=>l.host).length, unparsed_urls:links.filter(l=>l.error).length,
    signals:findings.map(({turn,label,points})=>({turn,label,points})),
    timeline:shown().map(({score,baseline},i)=>({turn:i+1,score,baseline})),
    note:'Triage score only. No raw text, quotes or links included.'
  }
  showDialog('Export report',`<p>Save the assessment through turn ${index+1} of ${turns.length}. The report omits input text, quotes, and addresses.</p>
    <div class="examples">
      <button id="text-report">${box('file-text')}<span><strong>Text summary</strong><small>Readable findings and turn scores</small></span>${icon('download')}</button>
      <button id="json-report">${box('file-json')}<span><strong>JSON data</strong><small>Structured results for another tool</small></span>${icon('download')}</button>
    </div>`)
  const file = 'crosscheck-'+Date.now()
  $('text-report').onclick = () => {
    download(file+'.txt',[
      'CROSSCHECK  /  ANALYSIS REPORT', data.generated, data.case, 'Through turn '+(index+1)+' of '+turns.length,
      '', level+' risk   '+now.score+'/100   |   Alert threshold 60',
      'URL only   '+now.baseline+'   |   Parsed links '+data.urls_scored+'   |   Unparsed links '+data.unparsed_urls, advice,
      '', 'Signals', ...findings.map(f=>`Turn ${f.turn}   +${f.points}   ${f.label}`),
      '', 'Timeline', ...data.timeline.map(t=>`Turn ${t.turn}   Combined ${t.score}   URL only ${t.baseline}`),
      '', data.note].join('\n'))
    $('modal').close()
  }
  $('json-report').onclick = () => {
    download(file+'.json',JSON.stringify(data,null,2),'application/json')
    $('modal').close()
  }
}

async function start() {
  document.querySelectorAll('[data-icon]').forEach(el => el.outerHTML = icon(el.dataset.icon))
  info = await request('info')
  renderModel(info.model)
  await setupLab(info.cases, loadCase)
  await loadCase(info.cases[0], null, true)
  $('loading').hidden = true
  $('play').onclick = replay
  $('prev').onclick = () => seek(index-1)
  $('next').onclick = () => seek(index+1)
  $('examples').onclick = examples
  $('new').onclick = () => editor(false)
  $('edit').onclick = () => editor(true)
  $('export').onclick = exportReport
  $('guide').onclick = () => { stop(); guide() }
  $('scoring').onclick = () => { stop(); scoring() }
  window.addEventListener('hashchange',route)
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]')
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return
    event.preventDefault()
    if (location.hash !== link.hash) history.pushState(null, '', link.hash)
    route()
  })
  window.addEventListener('resize',() => {if (!$('analyzer').hidden) timeline(turns,index,seek)})
}
start().catch(e=>{ $('loading').textContent = e.message })
